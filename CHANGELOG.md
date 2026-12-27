# Changelog

## 1.0.1 (2026-12-27)

### Fixed
- Purchases made at the same time could together go over the daily limit or a store's budget. The budget is now taken before PayPal is asked for the hold, and given back if the hold is refused (#1).
- A quote without a valid amount (missing, text, zero, negative) or with an HTTP error passed the rules. It now fails before PayPal is called (#2).
- When a capture failed, the money stayed on hold and the budget stayed used. The hold is now released (#3).
- Two refund requests for the same purchase at the same time gave the budget back twice (#4).
- After 24 hours the budget shown to the agent and the owner was still yesterday's, and the first purchase of a new day never got its budget back when it was voided (#5).
- Without AI, a placeholder delivery ("lorem ipsum", "coming soon", an empty file list) was accepted and paid. A good delivery with `"error": null` was rejected (#6).

### Added
- Unit tests (`pnpm test`) and CI. The end-to-end checks moved to `pnpm e2e`.

## 1.0.0 (2026-11-09)

The version built for the PayPal AI Hackathon.
