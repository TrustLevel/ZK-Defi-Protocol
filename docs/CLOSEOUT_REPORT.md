# Project Close-out Report


## 1. Name of project and Project URL on IdeaScale/Fund

Zero-Knowledge Privacy Protocol for DeFi Lending and Borrowing on Cardano (open source)
https://projectcatalyst.io/funds/13/cardano-open-developers/zero-knowledge-privacy-protocol-for-defi-lending-and-borrowing-on-cardano-open-source

## 2. Your Project Number

1300196

## 3. Name of project manager

Dominik Tilman, TrustLevel

## 4. Date project started

January 20, 2025

## 5. Date project completed

December 2026

## 6. List of challenge KPIs and how the project addressed them

The Fund 13 challenge "Cardano Open: Developers" set no numeric KPIs. It asked for open-source
technology with a declared repository and licence from day one, and for high-quality documentation
the community can use as a learning resource; new libraries and publicly available APIs were named
as areas of interest.

- **Open source.** The repository is public under Apache-2.0:
  https://github.com/TrustLevel/ZK-Defi-Protocol. It holds the complete protocol: Aiken (Plutus V3)
  validators, six circom circuits for BLS12-381 with their proving and verification keys, the
  transaction builders, a command line client, a backend with relayer and the web app.
- **A library other developers can use.** `packages/protocol` contains the protocol logic once, for
  Node.js and the browser: commitments and nullifiers, Merkle trees, nullifier sets, proof inputs,
  datums and redeemers, transaction builders and the chain reader. Its tests check it against
  transactions on Preprod.
- **Documentation as a learning resource.** The architecture document (M1), the full protocol and
  proof generation with the security and privacy model (M3), the architecture of the web app (M4),
  a user guide with screenshots, a self-hosting guide and the tester reports are all in the
  repository.

## 7. List of project KPIs and how the project addressed them

The proposal named six success metrics. Four of them measure use within the first year of
operation, two measure user satisfaction by survey. The protocol runs on the Preprod testnet, so
the adoption metrics cannot be assessed at close-out. What was delivered for them, and what can be
reported today:

| KPI from the proposal | Status at close-out |
|---|---|
| 100 unique users in the first year | Not assessable yet. Anyone can use the hosted preview at https://lending.trustlevel.io with test ADA |
| 1,000 lending and borrowing transactions in the first year | 77 protocol transactions on the M4 pool on Preprod, from the demo cycles and the test round; none on Mainnet |
| 100 collateralized loans in the first year | 12 loans on the M4 pool on Preprod, all repaid, and 20 collaterals locked; none on Mainnet |
| Integration with 3 DeFi dApps in the first year | None yet. The protocol module, the backend API and the self-hosting stack are what an integration builds on |
| 80 % satisfaction rate from users | No survey of a size that gives a percentage. The tester of the web app rated the ease of use 4 of 5 in both rounds and the user guide 4 of 5 |
| 90 % of users feel their privacy is protected | Same limit. The tester rated how understandable the privacy design is 4 of 5; the finding that the app overstated its anonymity set was fixed |

Every protocol transaction spends the pool, which is identified by its own NFT, or the collateral
contract, so transactions and loans can be counted on-chain at any later time.

## 8. Key achievements (in particular around collaboration and engagement)

**Overview of the milestones**

| Milestone | Result | Feedback and improvements |
|---|---|---|
| **M1 Architecture and System Design** (approved April 2025) | Architecture document: comparison of proof systems, circuits, contracts, off-chain layer, threat model ([PDF](poa/M1-POA.pdf)) | A survey among people active in Cardano DeFi (12 responses) set the priorities: protect holdings and the link between identity and transactions |
| **M2 Smart Contract Development** (approved June 2025) | Lending pool and collateral contracts in Aiken with a full loan cycle on Preprod ([PDF](poa/M2-POA.pdf)) | Benchmarks of both contracts added in version 2.0 of the report |
| **M3 zk-SNARK Integration** (approved December 2026) | Private lending and borrowing with every proof verified on-chain, two pools on Preprod, protocol module, test results ([document](MILESTONE3.md)) | The reviewers' points and two testers' reports led to anonymous lending, several collateral assets in one set, the relayer, and the binding of the repayment marker to its loan |
| **M4 User Interface** (submitted December 2026) | Web app with all proofs generated in the browser, user and self-hosting guides, tooltips, video ([document](MILESTONE4.md)) | The tester's findings led to recovery from any note file, a history per position, honest anonymity figures and clearer tooltips |

**Achievements**

