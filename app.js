import {
  NETWORKS,
  buildReceipt,
  createRequest,
  decodeRequest,
  encodeRequest,
  makeMemoCode,
  matchPayment,
  summarize,
} from "./lib.js";

const STORAGE_KEY = "orbit-tab-requests-v1";
const $ = (selector) => document.querySelector(selector);

let requests = load();

function load() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
}

function setStatus(message, isError = false) {
  const el = $("#demoStatus");
  el.textContent = message;
  el.classList.toggle("error", isError);
}

function shareLink(request) {
  return `${location.origin}${location.pathname}#r=${encodeRequest(request)}`;
}

function render() {
  const stats = summarize(requests);
  $("#stats").innerHTML = [
    [stats.count, "requests"],
    [stats.paidCount, "paid & verified"],
    [`${stats.paidTotal.toFixed(2)} XLM`, "reconciled"],
    [stats.pendingCount, "awaiting payment"],
  ]
    .map(([value, label]) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`)
    .join("");

  $("#empty").style.display = requests.length ? "none" : "block";
  $("#requests").innerHTML = requests
    .map((request, index) => {
      const explorer = request.paidTx
        ? `<a href="${NETWORKS[request.network].explorerTx}${request.paidTx}" target="_blank" rel="noreferrer">View transaction ↗</a>`
        : "";
      return `<article class="request">
        <header>
          <h3>${escapeHtml(request.title)}</h3>
          <span class="badge ${request.status}">${request.status}</span>
        </header>
        <p class="meta">
          <strong>${request.amount} XLM</strong> · ${NETWORKS[request.network].label} ·
          memo <code>${request.memo}</code><br />
          to <code>${request.recipient}</code>
          ${request.note ? `<br />${escapeHtml(request.note)}` : ""}
          ${request.paidTx ? `<br />tx <code>${request.paidTx}</code>` : ""}
        </p>
        <div class="actions">
          <button class="small" data-action="copy" data-index="${index}">Copy share link</button>
          <button class="small" data-action="verify" data-index="${index}">Verify on Horizon</button>
          ${request.status === "paid" ? `<button class="small" data-action="receipt" data-index="${index}">Download receipt</button>` : ""}
          ${explorer}
        </div>
      </article>`;
    })
    .join("");
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[ch]));
}

async function horizonJson(network, path) {
  const response = await fetch(`${NETWORKS[network].horizon}${path}`);
  if (!response.ok) throw new Error(`Horizon ${response.status} for ${path}`);
  return response.json();
}

/**
 * Reconcile one request against Horizon: scan the recipient's recent payments
 * and require destination + native asset + amount + transaction memo to match.
 */
export async function verifyRequest(request) {
  const page = await horizonJson(
    request.network,
    `/accounts/${request.recipient}/payments?order=desc&limit=50`,
  );
  for (const payment of page._embedded.records) {
    if (payment.type !== "payment" || payment.to !== request.recipient) continue;
    const tx = await horizonJson(request.network, `/transactions/${payment.transaction_hash}`);
    const memo = tx.memo_type === "text" ? tx.memo : null;
    if (matchPayment(request, payment, memo)) {
      return { payment, receipt: buildReceipt(request, { ...payment, ledger: tx.ledger }) };
    }
  }
  return null;
}

async function verifyAndRender(index) {
  const request = requests[index];
  setStatus(`Checking Horizon for memo ${request.memo}…`);
  try {
    const result = await verifyRequest(request);
    if (result) {
      request.status = "paid";
      request.paidTx = result.payment.transaction_hash;
      request.receipt = result.receipt;
      save();
      setStatus(`Paid and verified. Transaction ${request.paidTx.slice(0, 12)}…`);
    } else {
      setStatus("No matching payment found yet. The memo, amount and destination must all match.");
    }
  } catch (error) {
    setStatus(`Verification failed: ${error.message}`, true);
  }
  render();
}

function downloadReceipt(request) {
  const blob = new Blob([JSON.stringify(request.receipt, null, 2)], { type: "application/json" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `orbit-tab-receipt-${request.memo}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}

$("#requestForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const data = new FormData(event.target);
  try {
    const request = createRequest({
      title: data.get("title"),
      amount: data.get("amount"),
      recipient: data.get("recipient"),
      note: data.get("note"),
      network: data.get("network"),
      memo: makeMemoCode(),
    });
    requests.unshift(request);
    save();
    render();
    navigator.clipboard?.writeText(shareLink(request));
    setStatus(`Request ${request.memo} created — share link copied.`);
    event.target.reset();
  } catch (error) {
    setStatus(error.message, true);
  }
});

