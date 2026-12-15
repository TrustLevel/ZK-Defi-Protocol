# Milestone 4 — User Interface for Private DeFi Transactions

**Catalyst proposal:** 1300196 (internal 1012)
**Deliverable:** a simple web-based UI that lets users request loans, verify collateral
and manage repayments using zk-SNARK proofs, tested with users, with documentation and
tooltips.
**Builds on:** the M3 protocol (tag `m3-poa-v6`: lending pool with lender shares, loan
asset per pool, collateral in ADA or native tokens, relayer), extended by the reclaim
path (§7), on Cardano **Preprod**.
**Live preview:** <https://lending.trustlevel.io> (test ADA only). Evidence index:
[`MILESTONE4-EVIDENCE.md`](MILESTONE4-EVIDENCE.md).

---

## 1. Scope

The milestone as defined in the Catalyst portal, and where each part is delivered:

| Portal item | Delivered by |
|---|---|
| UI integration with smart contracts for private loan issuance and repayment | Web app over `lending_pool_v5` and `collateral_v5` on the M4 pool (§3, §4) |
| User flow for generating zk-proofs for loan requests, repayments and collateral verification | In-browser Groth16 proving for every step: collateral, borrow, repay, unlock, reclaim, share purchase and withdrawal (§3.3) |
| User testing and protocol updates based on feedback | Test round with privacy-preserving analytics (§6), protocol update (§7) |
| Comprehensive documentation and tooltips | In-app tooltips and guidance, user guide, self-hosting guide, video walkthrough (§8) |
| **AC:** interact with the protocol privately, without revealing transaction or collateral details | Privacy design of the UI, address separation and timing guidance (§5) |
| **AC:** protocol updates take user feedback into account | §7 |
| **AC:** documentation and tooltips are comprehensible | §8, with the tester's ratings |
| **Evidence:** UI code, user-testing analytics, documentation + tooltips + video on GitHub | `web/`, `server/`, `packages/protocol/`, `docs/m4/` |

The UI adds no new trust: every action is authorized by a zk-SNARK proof verified
on-chain. There is no admin key and no signature on any protocol path.

---

## 2. UI concept

### Two lenses

Every step shows two panels side by side:

- **What you know:** your secret (kept in the browser), your position, your amounts.
- **What the chain sees:** exactly what the transaction puts on-chain: a commitment, a
  nullifier, "one unit of 20 ADA", and what stays hidden (which collateral, which
  repayment, which share).

Privacy is not only a claim in the docs; the user sees it at every step. When a step
would link two things on-chain (for example a repayment paid from the account that
locked the collateral), the chain panel marks that link and a warning names it before
the user signs (§5).

### Three areas

**Pool** (public, no wallet needed)
- Free liquidity, total borrowed, utilization, interest rate, open loans, the fixed units
  (20 ADA collateral, 10 ADA loan).
- **Anonymity set:** the commitment tree as a grid of leaves. No leaf is highlighted,
  because the chain does not know which one is the user's.
- **Activity feed:** collateral locks, borrows, repayments, unlocks, reclaims, share
  purchases and withdrawals as they appear on-chain, each with what it shows and what
  it hides.

