# Milestone 4 — Evidence Index

Maps each Catalyst M4 output, acceptance criterion and evidence item to concrete repo
paths, the live app and on-chain transactions. All links are Cardano **Preprod**.
The design is described in [`MILESTONE4.md`](MILESTONE4.md).

**Live app:** <https://lending.trustlevel.io> (proof of concept, test ADA only)

Video walkthrough: <https://vimeo.com/1255166519>

---

## Outputs

### ✅ UI integration with the smart contracts for private loan issuance and repayment

| Part | Path |
|---|---|
| Web app (Next.js, static export, CIP-30 wallets) | `web/` |
| Position and share cards: next step, account to use, warnings, progress, history | `web/components/PositionCard.jsx`, `web/components/ShareCard.jsx` |
| Every step as run from the browser (prove, build, sign or relay, wait for the chain) | `web/lib/flow.js` |
| Shared protocol module: Poseidon255, Merkle trees, nullifier sets (MPF), point compression, datums and redeemers, script parameters, transaction builders, chain reader | `packages/protocol/src/` |
| Backend: chain index, loans-set proofs, evaluate and submit, relayer for borrow, unlock and withdraw | `server/src/` |
| Contracts: the M3 validators with the reclaim path | `contracts/validators/v5/` |

**M4 pool on Preprod** (`packages/protocol/deployments/preprod-m4-ada.json`), lends ADA,
accepts 20 ADA collateral:

