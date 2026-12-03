"use client";

import { useState } from "react";
import { deserializeAddress } from "@meshsdk/core";
import * as flow from "../lib/flow";
import { downloadNote, removeNote, updateNote, recordStep, stepTxOf } from "../lib/notes";
import { STEPS, linkageWarnings, crossPositionWarnings, timingHints, depositRefOf } from "../lib/position";
import { shortAddress, ensureSameAccount } from "../lib/wallet";
import { eventsOf, track } from "../lib/analytics";
import Progress from "./Progress";
import Lenses from "./Lenses";
import Term from "./Term";
import NoteHistory, { AccountRole } from "./NoteHistory";

const LABEL = { deposited: "Collateral locked", borrowed: "Borrowed", repaid: "Repaid", unlocked: "Unlocked" };

function Stepper({ status }) {
  if (status === "reclaimed") {
    return <div className="text-xs text-accent">Collateral locked — Reclaimed without a loan</div>;
  }
  const reached = STEPS.indexOf(status);
  return (
    <ol className="flex items-center gap-2 text-xs">
      {STEPS.map((s, i) => (
        <li key={s} className={`flex items-center gap-2 ${i <= reached ? "text-accent" : "text-muted"}`}>
          <span className={`inline-block h-2.5 w-2.5 rounded-full ${i <= reached ? "bg-accent" : "border border-line"}`} />
          {LABEL[s]}
          {i < STEPS.length - 1 && <span className="text-line">—</span>}
        </li>
      ))}
    </ol>
  );
}

function Warning({ children }) {
  return <p className="rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">{children}</p>;
}

function Hint({ children }) {
  return <p className="rounded-md border border-line px-3 py-2 text-sm text-muted">{children}</p>;
}

