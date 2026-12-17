# ZK Lending: user guide

ZK Lending lets you borrow ADA against collateral without the chain learning which collateral
backs which loan, and lend ADA without the chain learning which withdrawal is yours. Every
proof is made in your browser. This guide walks through one full
cycle on Cardano **Preprod** (test network, test ADA only).

**Preview:** <https://lending.trustlevel.io> · **Run it yourself:** [self-hosting.md](self-hosting.md)

> Proof of concept. Test ADA only, no audit. Do not use a wallet that holds real funds.

## The idea in one paragraph

You lock 20 ADA as collateral for your own loan, together with a fingerprint of a secret that
only your browser knows. Later you prove "one of the locked collaterals is mine" without saying
which one, and the pool lends you 10 ADA. You repay 10.5 ADA, prove that your loan was repaid,
again without pointing at it, and get your 20 ADA back. On-chain, collateral locks, loans,
repayments and unlocks look the same for everyone, because every amount is fixed.

Two kinds of money are involved: **collateral** is your own security for your own loan; it sits
in its own contract and is never lent out. **Liquidity** is what lenders put into the pool; the
loans are paid from it.

## Before you start

**A wallet with two accounts.** Any CIP-30 browser wallet that supports Preprod works; the
guide uses [Eternl](https://eternl.io). Set the wallet to **Preprod** and create two
accounts under the same recovery phrase:

| Account | Role | Needs |
|---|---|---|
| **A** | Locks the collateral, gets it back; buys a share if you lend | about 30 test ADA, about 45 to also lend |
| **B** | Receives the loan and repays it | about 10 test ADA |

Why two? The loan and its repayment carry the same public tag by design. If the account that
locked the collateral also received or repaid the loan, anyone could connect your collateral to
your loan through that account. With two accounts, your collateral (A) and your loan (B) stay apart.

**Test ADA.** Get it from the [Preprod faucet](https://docs.cardano.org/cardano-testnets/tools/faucet),
**separately for each account**. Sending ADA from A to B would link the two accounts on-chain.

**Keep accounts apart.** The Borrow and Lend tabs open with a short guide on this. In short:
A locks and gets back the collateral (or buys a share), B receives and repays the loan (or
receives the share's payout), each account is funded on its own, and each new position or
share gets fresh accounts. An account that already did one position ties it to the next. The
app warns before a step that would break one of these.

![The Borrow tab with account A connected and the guide on keeping accounts apart](images/accounts.png)

## The cycle

The app has three tabs. **Pool** shows what everyone can see. **Borrow** holds your
positions. **Lend** holds your pool shares. Each position card shows two panels: *What you know*
and *What the chain sees* for the next step. Words with a dotted underline have an
explanation on hover or tap.

![The Pool tab: free liquidity, interest, the fixed units, the anonymity set and the latest transactions as the chain shows them](images/pool.png)

![A tooltip: hovering over "anonymity set" explains the term](images/tooltip.png)

From *Borrow* to *Unlock*, the screenshots below follow one demo position on the preview pool; its
four transactions are listed in the last one.

### 1. Lock collateral (account A)

1. Connect your wallet with **account A** active.
2. Borrow tab → **New position**.
3. **Download note** and keep the file. It holds your secret. Without it nobody can unlock
   the collateral, including us. Tick "I stored the note file safely".
4. **Lock 20 ADA collateral** and sign in the wallet.

The browser makes a proof (about 1 to 4 seconds; the first one of a visit takes longer, because
the circuit files are loaded) that adds your collateral's fingerprint to the list of locked collateral.
If your account has no plain ADA output for script collateral, the app first asks you to
sign a small payment to yourself that creates one.

![A new position: note downloaded, ready to lock 20 ADA from account A](images/lock.png)

### 2. Borrow (to account B)

1. In the wallet, switch to **account B**, then press **Reconnect** in the app.
2. **Use connected account** fills in B's address.
3. **Borrow 10 ADA**. No signature: a relayer submits the transaction and pays its fee.

The proof says "one of the N locked collaterals is mine" and names B as the receiver, so
the relayer cannot send the loan anywhere else. If you try to send the loan to the account
that locked the collateral, the app warns you before anything happens.

![Borrow: the loan goes to account B, the chain does not see which collateral backs it](images/borrow.png)

The grey box is the timing hint: in this example no other collateral was locked after this one,
so waiting would hide the loan better.

### 3. Repay (account B)

1. With **account B** connected, **Repay 10.5 ADA** and sign.

The repayment shows the loan's tag (by design) and adds a second tag, the repayment marker,
to the list of repaid loans.

![Repay: 10.5 ADA from account B](images/repay.png)

### 4. Unlock (back to account A)

1. **Unlock 20 ADA**. No signature: the relayer submits it.

The proof says "my repayment marker is in the list of repaid loans" without saying which
one, so the unlock cannot be tied to your loan. The 20 ADA go to the account that locked
the collateral, as fixed when it was locked.

![Unlock: the relayer pays the fee, the collateral returns to the account that locked it](images/unlock.png)

"One of 1" in this example is honest: it was the first loan ever repaid on this pool, so its
unlock had nothing to hide among yet. The number grows with every repayment whose collateral is
still locked.

Afterwards the card shows the position as done, with the transaction of each step:

![A finished position with its history of four transactions](images/done.png)

### Reclaim instead (back to account A, no loan)

Locked collateral but no loan needed after all? On the position card, **Reclaim the
collateral** instead of borrowing.

1. Connect **account A**, the account that locked the collateral. The app warns you if another
   account is connected: that account pays the fee and would be linked to your collateral.
2. **Reclaim 20 ADA** and sign.

The proof says "this collateral is mine" and reveals its loan tag. The pool records that tag,
so no loan can ever be taken against this collateral, and the 20 ADA go back to account A.
The chain learns that this collateral never backed a loan. It learns nothing about anyone
else's collateral or loans.

![Reclaim: the collateral goes back to account A without a loan](images/reclaim.png)

## Check the privacy yourself

- **Pool tab:** your collateral is one square in the anonymity set. Nothing marks it as yours.
- **Cardanoscan:** open the borrow transaction (link in the progress list). Account A does not
  appear; the inputs are the pool and the relayer.
- **What stays visible:** the collateral is locked from A and the repayment paid from B, the loan and its
  repayment are linked by their shared tag, and the timing of your steps. With few users in the
  pool, timing narrows things down; the anonymity set grows with every locked collateral.
- **Timing:** before a borrow, an unlock or a withdrawal, the card says how many steps of the same
  kind happened since yours (other collateral, other repayments, other shares). With few in
  between, an observer can pair your two steps by their time. Waiting until more have happened
  hides them better; the app does not stop you.
- **What the hosted app could see:** every step's requests reach the same backend, which could in
  principle connect them by your IP address. It does not log IP addresses. If you do not want to
  rely on that, connect through Tor or [run the stack yourself](self-hosting.md).

## Your note

The note file is your position. The app also keeps it in this browser's storage, but that
storage belongs to this browser and this site only.

- **Another browser or device:** Borrow tab (collateral note) or Lend tab (share note) →
  **Import note** and choose the file. The app
  reads the position's state from the chain and shows the next step. A note downloaded before
  the collateral was locked works too: the app finds the locked collateral by the note's
  fingerprint. **Download the note again** on the card after a step to keep the history in
  your backup.
- **Keep it private:** whoever has a collateral note can borrow against your collateral to their
  own address, and you would have to repay that loan to get the collateral back (the unlock
  itself always pays account A). Whoever has a share note can withdraw the share to themselves.
- **Lost the note:** the collateral cannot be unlocked, the share cannot be withdrawn. There is
  no admin and no recovery.
- **History and accounts:** each card keeps the steps done in this browser, with their
  transaction (**History in this browser**). With a wallet connected, the card says which role
  that account has in it (account A or B), and **Only positions of the connected account**
  hides the others. This lives in the note itself: it goes along when you download and import
  the note, and nothing of it is sent anywhere. Steps done before this history existed, or in
  another browser without importing the note afterwards, are not listed.

## Lending

You lend in **shares**. One share is one note, like a position. The **share price** is
everything the pool owns (the ADA in it plus the loans that are out) divided by the number of
shares. Each repayment's 5% interest raises it for every share at once.

1. **Lend tab → New share.** Download the note and tick that you stored it.
2. **Buy one share from account A.** Account A pays the current price (10 ADA while the pool has
   no shares, more once interest has come in). The chain sees that A bought a share.
3. **Withdraw to account B.** Paste account B's address and press **Withdraw**. Your browser
   proves that one of the shares in the pool is yours, without saying which; the relayer
   submits it and pays the fee. B receives the current share price.

What the chain cannot see: which withdrawal belongs to which purchase, how long you lent and
what you earned. Everyone who withdraws against the same pool state receives the same amount.
The app warns you if B is the account that bought the share, and when only a few shares are in
the pool.

![A share in the pool, ready to be withdrawn to account B at the current share price](images/share.png)

**When you can withdraw.** Withdrawals are paid from the ADA that is actually in the pool, not
lent out. When most of it is lent out, the Lend tab shows that no share is withdrawable right
now; it comes back as borrowers repay. Loans have no deadline, a design decision for privacy:
a loan that is never repaid is missing for the lenders who withdraw last.

To lend more, buy several shares. Withdrawing them close together lets an observer guess they
belong together.

## Usage counts

The app counts which steps run and finish, proof times, error types and the wallet's name,
per day and without anything that identifies you or links two steps. The footer has a
switch, lists everything your browser sent, and links the public totals.

## Something went wrong

| You see | What to do |
|---|---|
| "Your wallet switched to …" | You changed the account in the wallet. Check it is the right one for this step and press the button again. |
| "Someone else used the pool at the same moment" | Nothing to do: the app proves again on the new state. |
| "The pool's free liquidity does not cover a share" | Most of the pool is lent out. Wait for repayments, then withdraw. |
| "The pool has no free liquidity for a loan right now" | All of the pool is lent out. Wait for lenders or repayments, or reclaim the collateral if you no longer need the loan. |
| "Reading this position from the chain…" for long | The backend is catching up with the chain; wait a minute. |
| The wallet does not open | Open the wallet extension yourself; the request may be waiting there. |
