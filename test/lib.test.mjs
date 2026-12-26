import assert from "node:assert/strict";
import test from "node:test";
import {
  buildReceipt,
  createRequest,
  decodeRequest,
  encodeRequest,
  isValidAddress,
  makeMemoCode,
  matchPayment,
  normalizeAmount,
  summarize,
} from "../lib.js";

const RECIPIENT = "GBRPYHIL2CI3FNQ4BXLFMNDLFJUNPU2HY3ZMFSHONUCEOASW7QC7OX2H";
const OTHER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

function sampleRequest() {
  return createRequest({
    title: "Logo design",
    amount: "12.5",
    recipient: RECIPIENT,
    memo: "ORB-TEST42",
    network: "testnet",
  });
}

test("address validation accepts G-addresses and rejects junk", () => {
  assert.equal(isValidAddress(RECIPIENT), true);
  assert.equal(isValidAddress("not-an-address"), false);
  assert.equal(isValidAddress(""), false);
});

test("memo codes fit the Stellar 28-byte memo limit", () => {
  for (let i = 0; i < 50; i += 1) {
    const code = makeMemoCode();
    assert.match(code, /^ORB-[A-Z2-9]{6}$/);
    assert.ok(code.length <= 28);
  }
});

test("amounts normalize to Stellar precision and reject non-positive", () => {
  assert.equal(normalizeAmount("12.5000000"), "12.5");
  assert.equal(normalizeAmount(3), "3");
  assert.equal(normalizeAmount(0), null);
  assert.equal(normalizeAmount(-1), null);
  assert.equal(normalizeAmount("abc"), null);
});

test("share-link encoding round-trips a request", () => {
  const request = sampleRequest();
  const decoded = decodeRequest(encodeRequest(request));
  assert.equal(decoded.title, request.title);
  assert.equal(decoded.amount, "12.5");
  assert.equal(decoded.recipient, RECIPIENT);
  assert.equal(decoded.memo, "ORB-TEST42");
});

test("payment matching requires destination, native asset, amount and memo", () => {
  const request = sampleRequest();
  const payment = {
    type: "payment",
    asset_type: "native",
    to: RECIPIENT,
    from: OTHER,
    amount: "12.5000000",
    transaction_hash: "abc123",
  };
  assert.equal(matchPayment(request, payment, "ORB-TEST42"), true);
  assert.equal(matchPayment(request, payment, "ORB-WRONG"), false);
  assert.equal(matchPayment(request, { ...payment, to: OTHER }, "ORB-TEST42"), false);
  assert.equal(matchPayment(request, { ...payment, amount: "12.4" }, "ORB-TEST42"), false);
  assert.equal(matchPayment(request, { ...payment, asset_type: "credit_alphanum4" }, "ORB-TEST42"), false);
  assert.equal(matchPayment(request, { ...payment, type: "create_account" }, "ORB-TEST42"), false);
  // Overpayment still settles the request.
  assert.equal(matchPayment(request, { ...payment, amount: "20" }, "ORB-TEST42"), true);
});

test("receipt carries the tx hash and explorer link", () => {
  const request = sampleRequest();
  const receipt = buildReceipt(request, {
    from: OTHER,
    amount: "12.5000000",
    transaction_hash: "deadbeef",
    ledger: 12345,
  });
  assert.equal(receipt.status, "paid");
  assert.equal(receipt.txHash, "deadbeef");
  assert.match(receipt.explorer, /stellar\.expert\/explorer\/testnet\/tx\/deadbeef/);
});

test("summary totals paid and pending separately", () => {
  const paid = { ...sampleRequest(), status: "paid" };
  const pending = createRequest({
    title: "Hosting",
    amount: "2.5",
    recipient: RECIPIENT,
    memo: "ORB-PEND01",
  });
  const stats = summarize([paid, pending]);
  assert.deepEqual(stats, {
    count: 2,
    paidCount: 1,
    pendingCount: 1,
    paidTotal: 12.5,
    pendingTotal: 2.5,
  });
});

test("invalid requests are rejected with clear errors", () => {
  assert.throws(
    () => createRequest({ title: "x", amount: "1", recipient: "junk", memo: "ORB-AAAAAA" }),
    /G-address/,
  );
  assert.throws(
    () => createRequest({ title: "x", amount: "0", recipient: RECIPIENT, memo: "ORB-AAAAAA" }),
    /positive/,
  );
});
