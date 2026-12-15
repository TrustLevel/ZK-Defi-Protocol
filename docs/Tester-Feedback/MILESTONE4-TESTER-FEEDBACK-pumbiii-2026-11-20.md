# Milestone 4 — Tester Feedback (pumbiii)


**App:** <https://lending.trustlevel.io> (Cardano Preprod). Code state read for analysis: branch `m4-ui` @ `02febb5`.
Deployed pool: policy `6206b04c…`, pool `addr_test1wpe8ffzyz9…9eg473`, collateral `addr_test1wz6qsqetct…gemx65`.

---

## Tester
- Name / handle: pumbiii
- Background (dev / cardano / zk / non-technical): dev, cardano, zk (adversarial review)
- Date (YYYY-MM-DD): 2026-11-20
- Time spent: ~35 min of chain interaction (05:56–06:30 UTC), plus code and docs reading
- Wallet and browser (e.g. Eternl, Chrome 131): injected CIP-30 test wallet "pumbiii" (Mesh `MeshWallet`), Google Chrome via Playwright, headless
- Did you read the user guide before starting? (Y/N): Y

---

## Part A — Setup (~10 min)

I reused the two pumbiii accounts from earlier test rounds:
- **A:** `addr_test1qp2uegh5…evdzza`, ~9,640 tADA.
- **B:** `addr_test1qp3gzw2w…lc2t87`, 18.68 tADA.

They were **not** funded separately from the faucet. B was funded from A in an earlier round, so the two accounts are already linked on-chain. Part C is therefore judged at the level of the app and the protocol, and this prior link is ignored.

