# Milestone 4 — User Interface for Private DeFi Transactions

**Catalyst proposal:** 1300196 (internal 1012)
**Deliverable:** a simple web-based UI that lets users request loans, verify collateral
and manage repayments using zk-SNARK proofs, tested with users, with documentation and
tooltips.
**Status:** Plan. Builds on the M3 protocol (`contracts/validators/v5/`, tag `m3-poa-v6`)
on Cardano **Preprod** (§9).

---

## 1. Scope

The milestone as defined in the Catalyst portal, and where each part is delivered:

| Portal item | Delivered by |
|---|---|
| UI integration with smart contracts for private loan issuance and repayment | Web app over `lending_pool_v5` / `collateral_v5` (§3, §4) |
| User flow for generating zk-proofs for loan requests, repayments and collateral verification | In-browser Groth16 proving for deposit, borrow, repay and unlock (§3.3) |
| User testing and protocol updates based on feedback | Test round with privacy-preserving analytics (§6), protocol update (§7) |
| Comprehensive documentation and tooltips | In-app tooltips, user guide, video walkthrough (§8) |
| **AC:** interact with the protocol privately, without revealing transaction or collateral details | Privacy design of the UI (§5) |
| **AC:** protocol updates take user feedback into account | §7 |
| **AC:** documentation and tooltips are comprehensible | §8 |
| **Evidence:** UI code, user-testing analytics, documentation + tooltips + video on GitHub | `ui/`, `docs/m4/` |

The UI adds no new trust: every action is still authorized by a zk-SNARK proof verified
on-chain. There is no admin key and no signature on any protocol path.

---

## 2. UI concept

### Two lenses

Every action shows two panels side by side:

- **What you know:** your secret (kept in the browser), your position, your amounts.
- **What the chain sees:** exactly what the transaction puts on-chain: a commitment, a
  nullifier, "one unit of 20 ADA", and no link to your deposit.

Privacy is not a claim in the docs; the user sees it at every step. When an action
would link two steps on-chain (for example a repayment paid from the wallet that made
the deposit), the chain panel shows that link before the user signs.

### Three areas

**Pool** (public, no wallet needed)
- Liquidity, total borrowed, utilization, interest rate, denominations
  (20 ADA collateral → 10 ADA loan).
- **Anonymity set:** the commitment tree as a grid of leaves. The user's own leaf is not
  highlighted, because the chain does not know which one it is.
- **Activity feed:** deposits, borrows, repayments and unlocks as they appear on-chain,
  showing that they cannot be linked to each other.

