"use client";

// Guidance on address separation, shown at the top of the Borrow and Lend tabs:
// which account does what, how to fund them, and why timing matters. Open by
// default until the first note exists. The app also warns at each step when the
// account in use breaks one of these.
import Term from "./Term";

export default function SeparationGuide({ open = false }) {
  return (
    <details open={open} className="rounded-lg border border-line bg-surface p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        Keep your accounts apart (<Term id="separation">address separation</Term>)
      </summary>
      <div className="mt-3 space-y-2">
        <p>
          The proofs hide which collateral backs which loan and which share pays out to whom. Your accounts can still link your steps
          if the same one shows up on both sides. Most wallets let you create several accounts under one recovery phrase.
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li><strong>Account A</strong> locks the collateral and gets it back (unlock or reclaim). For lending, A buys the share.</li>
          <li><strong>Account B</strong> receives the loan and repays it. For lending, the share is paid out to B.</li>
          <li><strong>Fund each account on its own</strong>, for example from the faucet. A payment from A to B links them for good.</li>
          <li><strong>Use fresh accounts for each position or share.</strong> An account that already did one position ties it to the next.</li>
          <li><strong>Take your time between steps.</strong> An unlock right after your repayment, or a withdrawal right after your purchase, can be paired by time when few others happen in between.</li>
        </ul>
        <p className="text-muted">
          The app warns before a step that would break one of these, using only the notes in this browser and public chain data.
        </p>
      </div>
    </details>
  );
}