**Borrow** (the user's positions)
- Each position is a card with its state, `Collateral locked → Borrowed → Repaid →
  Unlocked`, or `Reclaimed` for collateral that never backed a loan (§7).
- Each step is one button. The card names the account to use for it (§4), shows the
  proof generation (witness, proving, local verification, with timing) and keeps the
  position's history: each step with its transaction and account role.
- **Note:** the secret and the collateral reference are a note the user must download
  before the collateral is locked, and can import again on any device. Losing the note
  means losing the collateral; the UI says so plainly.

**Lend** (the user's pool shares)
- Buy one share at the current share price from account A, withdraw it to account B
  through the relayer. Buy price, payout per share, shares in the pool and how many can
  be withdrawn right now (free liquidity).
- Each share is a lender note with the same backup, import and history as a position.

### State is computed in the browser

The browser downloads the public sets (commitments, repayment markers, lender leaves, and
the open, used and reclaimed loan nullifiers and withdrawn shares) and derives the state
of each note locally. The server never learns which position or share a visitor holds.

---

## 3. Architecture

### 3.1 Shared protocol module

`packages/protocol` holds the protocol logic once, for the backend, the web app and the
command line: Poseidon255 leaves and nullifiers, the Merkle trees, the nullifier sets as
Merkle Patricia Forestry tries, BLS12-381 point compression, circuit inputs, every datum
and redeemer, the script parameter chain, the transaction builders and the chain reader.
The parts the browser uses have no Node built-ins. Its tests check it against the chain:
values and data hashes of the Preprod cycles, the parked verification keys and the
deployed script hashes.

`offchain/cli/m4/run.mjs` is a command line client on this module. It reads the pool and
its trees from the chain and keeps only the user's notes locally, as the web app does.

### 3.2 Web app

Next.js with CIP-30 wallet connection (Mesh), built as static files. Collateral, repay,
reclaim and share purchases are signed by the user's wallet in the browser; borrow,
unlock and share withdrawals need no user signature (§5).

### 3.3 In-browser proving

Every proof is generated with snarkjs in the browser: append (collateral, repay, share
purchase), borrow, repay, settlement (unlock), lender withdraw and reclaim. Circuit
`.wasm` and `.zkey` files are loaded on demand and cached. Proving runs in a Web Worker
so the page stays responsive, and each proof is verified locally before the transaction
is built.

Measured with the app's browser check (`/check`) in Chrome on a laptop (8 cores),
witness + proving + local verification, files cached:

| Proof | Time |
|---|---|
| Append (collateral, repay, share purchase) | 1.5 s |
| Borrow | 0.7 s |
| Repay | 1.0 s |
| Settlement (unlock) | 0.8 s |
| Lender withdraw | 0.7 s |
| Reclaim | 0.2 s |

### 3.4 Server

A small Node backend (Fastify), separate from the web app so the relayer key never lives
in the frontend process. It holds no user secret and rebuilds everything from the chain.
Four jobs:

1. **Read:** follow the pool NFT's transaction history, decode every pool redeemer from
   its CBOR (the leaves are 255-bit integers and must not pass through a JSON number),
   and serve the leaves of the three trees, the nullifier sets and the live pool UTxO.
   A snapshot is served only when the leaves rebuild the roots in the pool datum.
2. **Loans-set proofs:** the Merkle Patricia Forestry proof a repay or a reclaim needs
   (the library is Node-only). The nullifier it is asked for is public in the
   transaction moments later.
3. **Evaluate and submit:** script evaluation and submission go through the server, so no
   Blockfrost key is shipped to the browser.
4. **Relay:** check the proof off-chain, then build, sign and submit borrow, unlock and
   share withdrawals, paying fees and script collateral (§5). It refuses what the pool
   would refuse (a used nullifier, a stale root, no free liquidity) before building, and
   is rate-limited per payout key and per day.

---

## 4. User flow

The user works with separate accounts of their wallet (most CIP-30 wallets hold several):
**account A** owns the collateral or buys the share, **account B** receives the loan or
the share's payout. The UI names the account to use at each step.

| Step | Proofs (in browser) | Paid from | On-chain effect |
|---|---|---|---|
| Lock collateral | append (commitment → `group_root`) | account A | 20 ADA locked under a commitment; `unlock_to` = account A |
| Borrow | borrow (membership, recipient-bound) | relayer | 10 ADA to account B |
| Repay | repay + append (R → `repaid_root`) | account B | 10 ADA principal + 5 % interest to the pool |
| Unlock | settlement (R ∈ `repaid_root`) | relayer | 20 ADA to the collateral's `unlock_to` |
| Reclaim (instead of a loan) | reclaim (commitment ↔ N) | account A | 20 ADA to `unlock_to`; N recorded as reclaimed |
| Buy a share | append (lender leaf → `lender_root`) | account A | the current share price into the pool |
| Withdraw a share | lender withdraw (membership, recipient-bound) | relayer | the current share price to account B |

---

## 5. Privacy in the UI

**Fixed amounts.** M1 sketches a flow in which the user selects a loan amount (p. 12) and
asks that the exact values of collateral, loans and repayments remain private (p. 15). On
Cardano every output shows its value, so a freely chosen amount would identify its position
on-chain, whatever the proof hides. The protocol therefore uses one denomination per pool
(MILESTONE3 §7, point 1), and the UI follows it: requesting a loan means borrowing one unit
of 10 ADA against one unit of 20 ADA collateral, and a larger loan is several positions.
Collateral is verified by the proof that one of the locked units backs the loan; each unit
covers one loan, so no amount is part of the proof.

On a transparent ledger the proofs hide which collateral backs which loan, which
repayment frees which collateral and which share pays out to whom. What can still link a
user's steps is the accounts and the timing (MILESTONE3 §5, Privacy boundary). The UI
covers both:

- **Relayer for borrow, unlock and withdraw.** None of these steps needs funds from the
  user. The borrow and withdraw proofs are bound to the recipient key and the unlock pays
  to the `unlock_to` address fixed with the collateral, so the relayer submits them
  without being able to redirect funds. The user's wallet does not appear in them.
- **Address separation.** The Borrow and Lend tabs open with a short guide: account A
  locks and gets back the collateral (or buys the share), account B receives and repays
  the loan (or receives the payout), each account is funded on its own, never from the
  other, and each position or share gets fresh accounts. At each step the app warns when
  the account in use would link things on-chain: a repayment from account A, a loan or a
  share payout to the account that locked or bought it, a reclaim paid by another
  account, and an account that already has a role in another of the user's positions or
  shares. The checks use the notes in this browser and their history only.
- **Timing.** Before a borrow, an unlock or a withdrawal, the app counts how many steps of
  the same kind happened on-chain since the user's own (collateral locks, repayments,
  share purchases). With few in between, it says that the step can be paired by its time
  and that waiting hides it better. It does not delay the step.
- **Collateral returns to account A.** An unlock or a reclaim spends its own collateral,
  so it is linked to that collateral by design; paying it back to the account that
  locked it reveals nothing more. What the unlock hides is which repayment, and so which
  loan, it belongs to.
- **Client-side state.** Secrets, notes, their history and every status stay in the
  browser (§2).
- **No identifying analytics.** See §6.

What stays visible, stated in the UI and the docs:

- Collateral is locked from account A and the loan repaid from account B; a repayment is
  linked to its borrow by design (both carry the loan nullifier).
- A reclaim shows that this collateral never backed a loan.
- Funding between the user's own accounts links them; the guide and the tester form ask
  users to fund each account separately (for example from the faucet).
- The time of each transaction and the size of the anonymity sets (MILESTONE3 §5).
- The relayer sees the transactions it pays for, which are public anyway; it learns no
  secret.
- The backend of the hosted preview receives the requests of every step and could, in
  principle, connect them by IP address. It does not log IP addresses; a user who does
  not want to rely on that runs the stack themselves (§9) or connects through Tor.

---

## 6. User testing and analytics

**Robustness for a shared pool.** Every protocol step spends the single pool UTxO, and
the proofs depend on the current roots. When another user's transaction lands first, the
UI proves again against the new state and submits again. Between steps it waits for the
backend's index to catch up. When the wallet has no pure-ADA UTxO for script collateral,
the UI creates one.

**Analytics without identifying data.** The backend keeps counters per day and nothing
else: which step started, was signed, submitted, confirmed or failed (with an error class,
never the message), proof times in 100 ms buckets, retries and the wallet's name. No
event is stored on its own, one request carries one step so nothing links two steps of a
position, and anything outside this vocabulary (addresses, transaction hashes,
commitments, nullifiers, free text) is refused. The counters are public at
`/api/analytics`. Testers can switch counting off in the page footer, which also lists
every request their browser sent. After the test round, the counters are published in
`docs/m4/analytics/` as data and a report.

**Feedback.** Independent testers follow the feedback form
(`docs/Tester-Feedback/MILESTONE4-TESTER-FEEDBACK-TEMPLATE.md`): wallet setup, one full
loan cycle, a privacy check on the explorer including the address-separation and timing
guidance, recovering a position from its note, reclaiming collateral without a loan,
buying and withdrawing a share, rating every tooltip and the user guide, and what they
expected to be able to do and could not. The reports are published in
`docs/Tester-Feedback/`.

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
- **Where it comes from.** Our own review: "no withdrawal without a loan" is a limit M3
  documents (MILESTONE3 §5), and the way through a loan depends on free liquidity in the
  pool. The tester, asked about it in the report of 2026-11-20, rated the need for a direct
  way 2 of 5 and pointed out that it shows that the collateral never backed a loan; the app
  says so before the reclaim. The report of 2026-12-02 tests the path, including from an
  imported note.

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
- **From the feedback.** The tester report of 2026-11-20 asked for all transaction links of a
  position after it is done ("a history per card") and for a note download that includes the
  collateral reference. Our own test run of 2026-12-01 added the view per connected account.

### Guidance and warnings on address separation and timing

- **How it works.** The Borrow and Lend tabs open with a guide on keeping accounts apart.
  Each step warns when its account would link things on-chain, including an account that
  already has a role in another of the user's positions or shares, and borrow, unlock and
  withdrawal show a hint when only few steps of the same kind happened since the user's
  own (§5).
- **What for.** The protocol hides the links between a user's steps; the user's accounts
  and timing can still reveal them. The guidance turns the documented privacy boundary
  into what the user does at each step.
- **Where.** `web/components/SeparationGuide.jsx`; `web/lib/position.js`
  (`crossPositionWarnings`, `timingHints`; tests `web/test/separation.test.mjs`); the
  position and share cards; glossary entry *Address separation*.
- **From the feedback.** The M3 review asks that "In M4, the UI should warn users and
  provide guidance on address separation"; the tester report of 2026-12-02 calls the
  timing warnings "a good, concrete mitigation of the anonymity/timing gap", and the feedback
  form asks testers whether the guidance was clear and whether they followed it (Part C).

### Recovering a position from any note file, and what the counters and lenses show

- **How it works.** A note downloaded before its collateral was locked carries no reference
  to that collateral. The backend maps each commitment to its still-locked collateral,
  taken only from the transaction that put the commitment into the pool (an output that
  merely copies a deposit datum is never offered), and the app uses it for the note's
  status, unlock and reclaim; importing such a note fills the reference in, and each card
  offers the note again for download with its history. A crash in the app is counted as
  error class `app`, not as a network error. The lenses count only what an observer cannot
  rule out: the collateral still locked, and the repayments whose collateral is not
  unlocked yet. The account filter keeps positions and shares that still wait for their
  account B.
- **What for.** The note file is the user's only key; any copy of it, imported anywhere,
  has to lead to the collateral. The counters and the "one of N" figures must say what
  they claim.
- **Where.** `server/src/chain-service.mjs` (`collateral` in the snapshot; test
  `server/test/reclaim-index.test.mjs`), `web/lib/position.js` (`depositRefOf`,
  `anonymitySets`), `web/lib/flow.js`, `web/lib/notes.js` (`visibleFor`),
  `web/lib/analytics.js`; tests `web/test/position.test.mjs`, `separation.test.mjs`,
  `history.test.mjs`, `analytics.test.mjs`.
- **From the feedback.** The tester reports of 2026-11-20 and 2026-12-02 found that an
  imported note could not unlock or reclaim, that this failure was counted as a network
  error, and that the "one of N" figures counted every collateral and repayment ever; the
  second also found that the account filter hid a position after switching to account B.
  The tester re-tested the recovery after the fix.
- **Checked, not reproduced.** The report of 2026-12-02 lists the progress line "Sending the proof to
  the relayer (it pays the fee)" during a reclaim. A reclaim is signed and paid by account A
  and never goes through the relayer: the app emits that line only for borrow, unlock and
  share withdrawals (`web/lib/flow.js`), and the tester's own network log of both reclaims
  shows `/api/loans-proof`, `/api/evaluate` and `/api/submit`, with no call to `/api/relay`.

## 8. Documentation, tooltips, video

- **Tooltips** at every term and decision point: collateral and liquidity, note, secret,
  commitment, anonymity set, loan nullifier, repayment marker, fixed amounts, relayer,
  accounts A and B, address separation, script collateral, proof, interest, share and
  share price, free liquidity, withdraw and reclaim (`web/lib/glossary.js`).
- **In-app guidance:** the address-separation guide, the two lenses, warnings before a
  linking step and timing hints (§5).
- **User guide** (`docs/m4/user-guide.md`) for the hosted Preprod preview: wallet setup
  with separate accounts, test ADA, the full cycle, reclaiming, lending, recovering a
  position from its note, and what to do when something goes wrong.
- **Self-hosting guide** (`docs/m4/self-hosting.md`): run the same stack locally (§9).
- **[Video walkthrough](https://vimeo.com/1255166519)** of the full loan and repayment cycle with in-browser zk-SNARK
  proofs, showing both lenses.

---

## 9. Deployment

- **Contracts:** the M3 validators with the reclaim path, on their own Preprod pool
  (`packages/protocol/deployments/preprod-m4-ada.json`): a pool that lends ADA and accepts
  20 ADA collateral. It reuses the five verification keys parked for M3 and adds the
  reclaim key; the M3 pools are left untouched.
- **Hosted preview:** web app and backend behind Caddy via Docker Compose on a VPS, for
  the test and review period. The relayer wallet holds only a small amount of test ADA.
- **Self-hosting:** the same Docker Compose setup with `.env.example` (Blockfrost key,
  relayer wallet) and a short guide, so every claim can be checked without the hosted
  preview.

---

## 10. Out of scope

Mainnet, liquidations and variable interest. The preview runs one ADA pool; pools that
lend a native token or accept token collateral are part of the protocol (M3) and of the
command line client, not of the UI.
