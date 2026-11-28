# FinBot AI

Personal finance workspace with a responsive web dashboard, shared transaction ledger, WhatsApp Cloud API integration, and Gemini-powered natural-language commands.

**Live application:** https://finbot-ai.hatchable.site  
**Hosting:** Hatchable  
**Runtime:** Hatchable serverless JavaScript + PostgreSQL
<img width="1873" height="942" alt="image" src="https://github.com/user-attachments/assets/4438d7e4-2c8c-4e71-9151-ab7083da313f" />
<img width="1522" height="885" alt="image" src="https://github.com/user-attachments/assets/c1c6205b-7039-49b1-bacd-8bd100370a29" />
<img width="1488" height="939" alt="image" src="https://github.com/user-attachments/assets/24ef16c4-aebf-4bc3-bf18-0e4b1bd8c5c4" />



## Features

- Passwordless email sign-in with optional passkey support.
- Dashboard with total wallet balance, monthly income/expense, net cash flow, and weekly trend.
- Income, expense, and inter-wallet transfer ledger.
- Wallets for cash, bank accounts, and e-wallets.
- Category-based budgets and spending reports.
- Search, filtering, CSV export, soft delete, and restore.
- Shared command service for web and WhatsApp transaction capture.
- Gemini intent parsing with a clearly labelled basic demo-parser fallback.
- WhatsApp one-time account linking, signed webhook, deduplication, and queued message processing.
- Confirmation codes for WhatsApp transaction edits and deletions.
- Audit history for ledger mutations.
- User-scoped data access and server-side input validation.

## Project structure

```text
api/
  ai/command.js
  finance/
  jobs/
  transactions/
  whatsapp/
  audit.js
  budgets.js
  categories.js
  health.js
  wallets.js
lib/
  ai.js
  commands.js
  finance.js
  whatsapp.js
migrations/
  0001_finbot_core.sql
pages/
  index.js
public/
  app.js
  login.html
  theme.css
  docs/
hatchable.toml
```

## Hosting and deployment

This repository contains the Hatchable project source. It is not a standalone Node.js app and does not use a local build step. The `hatchable` SDK and the platform's file-based routing are provided by Hatchable.

To deploy a copy:

1. Create a Hatchable project.
2. Copy the source files and migration into that project.
3. Deploy the project from Hatchable.
4. Configure the project secrets and Google AI provider in its Setup page.
5. Configure the Meta WhatsApp webhook callback and subscribe to the `messages` field.

## Required provider setup

### Gemini

The project declares the Google provider under `[ai]`. Connect a Google Gemini API key through Hatchable's AI provider setup. Without a configured provider key, the app uses a limited demo parser; it must not be treated as Gemini-backed AI.

### WhatsApp Cloud API

Set these project secrets through Hatchable Setup:

- `META_APP_SECRET`
- `WHATSAPP_VERIFY_TOKEN`
- `WHATSAPP_ACCESS_TOKEN`
- `WHATSAPP_PHONE_NUMBER_ID`

Webhook callback:

```text
https://<your-hatchable-domain>/api/whatsapp/webhook
```

The app verifies Meta's `X-Hub-Signature-256` header against the raw request body. A WhatsApp user links their number by generating a code in Settings and sending `LINK <code>` to the business number.

## Security notes

- Do not commit API keys, webhook secrets, access tokens, user data, or database exports.
- App-internal secrets are declared by name in `hatchable.toml` and read server-side using Hatchable's configuration API.
- User-facing finance routes require an authenticated end user.
- The WhatsApp worker is scheduler-only.
- Webhook events are deduplicated by provider message ID.
- Gemini output is treated as untrusted structured input and validated server-side.
- This project has not undergone an independent penetration test or compliance certification.

## Documentation

- [Product requirements](public/docs/PRODUCT.md)
- [Architecture](public/docs/ARCHITECTURE.md)
- [Design system](public/docs/DESIGN.md)
- [Security notes](public/docs/SECURITY.md)
- [Test plan](public/docs/TEST_PLAN.md)

## Known MVP boundaries

- Currency is IDR only.
- WhatsApp input currently supports text messages; receipt images and voice notes are not enabled.
- Transfers are supported in the web ledger. WhatsApp transfer phrasing directs the user to finish the entry in the web app.
- Production activation requires the owner's provider credentials and visibility configuration.