$("#requests").addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const index = Number(button.dataset.index);
  const request = requests[index];
  if (button.dataset.action === "copy") {
    await navigator.clipboard.writeText(shareLink(request));
    setStatus("Share link copied.");
  } else if (button.dataset.action === "verify") {
    await verifyAndRender(index);
  } else if (button.dataset.action === "receipt") {
    downloadReceipt(request);
  }
});

/**
 * One-click end-to-end demo on testnet: fresh payer + payee, Friendbot
 * funding, a real payment with the request memo, then Horizon reconciliation.
 * Keys live only in this function's memory.
 */
async function runDemo() {
  const button = $("#demoBtn");
  button.disabled = true;
  try {
    setStatus("Loading Stellar SDK…");
    const StellarSdk = await import("@stellar/stellar-sdk");
    const server = new StellarSdk.Horizon.Server(NETWORKS.testnet.horizon);
    const payee = StellarSdk.Keypair.random();
    const payer = StellarSdk.Keypair.random();

    setStatus("Funding fresh testnet accounts with Friendbot…");
    for (const account of [payee, payer]) {
      const response = await fetch(`${NETWORKS.testnet.friendbot}?addr=${account.publicKey()}`);
      if (!response.ok) throw new Error(`Friendbot failed (${response.status})`);
    }

    const request = createRequest({
      title: "OrbitTab demo — design invoice",
      amount: "12.5",
      recipient: payee.publicKey(),
      memo: makeMemoCode(),
      note: "One-click testnet demo",
      network: "testnet",
    });
    requests.unshift(request);
    save();
    render();

    setStatus(`Paying ${request.amount} XLM with memo ${request.memo}…`);
    const payerAccount = await server.loadAccount(payer.publicKey());
    const tx = new StellarSdk.TransactionBuilder(payerAccount, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase: StellarSdk.Networks.TESTNET,
    })
      .addOperation(
        StellarSdk.Operation.payment({
          destination: payee.publicKey(),
          asset: StellarSdk.Asset.native(),
          amount: request.amount,
        }),
      )
      .addMemo(StellarSdk.Memo.text(request.memo))
      .setTimeout(120)
      .build();
    tx.sign(payer);
    const result = await server.submitTransaction(tx);

    setStatus("Payment submitted. Reconciling against Horizon…");
    const verified = await verifyRequest(request);
    if (!verified) throw new Error("payment submitted but reconciliation did not match yet — try Verify");
    request.status = "paid";
    request.paidTx = result.hash;
    request.receipt = verified.receipt;
    save();
    render();
    setStatus(`Demo complete: paid, reconciled, receipt ready. Tx ${result.hash.slice(0, 12)}…`);
  } catch (error) {
    setStatus(`Demo failed: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

$("#demoBtn").addEventListener("click", runDemo);

// Opening a share link imports the request so the payer sees what to pay.
if (location.hash.startsWith("#r=")) {
  try {
    const incoming = decodeRequest(location.hash.slice(3));
    if (!requests.some((r) => r.memo === incoming.memo && r.recipient === incoming.recipient)) {
      requests.unshift(incoming);
      save();
      setStatus(`Imported request ${incoming.memo}: pay ${incoming.amount} XLM to ${incoming.recipient} with memo ${incoming.memo}.`);
    }
  } catch {
    setStatus("That share link could not be read.", true);
  }
}

render();