// One position (one note): the next step, which account it needs, and progress.
// allNotes: every note in this browser, to flag an account used elsewhere.
export default function PositionCard({ note, allNotes = [], status, state, account, onAccount, onChange }) {
  const [events, setEvents] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [backedUp, setBackedUp] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [reclaiming, setReclaiming] = useState(false);

  // signed: the connected account signs the step. keyHashes: the account that
  // signed or receives it, for this note's history (kept in this browser only).
  async function run(name, step, { signed = false, keyHashes = [] } = {}) {
    setBusy(true);
    setError(null);
    setEvents([]);
    const seen = [];
    const on = (e) => { seen.push(e); setEvents((x) => [...x, e]); };
    try {
      if (signed) await ensureSameAccount(account);
      await step(on);
      track(eventsOf(name, seen));
    } catch (e) {
      if (e?.name === "AccountChanged") onAccount?.(e.account);
      track(eventsOf(name, seen, e));
      setError(e?.info || e?.message || String(e));
    } finally {
      // a step that reached the chain is in the history, even if waiting for it failed
      updateNote(note.id, (n) => recordStep(n, { step: name, txHash: stepTxOf(seen), keyHashes }));
      onChange();
      setBusy(false);
    }
  }

  const accountWarnings = account ? linkageWarnings(note, { step: status === "borrowed" ? "repay" : "borrow", keyHashes: account.keyHashes }) : [];
  let recipientPkh = null;
  try { recipientPkh = recipient ? deserializeAddress(recipient).pubKeyHash : null; } catch { /* invalid */ }
  const recipientWarnings = recipientPkh ? linkageWarnings(note, { step: "borrow", keyHashes: [recipientPkh] }) : [];
  const reclaimWarnings = account ? linkageWarnings(note, { step: "reclaim", keyHashes: account.keyHashes }) : [];
  // an account with a role in another position or share links both
  const elsewhere = (keyHashes) => crossPositionWarnings(note, allNotes, { keyHashes });
  const accountElsewhere = account ? elsewhere(account.keyHashes) : [];
  const recipientElsewhere = recipientPkh ? elsewhere([recipientPkh]) : [];
  // unlock and reclaim spend this note's collateral: wait until it is found
  // (an imported note finds it by its commitment once the chain state is in)
  const collateralFound = !!(state && depositRefOf(note, state));
  const timing = state ? timingHints(note, state, status === "deposited" && !reclaiming ? "borrow" : status === "repaid" ? "unlock" : "") : [];

  return (
    <article className="space-y-4 rounded-lg border border-line bg-surface p-5">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm">Position {note.id}</span>
          <AccountRole note={note} account={account} />
        </div>
        <Stepper status={status} />
      </header>

      <Lenses note={note} status={status} state={state} account={account} recipient={recipientPkh ? recipient : ""}
        action={status === "deposited" && reclaiming ? "reclaim" : undefined}
        warnings={status === "deposited"
          ? (reclaiming ? [...reclaimWarnings, ...accountElsewhere] : [...recipientWarnings, ...recipientElsewhere])
          : status === "borrowed" ? [...accountWarnings, ...accountElsewhere] : []} />

      {status === "new" && (
        <div className="space-y-3">
          <p className="text-sm">
            This position is a secret in your browser. <strong>Save the <Term id="note">note</Term> file now.</strong> Without it, nobody can
            unlock the collateral, not even us.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button className="rounded-md border border-line px-3 py-1.5 text-sm hover:bg-canvas" onClick={() => { downloadNote(note); setBackedUp(true); track([{ step: "note", event: "download" }]); }}>
              Download note
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={backedUp} onChange={(e) => setBackedUp(e.target.checked)} /> I stored the note file safely
            </label>
          </div>
          <p className="text-sm text-muted">
            Connect <strong><Term id="accountA">account A</Term></strong>. It locks exactly 20 ADA as <Term id="collateral">collateral</Term> for your own loan; the
            collateral returns to it when you unlock.
          </p>
          {accountElsewhere.map((w) => <Warning key={w.text}>{w.text}</Warning>)}
          <div className="flex gap-2">
            <button disabled={!backedUp || !account || busy}
              className="rounded-md bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
              onClick={() => run("deposit", (on) => flow.deposit(on, account, note, (dep) => {
                updateNote(note.id, (n) => ({ ...n, deposit: dep, depositKeyHashes: account.keyHashes }));
                onChange();
              }), { signed: true, keyHashes: account.keyHashes })}>
              Lock 20 ADA collateral{account ? ` from ${shortAddress(account.address)}` : ""}
            </button>
            {!busy && <button className="text-sm text-muted underline" onClick={() => { removeNote(note.id); onChange(); }}>Discard</button>}
          </div>
        </div>
      )}

      {status === "loading" && <p className="text-sm text-muted">Reading this position from the chain…</p>}

      {status === "pending" && <p className="text-sm text-muted">The collateral was submitted. Waiting for it to appear on-chain…</p>}

      {status === "deposited" && reclaiming && (
        <div className="space-y-3">
          <p className="text-sm">
            <Term id="reclaim">Reclaim</Term> your 20 ADA without borrowing. The proof shows this collateral is yours; the pool records its
            loan tag, so no loan can be taken against it afterwards. Connect <strong><Term id="accountA">account A</Term></strong>: it
            signs, pays the fee and gets the collateral back.
          </p>
          {reclaimWarnings.map((w) => <Warning key={w.code}>{w.text}</Warning>)}
          {!collateralFound && <Hint>Looking for this collateral on-chain…</Hint>}
          {accountElsewhere.map((w) => <Warning key={w.text}>{w.text}</Warning>)}
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={!account || busy || !collateralFound} className="rounded-md bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
              onClick={() => run("reclaim", (on) => flow.reclaim(on, account, note), { signed: true, keyHashes: account.keyHashes })}>
              Reclaim 20 ADA{account ? ` with ${shortAddress(account.address)}` : ""}
            </button>
            {!busy && <button className="text-sm text-muted underline" onClick={() => setReclaiming(false)}>Back to borrowing</button>}
          </div>
        </div>
      )}

      {status === "deposited" && !reclaiming && (
        <div className="space-y-3">
          <p className="text-sm">
            Borrow 10 ADA against this collateral. The proof shows that <em>some</em> locked collateral backs the loan,
            not which one. The <Term id="relayer">relayer</Term> pays the fee, so your wallet does not appear in this transaction.
          </p>
          <label className="block text-sm">
            Pay the loan to <strong><Term id="accountB">account B</Term></strong> (a different account from the one that locked the collateral):
            <div className="mt-1 flex gap-2">
              <input value={recipient} onChange={(e) => setRecipient(e.target.value.trim())} placeholder="addr_test1…"
                className="w-full rounded-md border border-line px-2 py-1.5 font-mono text-xs" />
              {account && <button className="whitespace-nowrap rounded-md border border-line px-2 text-xs hover:bg-canvas" onClick={() => setRecipient(account.address)}>Use connected account</button>}
            </div>
          </label>
          {recipient && !recipientPkh && <Warning>This is not a wallet address.</Warning>}
          {recipientWarnings.map((w) => <Warning key={w.code}>{w.text}</Warning>)}
          {recipientElsewhere.map((w) => <Warning key={w.text}>{w.text}</Warning>)}
          {timing.map((h) => <Hint key={h.code}>{h.text}</Hint>)}
          <button disabled={!recipientPkh || busy} className="rounded-md bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() => run("borrow", (on) => flow.borrow(on, note, recipient), { keyHashes: [recipientPkh] })}>
            Borrow 10 ADA
          </button>
          {!busy && (
            <p className="text-sm text-muted">
              No loan needed after all? <button className="underline" onClick={() => setReclaiming(true)}>Reclaim the collateral</button> instead.
            </p>
          )}
        </div>
      )}

      {status === "borrowed" && (
        <div className="space-y-3">
          <p className="text-sm">
            Repay 10.5 ADA (10 ADA + 5% <Term id="interest">interest</Term>) from <strong><Term id="accountB">account B</Term></strong>, the account that received the loan.
          </p>
          {accountWarnings.map((w) => <Warning key={w.code}>{w.text}</Warning>)}
          {accountElsewhere.map((w) => <Warning key={w.text}>{w.text}</Warning>)}
          <button disabled={!account || busy} className="rounded-md bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() => run("repay", (on) => flow.repay(on, account, note), { signed: true, keyHashes: account.keyHashes })}>
            Repay 10.5 ADA{account ? ` from ${shortAddress(account.address)}` : ""}
          </button>
        </div>
      )}

      {status === "repaid" && (
        <div className="space-y-3">
          <p className="text-sm">
            Unlock your 20 ADA. The proof shows that the loan on this collateral was repaid without saying which repayment was
            yours. The relayer pays the fee; the collateral returns to the account that locked it.
          </p>
          {timing.map((h) => <Hint key={h.code}>{h.text}</Hint>)}
          {!collateralFound && <Hint>Looking for this collateral on-chain…</Hint>}
          <button disabled={busy || !collateralFound} className="rounded-md bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
            onClick={() => run("unlock", (on) => flow.unlock(on, note))}>
            Unlock 20 ADA
          </button>
        </div>
      )}

      {status === "unlocked" && <p className="text-sm text-muted">Done. The collateral is back in account A.</p>}

      {status === "reclaimed" && <p className="text-sm text-muted">Done. The collateral is back in account A; it never backed a loan.</p>}

      {events.length > 0 && <Progress events={events} />}
      <NoteHistory note={note} />
      {status !== "new" && (
        <button className="text-xs text-muted underline" onClick={() => { downloadNote(note); track([{ step: "note", event: "download" }]); }}>
          Download the note again (with its {note.kind === "lender" ? "purchase" : "collateral"} reference and history)
        </button>
      )}
      {error && <Warning>{error}</Warning>}
    </article>
  );
}
