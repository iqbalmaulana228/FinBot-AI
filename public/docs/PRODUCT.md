# FinBot AI — Product Requirements

## Product statement
FinBot AI is a personal-finance workspace that captures income, expenses, and transfers through WhatsApp and a manual web ledger. Gemini interprets natural-language commands. Backend services validate every proposed operation before the shared PostgreSQL ledger changes.

## Actors
- End user: owns wallets, categories, transactions, budgets, reports, and a linked WhatsApp number.
- Meta WhatsApp Cloud API: delivers inbound messages and accepts outbound replies.
- Gemini: proposes structured intent and transaction fields; it has no direct database privileges.
- FinBot backend: authorizes, validates, writes, audits, and computes financial values.

## MVP capabilities
1. Passwordless email-code sign-in.
2. Per-user wallet and category defaults.
3. Manual create, edit, soft-delete, and restore of income, expense, and transfer records.
4. WhatsApp number linking with one-time code.
5. Signed Meta webhook, message deduplication, deferred processing, and reply delivery.
6. Gemini command parsing with labelled demo fallback when provider setup is incomplete.
7. WhatsApp commands for create, update, delete, search, balance, and current-month report.
8. Explicit confirmation code for WhatsApp update/delete operations.
9. Monthly budgets, reports, CSV export, and audit history API.

## Explicit boundaries
- IDR only; all amounts are integer Rupiah.
- Personal finance; no shared household ledger or business accounting in this release.
- No bank-feed or open-banking integration.
- Text-based WhatsApp input only. Image receipts and voice notes are not enabled.
- Transfer is fully supported through the web ledger. AI transfer phrasing currently asks the user to complete the entry in the web ledger.
- No claim of SOC 2, ISO 27001, penetration-test completion, or financial-institution certification.

## Primary success criteria
- One valid inbound WhatsApp message creates at most one transaction.
- The web and WhatsApp interfaces use the same transaction service and database.
- No financial write occurs from an ambiguous update/delete request without user confirmation.
- Every transaction mutation writes an audit record.
- One end user cannot read or mutate another end user's rows.