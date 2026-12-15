# M4 test round: usage analytics

Period: 2026-11-19 to 2026-12-11, with data on 4 days: 2026-11-19, 2026-11-20, 2026-12-01, 2026-12-02.
Source: the public daily counters
of the hosted preview (`https://lending.trustlevel.io/api/analytics`), raw data in `analytics-2026-11-19_2026-12-11.json`
next to this report. What is counted, and what never is, is described in
[`MILESTONE4.md`](../../MILESTONE4.md) §6: no address, transaction, commitment,
nullifier or note, and nothing that links two steps.

## Steps

| Step | Started | Confirmed | Failed | Failure classes | Confirmed after a retry |
|---|---|---|---|---|---|
| Lock collateral | 11 | 11 | 0 | – | 0 |
| Borrow | 8 | 8 | 0 | – | 0 |
| Repay | 12 | 8 | 4 | other 2, wallet_declined 1, account_changed 1 | 0 |
| Unlock | 11 | 8 | 3 | network 3 | 0 |
| Reclaim | 3 | 3 | 0 | – | 0 |
| Buy a share | 4 | 4 | 0 | – | 1 |
| Withdraw a share | 3 | 3 | 0 | – | 0 |
| Script collateral | 2 | 0 | 0 | – | 0 |

A step is started when its button is pressed and confirmed when it shows on-chain.
Retries are proofs made again because another transaction used the pool first.

## Proof times in the browser

Witness + proving + local verification, in 100 ms buckets.

| Proof | Count | Median | Slowest |
|---|---|---|---|
| append | 25 | 3.2 s | 12.7 s |
| borrow | 8 | 0.7 s | 5.4 s |
| repay | 9 | 1.0 s | 6.1 s |
| settlement | 8 | 0.9 s | 3.5 s |
| lender | 3 | 2.7 s | 3.4 s |
| reclaim | 3 | 1.8 s | 1.8 s |

## Wallets

| Wallet | Connections |
|---|---|
| eternl | 6 |
| other | 24 |

## Observations

Read together with the tester reports in [`docs/Tester-Feedback/`](../../Tester-Feedback/).
The counts come from four days with test runs: Dominik with Eternl (2026-11-19 and
2026-12-01) and the tester pumbiii with a scripted browser and a test wallet that reports
itself under another name (2026-11-20 and 2026-12-02, counted as `other`).

- **Every step reached the chain.** Locking collateral, borrowing, reclaiming, buying and
  withdrawing a share were confirmed every time they were started. Each position that was
  repaid was also unlocked in the end.
- **Repay failures were wallet-side.** Two on 2026-11-19 (class `other`) came from a wallet
  connection that went stale after switching accounts; the app has checked the connected
  account before each signed step since, and reports it as `account_changed` (one on
  2026-12-01). One repay was declined in the wallet on purpose, to test the warning
  (tester report of 2026-11-20, Part C).
- **Unlock failures were one bug.** All three (class `network`, 2026-11-20 and
  2026-12-02) were the same app error: a note downloaded before its collateral was locked,
  imported in another browser, could not unlock. It was fixed during the test round and
  re-tested by pumbiii, and such an app error is now counted as `app`
  ([`MILESTONE4.md`](../../MILESTONE4.md) §7).
- **Concurrency was handled.** One share purchase met another transaction on the pool,
  proved again on the new state and was confirmed.
- **Proof times** have a median of about 1 s on a laptop with Eternl and about 3 s in the
  tester's scripted browser. The slowest values (up to 12.7 s) are first proofs of a
  session, which include downloading the circuit files.
- **Script collateral** shows starts only: the app counts that it created the pure-ADA
  output for a wallet that had none, and the step it belongs to counts the confirmation.
