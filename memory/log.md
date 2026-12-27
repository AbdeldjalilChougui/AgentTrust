---
tags:
  - memory
  - log
  - agenttrust
last_updated: 2026-12-27
---

# Log

- 2026-12-27 — 1.0.1: budget reserved before the PayPal hold, quote validation, failed capture releases the hold, single refund, 24h budget reset, placeholder check without AI; unit tests in `tests/`, `pnpm e2e` for the HTTP checks, CI ([[trust-engine]])
- 2026-11-09 — Public repo pushed; Render zero-config (RENDER_EXTERNAL_URL, VITE_API_URL fromService host, connect returns to calling origin) ([[web]])
- 2026-11-09 — Real PayPal sandbox verified: e2e 14/14 (authorize, capture, void, refund, tracking). Sandbox accounts must be US: DZ accounts fail every payment with COMPLIANCE_VIOLATION ([[paypal]])
- 2026-11-09 — Refocused on PayPal: everyday-commerce stores (hotels, subscriptions, flowers, freelancers, tickets), price-jump renewals, shipment tracking on capture, Agent Toolkit tool policy, webhooks, store payee; e2e 14/14 ([[stores]], [[paypal]])
- 2026-11-09 — Project created: trust engine, PayPal client+mock, storefronts, store kit, Gemini agent, MCP, web (AG Grid); e2e 13/13 in mock mode ([[trust-engine]])

Back to [[index]]
