# FinBot AI — Architecture & Flows

## Runtime components
- Static frontend: `public/app.js` + `public/theme.css`
- Authenticated server-rendered shell: `pages/index.js`
- Passwordless auth: Hatchable end-user auth
- API routes: `api/*.js`
- Shared domain services: `lib/finance.js`, `lib/commands.js`, `lib/ai.js`, `lib/whatsapp.js`
- Persistence: Hatchable PostgreSQL
- AI: Google Gemini through the managed AI gateway
- Messaging: Meta WhatsApp Cloud API Graph API v27.0
- Deferred work: Hatchable scheduler, internal-only worker routes

## WhatsApp inbound flow
1. Meta sends GET webhook verification or POST message event.
2. GET compares configured verify token and returns the challenge.
3. POST verifies `X-Hub-Signature-256` against the original request bytes.
4. Each provider message ID is inserted into `webhook_events` with a unique constraint.
5. Duplicate IDs are acknowledged but not queued again.
6. A scheduler-only worker processes the event asynchronously.
7. The worker maps the sender's normalized phone number to one FinBot user.
8. Unlinked numbers receive linking instructions. A linked number enters the shared command service.
9. Gemini returns a structured proposal; backend validation and ownership checks remain authoritative.
10. A successful mutation and its audit row are committed together.
11. FinBot sends and records a WhatsApp reply.

## WhatsApp number linking
1. Signed-in user asks the web app for a one-time link code.
2. Backend stores only the SHA-256 digest and a ten-minute expiry.
3. User sends `LINK 12345678` (with their actual code) to the configured WhatsApp Business number.
4. Worker resolves the code, binds the sender number to the account, and consumes the pending code.
5. A WhatsApp identity is unique per user and per phone number.

## WhatsApp update/delete
1. Gemini detects intent and searches only the authenticated user's transactions.
2. Zero matches: request a more specific search.
3. Multiple matches: show candidate descriptions and ask the user to clarify.
4. One match: create a pending action and return an eight-digit (one-time) confirmation code.
5. User sends `KONFIRMASI 12345678` or `BATAL 12345678`.
6. Backend hashes the code and checks user, pending state, and expiry before executing.
7. Transaction mutation and audit entry are committed together.

## Manual web flow
The dashboard calls the same `lib/finance.js` transaction service used by the WhatsApp command processor. Manual operations therefore share validation, optimistic version checks, soft-delete behavior, and audit records.

## Financial calculation rules
- Income increases a wallet.
- Expense decreases a wallet.
- Transfer decreases the source wallet and increases the destination wallet.
- Transfer is excluded from income and expense reports.
- Dashboard totals are calculated from posted transactions; deleted transactions are excluded.
- Amounts are stored as BIGINT Rupiah.

## Use case diagram
```mermaid
flowchart LR
  U[End user] --> WA[WhatsApp]
  U --> WEB[FinBot web app]
  WA --> C1((Record income or expense))
  WA --> C2((Search transaction))
  WA --> C3((Revise transaction))
  WA --> C4((Delete transaction))
  WA --> C5((Ask balance or report))
  WEB --> C6((Manual CRUD))
  WEB --> C7((Manage wallets and categories))
  WEB --> C8((Set budgets))
  WEB --> C9((View reports and audit))
  META[Meta Cloud API] --> WH[Signed webhook]
  WH --> AI[Gemini intent parser]
  AI --> VAL[Backend validation]
  VAL --> DB[(PostgreSQL ledger)]
  C1 --> DB
  C2 --> DB
  C3 --> DB
  C4 --> DB
  C5 --> DB
  C6 --> DB
  C7 --> DB
  C8 --> DB
  C9 --> DB
```