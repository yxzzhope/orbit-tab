# OrbitTab — run instructions for judges

- Demo: open https://yxzzhope.github.io/orbit-tab/ and click
  "Run the one-click testnet demo". It funds fresh testnet accounts with
  Friendbot, pays a memo-coded request and reconciles it via Horizon.
- Local: `python3 -m http.server 8000`, then http://localhost:8000
- Tests: `node --test test/lib.test.mjs` (8 tests)
- Headless on-chain proof: `pip install stellar-sdk && python3 scripts/demo_tx.py`
- No environment variables, no secrets, no build step.
- Evidence tx (testnet): b13d29caa2432be7efe88741d728ab50223e1482aa69a7cd87ebddf8af534aff