- Setting up two accounts was (1=hard … 5=easy): n/a (accounts existed; the guide's instructions are clear: 4)
- Was it clear **why** the app wants two accounts? (Y/N): Y. The guide's "Why two?" paragraph and the account B tooltip explain it well.
- **A. Notes:**
  - The template and guide amounts (A ~45 tADA, B ~10 tADA) are tight for B. A repay costs 10.5 ADA plus a ~0.92 ADA fee, and needs a separate pure-ADA UTxO for script collateral.
  - B received the 10 ADA loan, so it had enough. With exactly 10 tADA from the faucet plus the loan (20 ADA in total), it still works. A B with less than ~11.5 ADA spendable after the loan would fail.

---

## Part B — One full cycle in the UI (~20 min)

| Step | Tx hash | Worked first time? (Y/N) | Proof time shown | Notes |
|---|---|---|---|---|
| Lock collateral | `bebf24502cde7269293143d3260e3b1c7d9e2dd18946c5d73718722c0afb0a9f` | Y | append 7.7 s | Fee 0.70 ADA. The first proof is slower than the guide's "1 to 2 seconds" (cold load of the proving key). |
| Borrow (relayer) | `2e1016b198ac3e12f57e1cdcc2992325235fe2297521bb7f68f29c084008496b` | Y | borrow 5.4 s (shown, not n/a) | Relayer fee 0.72 ADA; 10 ADA to B |
| Repay | `f0e8b1fc2e38872b257d250721c37ac5d62dc4269c2adabc37884b4e15405baf` | Y | repay 1.0 s + append 4.2 s | Before this, I deliberately started a repay from A and declined the signature (Part C.5). Fee 0.92 ADA paid by B. |
| Unlock (relayer) | `62d709d7d824746e22388a69b7702ae354bd2fbb2572203b18d89262d0c6b462` | Y | settlement 3.5 s | 20 ADA back to A; relayer fee 0.46 ADA |

All four transactions are `valid_contract = true` (Blockfrost). The whole cycle took about 4 minutes (06:00–06:04 UTC).

- Did you always know **which account** to use for the next step? (Y/N): Y.
  - Every step names account A or B.
  - The "Lock … from addr…", "Repay … from addr…" buttons show the connected address.
- Did any step fail or confuse you? What did the screen say?
  - No step failed. Some things were confusing:
    1. After **Done. The collateral is back in account A.**, the progress list below still says **"Waiting for the chain…"**. The same happens after the borrow and lend steps.
    2. The cardanoscan link of a step disappears as soon as the next step starts. Only the latest step's progress list is shown. To copy all four hashes for this form, I had to grab each one while it was on screen.
    3. On the first click, the Borrow tab stayed empty for about 5 s with no loading indicator.
    4. After a page reload, the wallet is not reconnected automatically.
- **B. Notes:** The flow is smooth. Proof, signature, submit and chain confirmation are shown step by step, and the stepper (Collateral locked → Borrowed → Repaid → Unlocked) is clear.

---

## Part C — Privacy check (~15 min)

1. **Pool tab:** can you tell which square of the anonymity set is your collateral? (Y/N): **Y, indirectly.**
   - The grid does not mark the square.
   - But the leaves are filled in time order, and the "What the chain sees" list directly below shows each lock with its commitment (`Collateral … commitment 0x1dcf7a66…`). My position card shows the same commitment. So my square is the newest one (leaf 3).
   - That is expected, because the commitment is public in the lock tx from A. The privacy question is loan ↔ collateral, see point 6 and Finding 2.
2. **Borrow transaction on cardanoscan:** which addresses are inputs? Does account A appear anywhere? (list):
   - Inputs: a reference script (`addr_test1wzl94ddu5x…dw2fq8`), the pool UTxO (`addr_test1wpe8ffzyz9…9eg473`, 41.25 ADA) and the relayer's UTxO (`addr_test1qzfgwu6jrp…k5393k`, also used as collateral).
   - Outputs: pool (31.25 ADA), **B 10 ADA**, relayer change.
   - **Account A does not appear.** ✓
3. **Unlock transaction on cardanoscan:** where did the 20 ADA go? Can you see which repayment it belongs to? (Y/N + why):
   - The 20 ADA went to **A**. The tx spends the collateral UTxO `bebf2450…#1` from my lock. Only the pool is a reference input.
   - The tx itself contains nothing that points to a repayment, so no direct link.
   - **But by counting, yes:** before my unlock there were 3 repayment markers, and 2 collaterals had already been unlocked hours ago. Only one repaid-but-not-unlocked position was left, so this unlock must belong to the 06:03 UTC repayment `f0e8b1fc…`. The UI said "Which repayment: hidden: one of 3". See Finding 2.
4. **Two lenses:** did "What the chain sees" match what cardanoscan showed? (Y/N + differences): **Y, with one exception.**
   - These lines match: amounts, "Paid to B", loan nullifier (same in borrow and repay), repayment marker, "Fee paid by the relayer", and the collateral returning to A.
   - The exception is the number in "hidden: one of N". It counts every leaf ever added, including collateral that is provably finished. It is not the set an observer actually has to guess from (Finding 2).
5. Try one step from the "wrong" account. Did the app warn you before you signed? (Y/N): **Y.**
   - **Borrow to A:** *"This account locked the collateral. Paying the loan to it links your collateral to your loan on-chain."* The button stays enabled, so the warning does not block.
   - **Repay from A:** *"This account locked the collateral. The repayment reveals the loan, so repaying from here links your collateral to your loan on-chain."* I continued and declined in the wallet. The app showed "user declined" and nothing was submitted. Telemetry counted it as `wallet_declined`.
   - **Withdraw to A (lender):** *"This account added the share…"* plus the small-set warning.
6. In your own words: what can an observer learn about you from this cycle, and what not?
   - **Learns:**
     - A locked 20 ADA, and the commitment of that lock.
     - B received a 10 ADA loan and repaid it. Loan and repay are linked through the nullifier, by design.
     - The collateral returned to A.
     - The timing: lock, borrow, repay and unlock all happened within 4 minutes.
   - **Should not learn:** that A's collateral backed B's loan.
   - **In this run it effectively could.**
     - At my borrow, my collateral was the only one still locked. The other two had been unlocked, so they had already used their loans.
     - At my unlock, my repayment was the only repaid position not yet unlocked.
     - So A ↔ loan ↔ B is attributable by counting alone, independent of timing and of the funding link from Part A.
- Privacy design understandable (1=unclear … 5=very clear): 4. The two lenses are excellent. The "one of N" number is misleading.
- **C. Notes:**
  - The guide mentions timing and a small pool ("With few users in the pool, timing narrows things down"). It does not say that finished positions do not count. With strictly sequential users, the effective set is 1 no matter how many squares the grid shows.
  - Also not in the guide: the hosted backend receives every step's request from the same IP, so it could link them. MILESTONE4.md §5 states this, but testers only read the guide.

---

## Part D — Recovering a position (~5 min)

I locked a second position and then imported its note in a fresh browser context, equivalent to a private window:
- Lock: `1a0906733972b2939398153d400c8a5ddde2d01d1e4bc7d2342c1f6f3378ba28`.
- Fresh browser: borrow to B `dcc4156eacb81ed957eda518a35ffe92ec622df3dad542472bff18ccb9497641`, repay from B `be36feef511fafea281cc5ad4f3a67c01a2a975f71477e5a0bd5d8702c6f1fcf`.
- **Unlock failed** in the fresh browser.
- I recovered the collateral from the original browser: unlock `248dbdbf453f516967677e34d0c9323b787934b5f95caf5a264520d93b647327`.

- Did the imported position show the right step? (Y/N): **Partly.**
  - The new position showed "Borrow" correctly, and borrow and repay worked from the imported note.
  - **Importing the already finished first note showed "Repaid" with an active "Unlock 20 ADA" button**, even though that collateral was unlocked 12 minutes earlier.
- Was it clear that losing the note means losing the collateral? (Y/N): Y. The warnings, the required checkbox and the tooltip are all clear.
- **D. Notes: Finding 1 (high).**
  - The app requires the note download **before** the lock, and never asks for it again. So the backup file always has `"deposit": null`.
  - After import, the unlock step fails with **"Cannot read properties of null (reading 'txHash')"** (`flow.unlock` reads `note.deposit.txHash`).
  - The same missing reference makes `statusOf` treat a finished position as "repaid".
  - Consequence: **the backup the guide promises ("Another browser or device: Import note … shows the next step") cannot unlock.** A user who lost browser storage has borrowed and repaid, but cannot get the 20 ADA back through the app.
  - The funds are not lost on-chain. The collateral UTxO can be found by its commitment, so a code fix recovers them.
  - Also checked:
    - The invalid file is rejected ("This is not a note file.").
    - A lender note in the Borrow tab is rejected with a helpful message.
    - A duplicate import adds no second card.

---

## Part E — Lending: buy and withdraw a share (~15 min)

| Step | Tx hash | Worked first time? (Y/N) | Price / amount shown | Notes |
|---|---|---|---|---|
| Buy share (A) | `a2ad10b43bb68f75c8c7828398ad43a4e40ad06b3c29c523850ed93e2f624f4e` | Y | 10.750001 ADA | Append proof 3.6 s. Pool 42.25 → 53.000002 ADA. |
| Withdraw (relayer → B) | `986ec5383502b13550b277e2a64efb628cdaa03eb9269e0c08212b097e77d9a8` | Y | 10.75 ADA | B received 10.75 ADA. Progress shows **"✓ undefined generated and verified in your browser in 3.4 s"** (proof label missing). |

- **Withdraw transaction on cardanoscan:** does account A appear anywhere? Can you tell which purchase it belongs to? (Y/N + why):
  - A does not appear. Inputs are the reference script, the pool and the relayer; outputs are the pool, B and relayer change.
  - The withdrawal does not name a purchase. With 4 shares in the pool, 3 of them bought hours earlier, my buy (06:25) and withdrawal (06:26) are tied together by timing.
  - The small-set warning covers the set size, not timing.
  - Note: the share purchase spent A's 20 ADA UTxO from the unlock just before. That is the same account anyway, so it reveals nothing new.
- Was it clear what a share is and how its price grows? (1=unclear … 5=very clear): 4.
  - The Lend tab header shows buy price, payout, shares and withdrawable shares.
  - Buy price 10.750001 vs payout 10.75 (round up vs. round down) is not explained. A tester may wonder about the 1 lovelace.
- Was it clear when a share can be withdrawn (free liquidity)? (Y/N): Y ("Withdrawable now: 3 shares").
- **E. Notes:**
  - The lender side computes its anonymity set correctly as shares bought minus shares withdrawn, and warns below 5. The borrower side should do the same (Finding 2).
  - A re-imported lender note correctly shows "Withdrawn". Lender notes need no UTxO reference, so Finding 1 does not affect them.

---

## Part F — Tooltips and documentation (~10 min)

| Term | Clarity | Comment |
|---|---|---|
| Collateral (vs. liquidity) | 5 | Clear separation from liquidity. |
| Share / share price | 4 | Clear; rounding (buy +1 lovelace) not mentioned. |
| Note | 3 | "Whoever has it can unlock the 20 ADA" undersells the risk and slightly misstates it. The unlock always pays A. The real risk is that **whoever has the note can borrow 10 ADA against your collateral to their own address**, and you then have to repay 10.5 ADA to get the collateral back. |
| Commitment | 5 | |
| Anonymity set | 2 | Says "All locked collateral", but the number shown includes collateral that was already unlocked: the Pool tab showed "Locked collateral 0" next to "Anonymity set 3". The effective set is smaller still (Finding 2). |
| Loan nullifier | 5 | Says honestly that loan and repayment are linked. |
| Repayment marker | 4 | Good; does not say that the effective set is "repaid but not yet unlocked". |
| Fixed amounts | 5 | |
| Relayer | 4 | Good; IP visibility could be added (see C). |
| Account A / Account B | 5 | |
| Script collateral (if you saw it) | n/a | Not triggered (both accounts had a pure-ADA UTxO). |
| Proof | 5 | |

- User guide (`docs/m4/user-guide.md`) clarity (1=unclear … 5=very clear): 4. It is well structured, and the troubleshooting table helps. Gaps:
  - proof times are higher than stated on the first proof;
  - the note-import limitation (Finding 1);
  - the effective anonymity set;
  - the backend sees requests by IP.
- Footer "usage counts": did what your browser sent match what the app says it counts? (Y/N): **Y.**
  - I captured all 70 events sent to `/api/events` across three browser contexts.
  - All of them stay within the stated vocabulary: step, event, proof kind, ms, retries, error class, wallet `other`. There were no addresses, hashes, commitments or nullifiers.
  - The footer list matched the requests sent since page load.
  - `/api/analytics` shows the same counters.
  - One wrong classification: the `TypeError` from Finding 1 was counted as `unlock.failed.network`, not as an app error.
- Terms or steps that need an explanation and have none:
  - why "Which collateral: one of N" may overstate the real set;
  - the buy/payout rounding;
  - that the progress list keeps only the current step's tx link.
- **F. Notes:** The tooltips work on hover, focus and tap (checked on the Pool tab).

---

## Part G — What did you expect and could not do?

- Was there anything you wanted to do and could not? (free text):
  1. Unlock from an imported note (Finding 1).
  2. Download an **updated** note after locking, which would include the collateral reference.
  3. See all tx links of a position after it is done (a history per card).
  4. See an honest "how many could this be" number before borrowing or unlocking. Waiting until more positions are open is the only real defence, and the app could tell me when that is.
- Collateral comes back only through borrow → repay → unlock. Is that acceptable, or would you want a direct way? (1=fine as is … 5=need a direct way): 2.
  - The workaround costs 0.5 ADA plus fees, about 2 ADA overall, and is acceptable for a PoC.
  - A direct way (`docs/m4/withdraw-design.md`) would leak more anyway, because it reveals that the collateral never backed a loan.
- Anything else you would change first? Fix Finding 1 before the next test round, because real testers will hit it the moment they use Part D as written.

---

## Part H — Assessment

- Could you take a private loan and repay it **without revealing which collateral backed it**? (Y/N + why):
  - **Cryptographically Y, practically N in this run.**
  - The transactions themselves keep the secret. No tx links A's collateral to the loan, the relayer hides the wallet, and the proofs verify on-chain.
  - But positions that are already finished leave the set. My position was the only open one, so borrow and unlock were attributable by counting, while the UI said "one of 3".
- Could you lend and withdraw **without the withdrawal pointing back to your purchase**? (Y/N + why):
  - Y within the stated limits. The withdrawal names no purchase, and the set count (4) is computed honestly.
  - My immediate withdrawal after buying is linkable by timing, which the app does not warn about.
- Overall ease of use (1=hard … 5=easy): 4.
- Proof times acceptable? (Y/N): Y. I measured 0.9–7.7 s in headless Chrome, with the first proof per page the slowest; the public analytics show ~1 s on other machines.
- Issues / bugs found:
  1. **High: an imported note cannot unlock.** The note is downloaded before the lock and has `deposit: null`. Unlock crashes with "Cannot read properties of null (reading 'txHash')", and a finished position shows as "Repaid" with an active Unlock button.
     - Fix: on import (or in `statusOf`/`unlock`), find the collateral UTxO by commitment from the backend's deposits. Also offer a re-download after lock.
     - Add a test: import a pre-lock note → borrow → repay → unlock.
  2. **High (privacy display): the anonymity set overstates.**
     - Borrow shows "one of {all commitments}". An observer only has to consider collateral that is still locked: unlocked collateral has already borrowed.
     - Unlock shows "one of {all markers}". An observer only has to consider repaid positions not yet unlocked.
     - Both were 1 in this run.
     - Fix: compute them like the lender side (`sharesInPool`), show them in the lenses, warn below a threshold, and fix the "Anonymity set" tooltip.
  3. **Medium:** the TypeError from (1) is counted as a `network` error in the analytics.
  4. **Low:** "✓ undefined generated and verified" on the withdraw proof.
  5. **Low:** "Waiting for the chain…" stays after "Done"; earlier tx links disappear; the Borrow tab is blank while loading; no wallet reconnect after reload.
  6. **Low (docs):** the Note tooltip should name the real risk of a leaked note (someone else borrows against your collateral). The guide should mention the IP visibility and the effective anonymity set. The guide's "1 to 2 seconds" proof time does not hold for the first proof.
  7. **Low:** the lender warning does not mention timing between buy and withdraw.
- Suggestions: see the fixes above. Also add the tx hashes of all steps to the position card when it is done; it makes testing and bookkeeping easier.

### Overall verdict
- [ ] Pass
- [x] Pass with notes (list above)
- [ ] Fail (explain)

The milestone claim (request loans, verify collateral and repay with zk proofs in a simple web UI, with tooltips and documentation) is shown by 10 successful Preprod transactions across two borrower cycles and one lender cycle, all built and proven in the browser. Findings 1 and 2 should be fixed before the human test round: 1 breaks the documented recovery path, and 2 makes the privacy display claim more than the chain provides.

**Signature / handle + date:** pumbiii, 2026-11-20
