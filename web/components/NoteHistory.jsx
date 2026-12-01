"use client";

// Which role the connected account has in this position or share, and the
// steps done for it in this browser. Both come from the note alone: nothing is
// asked from the backend, and the history travels with the note file.
import { roleOf } from "../lib/notes";
import Term from "./Term";

const STEP = {
  deposit: "Collateral locked", borrow: "Loan received", repay: "Loan repaid", unlock: "Collateral unlocked",
  reclaim: "Collateral reclaimed", liquidity: "Share bought", withdraw: "Share withdrawn",
};
const ROLE_TEXT = {
  collateral: { A: "locked this collateral", B: "received or repaid this loan" },
  lender: { A: "bought this share", B: "received this share's payout" },
};
const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function AccountRole({ note, account }) {
  if (!account) return null;
  const role = roleOf(note, account.keyHashes);
  const kind = note.kind === "lender" ? "lender" : "collateral";
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs ${role ? "bg-accent text-white" : "border border-line text-muted"}`}>
      {role
        ? <>Connected: <Term id={role === "A" ? "accountA" : "accountB"}>account {role}</Term>, {ROLE_TEXT[kind][role]}</>
        : "Connected account not used here yet"}
    </span>
  );
}

export default function NoteHistory({ note }) {
  const steps = note.history ?? [];
  if (!steps.length) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer text-muted">History in this browser ({steps.length})</summary>
      <ol className="mt-2 space-y-1">
        {steps.map((h) => (
          <li key={h.txHash} className="flex flex-wrap gap-x-3">
            <span className="w-36 text-muted">{when(h.at)}</span>
            <span className="w-40">{STEP[h.step] ?? h.step}</span>
            <span className="w-20 text-muted">account {h.role}</span>
            <a className="font-mono underline" href={`https://preprod.cardanoscan.io/transaction/${h.txHash}`} target="_blank" rel="noreferrer">
              {h.txHash.slice(0, 10)}…
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}
