// OrbitTab pure logic: payment-request encoding, memo codes, payment matching.
// No network, no keys. Imported by the browser app and by node tests.

export const NETWORKS = {
  testnet: {
    label: "Testnet",
    horizon: "https://horizon-testnet.stellar.org",
    friendbot: "https://friendbot.stellar.org",
    explorerTx: "https://stellar.expert/explorer/testnet/tx/",
    passphrase: "Test SDF Network ; September 2015",
  },
  public: {
    label: "Mainnet",
    horizon: "https://horizon.stellar.org",
    friendbot: null,
    explorerTx: "https://stellar.expert/explorer/public/tx/",
    passphrase: "Public Global Stellar Network ; September 2015",
  },
};

const ADDRESS_RE = /^G[A-Z2-7]{55}$/;

export function isValidAddress(address) {
  return typeof address === "string" && ADDRESS_RE.test(address.trim());
}

export function makeMemoCode(random = Math.random) {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += alphabet[Math.floor(random() * alphabet.length)];
  }
  // Stellar memo text limit is 28 bytes; "ORB-" + 6 chars is well inside.
  return `ORB-${code}`;
}

export function normalizeAmount(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  // Stellar amounts carry at most 7 decimal places.
  return amount.toFixed(7).replace(/\.?0+$/, "");
}

export function createRequest({ title, amount, recipient, memo, note = "", network = "testnet" }) {
  const cleanAmount = normalizeAmount(amount);
  if (!title || !String(title).trim()) throw new Error("title is required");
  if (!cleanAmount) throw new Error("amount must be a positive number");
  if (!isValidAddress(recipient)) throw new Error("recipient must be a Stellar G-address");
  if (!memo || memo.length > 28) throw new Error("memo must be 1-28 characters");
  if (!NETWORKS[network]) throw new Error(`unknown network: ${network}`);
  return {
    v: 1,
    id: memo,
    title: String(title).trim(),
    amount: cleanAmount,
    asset: "XLM",
    recipient: recipient.trim(),
    memo,
    note: String(note || "").trim(),
    network,
    createdAt: new Date().toISOString(),
    status: "pending",
    paidTx: null,
  };
}

// Share links carry the whole request in the URL hash: no backend, no account.
export function encodeRequest(request) {
  const json = JSON.stringify(request);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeRequest(encoded) {
  const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  const parsed = JSON.parse(new TextDecoder().decode(bytes));
  if (parsed.v !== 1 || !isValidAddress(parsed.recipient)) {
    throw new Error("not an OrbitTab request");
  }
  return parsed;
}

/**
 * Decide whether a Horizon payment record settles a request.
 * `payment` is a Horizon payment operation; `memo` is the memo text of its
 * parent transaction (Horizon payment records do not carry the memo).
 */
export function matchPayment(request, payment, memo) {
  if (!payment || payment.type !== "payment") return false;
  if (payment.asset_type !== "native") return false;
  if (payment.to !== request.recipient) return false;
  if (memo !== request.memo) return false;
  return Number(payment.amount) >= Number(request.amount);
}

export function buildReceipt(request, payment) {
  return {
    product: "OrbitTab",
    title: request.title,
    amount: `${request.amount} XLM`,
    recipient: request.recipient,
    memo: request.memo,
    network: request.network,
    status: "paid",
    txHash: payment.transaction_hash,
    payer: payment.from,
    paidAmount: `${payment.amount} XLM`,
    ledger: payment.ledger ?? null,
    explorer: NETWORKS[request.network].explorerTx + payment.transaction_hash,
  };
}

export function summarize(requests) {
  const paid = requests.filter((r) => r.status === "paid");
  const pending = requests.filter((r) => r.status !== "paid");
  const sum = (list) => list.reduce((total, r) => total + Number(r.amount), 0);
  return {
    count: requests.length,
    paidCount: paid.length,
    pendingCount: pending.length,
    paidTotal: sum(paid),
    pendingTotal: sum(pending),
  };
}
