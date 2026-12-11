# Milestone 4 — Tester Feedback (pumbiii) · 2026-12-02


**App:** <https://lending.trustlevel.io> · **Code read:** branch `m4-ui` @ `9dfe17a`. Pool policy `5b666b37…` (v6 ADA pool).
**Compared against** my previous run (2026-11-20) to see what changed.

---

## Summary

A full private loan cycle, a second cycle, reclaim-without-a-loan, and a lender buy+withdraw **all worked**, every transaction `valid_contract = true`. Several things from 2026-11-20 were already fixed.

> **Update — the findings below were fixed during this session.** My first run (≈08:00 UTC) hit the imported-note crash on the then-deployed build. While I was testing, commits `fd8bde6` and `04131ab` ("From pumbiii's run (2026-12-02)") landed on `m4-ui` and were deployed, fixing findings 1–4. I then **re-tested the import path against the live app** (per the follow-up request) and it now works end to end (see "Import path — re-test"). This report keeps the findings for the record and marks each one's status.

### Fixed since 2026-11-20
- **Per-position history.** Each card now keeps every step's cardanoscan link and shows the connected account's role ("account A, locked this collateral" / "account B, received or repaid this loan"). My earlier complaint that tx links disappeared is resolved.
- **Withdraw proof label.** The lender withdraw now says "✓ withdraw proof generated and verified…", not the earlier "✓ undefined generated…".
- **New: address-separation guidance + timing warnings.** A guide explains A/B separation, and each step warns about timing, e.g. "Only 0 other collateral locked since yours. A borrow now can be paired with your collateral by its time." This is a good, concrete mitigation of the anonymity/timing gap I raised.
- **New: reclaim a collateral that never backed a loan (Part G).** Works end to end (see below).
- **Concurrency.** When the pool UTxO moved under a step, the app re-proved on the new state ("Someone else used the pool at the same moment. Proving again…") and still succeeded.

### Findings and status
1. **HIGH — an imported note could not unlock or reclaim → FIXED (`04131ab`/`fd8bde6`), verified live.** Imported notes now find their still-locked collateral by commitment for status, unlock and reclaim; import fills the reference in and each card offers the note again for download.
2. **MEDIUM — the crash was logged as analytics error class `network` → FIXED.** An app crash now counts as error class `app`.
3. **LOW (display) — "one of N" and the "Anonymity set" tooltip over-counted → FIXED.** The lenses now count only what an observer cannot rule out (still-locked collateral, repayments not unlocked); the tooltip and pool view say so.
4. **LOW (UX) — the default account filter hid a position after the A→B switch → FIXED.** The filter now keeps positions and shares still waiting for their account B.
5. **LOW (copy) — still open: reclaim's progress line says "Sending the proof to the relayer (it pays the fee)", but reclaim is self-signed by account A and A pays the fee** (verified on-chain). The static card text is correct; only the in-progress line is wrong.

---

## Part B — One full cycle (×2), on-chain

| Step | Cycle 1 tx | Cycle 2 tx | valid | Proof time |
|---|---|---|---|---|
| Lock collateral (A) | `66e396c9f5a72b5d2de7f7f3519283188044938d1efffd7523128c044e1904e2` | `a3ce2e91972be393533f30473a793dead476a3ca59c2f88b9f984cbcada876be` | true/true | append 3.1 s |
| Borrow → B (relayed) | `9c590bb2312198318c39bdc16d6840c9c64f2ed254cb3875d352ab3623c4b7f6` | `1b24856e5afdde3a704b409b39690aa864ad1d1ae83a15a5ef375463a1c87645` | true/true | borrow 2.8 s |
| Repay (B) | `60cff97124005f60f11c9a8bf4f4f91e40d7c696adf8aea4373943f8a8d87728` | `7d315fcff9e82f9111350af72c3bab47a3d6cfe1193f6305e91528a59e49e855` | true/true | repay+append |
| Unlock (A, relayed) | `93808015aed70913b6fb08ae2812beabaa1e593c68cfa3b3843ed4b8ae7504b0` | `9a4250068e14eb77c28629899ae9909f8ac0a7834c0dd3615e3fdcaac31ec5eb` | true/true | settlement 2.7 s |

Every step worked the first time. The normal unlock paid **account A exactly 20 ADA** (verified on-chain).

- Did you always know which account to use? **Y.** Each step names A or B, and the new role line on each card helps.
- **B. Notes:** Proof times 2.7–3.1 s (first lock proof slowest). Fees 0.43–0.81 ADA per step.

---

## Part G — Reclaim a collateral that never backed a loan (new feature)

Locked a position (`b23d36d1fd4d…`), then chose **"No loan needed after all? Reclaim the collateral instead."** The reclaim (`3183b7c1b28f12aed2c238f9e54b324abecdd4b75b2fde7a379b6aff369a6b06`) is `valid_contract = true`, spends the pool and the collateral deposit, and **returns 20 ADA to account A** (verified on-chain: A receives 20.0 ADA + change). The feature works.

