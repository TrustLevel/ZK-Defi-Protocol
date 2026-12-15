// The events of a running step (lib/flow.js) as the lines the progress list
// shows: the stages of one proof collapse into one line, and waiting for the
// chain is one line that "confirmed" replaces.
export function visibleEvents(events) {
  const out = [];
  for (const e of events) {
    const prev = out[out.length - 1];
    const sameProof = e.type === "proof" && prev?.type === "proof" && prev.kind === e.kind && prev.stage !== "done";
    const waited = prev?.type === "confirming" && (e.type === "confirming" || e.type === "confirmed");
    if (sameProof || waited) out[out.length - 1] = e;
    else out.push(e);
  }
  return out;
}