- **Private lending and borrowing on Cardano L1.** No transaction reveals which collateral backs a
  loan, which repayment released a collateral, or which lender share was paid out. Validators
  check a Groth16 proof for every one of these steps; there is no admin and no signature that could
  override them.
- **Every step in one transaction.** Verifying the proofs on-chain fits the Plutus execution limits,
  including a repayment that verifies two proofs at about half the CPU budget.
- **Proofs in the browser.** A borrower proves in about one second on a laptop. Secrets never leave
  the browser, and the app shows at every step what the user knows and what the chain sees.
- **A relayer that cannot steal.** It pays the fees for borrow, unlock and share withdrawal, so the
  user's wallet does not appear there. The payout is fixed by the proof or by the collateral itself.
- **Independent adversarial testing.** Testers attacked the contracts with their own pools on
  Preprod. One of their attacks found that a repayment marker was not bound to its loan. It was
  fixed, and the attack is now part of the test suite. In the final M3 run no invalid transaction
  was accepted.
- **332 automated tests** across contracts (134), circuits (28), protocol module (83), backend (43)
  and web app (44).

## 9. Key learnings

- **On a public ledger, privacy means unlinkability.** Every output shows its value. Hiding an
  amount inside a proof does not help when the payout shows it. Equal amounts for everyone do: one
  collateral, loan and repayment size per pool makes transactions of one kind look alike.
- **The proofs are only half of it.** Reused accounts and quick successive steps can link what the
  proofs separate. A privacy app has to guide its users here, with warnings before a step rather
  than a page in the documentation.
- **Anonymity needs users.** The mechanism works from the first loan, but a loan hides only among
  the collateral that is locked at the time. The app therefore shows the real number, even when it
  is small.
- **Attack the contracts, not only the happy path.** A serious gap was found by a tester trying to
  break the protocol, while the demo had worked all along.
- **Circuit and validator must agree bit for bit.** Tests with real proofs, run on both sides, were
  worth more than tests of either side alone.
- **One shared pool UTxO limits throughput.** Every pool action spends it, so a pool processes one
  action per block. The app proves again when someone else was faster; larger use needs several
  pools or batching.

## 10. Next steps for the product or service developed

The software is a proof of concept on Preprod. Before it can hold real funds it needs:

- **A multi-party trusted setup** for the production keys; the Preprod keys come from a development
  setup.
- **An external security audit** of circuits and contracts.
- **Price feeds and liquidation.** Today the collateral value is fixed per pool, and nothing forces
  a borrower to repay.

Beyond that:

- **Throughput and capacity:** batching, and sets larger than 1,024 entries per pool.
- **More relayers,** so that no single operator can delay users or see their requests.
- **Larger anonymity sets:** pools with several collateral assets, which the protocol already
  supports, in the web app.
- **Integration:** lending front ends and wallets that use the protocol module instead of building
  their own.

## 11. Final thoughts/comments

The project delivered what it proposed: an open-source protocol for private lending and borrowing on
Cardano, with zero-knowledge proofs verified on-chain, and an app in which anyone can try it. It
took considerably longer than the six months planned, most of it spent on the zk integration and on
making the privacy hold against people trying to break it. The documentation says plainly what
stays visible on a public ledger, so that nobody expects more privacy than the protocol gives.

Thank you to the Catalyst community for the funding, to the reviewers, and to the testers
pumbiii and pinusch100.

## 12. Links to other relevant project sources or documents

- Repository (Apache-2.0): https://github.com/TrustLevel/ZK-Defi-Protocol
- Live app on Preprod: https://lending.trustlevel.io
- User guide: https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/m4/user-guide.md
- Self-hosting guide: https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/m4/self-hosting.md
- Tooltips (glossary of the app): https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/web/lib/glossary.js
- Protocol, proof generation, security and privacy model (M3): https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/MILESTONE3.md
- Web app: concept, architecture, privacy (M4): https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/MILESTONE4.md
- Architecture document (M1): https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/poa/M1-POA.pdf
- Smart contract report (M2): https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/poa/M2-POA.pdf
- Tester reports: https://github.com/TrustLevel/ZK-Defi-Protocol/tree/main/docs/Tester-Feedback
- Usage analytics of the test round: https://github.com/TrustLevel/ZK-Defi-Protocol/blob/main/docs/m4/analytics/README.md
- Video walkthrough of the web app: https://vimeo.com/1255166519
- Milestones: https://milestones.projectcatalyst.io/projects/1300196

## 13. Link to Close-out video

_To be added._
