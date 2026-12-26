# OrbitTab

**Stellar payment requests that reconcile themselves.**

Freelancers and small sellers who get paid in crypto still reconcile invoices by
eyeballing screenshots: *is this transfer mine? was it the full amount? which
invoice was it for?* OrbitTab removes that step.

1. Create a payment request (title, amount, recipient). OrbitTab assigns it a
   unique memo code such as `ORB-SGL9M6` and produces a share link that encodes
   the whole request in its URL hash — no backend, no account, no database.
2. The payer sends XLM to the recipient with that memo, from any Stellar wallet.
3. OrbitTab reads the recipient's payments from Horizon and marks the request
   **paid** only when destination, native asset, amount and the parent
   transaction's memo all match. It then issues a downloadable JSON receipt
   with the transaction hash and an explorer link.

## Live demo

https://yxzzhope.github.io/orbit-tab/

Click **“Run the one-click testnet demo”**: the page generates fresh payer and
payee testnet accounts in your browser, funds them with Friendbot, pays a real
memo-coded request, reconciles it against Horizon and unlocks the receipt.
Demo keys exist only in page memory and are never stored or transmitted.

## How to run

One command, no build step and no environment variables:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

Tests (Node 20+):

```bash
node --test test/lib.test.mjs
```

End-to-end testnet proof from the command line:

```bash
pip install stellar-sdk
python3 scripts/demo_tx.py
```

## On-chain evidence (Stellar testnet)

A real OrbitTab payment request, paid and reconciled through Horizon:

- Transaction: [`b13d29caa2432be7efe88741d728ab50223e1482aa69a7cd87ebddf8af534aff`](https://stellar.expert/explorer/testnet/tx/b13d29caa2432be7efe88741d728ab50223e1482aa69a7cd87ebddf8af534aff)
- Amount: 12.5 XLM · Memo: `ORB-SGL9M6` · Ledger: 6458331 · Successful: true
- Payer: `GAECCB76B3CR2YGZOLJJXJTTOOUZ34TUAZDCPS6E3JFJHBU5OK45BSCN`
- Payee: `GBUWE3WHRDQARLS6MJGKZKV2SSACZ5JESNSQ4KFV5RZDGOJOAUBP6A4Y`

The browser demo path was verified headlessly with the same code the page
runs: transaction
[`118b4ccfc433fe0ae76160293009ebca08a274ba43a4b835c57adde1d59dff93`](https://stellar.expert/explorer/testnet/tx/118b4ccfc433fe0ae76160293009ebca08a274ba43a4b835c57adde1d59dff93),
memo `ORB-CDF9M8`, reconciled through Horizon.

Reproduce it any time with `python3 scripts/demo_tx.py` — it prints fresh
evidence JSON and refuses to report success unless reconciliation matches.

## How it works

| Piece | What it does |
| --- | --- |
| `lib.js` | Pure logic: memo codes, share-link encode/decode, payment matching, receipts, totals. Unit-tested. |
| `app.js` | UI, localStorage persistence, Horizon reconciliation, one-click testnet demo via `@stellar/stellar-sdk`. |
| `scripts/demo_tx.py` | Headless end-to-end proof: Friendbot → payment → Horizon reconciliation. |
| `test/lib.test.mjs` | 8 tests covering matching rules, encoding, amounts and receipts. |

Reconciliation detail that matters: Horizon payment records do **not** carry
the transaction memo, so OrbitTab fetches each candidate payment's parent
transaction and compares its memo before accepting a match. A payment with
the right amount but the wrong memo does not settle a request, and neither
does a payment to a different destination or in a non-native asset.
Overpayment settles a request; underpayment does not.

## Honest scope

- **Working today:** request creation, share links, testnet one-click demo,
  Horizon reconciliation on testnet and mainnet (verification is read-only),
  receipts, totals.
- **Not built yet:** wallet-connect signing for payers (they pay from their
  own wallet using the share link details), non-XLM assets such as USDC,
  multi-party split requests, and notifications. The matching engine already
  isolates asset checks in `matchPayment`, so issued assets are a small step.
- OrbitTab never asks for a secret key. Mainnet use is verification-only in
  this build; the demo is testnet-only by design.

## Why Stellar

Memo-coded payments plus a public Horizon API make invoice reconciliation a
read-only, backend-free problem — exactly the shape Stellar is good at:
fast, cheap, final payments that anyone can verify. OrbitTab is the thin
product layer freelancers actually need on top of that.

## License

MIT
