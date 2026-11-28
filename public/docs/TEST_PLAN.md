# FinBot AI — Test Plan

## Authentication
- Signed-out visitor opens `/` and is redirected to `/login`.
- Valid email code establishes a session.
- Sign-out invalidates the session.
- A second signed-in user sees only their own wallets, categories, transactions, budgets, messages, and audit history.

## Ledger
- Create income with integer Rupiah amount.
- Create expense with integer Rupiah amount.
- Create transfer between two distinct owned wallets.
- Reject zero, negative, fractional, unsafe, or excessive amounts.
- Reject wallet or category IDs owned by another user.
- Verify income adds to wallet balance.
- Verify expense subtracts from wallet balance.
- Verify transfer debits one wallet and credits the other without changing aggregate income or expense.
- Edit a transaction and verify version increment plus audit row.
- Delete a transaction and verify it is excluded from dashboard totals.
- Restore a deleted transaction and verify it returns to dashboard totals.
- Attempt stale concurrent edit and expect HTTP 409.

## AI command parser
- `makan siang 35rb tunai` creates one expense.
- `gaji masuk 8 juta` creates one income.
- `saldo saya` returns server-calculated wallet balances.
- Missing amount asks for clarification and writes no transaction.
- Unknown wallet does not silently choose a non-default wallet.
- AI output with unknown intent or malformed JSON cannot write data.
- Missing Gemini setup uses a visibly labelled demo parser.

## WhatsApp
- Valid Meta signature is accepted.
- Tampered signature returns 401.
- Duplicate provider message ID creates no duplicate transaction.
- Unlinked sender cannot create a transaction.
- Valid one-time link associates only the sending number with the account.
- Expired link code is rejected.
- Message received after link creates one inbound record and at most one transaction.
- Ambiguous update/delete asks for clarification.
- Revisions and deletions require `KONFIRMASI <8-digit-code>`.
- `BATAL <8-digit-code>` cancels the pending action.
- Five wrong confirmation codes expire the pending action.
- Worker failure is marked failed and may be retried up to five attempts.

## UI and accessibility
- Dashboard, transactions, wallets, budgets, reports, assistant, and settings render at desktop and mobile widths.
- All controls have labels or accessible names.
- Keyboard focus is visible.
- Tables remain horizontally scrollable on narrow screens.
- Reduced-motion preference is respected.
- User-generated description/category text is escaped before rendering.

## Release verification
- Run deployment dry-run.
- Deploy migrations on a non-production environment first if one exists.
- Verify each user route with a signed-in user and anonymous request.
- Inspect runtime logs after manual and webhook test flows.
- Conduct two-user RLS tests and a signed webhook replay test before enabling the service for real records.