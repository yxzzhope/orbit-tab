#!/usr/bin/env python3
"""OrbitTab end-to-end testnet proof.

Creates fresh payer/payee testnet accounts, funds them with Friendbot, pays a
memo-coded payment request, then reconciles it through Horizon exactly the way
the web app does (destination + native asset + amount + transaction memo).

Usage:
    pip install stellar-sdk
    python3 scripts/demo_tx.py

Prints JSON evidence (public keys and tx hash only — secrets never leave
this process).
"""

import json
import secrets
import string
import urllib.request

from stellar_sdk import Asset, Keypair, Network, Server, TextMemo, TransactionBuilder

HORIZON = "https://horizon-testnet.stellar.org"
FRIENDBOT = "https://friendbot.stellar.org"
AMOUNT = "12.5"


def memo_code() -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "ORB-" + "".join(secrets.choice(alphabet) for _ in range(6))


def friendbot(public_key: str) -> None:
    request = urllib.request.Request(
        f"{FRIENDBOT}?addr={public_key}", headers={"User-Agent": "OrbitTab/1.0"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        if response.status != 200:
            raise RuntimeError(f"Friendbot failed: {response.status}")


def horizon_json(path: str) -> dict:
    last_error = None
    for _ in range(4):
        try:
            request = urllib.request.Request(
                f"{HORIZON}{path}", headers={"User-Agent": "OrbitTab/1.0"}
            )
            with urllib.request.urlopen(request, timeout=60) as response:
                return json.load(response)
        except Exception as error:  # Horizon occasionally drops a connection.
            last_error = error
    raise last_error


def main() -> None:
    server = Server(HORIZON)
    payee = Keypair.random()
    payer = Keypair.random()
    friendbot(payee.public_key)
    friendbot(payer.public_key)

    memo = memo_code()
    payer_account = server.load_account(payer.public_key)
    tx = (
        TransactionBuilder(
            source_account=payer_account,
            network_passphrase=Network.TESTNET_NETWORK_PASSPHRASE,
            base_fee=100,
        )
        .append_payment_op(
            destination=payee.public_key,
            asset=Asset.native(),
            amount=AMOUNT,
        )
        .add_memo(TextMemo(memo))
        .set_timeout(120)
        .build()
    )
    tx.sign(payer)
    result = server.submit_transaction(tx)
    tx_hash = result["hash"]
    print(f"submitted tx {tx_hash} memo {memo} payee {payee.public_key}", flush=True)

    # Reconcile the way OrbitTab does: scan recipient payments, then check the
    # parent transaction memo.
    payments = horizon_json(
        f"/accounts/{payee.public_key}/payments?order=desc&limit=50"
    )["_embedded"]["records"]
    matched = None
    for payment in payments:
        if payment["type"] != "payment" or payment["to"] != payee.public_key:
            continue
        parent = horizon_json(f"/transactions/{payment['transaction_hash']}")
        if (
            parent.get("memo_type") == "text"
            and parent.get("memo") == memo
            and payment["asset_type"] == "native"
            and float(payment["amount"]) >= float(AMOUNT)
        ):
            matched = payment
            break
    if matched is None:
        raise RuntimeError("payment submitted but reconciliation found no match")

    print(
        json.dumps(
            {
                "network": "testnet",
                "payer": payer.public_key,
                "payee": payee.public_key,
                "amount": AMOUNT,
                "asset": "XLM",
                "memo": memo,
                "tx_hash": tx_hash,
                "reconciled": True,
                "explorer": f"https://stellar.expert/explorer/testnet/tx/{tx_hash}",
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