- Pool NFT policy: `5b666b3740eb84d1770972d0f8154b081a54dac535015e6646de6538`
- `lending_pool_v5`: `9624718487b32c7b8238aa7044fcbe6e61a6e453dffdfc80b2622ef7`
- `collateral_v5`: `7dc238c3eeea5d0cd01b662ad0b6b12cf36db8902d849a0a7a1248c7`
- Pool init: [`cf1b4d53c5d8…408d0510`](https://preprod.cardanoscan.io/transaction/cf1b4d53c5d865197a15f85b2972cf8e7daa1c618c1685890b0b3ac0408d0510)
- Verification keys: the five M3 keys [`c4e8e1b7acf5…afd90b7d`](https://preprod.cardanoscan.io/transaction/c4e8e1b7acf51d67bb2ebeb0561ee8b86a71778a4b1e9842ef51a1a9afd90b7d), reclaim key [`b57bbd373c4b…6be2e3e1`](https://preprod.cardanoscan.io/transaction/b57bbd373c4b3b0671fbf3b7edf4d79dadefe12b80143dc4ed49a50d6be2e3e1)
- Reference scripts: [`537f4394579d…1e9b3b3a`](https://preprod.cardanoscan.io/transaction/537f4394579d78ba4569a2dba6f3d21348c6e9e8a9f528fe899a7fc21e9b3b3a)

### ✅ User flow for generating zk-proofs for loan requests, repayments and collateral verification

| Proof | Used for | Generated in |
|---|---|---|
| Append | Collateral into the commitment set, repayment marker into the repaid set, share into the lender set | browser, Web Worker |
| Borrow (membership, recipient-bound) | Loan request | browser, Web Worker |
| Repay | Repayment | browser, Web Worker |
| Settlement | Collateral unlock | browser, Web Worker |
| Lender withdraw (membership, recipient-bound) | Share withdrawal | browser, Web Worker |
| Reclaim | Collateral that never backed a loan | browser, Web Worker |

| Part | Path |
|---|---|
| Proving worker (witness → proof → local verification → point compression) | `web/workers/prover.worker.js`, `web/lib/prover.js` |
| Browser check: all six proofs with timings | <https://lending.trustlevel.io/check>, `web/app/check/page.jsx` |
| Notes (secret, backup, import, history) and state computed in the browser | `web/lib/notes.js`, `web/lib/position.js` |

Measured in Chrome on a laptop (8 cores), files cached: append 1.5 s, borrow 0.7 s,
repay 1.0 s, settlement 0.8 s, lender withdraw 0.7 s, reclaim 0.2 s.

**Cycle through the backend API**, as the web app runs it (proofs, transactions built
without a chain key, evaluated and submitted by the backend, borrow, unlock and withdraw
through the relayer; `server/scripts/e2e-client.mjs`):

| Step | Tx hash | Paid by |
|---|---|---|
| Lock collateral | [`620a2cf1e44b…191ea433`](https://preprod.cardanoscan.io/transaction/620a2cf1e44beb148357e03e25d686d61230c344a88ba8bdc59bc251191ea433) | account A |
| Borrow (to account B) | [`a9bd8fa9f086…802d4dc7`](https://preprod.cardanoscan.io/transaction/a9bd8fa9f0867094cf34bd578f2598969cf832803094a4ec9da5787c802d4dc7) | relayer |
| Repay | [`6567aecbfb48…135c0368`](https://preprod.cardanoscan.io/transaction/6567aecbfb48a65b14ec744e935ebf36a4c3e5dd0d70ee104f5bd3af135c0368) | account B |
| Unlock (to account A's return address) | [`f20d48513055…173c91ae`](https://preprod.cardanoscan.io/transaction/f20d48513055afd07f07eeb9a4fe568346db5a7c02cc0ba54e77f390173c91ae) | relayer |
| Lock a second collateral | [`942112d4501f…af7104b7`](https://preprod.cardanoscan.io/transaction/942112d4501f475e41be9a86f64f02b88d722123d86f88ce18146990af7104b7) | account A |
| **Reclaim it** | [`8e55077cfab3…7629c968`](https://preprod.cardanoscan.io/transaction/8e55077cfab3e6874d1420781ecfd73a5d61508f4a462821e28646397629c968) | account A |
| Buy a share | [`e83f8d0ee419…c71bbcf3`](https://preprod.cardanoscan.io/transaction/e83f8d0ee419f9041defcc60615dd32305af675c664eee0e0109cf46c71bbcf3) | account A |
| Withdraw it (to account B) | [`37e4751517f9…22064dc7`](https://preprod.cardanoscan.io/transaction/37e4751517f9116418644c675d27241d2f15fee34f3f468b2778d16922064dc7) | relayer |

**Cycle with one address per role** from the command line client on the same module
(`offchain/cli/m4/run.mjs`); a borrow with the reclaimed note and a reclaim after a
borrow were refused:

| Step | Tx hash | Signed by |
|---|---|---|
| Buy a share (L1) | [`5fa9bba8c52b…4f7f103b`](https://preprod.cardanoscan.io/transaction/5fa9bba8c52bc3b5c0c1fb32e17a5f91cb306f0ca142686d67d085fe4f7f103b) | L1 |
| Lock collateral (D1, returns to U1) | [`06c2d2e867ac…d1e4045d`](https://preprod.cardanoscan.io/transaction/06c2d2e867ac6d9a62e205e52de2d34aac2175aa1378cd4fac9a793fd1e4045d) | D1 |
| Lock collateral (D2, returns to U2) | [`06cd2f0f346c…14866825`](https://preprod.cardanoscan.io/transaction/06cd2f0f346c2597241a0b418c01ecd68a6d4888e0009c4187ba7e8e14866825) | D2 |
| **Reclaim D1's collateral** (20 ADA to U1) | [`5e284a7ce5c4…0f0302fa`](https://preprod.cardanoscan.io/transaction/5e284a7ce5c4090d06d59b1f4755d5ffa4cfe6af99d83a54622b07a20f0302fa) | D1 |
| Borrow against D2 (10 ADA to B2) | [`34559203ca85…8947b2ce`](https://preprod.cardanoscan.io/transaction/34559203ca85f325adf02776aa06b5d21e820307cc391b48caaf0b7f8947b2ce) | relayer |
| Repay (10.5 ADA) | [`116f6288e6e7…d14cf529`](https://preprod.cardanoscan.io/transaction/116f6288e6e7a087d2c5fcd05296a1b96509452df0f03af1f30ccfa9d14cf529) | B2 |
| Unlock D2's collateral (to U2) | [`c80634225569…a21d65b4`](https://preprod.cardanoscan.io/transaction/c8063422556921a5ded653bb956f244744ca1fb07d5814a0c8c61ebda21d65b4) | relayer |
| Withdraw L1's share (10.5 ADA to P1) | [`3f150086d2f7…fa936177`](https://preprod.cardanoscan.io/transaction/3f150086d2f77f4f8ec9868508ebcfde99a82383fbe1e52c8f1f191bfa936177) | relayer |

Cycles signed with a browser wallet in the web app: in the tester report below (two loan cycles, reclaims, a share bought and withdrawn, each transaction listed).

### ✅ User testing and protocol update based on the feedback

| Part | Path |
|---|---|
| Tester guide and feedback form | [`docs/m4/user-guide.md`](m4/user-guide.md), [`Tester-Feedback/MILESTONE4-TESTER-FEEDBACK-TEMPLATE.md`](Tester-Feedback/MILESTONE4-TESTER-FEEDBACK-TEMPLATE.md) |
| Tester reports | [pumbiii, 2026-11-20](Tester-Feedback/MILESTONE4-TESTER-FEEDBACK-pumbiii-2026-11-20.md): the complete feedback form on the preview of that date (its own pool): a loan cycle, the privacy check on the explorer, recovery from a note, lending, a rating of every tooltip and the user guide. [pumbiii, 2026-12-02](Tester-Feedback/MILESTONE4-TESTER-FEEDBACK-pumbiii-2026-12-02.md): re-test on the M4 pool: two loan cycles, reclaim without a loan, lending, and the fixes to the first findings. The tester drives Chrome with a script and an injected test wallet, as the first report states. |
| Usage analytics (data + report) | [`docs/m4/analytics/`](m4/analytics/README.md): steps started, confirmed and failed by class, proof times and wallets of the test round (2026-11-19 to 2026-12-11), with observations |
| Protocol update from the feedback | [`MILESTONE4.md`](MILESTONE4.md) §7: reclaim path, history per position and account, address-separation and timing guidance, recovery from any note file and corrected counters (from the tester report) |

### ✅ Documentation and tooltips

| Part | Path |
|---|---|
| Tooltips: plain-language explanation of every term and decision point | `web/lib/glossary.js`, shown by `web/components/Term.jsx` |
| Two lenses: what you know and what the chain sees, for every step | `web/components/Lenses.jsx` |
| Guidance on address separation, warnings before linking steps, timing hints | `web/components/SeparationGuide.jsx`, `web/lib/position.js` |
| User guide | [`docs/m4/user-guide.md`](m4/user-guide.md) |
| Self-hosting guide | [`docs/m4/self-hosting.md`](m4/self-hosting.md) |
| Design: UI concept, architecture, privacy, analytics, protocol update | [`docs/MILESTONE4.md`](MILESTONE4.md) |
| Video walkthrough of the UI: the loan and repayment process with in-browser zk-SNARK proofs | <https://vimeo.com/1255166519> |

---

## Acceptance criteria

### ✅ Users interact with the protocol privately, without revealing transaction or collateral details

- Every amount is fixed (20 ADA collateral, 10 ADA loan, 10.5 ADA repayment, one share
  at the price every share has at that moment), so transactions of one kind look alike.
- The borrow proof shows that one of the pool's collaterals backs the loan, not which
  one; the settlement proof shows that the loan was repaid, not which repayment; the
  lender withdraw proof shows that one of the shares is withdrawn, not which.
- A relayer submits borrow, unlock and withdraw and pays their fees, so the user's wallet
  does not appear in them. It cannot redirect funds: the borrow and withdraw proofs bind
  the receiver, and the unlock pays the collateral's own return address.
- Separate accounts keep the collateral (A) apart from the loan and its repayment (B). The
  app guides users on address separation and warns before a step that would link
  accounts, positions or shares, and hints when timing would pair two steps.
- Secrets, notes, their history and all state stay in the browser; the backend never
  learns which position a visitor holds. Usage counters carry no identifying data.
- What stays visible is stated in the app and in [`MILESTONE4.md`](MILESTONE4.md) §5.

On-chain check of the API cycle above: the borrow's inputs are the pool and the relayer,
the unlock's are the collateral and the relayer; account A appears only in the collateral
lock, the reclaim and the share purchase, and as the unlock's receiver.

### ✅ Protocol updates take user feedback into account

[`MILESTONE4.md`](MILESTONE4.md) §7 lists each update with where it comes from: the history
per position and the repeated note download (tester report of 2026-11-20), recovery from any
note file, honest "one of N" figures and the error class (both tester reports, re-tested by
the tester), the guidance on address separation and timing (the M3 review), and the reclaim
path (our own review of the limits M3 documents).

### ✅ Documentation and tooltips are comprehensible

- The tester rated the tooltips one by one (report of 2026-11-20, Part F): nine of eleven
  rated terms got 4 or 5 of 5, and the user guide 4 of 5. The two weaker ones, *Note* (3) and
  *Anonymity set* (2), were rewritten along the tester's comments, as were the guide's gaps
  (proof times, what the backend sees, recovery from a note).
- Both reports rate the ease of use 4 of 5 and confirm that it was clear at every step which
  account to use.
- Plain-language glossary for every term and decision point, checked by a test for length
  and form (`web/test/glossary.test.mjs`); user guide, self-hosting guide and the design
  document as listed above.

---

## Tests

| Suite | Command | Result |
|---|---|---|
| Contracts (adversarial validator tests, real on-chain proofs) | `cd contracts && aiken check` | 134 pass |
| Circuits (real Groth16 proofs, tampered signals, wrong witnesses) | `cd circuits && npm test` | 28 pass |
| Protocol module (golden tests on the Preprod cycles, MPF roots against Aiken) | `cd packages/protocol && npm test` | 83 pass (+1 live check with `npm run test:live`) |
| Backend (relayer with real proofs, API, index, analytics vocabulary and report) | `cd server && npm test` | 43 pass |
| Web app (state, recovery, warnings, separation and timing, history, analytics, glossary) | `cd web && npm test` | 44 pass |
| API cycle end to end on Preprod | `node --env-file=../.env server/scripts/e2e-client.mjs <api>` | cycle above |

---

## Immutable evidence

Tag of the submitted stand: [`m4-poa-v2`](https://github.com/TrustLevel/ZK-Defi-Protocol/tree/m4-poa-v2).