**Borrow** (the user's positions)
- Each position is a card with a state machine:
  `Deposited → Borrowed → Repaid → Unlocked`.
- Each transition is one button. The card names the account to connect for the step
  (§4). Proof generation is visible: witness → proving → local verification, with timing
  and the note that the secret never left the browser.
- **Note:** the secret, commitment, leaf index and deposit reference are a note the user
  must back up (download) before the deposit is submitted, and can import again on any
  device. Losing the note means losing the collateral; the UI says so plainly.

**Lend**
- Add liquidity, pool statistics, the lender's contribution.
- Withdrawing liquidity is not part of the current protocol; the UI states this openly
  (see §7).

### Position status is computed in the browser

The browser downloads the full public sets (commitments, open and used loan nullifiers,
repayment nullifiers) and derives the state of each note locally. The server never
learns which position a visitor owns.

---

## 3. Architecture

### 3.1 Shared protocol module

`packages/protocol` holds the protocol logic once, for the backend, the web app and
the command line: Poseidon255 leaves and nullifiers, the Merkle trees, BLS12-381 point
compression, circuit inputs, every datum and redeemer, the script parameter chain,
the transaction builders and the chain reader. It has no Node built-ins in the parts
the browser uses. Its tests check it against the chain: values and data hashes of a
Preprod cycle on the M4 pool, the parked verification key, and the deployed script
hashes.

`offchain/cli/m4/run.mjs` is a command line client on this module. It reads the pool
and both trees from the chain and keeps only the user's note locally, as the web app
does.

### 3.2 Web app

Next.js with `@meshsdk/react` and CIP-30 wallet connection, the same stack as the
ZK-Voting-App frontend. Deposit and repay are signed by the user's wallet in the
browser; borrow and unlock need no user signature (§5).

### 3.3 In-browser proving

All five proofs are generated with snarkjs in the browser (borrow, repay, settlement and
the append proof used by deposit and repay). Circuit `.wasm` and `.zkey` files
(1–8 MB each) are loaded on demand and cached. Proving runs in a Web Worker so the page
stays responsive, and each proof is verified locally before the transaction is built.

Measured with the app's browser check (`/check`) in Chrome on a laptop (8 cores),
witness + proving + local verification, files cached:

| Proof | Time |
|---|---|
| Append (deposit, repay) | 1.4 s |
| Borrow | 0.7 s |
| Repay | 1.0 s |
| Settlement (unlock) | 0.8 s |

The page stays responsive while proving.

### 3.4 Server

A small Node backend (Fastify), separate from the web app so the relayer key never
lives in the frontend process. It is stateless, holds no user secret and can rebuild
everything from the chain at any time. Three jobs:

1. **Read:** follow the pool NFT's transaction history, decode the `DepositCollateral` and
   `RepayAnonymous` redeemers and serve the leaf lists of `group_root` and `repaid_root`,
   plus the current pool UTxO. Every client rebuilds the roots itself and checks them
   against the on-chain datum. The redeemers are decoded from their CBOR: the leaves are
   255-bit integers and must not pass through a JSON number.
2. **Evaluate and submit:** script evaluation and submission go through the server, so no
   Blockfrost key is shipped to the browser.
3. **Relay:** build, sign and submit borrow and unlock, paying fees and script
   collateral (§5). Rate-limited.

---

## 4. User flow

The user works with two accounts of their wallet (most CIP-30 wallets hold several):
**account A** owns the collateral, **account B** owns the loan. The UI names the account
to connect at each step.

| Step | Proofs (in browser) | Paid from | On-chain effect |
|---|---|---|---|
| Deposit | append (commitment → `group_root`) | account A | 20 ADA locked under a commitment; `unlock_to` = account A |
| Borrow | borrow (membership, recipient-bound) | relayer | 10 ADA to account B |
| Repay | repay + append (R → `repaid_root`) | account B | 10 ADA principal + 5 % interest to the pool |
| Unlock | settlement (R ∈ `repaid_root`) | relayer | 20 ADA to the deposit's `unlock_to` |

---

## 5. Privacy in the UI

M3 named the remaining linkage on a transparent ledger: the wallet that pays fees and the
payout addresses (MILESTONE3 §5, Privacy boundary, item 3). The UI closes it where the
protocol allows:

- **Relayer for borrow and unlock.** Neither step needs funds from the user beyond fees.
  The borrow proof is bound to the recipient key and the unlock pays to the `unlock_to`
  address fixed at deposit, so a relayer can submit both without being able to redirect
  funds. The user's wallet does not appear in these transactions.
- **Two accounts.** The loan output carries the loan nullifier, and the repayment reveals
  it, so borrow and repay are linked by design. Repaying from account B, the account that
  received the loan, keeps that link away from account A and its deposit. Repaying from
  the deposit wallet would connect deposit and borrow through the wallet; the UI shows
  that link in the chain panel before the user signs.
- **Collateral returns to account A.** The unlock spends its own deposit, so it is
  linked to that deposit by design; paying the collateral back to the account that
  deposited it reveals nothing more. What the unlock hides is which repayment, and so
  which loan, it belongs to.
- **Client-side state.** Secrets, notes and position status stay in the browser (§2).
- **No identifying analytics.** See §6.

What stays visible, stated in the UI and the docs:

- Deposit is paid from account A and repay from account B. Repay is linked to its borrow
  by design (both carry the loan nullifier).
- Funding: if account B is funded from account A, that transfer links them. The guide
  asks testers to fund each account separately (for example from the faucet).
- Timing and the size of the anonymity set (MILESTONE3 §5, items 1 and 2).
- The relayer sees the borrow and unlock transactions it pays for, which are public
  anyway; it learns no secret.
- The backend of the hosted preview receives the requests of every step and could, in
  principle, connect them by IP address. It does not log IP addresses, but a user who
  does not want to rely on that runs the stack themselves (§9) or connects through Tor.

---

## 6. User testing and analytics

**Robustness for a shared pool.** All deposits, borrows and repayments spend the single
pool UTxO, and append proofs depend on the current root and index. When another user's
transaction lands first, the UI rebuilds the proof against the new state and submits
again. Between steps it waits for the indexer to catch up. When the wallet has no
pure-ADA UTxO for script collateral, the UI creates one.

**Analytics without identifying data.** The backend keeps counters per day and nothing
else: which step started, was signed, submitted, confirmed or failed (with an error class,
never the message), proof times in 100 ms buckets, retries and the wallet's name. No
event is stored on its own, one request carries one step so nothing links two steps of a
position, and anything outside this vocabulary (addresses, transaction hashes,
commitments, nullifiers, free text) is refused. The counters are public at
`/api/analytics`. Testers can switch counting off in the page footer, which also lists
every request their browser sent. Results are published in `docs/m4/` as data and a
report.

**Feedback.** Testers follow a short task script (deposit, borrow, repay, unlock, add
liquidity) and answer a structured questionnaire, including what they expected to be
able to do and could not.

---

## 7. Protocol update after testing

The protocol update collects every finding from the test round and from our own review,
with equal weight. Each block states how the protocol behaves, what for, and where it is
shown. Every change goes through adversarial validator tests in the M3 style before it
ships.

### Reclaiming collateral that never backed a loan

- **How it works.** A reclaim spends the pool and exactly one collateral UTxO in one
  transaction. A small zero-knowledge proof (`reclaim_proof` circuit, public signals
  `[commitment, loan_nullifier, external_nullifier]`) shows that the secret behind the
  spent collateral's commitment also yields its loan nullifier N. The pool verifies the
  proof against that commitment and inserts N into its `loans` set as *reclaimed*. The
  insert succeeds only while N is absent, so it shows on-chain that no loan was ever taken
  against this collateral, and it blocks every later borrow and repay with the same secret
  (its leaf stays in the commitment tree). The collateral validator releases the deposit
  only while the pool is spent under this redeemer, and pays all of it to the deposit's
  `unlock_to`, tagged with the spent UTxO as in an unlock.
- **What for.** A depositor who does not need the loan gets the collateral back directly:
  no free liquidity in the pool is needed, no interest is paid, and there is one
  transaction instead of three. The chain learns that this collateral never backed a loan.
  N was never public before and can never appear later, so it matches no loan, and nothing
  is revealed about any other collateral. Account A signs, because the collateral is
  linked to A anyway; the app warns when another account would pay the fee.
- **Binding.** The proof is checked against the commitment of the one collateral input,
  so a loan nullifier seen in someone's pending borrow cannot be retired by a third party
  to lock that collateral; a reclaim with a second collateral input is refused.
- **Where.** Circuit `circuits/reclaim_proof.circom` with tests
  `circuits/tests/reclaim.test.mjs`; validators `contracts/validators/v5/lending_pool_v5.ak`
  (`ReclaimCollateral`) and `collateral_v5.ak` (`ReclaimDeposit`); adversarial tests
  `contracts/validators/tests/reclaim_test.ak` (reclaim after borrow or repay, borrow after
  reclaim, another deposit's proof, a foreign nullifier, no or two collateral inputs, pool
  funds taken, datum tampering, payout to another address, short or mis-tagged payout,
  pool spent under another redeemer, key at another reference) and real on-chain proofs in
  `contracts/lib/reclaim_onchain_test.ak`; protocol module `packages/protocol` (redeemers,
  loans set, `buildReclaim`; `test/reclaim.test.mjs`), command line client
  `offchain/cli/m4/run.mjs reclaim`, web app (position card, *Reclaim*).
- **Preprod.** Pool `packages/protocol/deployments/preprod-m4-ada.json` (initialised
  `cf1b4d53…`; the five M3 keys, reclaim key parked in `b57bbd37…`). Cycle with one
  address per role: share `5fa9bba8…`, collateral `06c2d2e8…` and `06cd2f0f…`, **reclaim
  of the first `5e284a7c…`** (20 ADA back to its return address, fee 0.64 ADA); a borrow
  with the reclaimed note and a reclaim after a borrow were refused; borrow `34559203…`,
  repay `116f6288…`, unlock `c8063422…`, share payout `3f150086…`. Golden tests on this
  cycle: `packages/protocol/test/cycles.test.mjs`.
- **From the feedback.** The tester report on the M3 stand named "no withdrawal without a
  loan" among the protocol's limits; the M4 feedback form asks testers to reclaim
  collateral themselves (Part E) and to rate the path (Part H).

### History per position and the connected account's role

- **How it works.** Each note keeps its own history: the steps done for it in this browser,
  each with its transaction, time and the account role (A or B) that signed or received it.
  With a wallet connected, a card names that account's role in the position or share, and a
  filter shows only what the connected account took part in.
- **What for.** Switching between account A and account B in the wallet, a user sees at once
  which positions belong to which account and what happened when. Everything stays in the
  note: it travels with the note file and is never sent to the backend, so no server or
  chain learns which account holds which position.
- **Where.** `web/lib/notes.js` (`recordStep`, `roleOf`, `stepTxOf`; tests
  `web/test/history.test.mjs`), `web/components/NoteHistory.jsx`, the position and share
  cards and the Borrow and Lend tabs.
- **From the feedback.** The test round on the preview (2026-12-01) asked for the history
  to be visible per wallet when switching between accounts.

## 8. Documentation, tooltips, video

- **Tooltips** at every term and decision point: commitment, nullifier, note, anonymity
  set, why amounts are fixed, why the note must be backed up, what the relayer can and
  cannot do.
- **User guide** in `docs/m4/` for the hosted Preprod preview: wallet setup with two
  accounts, test ADA, the full cycle, recovering a position from a note.
- **Self-hosting guide**: run the same stack locally (§9).
- **Video walkthrough** of the full loan and repayment cycle with in-browser zk-SNARK
  proofs, showing both lenses.

---

## 9. Deployment

- **Contracts:** a separate Preprod deployment of the same `v5` contracts (new pool NFT,
  same parked verification keys). The M3 pool is left untouched.
- **Hosted preview:** web app and backend behind Caddy via Docker Compose on a VPS, for
  the test and review period. The relayer wallet holds only a small amount of test ADA.
- **Self-hosting:** the same Docker Compose setup with `.env.example` (Blockfrost key,
  relayer wallet) and a short guide, so every claim can be checked without the hosted
  preview.

---

## 10. Out of scope

Mainnet, multiple pools or denominations, liquidations and variable interest. One pool,
fixed denominations, Preprod.

---

## 11. Build order

1. M4 deployment of the contracts.
2. Two-account cycle with a relayer, run from the CLI: account A deposits, the relayer
   submits the borrow to account B, account B repays, the relayer submits the unlock.
3. Shared protocol module (`packages/protocol`) and the M4 command line client on it,
   run through a full cycle.
4. Backend: indexer, evaluate and submit, relayer.
5. Web app skeleton with in-browser proving in a Web Worker.
6. Borrower flow: notes, account switching, client-side state, retry on pool contention.
7. Two-lens panels with the linkage indicator.
8. Pool and Lend areas.
9. Analytics and tooltips.
10. Docker Compose, self-hosting guide, hosted preview.
11. Test round, protocol update from the feedback (§7), documentation and video.
