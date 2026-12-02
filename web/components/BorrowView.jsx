"use client";

import { useCallback, useEffect, useState } from "react";
import { getState } from "../lib/api";
import { deployment } from "../lib/flow";
import { createNote, loadNotes, loadAllNotes, saveNote, parseNote, visibleFor } from "../lib/notes";
import { statusOf, depositRefOf } from "../lib/position";
import PositionCard from "./PositionCard";
import { track } from "../lib/analytics";
import SeparationGuide from "./SeparationGuide";

// The user's positions (notes in this browser), each with its state derived
// locally from the public chain data.
export default function BorrowView({ account, onAccount }) {
  const [notes, setNotes] = useState([]);
  const [allNotes, setAllNotes] = useState([]);
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  // Show only what the connected account took part in (from the notes alone).
  const [onlyMine, setOnlyMine] = useState(false);

  const refresh = useCallback(async () => {
    setNotes(loadNotes(deployment.policyId));
    setAllNotes(loadAllNotes(deployment.policyId));
    try {
      setState(await getState());
      setError(null);
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 15_000);
    return () => clearInterval(t);
  }, [refresh]);

  function newPosition() {
    saveNote(createNote({ network: "preprod", policyId: deployment.policyId, depositKeyHashes: account?.keyHashes ?? [] }));
    refresh();
  }

  async function importNote(file) {
    try {
      const note = parseNote(await file.text());
      if (note.kind === "lender") throw new Error("This is a lender note; import it in the Lend tab.");
      if (note.policyId !== deployment.policyId) throw new Error("This note belongs to a different pool.");
      // A note downloaded before the lock has no deposit reference: take it from
      // the chain (the still-locked collateral of its commitment).
      const ref = !note.deposit && state ? depositRefOf(note, state) : null;
      saveNote(ref ? { ...note, deposit: ref } : note);
      track([{ step: "note", event: "import" }]);
      refresh();
    } catch (e) {
      setError(e.message);
    }
  }

  return (
    <section className="space-y-4">
      <SeparationGuide open={allNotes.length === 0} />
      <div className="flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-accent px-4 py-2 text-sm text-white" onClick={newPosition}>New position</button>
        <label className="cursor-pointer rounded-md border border-line bg-surface px-3 py-2 text-sm hover:bg-canvas">
          Import note
          <input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files[0] && importNote(e.target.files[0])} />
        </label>
        <span className="text-xs text-muted">Notes stay in this browser. Nothing about them is sent to the server.</span>
        {account && (
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Only positions of the connected account
          </label>
        )}
      </div>
      {error && <p className="text-sm text-warn">{error}</p>}
      {notes.length === 0 && <p className="text-sm text-muted">No positions yet. Start one with “New position”.</p>}
      {[...notes].filter((n) => !onlyMine || !account || visibleFor(n, account.keyHashes)).reverse().map((n) => (
        <PositionCard key={n.id} note={n} allNotes={allNotes} status={statusOf(n, state)} state={state} account={account} onAccount={onAccount} onChange={refresh} />
      ))}
    </section>
  );
}