- **Copy bug (LOW):** the static card text correctly says account A "signs, pays the fee and gets the collateral back", but the in-progress line reads **"Sending the proof to the relayer (it pays the fee)"**. On-chain, the reclaim is signed by A, its inputs are A's, and A pays the 0.664 ADA fee — there is no relayer. The progress message should not say the relayer pays.

---

## Part E — Lending: buy and withdraw a share

| Step | Tx | valid | Amount |
|---|---|---|---|
| Buy one share (A) | `dc662174ed75e0cb73a902a5f8466194619079b3bc7d71735a0aa4fb1164c450` | true | 11.45 ADA |
| Withdraw (relayer → B) | `50b90ae0e1a8ffe09969be5f3b8040a1ffadb4534d416b89f41d9e67c7feb685` | true | 11.45 ADA |

Both work. The share price had grown to 11.45 ADA (from repayment interest). The withdraw card shows "Nothing links that share to a later withdrawal" and the new timing warning ("Only 0 other shares bought since yours"). The withdraw does not name a purchase on-chain.

---

## Finding 1 — imported note could not unlock or reclaim (was HIGH) → FIXED, re-tested live

**Original symptom (pre-fix build, ≈08:07 UTC).** The note is downloaded **before** the lock, so the file has `"deposit": null`. Importing it into a fresh browser and pressing **Unlock** failed with **"Cannot read properties of null (reading 'txHash')"**: `unlock` read `note.deposit.txHash` on a null deposit. This broke the recovery path the guide promises ("Another browser or device: Import note"). Funds were never lost on-chain (recoverable from the original browser).

**Fix (`04131ab` web + `fd8bde6` server), deployed mid-session.** The backend serves still-locked collateral by commitment; the client's `depositRefOf(note, state)` finds the deposit for a note that has no reference, used by status, unlock and reclaim; import fills the reference in; every card offers "Download the note again (with its collateral reference and history)".

**Import-path re-test (live, after the fix) — all PASS:**
- **Reclaim via import** (lock → download pre-lock note → import in a fresh browser → reclaim), both immediately and after a wait: **works**, A receives 20 ADA. Tx `1a256b367c1ecbe3f30ef75826f379b1101e33957eea243312fc9045fe38b7d0` and `fce7cc2fd10937a9090781abae56c7e23b6387765e43619fee181c93c636eaed` (valid).
- **Unlock via import** (lock → borrow → repay → import pre-lock note in a fresh browser → unlock), after a wait and **immediately**: **works**, A receives 20 ADA. Tx `646175bb186b9d8a3907046cfa395c6f014c8b2beb1400046aac069f13831d12` (A got 20.0 ADA).
- The pre-fix crash was **not reproducible** on the fixed build across four attempts.
- Minor hardening suggestion: `unlock` still reads the deposit reference as its first synchronous step, so disabling the Unlock/Reclaim button until the reference has loaded would remove any residual race after import.

## Finding 2 — crash mis-classified in analytics (was MEDIUM) → FIXED

On the pre-fix build the crash posted `{"step":"unlock","event":"failed","error":"network"}`. `04131ab` classifies an app crash as error class **`app`**. (Not re-exercised live, since the crash no longer occurs.)

## Finding 3 — anonymity count overstated (was LOW display) → FIXED

Pre-fix the lenses showed "Which collateral: one of 12" / "Which repayment: one of 8" and the tooltip said "All locked collateral", counting finished positions. `04131ab` makes the lenses count only what an observer cannot rule out (still-locked collateral, repayments not yet unlocked), and updates the tooltip and pool view. The per-step timing warnings ("Only N other … since yours") remain and are the sharper signal.

## Finding 4 — default filter hid the active position (was LOW UX) → FIXED

Pre-fix, "Only positions of the connected account" (on by default) hid a position the moment you switched A→B as the guide instructs. `04131ab` keeps positions and shares that are still waiting for their account B visible under the filter.

---

## Part F — Tooltips & telemetry

- Tooltips render on hover (checked on the Pool tab). The "Anonymity set" wording is the one point to revisit (Finding 3).
- The footer "what this browser sent" matched the `/api/events` posts; the vocabulary stayed within step/event/proof-kind/ms/error-class/wallet — no addresses, hashes, commitments or nullifiers. (The error-class mis-label was Finding 2, now fixed.)

---

## Assessment

- **Private loan cycle without revealing which collateral backs it:** Y on-chain. The borrow spends only the pool and relayer; the deposit UTxO is not an input; account A does not appear. (As before, the account-level links in my run come from reusing accounts, not from the protocol.)
- **Lend and withdraw without linking the withdrawal to the purchase:** Y within the stated limits; timing is now called out by the app.
- **Reclaim without a loan:** Y, returns the collateral to A correctly.
- **Overall ease of use:** 4/5. **Proof times acceptable:** Y (2.7–3.2 s).

### Verdict
- [x] Pass with notes — findings 1–4 were fixed and deployed during this session and verified live (import unlock/reclaim now work). The only item left open is the LOW reclaim-copy line ("relayer pays the fee" where A actually pays). Optional hardening: disable Unlock/Reclaim until the deposit reference has loaded after an import.

**Signature / handle + date:** pumbiii, 2026-12-02
