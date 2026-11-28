export const access = "user";

export default async function (req, res) {
  const user = req.user;
  const email = String(user.email || "");
  const safeEmail = email.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.send(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="theme-color" content="#06102b">
  <meta name="description" content="FinBot AI — personal finance, recorded in the flow of conversation.">
  <title>FinBot AI — Finance Workspace</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/theme.css">
  <script>window.FINBOT_USER = { email: ${JSON.stringify(safeEmail)} };</script>
  <script src="/app.js" defer></script>
</head>
<body>
  <div id="app" class="app-shell">
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="/" aria-label="FinBot AI home">
        <span class="brand-mark"><span class="brand-mark-inner">F</span></span>
        <span class="brand-copy"><strong>FinBot <b>AI</b></strong><small>PERSONAL FINANCE</small></span>
      </a>
      <div class="connection-card">
        <span class="live-dot"></span><span class="connection-title">WhatsApp gateway</span>
        <span class="connection-state" id="wa-sidebar-state">Not connected</span>
      </div>
      <nav class="main-nav" aria-label="Main navigation">
        <span class="nav-caption">WORKSPACE</span>
        <button class="nav-link active" data-page="overview"><span class="nav-icon">◫</span>Overview</button>
        <button class="nav-link" data-page="transactions"><span class="nav-icon">▤</span>Transactions</button>
        <button class="nav-link" data-page="wallets"><span class="nav-icon">▣</span>Wallets</button>
        <button class="nav-link" data-page="budgets"><span class="nav-icon">◉</span>Budgets</button>
        <button class="nav-link" data-page="reports"><span class="nav-icon">⌁</span>Reports</button>
        <span class="nav-caption nav-caption-spaced">AUTOMATION</span>
        <button class="nav-link" data-page="assistant"><span class="nav-icon">✳</span>WhatsApp & AI</button>
        <button class="nav-link" data-page="settings"><span class="nav-icon">⚙</span>Settings</button>
      </nav>
      <div class="sidebar-bottom">
        <div class="sidebar-tip"><span class="tip-spark">✳</span><div><strong>Your finance, in context.</strong><p>Send a message. FinBot keeps the ledger tidy.</p></div></div>
        <div class="profile-row"><span class="avatar" id="avatar-initial">U</span><span class="profile-copy"><strong id="profile-email">${safeEmail}</strong><small>Personal workspace</small></span><button id="signout-btn" class="icon-button" title="Sign out" aria-label="Sign out">↗</button></div>
      </div>
    </aside>
    <main class="main-area">
      <header class="topbar">
        <div class="topbar-left"><button class="mobile-menu icon-button" id="mobile-menu" aria-label="Open navigation">☰</button><div><span class="eyebrow" id="page-eyebrow">YOUR MONEY, IN FOCUS</span><h1 id="page-title">Overview</h1></div></div>
        <div class="topbar-actions"><div class="today-chip" id="today-chip"></div><button class="button button-primary" id="quick-add"><span>＋</span> Add transaction</button></div>
      </header>
      <section class="content" id="page-content" aria-live="polite">
        <div class="loading-state"><span class="spinner"></span>Loading your finance workspace…</div>
      </section>
      <footer class="app-footer"><span>FINBOT AI</span><span>Private by design · Multi-currency workspace</span></footer>
    </main>
  </div>
  <div id="modal-root"></div>
  <div id="toast-root" class="toast-root" aria-live="polite"></div>
</body>
</html>`);
}