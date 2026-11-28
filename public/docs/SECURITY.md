# FinBot AI — Security Design & Audit

## Data and trust boundaries
- Browser input, WhatsApp message text, receipt/media payloads, and Gemini output are untrusted.
- Meta webhook signature is the authentication mechanism for inbound Meta events.
- End-user identity is resolved by platform authentication for web routes.
- WhatsApp identity is a verified phone-to-user mapping, not a user-supplied user ID.
- Gemini has no direct SQL, database credential, or transaction-write capability.

## Implemented controls
- Passwordless platform authentication; no application-owned password storage.
- Per-user table row-access declarations for wallets, categories, transactions, budgets, WhatsApp identity, pending actions, inbound messages, audit logs, and outbound messages.
- User-only API access for private finance endpoints.
- Raw-body HMAC verification of Meta POST webhook requests.
- Unique provider message ID for event and inbound-message deduplication.
- Scheduler-only processing route.
- Parameterized SQL queries.
- Server-side validation for amount, description, transaction type, date, wallet ownership, and category ownership.
- BIGINT amount storage in Rupiah.
- Soft delete and restoration.
- Optimistic version check during updates.
- Audit log entries for create/update/delete/restore.
- Eight-digit one-time WhatsApp link and destructive-action confirmation codes with expiry. A user has one active destructive-action confirmation at a time; five incorrect attempts expire the pending action.
- API credentials are declared as project secrets, never placed in browser JavaScript.
- External service errors are not returned verbatim to end users.
- Cache-Control no-store on private finance responses.

## Known limitations / go-live blockers
1. Configure Meta App Secret, verify token, access token, and phone number ID in project Setup before enabling the real webhook.
2. Configure the Google provider key for Gemini. Until then, command parsing may use the labelled demo parser.
3. Verify the Meta callback URL and subscribe to the WhatsApp `messages` field in the Meta app.
4. Run two-account RLS tests with separate real end-user sessions.
5. Test signature mismatch and duplicate `wamid` delivery using a signed test event.
6. Add production alerting, dead-letter inspection, outbound message retry, backup/restore evidence, and rate-limit monitoring before relying on this as the only financial record.
7. The current CSV export is browser-generated from records already loaded into the page; large historical exports should use a paginated server-side export.
8. Image receipts, audio, and media download/virus scanning are not enabled.
9. No independent penetration test has been performed. This is a design/implementation audit, not a certification.

## Incident response
- If Meta credentials leak: rotate the Meta token/secret in Meta and update project Setup.
- If Google provider credentials leak: rotate the Google AI key and update the managed AI connection.
- If a WhatsApp number is compromised: disconnect it in Settings, review inbound/audit history, then re-link a controlled number.
- If a transaction is changed incorrectly: inspect audit history and restore the transaction where possible.

## Release rule
Do not describe the app as production-secure or compliance-certified until the outstanding controls above have been implemented and independently tested.