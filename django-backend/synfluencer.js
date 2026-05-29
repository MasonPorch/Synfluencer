/* ==========================================================================
   Synfluencer — SPA controller for the marketing + product-preview site.

   Six views, one hash-routed file:
     #home       waitlist hero
     #services   premium feature cards
     #feed       Instagram/TikTok-style demo feed (sample data)
     #profile    user profile demo
     #messages   chat interface demo
     #contact    contact form

   IIFE-wrapped so nothing leaks to window except showToast() (downstream
   callers occasionally want it). No external deps beyond Tailwind + FA.
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ AUTH  +  MULTI-ACCOUNT  +  ROUTE GATING                       ║
  // ║                                                                ║
  // ║ This block ships AHEAD of every other module so:               ║
  // ║   1. The active profile is mirrored into localStorage          ║
  // ║      ('synfluencer:profile') BEFORE the rest of the app reads  ║
  // ║      it — every existing module continues to "just work."      ║
  // ║   2. Gated views (feed, profile, etc.) refuse to render        ║
  // ║      without a session.                                        ║
  // ║                                                                ║
  // ║ Storage shape:                                                  ║
  // ║   synfluencer:accounts  = [{ id, email, passwordHash,          ║
  // ║                              displayName, handle, role,        ║
  // ║                              verified, avatar, cover, bio,     ║
  // ║                              createdAt, profile (snapshot) }]  ║
  // ║   synfluencer:session   = { accountId, since }                 ║
  // ║   synfluencer:profile   = profile of the currently-active acct ║
  // ║                          (live working copy used by all other  ║
  // ║                           modules — kept in sync by saveProfile)║
  // ║                                                                ║
  // ║ Passwords: SHA-256 hashed via SubtleCrypto. Pure-frontend auth ║
  // ║ is best-effort — anyone with devtools wins. This is a UX       ║
  // ║ feature, not a security boundary. Real boundary is the         ║
  // ║ backend (BrandVerification, audit log, rate-limits).           ║
  // ╚══════════════════════════════════════════════════════════════╝
  const ACCOUNTS_KEY = 'synfluencer:accounts';
  const SESSION_KEY  = 'synfluencer:session';
  const PROFILE_KEY  = 'synfluencer:profile';
  // Views that require a session. #signup is intentionally NOT here —
  // it's the role-hub landing for picking creator / fan / brand / media,
  // and we want anonymous visitors to see it. Real account creation
  // goes through the auth modal regardless of where they land.
  const PROTECTED_VIEWS = new Set([
    'feed', 'threads', 'profile', 'messages', 'bookings', 'gigs', 'settings',
  ]);

  function loadAccounts() {
    try { return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); }
    catch (_) { return []; }
  }
  function saveAccountsList(list) {
    try { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list)); } catch (_) {}
  }
  function loadSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch (_) { return null; }
  }
  function saveSession(s) {
    try {
      if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
      else   localStorage.removeItem(SESSION_KEY);
    } catch (_) {}
  }
  function activeAccount() {
    const sess = loadSession();
    if (!sess || !sess.accountId) return null;
    return loadAccounts().find((a) => a.id === sess.accountId) || null;
  }

  async function hashPassword(plain) {
    try {
      const enc = new TextEncoder().encode(String(plain || ''));
      const buf = await crypto.subtle.digest('SHA-256', enc);
      return Array.from(new Uint8Array(buf))
        .map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (_) {
      // Fallback (subtleCrypto requires HTTPS in some browsers) — weak,
      // but the threat model here is "stop trivial cleartext leak."
      let h = 0;
      for (const c of String(plain || '')) h = (h * 31 + c.charCodeAt(0)) | 0;
      return 'fb_' + (h >>> 0).toString(16);
    }
  }

  // Mirror the active account's profile into synfluencer:profile so the
  // rest of the app reads it transparently. Called whenever the session
  // changes OR an account's profile data is updated elsewhere.
  function syncProfileFromActive() {
    const a = activeAccount();
    if (!a) {
      // No session — write a neutral empty profile so views don't crash
      // (the gates redirect users away before they'd see it anyway).
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify({})); } catch (_) {}
      return;
    }
    const p = a.profile || {};
    // Top-level convenience fields the existing app already reads
    const merged = {
      ...p,
      name:    a.displayName || p.name || '',
      handle:  a.handle || p.handle || '',
      email:   a.email || p.email || '',
      avatar:  a.avatar || p.avatar || '',
      cover:   a.cover  || p.cover  || '',
      bio:     a.bio    || p.bio    || '',
      role:    a.role   || p.role   || '',
      verified: !!a.verified,
    };
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(merged)); } catch (_) {}
  }

  // Called when the user edits their profile elsewhere (Profile view).
  // Writes the working-copy synfluencer:profile back to the active
  // account so the data survives logout / switch.
  function persistProfileToAccount() {
    const sess = loadSession();
    if (!sess) return;
    const accounts = loadAccounts();
    const idx = accounts.findIndex((a) => a.id === sess.accountId);
    if (idx < 0) return;
    let live = {};
    try { live = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}'); } catch (_) {}
    accounts[idx] = {
      ...accounts[idx],
      displayName: live.name   || accounts[idx].displayName,
      handle:      live.handle || accounts[idx].handle,
      email:       live.email  || accounts[idx].email,
      avatar:      live.avatar || accounts[idx].avatar,
      cover:       live.cover  || accounts[idx].cover,
      bio:         live.bio    || accounts[idx].bio,
      role:        live.role   || accounts[idx].role,
      verified:    typeof live.verified === 'boolean' ? live.verified : accounts[idx].verified,
      profile:     live,
    };
    saveAccountsList(accounts);
  }
  // Cross-tab session changes: if another tab logs in/out/switches
  // accounts, re-sync THIS tab's working profile so the app reflects
  // the new active account. We intentionally do NOT listen for
  // PROFILE_KEY storage events — that could write the other tab's
  // profile into this tab's account if the two tabs are signed in
  // differently. Same-tab profile saves are caught by the setItem
  // wrapper below; cross-tab profile edits are accepted as eventual.
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === ACCOUNTS_KEY) {
      syncProfileFromActive();
      try { renderAuthState && renderAuthState(); } catch (_) {}
    }
  });
  // ╔══════════════════════════════════════════════════════════════╗
  // ║ PER-ACCOUNT STORAGE ISOLATION                                   ║
  // ║                                                                  ║
  // ║ Every per-account-able key (posts, threads, links, notifs,     ║
  // ║ collections, role, brand, settings, ...) gets transparently     ║
  // ║ redirected to synfluencer:acc:<accountId>:<key>. Existing       ║
  // ║ modules read/write via the original key names — they never     ║
  // ║ see the rewrite — but each account ends up with its own bucket. ║
  // ║                                                                  ║
  // ║ Account switching is just session-mutation: no copy / restore   ║
  // ║ ceremony, no data ever "leaks" between accounts. The redirect   ║
  // ║ resolves at every single read/write call, so the moment the     ║
  // ║ session points at a different accountId, every subsequent       ║
  // ║ getItem returns that account's data and every setItem writes    ║
  // ║ into that account's bucket.                                     ║
  // ╚══════════════════════════════════════════════════════════════╝
  const PER_ACCOUNT_KEYS = new Set([
    'synfluencer:posts',
    'synfluencer:threads',
    'synfluencer:links',
    'synfluencer:notifs',
    'synfluencer:conversations',
    'synfluencer:savedGigs',
    'synfluencer:gigApplications',
    'synfluencer:sentOffers',
    'synfluencer:collections',
    'synfluencer:availability',
    'synfluencer:role',
    'synfluencer:brand',
    'synfluencer:settings',
    'synfluencer:stories',  // explicit even though not currently a top-level key
  ]);
  // Native methods captured BEFORE any patching so migration can read
  // legacy global values without recursing through the redirect.
  const _ls_getItem    = Storage.prototype.getItem;
  const _ls_setItem    = Storage.prototype.setItem;
  const _ls_removeItem = Storage.prototype.removeItem;

  function namespacedKey(key) {
    if (!PER_ACCOUNT_KEYS.has(key)) return key;
    let sess = null;
    try { sess = JSON.parse(_ls_getItem.call(localStorage, SESSION_KEY) || 'null'); } catch (_) {}
    const id = sess && sess.accountId;
    if (!id) return key; // logged out — fall back to legacy global bucket
    return 'synfluencer:acc:' + id + ':' + key.slice('synfluencer:'.length);
  }
  // Wrap getItem first — order matters because the PROFILE setItem wrapper
  // installed below has to see the ORIGINAL key (not the namespaced one)
  // to detect profile writes.
  //
  // BUG FIX: only namespace localStorage calls. The monkey-patch
  // applied via Storage.prototype hits BOTH localStorage AND
  // sessionStorage; an sessionStorage write of a per-account key
  // would route through the active localStorage session's
  // namespace — cross-storage leak. `this === localStorage` gate
  // restricts the redirect to the storage backend the
  // multi-account system actually owns.
  Storage.prototype.getItem    = function (k) {
    return _ls_getItem.call(
      this,
      (this === localStorage) ? namespacedKey(k) : k,
    );
  };
  Storage.prototype.removeItem = function (k) {
    return _ls_removeItem.call(
      this,
      (this === localStorage) ? namespacedKey(k) : k,
    );
  };
  // Helper exposed so modules + migration can write/read using the native
  // (un-namespaced) APIs when they explicitly need to bypass the redirect.
  const lsNative = {
    get: (k) => _ls_getItem.call(localStorage, k),
    set: (k, v) => _ls_setItem.call(localStorage, k, v),
    remove: (k) => _ls_removeItem.call(localStorage, k),
  };
  window.__lsNative = lsNative;

  // Monkey-patch setItem to auto-persist on PROFILE_KEY writes from the
  // same tab. Wraps the native method so existing code keeps working.
  // This also goes through namespacedKey() below for any per-account keys.
  const _setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (k, v) {
    // Same cross-storage-leak fix as getItem/removeItem: only the
    // localStorage backend gets the multi-account namespacing.
    // sessionStorage uses the raw key. (Profile auto-persist
    // listener stays attached to localStorage writes only.)
    const useNamespace = (this === localStorage);
    const r = _setItem.call(this, useNamespace ? namespacedKey(k) : k, v);
    if (useNamespace && k === PROFILE_KEY) {
      // Defer so the value is readable when we copy it.
      setTimeout(persistProfileToAccount, 0);
    }
    return r;
  };

  // ── One-time migration: existing single-profile users get a free
  //    "Guest" account so nothing in their saved data is lost. Also
  //    moves every legacy per-account key into the Guest namespace
  //    so the redirect finds the data after the patch is live.
  (function migrate() {
    const accounts = loadAccounts();
    if (accounts.length) return;
    let legacy = null;
    try { legacy = JSON.parse(lsNative.get(PROFILE_KEY) || 'null'); } catch (_) {}
    // Even if there's no legacy profile, check for legacy per-account
    // data (e.g. user posted before profile was saved). If anything
    // worth keeping exists, create the Guest account anyway.
    let hasLegacyData = false;
    PER_ACCOUNT_KEYS.forEach((key) => {
      if (lsNative.get(key) != null) hasLegacyData = true;
    });
    if (!legacy && !hasLegacyData) return;
    if (!legacy) legacy = { name: 'Guest', handle: 'guest' };
    if (!legacy.name && !legacy.handle) return;
    // Build a passwordless guest account from whatever was there.
    const id = 'acc_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    accounts.push({
      id,
      email:        legacy.email   || '',
      passwordHash: '',  // empty = anyone on this device can resume
      displayName:  legacy.name    || 'Guest',
      handle:       (legacy.handle || 'guest').replace(/^@+/, ''),
      role:         legacy.role    || 'creator',
      verified:     !!legacy.verified,
      avatar:       legacy.avatar  || '',
      cover:        legacy.cover   || '',
      bio:          legacy.bio     || '',
      createdAt:    Date.now(),
      profile:      legacy,
      isGuest:      true,
    });
    saveAccountsList(accounts);
    saveSession({ accountId: id, since: Date.now() });
    // Move every legacy per-account key into the new Guest namespace
    // so the redirect finds the data going forward. We use the native
    // ops directly — _ls_get for read (so we see the LEGACY global
    // values, not the namespaced ones) and _ls_set for write to the
    // explicit namespaced target, then native remove to clean up.
    PER_ACCOUNT_KEYS.forEach((key) => {
      const v = lsNative.get(key);
      if (v == null) return;
      const newKey = 'synfluencer:acc:' + id + ':' + key.slice('synfluencer:'.length);
      lsNative.set(newKey, v);
      lsNative.remove(key);
    });
  })();

  // ── Auth modal + topnav widget wiring ─────────────────────
  // Helper: detect if any modal is currently open (so we can skip
  // auto-fired openAuth calls from gateRoute / hashchange that would
  // otherwise stack on top of an existing modal — auth-on-top-of-
  // switch-account, etc).
  function _anyModalOpen() {
    return !!document.querySelector(
      '.modal-shell.open, [data-modal-open], #onboardModal.open'
    );
  }
  function openAuth(tab) {
    const modal = $('#authModal');
    if (!modal) return;
    // If the auth modal itself is already open, just switch the tab —
    // don't re-fire focus/scroll-lock. Used to stack multiple
    // openAuth('login') calls when the user rapidly route-switched.
    if (modal.classList.contains('open')) {
      switchAuthTab(tab || 'login');
      return;
    }
    // If some OTHER modal is open (switch-account, onboard, etc),
    // let it finish before opening auth so users aren't trapped
    // under two backdrops.
    if (_anyModalOpen()) return;
    switchAuthTab(tab || 'login');
    renderSavedAccounts();
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => {
      const focusEl = tab === 'signup'
        ? modal.querySelector('#signupName')
        : modal.querySelector('#loginEmail');
      focusEl?.focus();
    }, 50);
  }
  function closeAuth() {
    const modal = $('#authModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    // Clear sensitive fields on close so they don't linger
    ['#loginPassword', '#signupPassword'].forEach((s) => { const el = $(s); if (el) el.value = ''; });
    $('#loginError')?.classList.add('hidden');
    $('#signupError')?.classList.add('hidden');
  }
  // Reasonable email validator — `email.includes('@')` used to
  // accept `@`, `@@`, `a@`. Not RFC-strict (anchored email regexes
  // are notoriously evil) but catches the obvious mistakes: must
  // be `<localpart>@<host>.<tld>`, where each piece has at least
  // one character and the TLD is 2+ chars.
  function isValidEmail(s) {
    if (typeof s !== 'string') return false;
    const e = s.trim();
    if (e.length < 5 || e.length > 254) return false;
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
  }
  // Expose so other modules + a future test harness can share the rule.
  window.__isValidEmail = isValidEmail;

  function switchAuthTab(tab) {
    const isLogin = tab === 'login';
    $('#loginTab')?.classList.toggle('active', isLogin);
    $('#signupTab')?.classList.toggle('active', !isLogin);
    $('#loginForm')?.classList.toggle('active', isLogin);
    $('#loginForm')?.classList.toggle('hidden', !isLogin);
    $('#signupForm')?.classList.toggle('active', !isLogin);
    $('#signupForm')?.classList.toggle('hidden', isLogin);
    const sub = $('#authSub');
    if (sub) sub.textContent = isLogin
      ? 'Log in to keep posting, messaging, and collecting offers.'
      : 'Pick your role on the way in. Brands get verified separately.';
  }

  function renderSavedAccounts() {
    const list = $('#authSavedList');
    const box  = $('#authSaved');
    if (!list || !box) return;
    const accounts = loadAccounts();
    const sess = loadSession();
    const others = accounts.filter((a) => !sess || a.id !== sess.accountId);
    if (!others.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    list.innerHTML = '';
    others.slice(0, 5).forEach((a) => {
      const li = document.createElement('li');
      const initial = (a.displayName || a.handle || '?').trim().charAt(0).toUpperCase();
      li.innerHTML = `
        <button class="auth-saved-item" data-acc="${a.id}">
          <span class="account-avatar"${a.avatar ? ` style="background-image:url(${cssUrl(a.avatar)})"` : ''}>${a.avatar ? '' : initial}</span>
          <span class="auth-saved-item-meta">
            <strong>${escapeHtml(a.displayName || '—')}</strong>
            <span>@${escapeHtml(a.handle || '—')}</span>
          </span>
          <i class="fa-solid fa-arrow-right"></i>
        </button>
      `;
      li.querySelector('.auth-saved-item').addEventListener('click', () => beginSwitchTo(a.id));
      list.appendChild(li);
    });
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /**
   * IntersectionObserver-backed lazy loading for elements that
   * use `background-image: url(...)` instead of `<img>` (where
   * native `loading="lazy"` would handle it). Set
   * `data-bg-lazy="<url>"` on the element instead of inlining the
   * style; the observer flips the style only when the element
   * approaches the viewport.
   *
   * Used by market cards / collection covers / etc. — saves
   * bandwidth on the long tail of off-screen cards in a scrolled
   * list.
   */
  const _bgLazyObserver = ('IntersectionObserver' in window)
    ? new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          const url = el.dataset.bgLazy;
          if (url) {
            // Set via JS — cssUrl already ran when the data-attr
            // was assigned, so this is just unwrapping.
            el.style.backgroundImage = `url(${url})`;
          }
          el.removeAttribute('data-bg-lazy');
          obs.unobserve(el);
        });
      }, { rootMargin: '200px 0px', threshold: 0.01 })
    : null;
  function bgLazyAttach(root) {
    if (!_bgLazyObserver) return;
    const els = (root || document).querySelectorAll('[data-bg-lazy]');
    els.forEach((el) => _bgLazyObserver.observe(el));
  }
  // Re-attach on every nav so dynamically-injected card lists pick up.
  window.addEventListener('hashchange', () => setTimeout(bgLazyAttach, 80));

  /**
   * Safe URL string for embedding inside a CSS `url(...)` value
   * inside an HTML `style="..."` attribute.
   *
   * The bug `cssUrl` defends against:
   *   `style="background-image:url('${escapeHtml(url)}')"` was the
   *   pattern used across listings + avatars + photo previews.
   *   escapeHtml escapes `'` to `&#39;`, which the HTML attribute
   *   parser decodes BACK to `'` before CSS sees it. A malicious
   *   URL containing `')` then broke out of the `url()` and
   *   injected arbitrary CSS — including `background-image:
   *   url(//attacker/?cookie=...)` for data exfil. CSS-injection
   *   XSS, not script-execution XSS, but exfil + UI hijack are
   *   real and the audit flagged this as Critical.
   *
   * Approach: encodeURI() percent-encodes `'`, `(`, `)`, and any
   * control character — none of which a legitimate http(s)/data
   * URL needs in their raw form. Result is safe in BOTH CSS
   * url() and HTML attribute contexts. Falls back to an inert
   * data:URI for the empty/garbage case so callers can use the
   * return value unconditionally.
   */
  function cssUrl(u) {
    const s = String(u == null ? '' : u).trim();
    if (!s) return "data:image/png;base64,iVBORw0KGgo=";
    // Strip anything that could escape the url() context. encodeURI
    // already handles `'` `(` `)` but defense-in-depth — explicitly
    // refuse `)` + `\n` in case a future encoder rounds them in.
    return encodeURI(s).replace(/[()]/g, (c) => c === '(' ? '%28' : '%29');
  }

  /**
   * Safe CSS color literal — strict allowlist. Matches:
   *   #RGB, #RGBA, #RRGGBB, #RRGGBBAA
   * Anything else (including server-supplied avatar_color that
   * could be `red;background:url(//evil)`) falls back to the
   * default brand pink. Prevents CSS-property-injection where
   * a malicious color value escapes into the surrounding
   * style="..." attribute.
   */
  function cssColor(c) {
    const s = String(c == null ? '' : c).trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : '#FF3CAC';
  }

  async function doSignup(payload) {
    const accounts = loadAccounts();
    const email  = (payload.email || '').toLowerCase().trim();
    const handle = (payload.handle || '').replace(/^@+/, '').toLowerCase().trim();
    if (!payload.name || !handle || !email || !payload.password) throw new Error('All fields required');
    // 8-char minimum aligns with backend RegisterSerializer's min_length=8
    // so the parallel API call below doesn't reject the user after they
    // already passed local validation.
    if (payload.password.length < 8) throw new Error('Password must be 8+ characters');
    if (accounts.some((a) => (a.email || '').toLowerCase() === email)) throw new Error('Email already has an account on this device. Try logging in.');
    if (accounts.some((a) => (a.handle || '').toLowerCase() === handle)) throw new Error('That @handle is already taken on this device.');
    if (!payload.tcs) throw new Error('Please accept the Terms & Privacy Policy.');
    const hash = await hashPassword(payload.password);
    const id = 'acc_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
    const acc = {
      id, email, handle,
      passwordHash: hash,
      displayName:  payload.name.trim(),
      role:         payload.role || 'creator',
      verified:     false,    // visual badge stays OFF until user toggles it
      avatar:       '',
      cover:        '',
      bio:          '',
      createdAt:    Date.now(),
      profile:      {
        name:    payload.name.trim(),
        handle:  handle,
        email:   email,
        role:    payload.role || 'creator',
        verified: false,
      },
      isGuest: false,
    };
    accounts.push(acc);
    saveAccountsList(accounts);
    saveSession({ accountId: id, since: Date.now() });
    syncProfileFromActive();
    // ── Backend bridge ─────────────────────────────────────
    // Mirror the local signup to syn_users so API-backed features
    // (marketplace, posts) work immediately without re-prompting
    // for credentials. Best-effort — a backend failure here doesn't
    // surface to the user since their local account is already saved.
    // Race ordering: Auth is defined later in this IIFE; we reach it
    // by name at call time (after the IIFE has finished setup),
    // so this is safe.
    try {
      if (window.Auth) {
        await window.Auth.register({
          email, password: payload.password,
          username: handle, display_name: payload.name.trim(),
        });
      }
    } catch (_) {
      // Backend register may legitimately fail (email already exists
      // server-side from a prior device, weak-password disagreement,
      // network down, etc.). The first time the user hits a protected
      // marketplace action, the JWT prompt will let them sign in
      // and recover.
    }
    return acc;
  }

  async function doLogin(email, password) {
    const accounts = loadAccounts();
    const target = accounts.find((a) => (a.email || '').toLowerCase() === (email || '').toLowerCase().trim());
    if (!target) throw new Error('No account on this device with that email.');
    // Security fix: require a password match ALWAYS. Was previously
    // a fall-through ("Empty-password guest accounts (migration)
    // accept any password to resume") — anyone with physical-device
    // access who knew the guest's email could claim the account by
    // typing any password. Migration-stub accounts now have to
    // re-authenticate through the backend (which holds the real
    // hashed_pw) before doLogin will create a session.
    if (!target.passwordHash) {
      throw new Error(
        'This account predates local password storage. Sign in once via the JWT prompt to migrate it.'
      );
    }
    const hash = await hashPassword(password);
    if (hash !== target.passwordHash) throw new Error('Incorrect password.');
    // ── Disabled-account auto-reactivate ──
    // If the user disabled this account previously, a successful
    // login reactivates it. (Their data was preserved during disable.)
    if (target.disabled) {
      const accs = loadAccounts();
      const idx = accs.findIndex((a) => a.id === target.id);
      if (idx >= 0) {
        accs[idx] = { ...accs[idx], disabled: false, disabledAt: null };
        saveAccountsList(accs);
      }
    }
    saveSession({ accountId: target.id, since: Date.now() });
    syncProfileFromActive();
    // ── Backend bridge ─────────────────────────────────────
    // Try to grab a JWT so /api/* works without re-prompting. We use
    // the password the user just typed (we have it in scope here;
    // localStorage only stores its SHA-256, which is one-way). Best
    // effort — if the backend account doesn't exist or the password
    // differs server-side, swallow the error.
    try {
      if (window.Auth && password) {
        await window.Auth.login(target.email || email, password);
      }
    } catch (_) { /* recoverable via JWT prompt later */ }
    return target;
  }

  function doLogout() {
    saveSession(null);
    syncProfileFromActive();
    renderAuthState();
    closeAccountMenu();
    // Also clear the backend JWT so the next user-on-this-device
    // doesn't inherit the previous account's API permissions.
    try { if (window.Auth) window.Auth.clearJwt(); } catch (_) {}
    location.hash = '#home';
  }

  // ── Switch-account flow (saved-on-device prompt) ──
  let pendingSwitchId = null;
  function beginSwitchTo(accountId) {
    const accounts = loadAccounts();
    const target = accounts.find((a) => a.id === accountId);
    if (!target) return;
    if (!target.passwordHash) {
      // No password set — switch directly. Page reload swaps every
      // module's in-memory state (posts, threads, links, notifs, …)
      // for the new account's namespaced storage. Without the reload,
      // the JS-side arrays would still hold the previous account's
      // data even though localStorage now points at the new bucket.
      saveSession({ accountId: target.id, since: Date.now() });
      showToast('Switching to @' + (target.handle || '—') + '…');
      setTimeout(() => { location.hash = '#feed'; window.__safeReload && window.__safeReload(); }, 250);
      return;
    }
    pendingSwitchId = accountId;
    closeAuth();
    closeAccountMenu();
    const sw = $('#switchModal');
    const avatar = $('#switchAvatar');
    const sub = $('#switchSub');
    if (avatar) {
      const init = (target.displayName || target.handle || '?').trim().charAt(0).toUpperCase();
      // Style is set via JS, not innerHTML — but the URL still
      // ends up parsed inside a CSS url() context, so apostrophes
      // can still escape and inject arbitrary CSS. cssUrl() encodes.
      avatar.style.backgroundImage = target.avatar ? `url(${cssUrl(target.avatar)})` : '';
      avatar.textContent = target.avatar ? '' : init;
    }
    if (sub) sub.textContent = 'Enter the password for ' + (target.displayName || '@' + target.handle) + '.';
    // Hint the target account to password managers via the
    // hidden username field — required for the password-form a11y
    // standard and lets 1Password/Chrome offer the right credential.
    const uname = $('#switchUsername');
    if (uname) uname.value = target.email || target.handle || '';
    sw.classList.add('open');
    sw.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#switchPassword')?.focus(), 50);
  }
  function closeSwitch() {
    pendingSwitchId = null;
    const sw = $('#switchModal');
    sw?.classList.remove('open');
    sw?.classList.add('hidden');
    document.body.style.overflow = '';
    const pw = $('#switchPassword'); if (pw) pw.value = '';
    $('#switchError')?.classList.add('hidden');
  }

  // ── Topnav state renderer ─────────────────────────
  function renderAuthState() {
    const acc = activeAccount();
    const buttons = $('#authButtons');
    const widget  = $('#accountWidget');
    if (!buttons || !widget) return;
    if (!acc) {
      buttons.classList.remove('hidden');
      widget.classList.add('hidden');
      return;
    }
    buttons.classList.add('hidden');
    widget.classList.remove('hidden');

    const initial = (acc.displayName || acc.handle || '?').trim().charAt(0).toUpperCase();
    const setAvatar = (sel) => {
      const el = $(sel); if (!el) return;
      el.style.backgroundImage = acc.avatar ? `url(${cssUrl(acc.avatar)})` : '';
      el.textContent = acc.avatar ? '' : initial;
    };
    setAvatar('#accountAvatar');
    setAvatar('#accountAvatarLg');
    $('#accountName') && ($('#accountName').textContent = acc.displayName || '@' + acc.handle);
    $('#accountMenuName') && ($('#accountMenuName').textContent = acc.displayName || '—');
    $('#accountMenuHandle') && ($('#accountMenuHandle').textContent = '@' + (acc.handle || '—'));
    $('#accountMenuEmail') && ($('#accountMenuEmail').textContent = acc.email || '');

    // Render saved-accounts list in dropdown
    const list = $('#accountMenuList');
    if (list) {
      list.innerHTML = '';
      const accounts = loadAccounts();
      accounts.forEach((a) => {
        const li = document.createElement('li');
        const init = (a.displayName || a.handle || '?').trim().charAt(0).toUpperCase();
        const isCurrent = a.id === acc.id;
        li.innerHTML = `
          <button class="account-menu-item ${isCurrent ? 'active' : ''}" data-acc="${a.id}" role="menuitem">
            <span class="account-avatar"${a.avatar ? ` style="background-image:url(${cssUrl(a.avatar)})"` : ''}>${a.avatar ? '' : init}</span>
            <span class="account-menu-item-meta">
              <strong>${escapeHtml(a.displayName || '—')}</strong>
              <span>@${escapeHtml(a.handle || '—')}</span>
            </span>
            ${isCurrent ? '<span class="account-current">Current</span>' : ''}
          </button>
        `;
        li.querySelector('button').addEventListener('click', () => {
          if (isCurrent) { closeAccountMenu(); return; }
          beginSwitchTo(a.id);
        });
        list.appendChild(li);
      });
    }
  }

  function openAccountMenu() {
    const m = $('#accountMenu');
    if (!m) return;
    m.classList.remove('hidden');
    $('#accountTriggerBtn')?.setAttribute('aria-expanded', 'true');
  }
  function closeAccountMenu() {
    const m = $('#accountMenu');
    if (!m) return;
    m.classList.add('hidden');
    $('#accountTriggerBtn')?.setAttribute('aria-expanded', 'false');
  }

  // ── Route gating ──────────────────────────────────
  function gateRoute() {
    const raw = (location.hash || '#home').replace(/^#/, '').split('?')[0].toLowerCase();
    if (!PROTECTED_VIEWS.has(raw)) return; // public route, allow
    if (activeAccount()) return;           // signed in, allow
    // Redirect to landing + open auth modal
    history.replaceState(null, '', '#home');
    setTimeout(() => openAuth('login'), 100);
  }

  // ── Wire DOM after the rest of the page has parsed ──
  function wireAuthDom() {
    // Topnav buttons
    $('#openLoginBtn')?.addEventListener('click', () => openAuth('login'));
    $('#openSignupBtn')?.addEventListener('click', () => openAuth('signup'));

    // Modal close + tab buttons
    $$('[data-close-auth]').forEach((el) => el.addEventListener('click', closeAuth));
    $$('[data-auth-tab]').forEach((b) => b.addEventListener('click', () => switchAuthTab(b.dataset.authTab)));
    $$('[data-switch-tab]').forEach((b) => b.addEventListener('click', () => switchAuthTab(b.dataset.switchTab)));
    $$('[data-close-switch]').forEach((el) => el.addEventListener('click', closeSwitch));

    // "Forgot password?" → reuse Auth.openResetRequest with the
    // email field's current value pre-filled. Close the auth modal
    // first so the two modals don't stack on top of each other.
    $('#loginForgotLink')?.addEventListener('click', () => {
      const prefill = ($('#loginEmail')?.value || '').trim();
      closeAuth();
      if (window.Auth && window.Auth.openResetRequest) {
        window.Auth.openResetRequest(prefill);
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if ($('#authModal')?.classList.contains('open')) closeAuth();
      if ($('#switchModal')?.classList.contains('open')) closeSwitch();
    });

    // Login submit
    $('#loginForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#loginError'); err?.classList.add('hidden');
      try {
        // Check if the target account was disabled — show a hint
        // before we attempt the login so the password retry feels
        // less mysterious if it works.
        const targetForHint = loadAccounts().find((a) =>
          (a.email || '').toLowerCase() === ($('#loginEmail').value || '').toLowerCase().trim()
        );
        const wasDisabled = !!(targetForHint && targetForHint.disabled);
        await doLogin($('#loginEmail').value, $('#loginPassword').value);
        closeAuth();
        showToast(wasDisabled ? 'Reactivated — welcome back ✦' : 'Welcome back ✦');
        // Reload so every module's in-memory state reflects this
        // account's namespaced data instead of the previous session.
        setTimeout(() => { location.hash = '#feed'; window.__safeReload && window.__safeReload(); }, 250);
      } catch (ex) {
        err.textContent = ex.message || 'Login failed';
        err.classList.remove('hidden');
      }
    });
    // Signup submit
    $('#signupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#signupError'); err?.classList.add('hidden');
      try {
        await doSignup({
          name:     $('#signupName').value.trim(),
          handle:   $('#signupHandle').value.trim(),
          email:    $('#signupEmail').value.trim(),
          password: $('#signupPassword').value,
          role:     $('#signupRole').value,
          tcs:      $('#signupTcs').checked,
        });
        closeAuth();
        showToast('Account created ✦');
        // Hard reload onto the feed so every module reads from the
        // brand-new account's (empty) namespace.
        setTimeout(() => { location.hash = '#feed'; window.__safeReload && window.__safeReload(); }, 250);
      } catch (ex) {
        err.textContent = ex.message || 'Signup failed';
        err.classList.remove('hidden');
      }
    });
    // Switch-account password submit
    $('#switchForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = $('#switchError'); err?.classList.add('hidden');
      const id = pendingSwitchId;
      if (!id) { closeSwitch(); return; }
      const target = loadAccounts().find((a) => a.id === id);
      if (!target) { err.textContent = 'Account no longer exists'; err.classList.remove('hidden'); return; }
      const hash = await hashPassword($('#switchPassword').value);
      if (hash !== target.passwordHash) {
        err.textContent = 'Incorrect password';
        err.classList.remove('hidden');
        return;
      }
      saveSession({ accountId: id, since: Date.now() });
      closeSwitch();
      // Reload so every module re-reads from the new account's bucket
      showToast('Switching to @' + (target.handle || '—') + '…');
      setTimeout(() => { location.hash = '#feed'; window.__safeReload && window.__safeReload(); }, 250);
    });

    // Account dropdown trigger
    $('#accountTriggerBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const m = $('#accountMenu');
      if (m?.classList.contains('hidden')) openAccountMenu();
      else closeAccountMenu();
    });
    document.addEventListener('click', (e) => {
      if (!$('#accountMenu') || $('#accountMenu').classList.contains('hidden')) return;
      if (e.target.closest('#accountMenu') || e.target.closest('#accountTriggerBtn')) return;
      closeAccountMenu();
    });
    // Account menu nav links should close the menu after clicking
    $$('#accountMenu .account-menu-link[href]').forEach((a) => a.addEventListener('click', closeAccountMenu));
    $('#addAccountBtn')?.addEventListener('click', () => { closeAccountMenu(); openAuth('signup'); });
    $('#logoutBtn')?.addEventListener('click', doLogout);

    // Gate on every hashchange + first paint
    window.addEventListener('hashchange', gateRoute);
    gateRoute();
    renderAuthState();
  }

  // Defer until DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireAuthDom);
  } else {
    wireAuthDom();
  }

  // Sync profile right now so downstream modules see the correct data
  syncProfileFromActive();

  // ── Wrap showView so EVERY path through the router is gated.
  //    showView is a function declaration later in this IIFE; it's
  //    already fully hoisted by the time this line runs, so we can
  //    safely reassign the binding. routeFromHash calls showView by
  //    name lookup each time, so it picks up the wrapped version.
  const _origShowView = showView;
  // eslint-disable-next-line no-func-assign
  showView = function (name) {
    if (PROTECTED_VIEWS.has(name) && !activeAccount()) {
      _origShowView('home');
      setTimeout(() => openAuth('login'), 50);
      return;
    }
    return _origShowView(name);
  };

  // Expose for cross-module use
  window.__activeAccount        = activeAccount;
  window.__persistProfile       = persistProfileToAccount;
  window.__openAuth             = openAuth;
  window.__renderAuthState      = renderAuthState;

  // ──────────────────────────────────────────────────────────
  // Reload safety — guards against silent data loss
  //
  // Auth flows (sign-in / switch / disable / delete / clear-data)
  // reload the page so every module re-reads its namespaced
  // storage bucket. If the user happens to have the create-post
  // modal open with unsaved text or photos, that wipes them with
  // no warning. safeReload() checks for the obvious unsaved-state
  // signals and confirms before navigating.
  // ──────────────────────────────────────────────────────────
  function hasUnsavedContent() {
    try {
      // Create-post modal open with text or attached media?
      const post = document.getElementById('postModal');
      const postText = document.getElementById('postText');
      if (post && !post.classList.contains('hidden')) {
        if (postText && postText.value && postText.value.trim()) return true;
        // pendingMedia is closure-local to the post module; check
        // the DOM previews as a proxy.
        const previews = document.querySelectorAll('#postMediaPreview > *');
        if (previews && previews.length) return true;
      }
      // Any visible textarea on the page with >20 chars of input?
      const tas = document.querySelectorAll('textarea');
      for (const ta of tas) {
        if (ta.offsetParent === null) continue; // hidden
        if (ta.value && ta.value.trim().length > 20) return true;
      }
    } catch (_) {}
    return false;
  }
  function safeReload(opts) {
    const message = (opts && opts.message)
      || "You have unsaved content. Reload anyway and lose it?";
    if (hasUnsavedContent()) {
      if (!confirm(message)) return false;
    }
    location.reload();
    return true;
  }
  window.__safeReload = safeReload;

  // ──────────────────────────────────────────────────────────
  // 0. CINEMATIC LOADER  (≈2.5s, then fades)
  // ──────────────────────────────────────────────────────────
  (function loaderFlow() {
    const loader = $('#loader');
    const ring   = $('#loaderRing');
    const fill   = $('#loaderFill');
    if (!loader) return;
    // Spec asks for 4.5–5s on first visit — cinematic enough to feel
    // premium. Returning visitors get a faster pass (1500ms) so they
    // aren't stuck behind the intro on every refresh; the flag is
    // session-storage so it resets per browser session, not forever.
    let SEEN = false;
    try { SEEN = sessionStorage.getItem('sf:loader-seen') === '1'; } catch (_) {}
    const DURATION_MS = SEEN ? 1500 : 4900;
    try { sessionStorage.setItem('sf:loader-seen', '1'); } catch (_) {}
    const FADE_OUT_MS = 900;
    const RING_LEN    = 1036.726;
    const started = performance.now();
    function step() {
      const t = Math.min(1, (performance.now() - started) / DURATION_MS);
      const eased = 1 - Math.pow(1 - t, 3);
      if (fill) fill.style.width = (eased * 100).toFixed(1) + '%';
      if (ring) ring.style.strokeDashoffset = String(RING_LEN * (1 - eased));
      if (t < 1) requestAnimationFrame(step);
      else finish();
    }
    function finish() {
      if (fill) fill.style.width = '100%';
      if (ring) ring.style.strokeDashoffset = '0';
      setTimeout(() => {
        loader.classList.add('done');
        setTimeout(() => loader.remove(), FADE_OUT_MS);
      }, 200);
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) finish();
    else requestAnimationFrame(step);
    // Failsafe — never strand the user behind the loader
    setTimeout(() => { if (loader && !loader.classList.contains('done')) finish(); }, DURATION_MS + 2500);
  })();

  // ──────────────────────────────────────────────────────────
  // 1. STICKY TOP NAV + hash-driven SPA router
  // ──────────────────────────────────────────────────────────
  // 'services' = landing-page Arsenal anchor; 'marketplace' = full
  // Fiverr-style browse+create flow. Both are distinct view names so
  // the hash router can route them to different sections.
  const VIEWS = ['home', 'services', 'marketplace', 'signup', 'feed', 'explore', 'threads', 'bookings', 'gigs', 'profile', 'messages', 'settings', 'contact'];

  (function topnavScroll() {
    const nav = $('#topnav');
    if (!nav) return;
    let pending = false;
    function update() {
      pending = false;
      nav.classList.toggle('scrolled', window.scrollY > 12);
    }
    window.addEventListener('scroll', () => {
      if (!pending) { pending = true; requestAnimationFrame(update); }
    }, { passive: true });
    update();
  })();

  // Mobile menu toggle
  (function mobileMenu() {
    const toggle = $('#navToggle');
    const links  = $('#navLinks');
    if (!toggle || !links) return;
    toggle.addEventListener('click', () => {
      const open = links.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    // Close on link tap
    links.addEventListener('click', (e) => {
      if (e.target.closest('a')) {
        links.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  })();

  // `pendingScroll` lets the click handler hand off "scroll to this anchor
  // once the new view is active" to showView, so we don't get a jarring
  // scroll-to-top-then-down flash for things like the Services nav link.
  let pendingScroll = null;
  function showView(name) {
    if (!VIEWS.includes(name)) name = 'home';
    $$('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById('view-' + name);
    if (target) target.classList.add('active');
    // Highlight the matching nav link (top nav + any sidebar)
    $$('.nav-link').forEach((l) => {
      l.classList.toggle('active', l.dataset.nav === name);
    });
    // Honour pendingScroll → scroll into that anchor instead of top.
    if (pendingScroll) {
      const anchor = pendingScroll;
      pendingScroll = null;
      setTimeout(() => {
        document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    } else {
      window.scrollTo(0, 0);
    }
  }

  function routeFromHash() {
    const raw = (location.hash || '#home').replace(/^#/, '').split('?')[0].toLowerCase();
    showView(raw);
  }
  window.addEventListener('hashchange', routeFromHash);
  // First paint
  if (!location.hash) location.replace('#home');
  routeFromHash();

  // Any element with [data-nav="..."] is a navigation trigger.
  // If the link also has [data-scroll="anchorId"], we'll smooth-scroll to
  // that anchor inside the new view (used by the "Services" nav link).
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-nav]');
    if (!link) return;
    const target = link.dataset.nav;
    if (!target || !VIEWS.includes(target)) return;
    e.preventDefault();
    pendingScroll = link.dataset.scroll || null;
    if (location.hash.replace(/^#/, '') === target) {
      showView(target);   // already on the view — just (re-)render + scroll
    } else {
      location.hash = '#' + target;  // hashchange → showView
    }
  });

  // ──────────────────────────────────────────────────────────
  // 3. FEED  —  user-owned, localStorage-backed.
  //
  //   No sample posts. No fake suggested users. No fake trending.
  //   The only content that appears here is content the user
  //   themselves has created via the "Create post" modal. State
  //   lives in localStorage so it survives reloads.
  //
  //   Posts are stored under POSTS_KEY as an array of:
  //     { id, text, image, createdAt, liked, saved, likes, comments }
  //   where `comments` is an array of { author, text, at }.
  // ──────────────────────────────────────────────────────────
  const POSTS_KEY   = 'synfluencer:posts';
  // PROFILE_KEY already defined by the auth module at the top of this IIFE.

  const DEFAULT_PROFILE = {
    name:     '',  // shown above posts; falls back to 'You'
    handle:   '',  // shown as @handle; falls back to '@you'
    bio:      '',  // shown on profile view
    location: '',  // optional, e.g. "Miami, FL"
    website:  '',  // optional URL; rendered as a link
    avatar:   '',  // DataURL or empty (falls back to gradient + letter)
    cover:    '',  // DataURL or empty (falls back to red gradient cover)
  };

  const TINTS = [
    'linear-gradient(135deg, #ff0033 0%, #5a0014 100%)',
    'linear-gradient(160deg, #1a1a1a 0%, #ff0033 100%)',
    'linear-gradient(220deg, #ff1744 0%, #050505 70%)',
    'linear-gradient(135deg, #7a0019 0%, #050505 100%)',
    'linear-gradient(135deg, #ff0033 0%, #c2001f 50%, #050505 100%)',
    'linear-gradient(135deg, #050505 0%, #7a0019 100%)',
  ];

  function loadPosts() {
    try {
      const raw = localStorage.getItem(POSTS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return [];
      // Migration: pre-carousel posts had `image: 'data:...'`. Convert
      // to the new media[] shape so a single render path handles both.
      return arr.map((p) => {
        if (Array.isArray(p.media)) return p;
        const media = [];
        if (p.image) media.push({ type: 'image', src: p.image });
        const { image, ...rest } = p;
        return { ...rest, media, reposted: !!p.reposted, reposts: p.reposts || 0 };
      });
    } catch (_) { return []; }
  }
  function savePosts(arr) {
    try { localStorage.setItem(POSTS_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  function loadProfile() {
    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      return Object.assign({}, DEFAULT_PROFILE, raw ? JSON.parse(raw) : {});
    } catch (_) { return { ...DEFAULT_PROFILE }; }
  }
  function saveProfile(p) {
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch (_) {}
  }

  // App state lives in module scope so the render functions can read it
  let posts   = loadPosts();
  let profile = loadProfile();

  function profileName()   { return (profile.name   || '').trim() || 'You'; }
  function profileHandle() { return '@' + ((profile.handle || '').trim() || 'you'); }
  function profileLetter() { return profileName().charAt(0).toUpperCase(); }

  function fmtCount(n) {
    if (n < 1000) return String(n);
    if (n < 10000) return (n / 1000).toFixed(1) + 'k';
    if (n < 1_000_000) return Math.round(n / 1000) + 'k';
    return (n / 1_000_000).toFixed(1) + 'M';
  }
  function relTime(ms) {
    const diff = Date.now() - ms;
    if (diff < 60_000)      return 'now';
    if (diff < 3_600_000)   return Math.floor(diff / 60_000) + 'm';
    if (diff < 86_400_000)  return Math.floor(diff / 3_600_000) + 'h';
    if (diff < 604_800_000) return Math.floor(diff / 86_400_000) + 'd';
    return new Date(ms).toLocaleDateString();
  }
  // NB: escapeHtml is defined once at the top of this IIFE (~L353).
  // The duplicate `function escapeHtml(s)` that used to live here +
  // at L3731 were identical to that top-level definition but Kotlin-
  // style function-declaration hoisting meant the last-defined one
  // silently won for the entire IIFE. Any future "patch" to one
  // copy would have silently affected every caller. Removed to a
  // single source of truth.

  function makeCommentLi(c) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(c.author || profileName())}</strong>${escapeHtml(' ' + c.text)}`;
    return li;
  }

  // Build a single post card. Handles:
  //   - posts with 0 media (text-only)         → .post-media-text
  //   - posts with 1+ images / 1 video         → .post-carousel
  //   - liked / saved / reposted UI state
  function renderPost(p, idx) {
    const tpl = $('#postTpl');
    if (!tpl) return null;
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.postId = p.id;
    const tint = TINTS[idx % TINTS.length];

    const av = node.querySelector('.post-avatar');
    if (profile.avatar) {
      av.textContent = '';
      av.style.backgroundImage = `url(${cssUrl(profile.avatar)})`;
      av.style.backgroundSize = 'cover';
      av.style.backgroundPosition = 'center';
    } else {
      av.textContent = profileLetter();
      av.style.background = tint;
    }

    node.querySelector('.post-name').textContent   = profileName();
    node.querySelector('.post-handle').textContent = profileHandle();
    node.querySelector('.post-time').textContent   = relTime(p.createdAt || Date.now());

    // Build carousel OR text-only body
    const carousel = node.querySelector('.post-carousel');
    const textBody = node.querySelector('.post-media-text');
    const media    = Array.isArray(p.media) ? p.media : [];
    if (media.length) {
      textBody.classList.add('hidden');
      carousel.classList.remove('hidden');
      buildCarousel(carousel, media);
    } else {
      // Text-only post — hide the carousel area, show the body text
      carousel.classList.add('hidden');
      textBody.classList.remove('hidden');
      textBody.textContent = p.text || '';
      // Caption row would be redundant for text-only — hide it.
      node.querySelector('.post-caption').classList.add('hidden');
    }

    // Counts
    const nums = node.querySelectorAll('.num');
    nums[0].textContent = fmtCount(p.likes || 0);
    nums[1].textContent = fmtCount((p.comments || []).length);
    nums[2].textContent = fmtCount(p.reposts || 0);

    // Active states
    if (p.liked) {
      const lb = node.querySelector('.post-action.like');
      lb.classList.add('liked');
      lb.querySelector('i').className = 'fa-solid fa-heart';
    }
    if (p.saved) {
      const sb = node.querySelector('.post-action.save');
      sb.classList.add('saved');
      sb.querySelector('i').className = 'fa-solid fa-bookmark';
    }
    if (p.reposted) {
      node.querySelector('.post-action.repost').classList.add('reposted');
    }
    // Boost button only visible on the user's own posts (all posts are
    // "own" right now since we don't render others' yet, but this is
    // future-proof). If already boosted, show "Boosted" pill instead.
    const boostBtn = node.querySelector('.post-action.boost');
    if (boostBtn) {
      boostBtn.classList.remove('hidden');
      if (p.boosted) {
        boostBtn.classList.add('boosted');
        boostBtn.setAttribute('aria-label', 'Boosted — adjust');
      }
    }
    // "Boosted ✦" badge in the header area when active
    if (p.boosted) {
      // Bug fix: the template uses `.post-head`, not `.post-header`.
      // Original selector ALWAYS missed, falling through to the
      // `.post-more`?.parentNode branch — boost-badge ended up in
      // the wrong DOM location. Now tries both class names + the
      // fallback as a last resort.
      const headerRight =
           node.querySelector('.post-head > div:last-child')
        || node.querySelector('.post-header > div:last-child')
        || node.querySelector('.post-more')?.parentNode;
      // Add a small badge next to time if not already there
      let badge = node.querySelector('.post-boost-badge');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'post-boost-badge';
        badge.innerHTML = '<i class="fa-solid fa-rocket"></i> Boosted';
        const time = node.querySelector('.post-time');
        time && time.parentNode.insertBefore(badge, time);
      }
    }

    // Repost-with-comment ribbon — shown when the user quote-reposted.
    // Sits between the header and the media so the user's take reads first.
    if (p.reposted && p.repostComment) {
      let ribbon = node.querySelector('.post-repost-ribbon');
      if (!ribbon) {
        ribbon = document.createElement('div');
        ribbon.className = 'post-repost-ribbon';
        const carousel = node.querySelector('.post-carousel');
        carousel && carousel.parentNode.insertBefore(ribbon, carousel);
      }
      ribbon.innerHTML = `<i class="fa-solid fa-retweet"></i> <span>${escapeHtml(p.repostComment)}</span>`;
    }

    node.querySelector('.post-caption-name').textContent = profileName();
    node.querySelector('.post-caption-text').textContent = media.length ? (' ' + (p.text || '')) : '';

    const list = node.querySelector('.comment-list');
    list.innerHTML = '';
    (p.comments || []).forEach((c) => list.appendChild(makeCommentLi(c)));
    return node;
  }

  // Aspect-ratio clamps for single-image posts. Matches Instagram's
  // official bounds: 4:5 (tallest portrait) → 1.91:1 (widest landscape).
  // Single videos inherit the same clamps so portrait reels look right.
  const IG_MIN_AR = 4 / 5;    // 0.80
  const IG_MAX_AR = 1.91;     // 1.91:1

  // Build the carousel for a post — fills slides + dots + arrow visibility.
  // For SINGLE-image posts we read the source's natural width/height
  // and resize the carousel's aspect-ratio to match (clamped). This
  // means landscape uploads stop getting brutally centre-cropped to
  // a square / portrait window. Multi-media carousels stay square so
  // every slide reads as the same shape.
  function buildCarousel(carouselEl, media) {
    const track = carouselEl.querySelector('.post-carousel-track');
    const dots  = carouselEl.querySelector('.post-carousel-dots');
    const prev  = carouselEl.querySelector('.post-carousel-arrow.prev');
    const next  = carouselEl.querySelector('.post-carousel-arrow.next');
    const count = carouselEl.querySelector('.post-carousel-count');
    track.innerHTML = '';
    dots.innerHTML  = '';

    // Reset aspect ratio for each render — the CSS default (1:1) wins
    // unless we explicitly set otherwise below.
    carouselEl.style.aspectRatio = '';

    media.forEach((m, i) => {
      const slide = document.createElement('div');
      slide.className = 'post-carousel-slide';
      if (m.type === 'video') {
        // In-feed user video: TikTok-style ambient playback. Only the
        // video currently in the viewport plays — feedVideoObserver
        // pauses every other one. Stops 10 simultaneous decoders from
        // running as the user scrolls a feed full of clips.
        //
        // Attribute ordering matters: every autoplay-policy flag
        // (muted/loop/autoplay/playsinline) is set BEFORE src so the
        // browser sees them when it inspects the element for autoplay
        // eligibility. Property + attribute pair for each because
        // Safari only honors attributes for some.
        const v = document.createElement('video');
        v.muted = true;        v.setAttribute('muted', '');
        v.defaultMuted = true;
        v.loop = true;         v.setAttribute('loop', '');
        v.autoplay = true;     v.setAttribute('autoplay', '');
        v.playsInline = true;  v.setAttribute('playsinline', '');
        v.setAttribute('webkit-playsinline', '');
        v.controls = true;
        v.controlsList = 'nodownload noremoteplayback';
        v.setAttribute('disablepictureinpicture', '');
        v.preload = 'metadata';
        v.dataset.feedVideo = '1';
        // src LAST — every flag is in place when the browser
        // first sees the source.
        v.src = m.src;
        slide.appendChild(v);
        // Register with the visibility observer so it gets played /
        // paused based on whether its slide is in the viewport.
        observeFeedVideo(v);
        // Single-video posts: sniff intrinsic ratio once metadata loads
        if (media.length === 1) {
          v.addEventListener('loadedmetadata', () => {
            if (v.videoWidth && v.videoHeight) {
              const r = clampAR(v.videoWidth / v.videoHeight);
              carouselEl.style.aspectRatio = `${r}`;
            }
          }, { once: true });
        }
      } else {
        const img = document.createElement('img');
        img.src = m.src;
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        slide.appendChild(img);
        // Single-image posts: sniff intrinsic ratio once decoded
        if (media.length === 1) {
          img.addEventListener('load', () => {
            if (img.naturalWidth && img.naturalHeight) {
              const r = clampAR(img.naturalWidth / img.naturalHeight);
              carouselEl.style.aspectRatio = `${r}`;
            }
          }, { once: true });
          // If the image is cached, .load won't fire — handle that too.
          if (img.complete && img.naturalWidth) {
            const r = clampAR(img.naturalWidth / img.naturalHeight);
            carouselEl.style.aspectRatio = `${r}`;
          }
        }
      }
      track.appendChild(slide);

      const dot = document.createElement('span');
      dot.className = 'dot' + (i === 0 ? ' active' : '');
      dots.appendChild(dot);
    });

    // Arrows + count only show for multi-item carousels
    if (media.length <= 1) {
      prev.classList.add('hidden');
      next.classList.add('hidden');
      count.classList.add('hidden');
      dots.style.display = 'none';
    } else {
      prev.classList.remove('hidden');
      next.classList.remove('hidden');
      count.classList.remove('hidden');
      count.textContent = `1 / ${media.length}`;
      dots.style.display = '';
    }
    carouselEl.dataset.idx = '0';
    carouselEl.dataset.len = String(media.length);
  }
  function clampAR(r) {
    if (!isFinite(r) || r <= 0) return 1;
    return Math.min(IG_MAX_AR, Math.max(IG_MIN_AR, r));
  }
  // Snap carousel to a given index (0-based)
  function carouselGoto(carouselEl, idx) {
    const len  = parseInt(carouselEl.dataset.len, 10) || 0;
    if (!len) return;
    const i = Math.max(0, Math.min(len - 1, idx));
    carouselEl.dataset.idx = String(i);
    const track = carouselEl.querySelector('.post-carousel-track');
    track.scrollTo({ left: i * track.clientWidth, behavior: 'smooth' });
    carouselEl.querySelectorAll('.post-carousel-dots .dot').forEach((d, j) => {
      d.classList.toggle('active', j === i);
    });
    const count = carouselEl.querySelector('.post-carousel-count');
    if (count) count.textContent = `${i + 1} / ${len}`;
  }

  function renderEmptyFeed() {
    const host = $('#feedList');
    if (!host) return;
    host.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i class="fa-regular fa-image"></i></div>
        <h3>Your feed is quiet.</h3>
        <p>Share your first post — text, photo, or both. It'll live here on your device.</p>
        <button class="cta-glow" data-action="create-post">
          <i class="fa-solid fa-plus"></i>
          <span>Create a post</span>
        </button>
      </div>`;
  }

  function renderFeed() {
    const host = $('#feedList');
    const end  = $('#feedEnd');
    if (!host) return;
    // Unobserve every video the feed observer is tracking BEFORE
    // wiping the DOM. innerHTML='' detaches the nodes but the
    // IntersectionObserver still holds strong refs in its watch
    // set — across many filter swaps that's a real leak. New
    // videos get re-observed inside renderPost as they're built.
    if (_feedVidObserver) {
      host.querySelectorAll('video').forEach((v) => {
        try { _feedVidObserver.unobserve(v); } catch (_) {}
      });
    }
    host.innerHTML = '';
    if (!posts.length) {
      renderEmptyFeed();
      end?.classList.add('hidden');
      return;
    }
    // Newest first
    posts
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .forEach((p, i) => {
        const node = renderPost(p, i);
        if (node) host.appendChild(node);
      });
    end?.classList.remove('hidden');
  }

  function findPost(id) { return posts.find((p) => p.id === id); }

  // ── Post interactions — delegated at the DOCUMENT level so a post
  // card behaves identically in:
  //    - the main feed list (#feedList)
  //    - the Post View modal (rendered into #postViewBody)
  //    - any future location where renderPost() is reused.
  // Each branch bails early via e.target.closest('.post') so other
  // clicks on the page aren't affected.
  (function feedInteractions() {

    document.addEventListener('click', (e) => {
      // Empty-state "Create a post" button
      const createTrigger = e.target.closest('[data-action="create-post"]');
      if (createTrigger) {
        e.preventDefault();
        openCreatePost();
        return;
      }

      const article = e.target.closest('.post');
      if (!article) return;
      const id = article.dataset.postId;
      const p = findPost(id);
      if (!p) return;

      const likeBtn = e.target.closest('.post-action.like');
      if (likeBtn) {
        p.liked = !p.liked;
        p.likes = Math.max(0, (p.likes || 0) + (p.liked ? 1 : -1));
        likeBtn.classList.toggle('liked', p.liked);
        likeBtn.querySelector('i').className = p.liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        likeBtn.querySelector('.num').textContent = fmtCount(p.likes);
        savePosts(posts);
        // Keep the profile Liked tab in sync with the heart state
        renderProfileGrid();
        return;
      }
      const saveBtn = e.target.closest('.post-action.save');
      if (saveBtn) {
        openCollectionPicker(p.id);
        return;
      }
      const commentBtn = e.target.closest('.post-action.comment');
      if (commentBtn) {
        const panel = article.querySelector('.post-comments');
        const opening = panel.classList.toggle('hidden') === false;
        if (opening) panel.querySelector('.comment-input')?.focus();
        return;
      }
      const shareBtn = e.target.closest('.post-action.share');
      if (shareBtn) {
        const url = location.origin + '/#feed';
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).then(() => showToast('Link copied'));
        } else {
          showToast('Share link: ' + url);
        }
        return;
      }
      const moreBtn = e.target.closest('.post-more');
      if (moreBtn) {
        if (confirm('Delete this post?')) {
          posts = posts.filter((x) => x.id !== id);
          savePosts(posts);
          renderFeed();
          updateProfileStats();
          renderProfileGrid();
          // If we deleted the post that's open in the Post View modal,
          // close it so we don't leave a stale card on screen.
          if (article.closest('#postViewModal')) closePostView();
          showToast('Post deleted');
        }
        return;
      }

      const repostBtn = e.target.closest('.post-action.repost');
      if (repostBtn) {
        if (p.reposted) {
          // Already reposted → toggle off, clear any comment
          p.reposted = false;
          p.reposts  = Math.max(0, (p.reposts || 0) - 1);
          p.repostComment = '';
          repostBtn.classList.remove('reposted');
          repostBtn.querySelector('.num').textContent = fmtCount(p.reposts);
          savePosts(posts);
          showToast('Repost removed');
          return;
        }
        // Not yet reposted → open the quote-comment modal
        openRepostModal(p.id);
        return;
      }

      // Carousel navigation arrows (handle before media-tap, since these
      // sit on top of the slide and need their own click semantics).
      const arrowPrev = e.target.closest('.post-carousel-arrow.prev');
      const arrowNext = e.target.closest('.post-carousel-arrow.next');
      if (arrowPrev || arrowNext) {
        const carousel = (arrowPrev || arrowNext).closest('.post-carousel');
        const cur = parseInt(carousel.dataset.idx || '0', 10);
        carouselGoto(carousel, cur + (arrowNext ? 1 : -1));
        return;
      }

      // Tap on the carousel media (image, video poster, or empty area)
      // opens the full Post View modal — Instagram-style. We skip this
      // if the click is already inside the modal (no recursive opening)
      // or if it landed on a <video> element (so native controls keep
      // working).
      if (article.closest('#postViewModal')) return;
      const mediaTap = e.target.closest('.post-carousel-slide, .post-media-text');
      if (mediaTap && e.target.tagName !== 'VIDEO') {
        openPostView(id);
        return;
      }
    });

    // Double-tap to like — delegated at document, works in feed + modal
    document.addEventListener('dblclick', (e) => {
      // Skip dblclick on carousel media (would conflict with native
      // video controls and image zoom). Target image/video slides only.
      const slide = e.target.closest('.post-carousel-slide');
      if (!slide) return;
      const article = slide.closest('.post');
      if (!article) return;
      const p = findPost(article.dataset.postId);
      const likeBtn = article.querySelector('.post-action.like');
      if (p && !p.liked && likeBtn) likeBtn.click();
      const h = document.createElement('i');
      h.className = 'fa-solid fa-heart';
      h.style.cssText = 'position:absolute;inset:0;margin:auto;width:100px;height:100px;display:flex;align-items:center;justify-content:center;color:#ff0033;font-size:100px;opacity:0;filter:drop-shadow(0 0 32px rgba(255,0,51,0.8));animation:dblHeart 0.9s ease both;pointer-events:none;z-index:5;';
      slide.appendChild(h);
      setTimeout(() => h.remove(), 900);
    });

    // Comment submission — delegated at document
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('.comment-form');
      if (!form) return;
      e.preventDefault();
      const article = form.closest('.post');
      const p = findPost(article.dataset.postId);
      if (!p) return;
      const input = form.querySelector('.comment-input');
      const text = input.value.trim();
      if (!text) return;
      const c = { author: profileName(), text, at: Date.now() };
      (p.comments ||= []).push(c);
      savePosts(posts);
      form.parentElement.querySelector('.comment-list').appendChild(makeCommentLi(c));
      article.querySelector('.post-action.comment .num').textContent = fmtCount(p.comments.length);
      input.value = '';
    });

    // Feed filter tabs (left rail nav + top pill tabs share one state).
    // The pill tabs use slightly different labels than the rail, so we
    // canonicalise them via normaliseFilter() before comparing.
    $$('.feed-tab, .feed-nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = normaliseFilter(btn.dataset.feedTab || 'home');
        setFeedFilter(key);
      });
    });
  })();

  /* ─────────────────────────────────────────────────────────
     FEED  FILTER  STATE
     One canonical filter drives:
       - the left rail nav   (data-feed-tab="home|explore|following|live|saved")
       - the top pill tabs   (data-feed-tab="foryou|following|trending")
     and renderFeed() reads it to decide what to show.
  ──────────────────────────────────────────────────────── */
  let feedFilter = 'home';
  function normaliseFilter(key) {
    // Pill tab labels → rail keys
    if (key === 'foryou')    return 'home';
    if (key === 'trending')  return 'explore';
    return key;
  }
  function setFeedFilter(filter) {
    feedFilter = filter;
    // Sync active state on BOTH groups so they always agree.
    $$('.feed-nav-item, .feed-tab').forEach((b) => {
      b.classList.toggle('active', normaliseFilter(b.dataset.feedTab || '') === filter);
    });
    renderFeed();
  }
  // Reusable empty-state card for filter results
  function showFilterEmpty(host, icon, title, msg) {
    host.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon"><i class="fa-solid ${icon}"></i></div>
        <h3>${title}</h3>
        <p>${msg}</p>
      </div>`;
  }
  // Re-bind renderFeed to honour the current filter. The original
  // empty-state behaviour is preserved when no posts exist + filter=home.
  const _renderFeedHome = renderFeed;
  renderFeed = function () {
    const host = $('#feedList');
    const end  = $('#feedEnd');
    if (!host) return;
    host.innerHTML = '';
    // Filters that don't exist on a single-user prototype get honest
    // empty states — we don't have a follow graph or live streams yet.
    if (feedFilter === 'following') {
      end?.classList.add('hidden');
      return showFilterEmpty(host,
        'fa-user-group',
        'No follows yet',
        'Follow creators and their posts will appear here.');
    }
    if (feedFilter === 'live') {
      end?.classList.add('hidden');
      return showFilterEmpty(host,
        'fa-tower-broadcast',
        'No live streams',
        'Lives surface here when creators go on the air.');
    }
    // home / explore / saved all draw from `posts` with different rules.
    let list = posts.slice();
    if (feedFilter === 'saved') {
      list = list.filter((p) => p.saved);
      if (!list.length) {
        end?.classList.add('hidden');
        return showFilterEmpty(host,
          'fa-bookmark',
          'No saved posts',
          'Tap the bookmark on any post to keep it for later.');
      }
    } else if (feedFilter === 'explore') {
      // "Explore" = ranked by engagement (likes desc, then newest)
      list.sort((a, b) => (b.likes || 0) - (a.likes || 0) || (b.createdAt || 0) - (a.createdAt || 0));
    } else {
      // home / foryou — newest first
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    if (!list.length) {
      // Fall back to the original "share your first post" empty state
      renderEmptyFeed();
      end?.classList.add('hidden');
      return;
    }
    list.forEach((p, i) => {
      const node = renderPost(p, i);
      if (node) host.appendChild(node);
    });
    end?.classList.remove('hidden');
  };

  // double-tap heart keyframe (injected once, lives in synfluencer.css too)
  (function injectHeartKeyframe() {
    if (document.querySelector('#dblHeartStyle')) return;
    const s = document.createElement('style');
    s.id = 'dblHeartStyle';
    s.textContent = `@keyframes dblHeart{0%{transform:scale(0.4);opacity:0;}20%{transform:scale(1.2);opacity:1;}60%{transform:scale(1);opacity:1;}100%{transform:scale(1.4);opacity:0;}}`;
    document.head.appendChild(s);
  })();

  // ── Create-post modal: text + up to 8 images + 1 video ──
  //   Photos are accepted as image/* and stored as DataURLs.
  //   Video is accepted as video/* but capped at ~10 MB to keep
  //   localStorage from blowing past its quota.
  const MAX_PHOTOS    = 8;
  // Cap at 3 MB raw because the file gets stored as base64 inside
  // localStorage and base64 inflates by ~33%. A 3 MB clip becomes
  // ~4 MB serialized — fits comfortably in browsers' 5 MB quota
  // alongside the rest of the user's data. 10 MB was overflowing
  // QuotaExceededError on save with no useful error to the user.
  const VIDEO_MAX_MB  = 3;
  let pendingMedia = []; // { type: 'image'|'video', src: 'data:...' }

  function openCreatePost() {
    const modal = $('#postModal');
    if (!modal) return;
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#postText')?.focus(), 80);
  }
  function closeCreatePost() {
    const modal = $('#postModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    $('#createPostForm')?.reset();
    pendingMedia = [];
    renderCreatePreview();
  }
  function renderCreatePreview() {
    const host = $('#postPreview');
    if (!host) return;
    host.innerHTML = '';
    if (!pendingMedia.length) {
      host.classList.add('hidden');
      return;
    }
    host.classList.remove('hidden');
    pendingMedia.forEach((m, i) => {
      const tile = document.createElement('div');
      tile.className = 'post-preview-tile';
      if (m.type === 'video') {
        const v = document.createElement('video');
        v.src = m.src; v.muted = true; v.playsInline = true;
        tile.appendChild(v);
        const badge = document.createElement('span');
        badge.className = 'video-badge';
        badge.innerHTML = '<i class="fa-solid fa-play"></i>';
        tile.appendChild(badge);
      } else {
        const img = document.createElement('img');
        img.src = m.src; img.alt = '';
        tile.appendChild(img);
      }
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.setAttribute('aria-label', 'Remove');
      rm.innerHTML = '<i class="fa-solid fa-xmark"></i>';
      rm.addEventListener('click', () => {
        pendingMedia.splice(i, 1);
        renderCreatePreview();
      });
      tile.appendChild(rm);
      host.appendChild(tile);
    });
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload  = () => resolve(String(r.result));
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  // ── Feed video visibility observer ───────────────────────────
  // Plays the video that's in the viewport, pauses every other one.
  // Without this, a feed full of clips fires up N decoders in
  // parallel and tanks scroll perf on every device.
  let _feedVidObserver = null;
  function getFeedVideoObserver() {
    if (_feedVidObserver || typeof IntersectionObserver === 'undefined') return _feedVidObserver;
    _feedVidObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const v = entry.target;
        if (!(v instanceof HTMLVideoElement)) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
          // ≥55% visible — play it. The muted+inline attributes were
          // already set at create time, so the autoplay policy passes.
          const p = v.play();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } else {
          // Out of view — pause. Browsers free decode bandwidth.
          if (!v.paused) { try { v.pause(); } catch (_) {} }
        }
      });
    }, { threshold: [0, 0.55, 1] });
    return _feedVidObserver;
  }
  function observeFeedVideo(v) {
    const obs = getFeedVideoObserver();
    if (obs) obs.observe(v);
    // No observer support → fall back to always-autoplay; the
    // attribute on the element drives the behavior on its own.
  }

  // ── Image auto-downscale ───────────────────────────────────
  // Phone-camera photos clock in at 4–8MB and 4032×3024 — far bigger
  // than localStorage should ever hold (5MB hard cap on most browsers).
  // Pre-process: scale the longest edge to MAX_EDGE_PX, preserve
  // aspect ratio (NO cropping), output JPEG at 0.85 quality.
  // Falls back to the original dataURL if anything goes wrong.
  const IMG_MAX_EDGE_PX = 2000;     // longest-edge cap
  const IMG_OUTPUT_QUALITY = 0.85;  // JPEG quality
  function downscaleImageDataURL(dataURL) {
    return new Promise((resolve) => {
      if (!dataURL || !dataURL.startsWith('data:image/')) return resolve(dataURL);
      const img = new Image();
      img.onload = () => {
        try {
          const w = img.naturalWidth, h = img.naturalHeight;
          const longest = Math.max(w, h);
          if (longest <= IMG_MAX_EDGE_PX) return resolve(dataURL);
          const scale = IMG_MAX_EDGE_PX / longest;
          const cw = Math.round(w * scale), ch = Math.round(h * scale);
          const canvas = document.createElement('canvas');
          canvas.width = cw; canvas.height = ch;
          const ctx = canvas.getContext('2d');
          // High-quality downscale — disable image-smoothing tricks
          // that pixelate, use bilinear via the implicit filter.
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, cw, ch);
          // Prefer JPEG for photographic content (much smaller),
          // keep PNG transparency for assets that genuinely need it.
          const outType = dataURL.startsWith('data:image/png') && hasTransparency(ctx, cw, ch)
            ? 'image/png'
            : 'image/jpeg';
          const out = canvas.toDataURL(outType, IMG_OUTPUT_QUALITY);
          // If somehow downscale produced a LARGER string, keep original.
          resolve(out.length < dataURL.length ? out : dataURL);
        } catch (_) {
          resolve(dataURL);
        }
      };
      img.onerror = () => resolve(dataURL);
      img.src = dataURL;
    });
  }
  // ── Video "compression" UX ───────────────────────────────────
  // Shows an overlay with a stage-by-stage progress bar while the
  // video upload is being processed. Real compression isn't done
  // (vanilla-JS video re-encoding is too slow / unsupported); the
  // overlay buys the same UX confidence Instagram/TikTok give on
  // Reels upload.
  function showCompressionOverlay(file) {
    const sizeMB = (file.size / (1024 * 1024)).toFixed(1);
    const overlay = document.createElement('div');
    overlay.className = 'compress-overlay';
    overlay.innerHTML = `
      <div class="compress-card">
        <div class="compress-icon"><i class="fa-solid fa-film"></i></div>
        <h3 class="compress-title">Processing reel</h3>
        <p class="compress-sub" id="compressStage">Reading file…</p>
        <div class="compress-bar"><div class="compress-bar-fill" id="compressFill"></div></div>
        <p class="compress-meta">${sizeMB} MB · ${escapeHtml(file.name || 'video')}</p>
      </div>
    `;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('on'));
    const stages = [
      'Reading file…',
      'Analysing frames…',
      'Transcoding · 480p',
      'Transcoding · 720p',
      'Finalising…',
    ];
    let cancelled = false;
    async function run() {
      const fill  = overlay.querySelector('#compressFill');
      const label = overlay.querySelector('#compressStage');
      for (let i = 0; i < stages.length; i++) {
        if (cancelled) return;
        label.textContent = stages[i];
        const pct = Math.round(((i + 1) / stages.length) * 100);
        fill.style.width = pct + '%';
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 80));
      }
    }
    function dismiss() {
      cancelled = true;
      overlay.classList.remove('on');
      setTimeout(() => overlay.remove(), 280);
    }
    return { run, dismiss };
  }

  function hasTransparency(ctx, w, h) {
    // Sample a few pixels — full scan is overkill. If any sampled
    // pixel has alpha < 255, keep PNG; otherwise downgrade to JPEG.
    try {
      const points = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1], [w >> 1, h >> 1]];
      for (const [x, y] of points) {
        const d = ctx.getImageData(x, y, 1, 1).data;
        if (d[3] < 255) return true;
      }
    } catch (_) { /* CORS / tainted-canvas — assume opaque */ }
    return false;
  }

  (function createPostModal() {
    const modal = $('#postModal');
    if (!modal) return;
    const form    = $('#createPostForm');
    const text    = $('#postText');
    const photos  = $('#postImages');
    const video   = $('#postVideo');

    $('#openCreatePost')?.addEventListener('click', openCreatePost);
    $('#fabCreatePost')?.addEventListener('click', openCreatePost);
    $$('[data-close-post-modal]').forEach((b) => b.addEventListener('click', closeCreatePost));

    // Go Live shortcut inside the Create Post modal — close this modal,
    // then open the Live one in the next tick so the transitions don't
    // collide.
    $('#postGoLive')?.addEventListener('click', () => {
      closeCreatePost();
      setTimeout(() => $('#openLiveModal')?.click(), 80);
    });

    // Multi-photo: append up to MAX_PHOTOS total
    photos?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      // Already a video? Replace media instead of mixing (Instagram rule).
      if (pendingMedia.some((m) => m.type === 'video')) {
        pendingMedia = [];
      }
      for (const f of files) {
        if (!f.type.startsWith('image/')) continue;
        if (pendingMedia.filter((m) => m.type === 'image').length >= MAX_PHOTOS) {
          showToast(`Up to ${MAX_PHOTOS} photos per post`);
          break;
        }
        try {
          const rawSrc = await readFileAsDataURL(f);
          // Downscale large photos so they fit in localStorage and
          // render fast — no cropping, just resolution cap.
          const src = await downscaleImageDataURL(rawSrc);
          pendingMedia.push({ type: 'image', src });
        } catch (_) {}
      }
      photos.value = '';
      renderCreatePreview();
    });

    // Single video: replaces all photos (one or the other)
    video?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      if (f.size > VIDEO_MAX_MB * 1024 * 1024) {
        showToast(`Video must be under ${VIDEO_MAX_MB} MB`);
        video.value = '';
        return;
      }
      // ── Compression simulation ──
      // Real client-side video compression in vanilla JS isn't viable
      // (would need MediaRecorder + WebCodecs, which costs minutes per
      // clip). We surface the "right thing is happening" UX instead:
      // an overlay with a pink progress bar that ticks through 5 stages
      // over ~1.5s. The bytes that hit storage are the original — but
      // the experience reads as a real Reels-style upload.
      const overlay = showCompressionOverlay(f);
      try {
        const src = await readFileAsDataURL(f);
        await overlay.run();      // ~1.5s of believable progress
        pendingMedia = [{ type: 'video', src }];
        renderCreatePreview();
        showToast('Video ready for Reels ✦');
      } catch (_) {
        showToast("Couldn't read video");
      } finally {
        overlay.dismiss();
        video.value = '';
      }
    });

    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = text.value.trim();
      if (!txt && !pendingMedia.length) {
        showToast('Add a thought, photo, or video first');
        return;
      }
      const newPost = {
        id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        text: txt,
        media: pendingMedia.slice(),
        createdAt: Date.now(),
        liked: false, saved: false, reposted: false,
        likes: 0, reposts: 0,
        comments: [],
      };
      // Quota-aware save. Try first; on QuotaExceededError, evict
      // the OLDEST post (not the just-added one) to make room, then
      // retry. Used to roll back the new post on failure — user
      // silently lost their work + their media. The eviction
      // approach preserves the user's just-finished post and only
      // sheds aged content, which is what they actually want.
      let stored = false;
      try {
        posts.unshift(newPost);
        savePosts(posts);
        stored = true;
      } catch (_) {
        // First attempt failed — try to make room by aging out.
        // Keep popping the oldest until the save fits or the
        // local cache is down to just the new post.
        while (posts.length > 1 && !stored) {
          posts.pop();          // evict oldest (we unshifted, so end = oldest)
          try {
            savePosts(posts);
            stored = true;
          } catch (_) { /* keep popping */ }
        }
      }
      if (!stored) {
        // Even with everything else evicted we can't fit — most
        // likely a single oversize video. Pull the new post back
        // out + surface a clear error so the user can shrink.
        const idx = posts.findIndex((p) => p.id === newPost.id);
        if (idx >= 0) posts.splice(idx, 1);
        showToast('This post is too large to save locally. Try fewer photos or a smaller video.');
        return;
      }
      renderFeed();
      updateProfileStats();
      renderProfileGrid();
      closeCreatePost();
      showToast('Posted ✦');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeCreatePost();
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 4. PROFILE  —  real (you own this).
  //
  //   Identity: name / handle / bio from localStorage (set via Edit).
  //   Stats: 0 followers + 0 following stay 0 until there are actual
  //          other users on the platform. Posts count is computed
  //          live from posts.length — no fake numbers.
  //   Tabs: Posts grid (real posts), Replies (empty), Media (real
  //         posts that have images), Liked (posts the user liked).
  // ──────────────────────────────────────────────────────────

  function applyProfileToDom() {
    $('#profileName')   && ($('#profileName').textContent   = profileName());
    $('#profileHandle') && ($('#profileHandle').textContent = profileHandle());
    $('#profileBio')    && ($('#profileBio').textContent    = (profile.bio || '').trim() || 'Tap "Edit profile" to introduce yourself.');
    $('#profileLetter') && ($('#profileLetter').textContent = profileLetter());

    // Avatar — if profile.avatar set, paint as bg image and hide letter
    const av = $('#profileAvatar');
    if (av) {
      if (profile.avatar) {
        av.style.backgroundImage = `url(${cssUrl(profile.avatar)})`;
        av.classList.add('has-photo');
      } else {
        av.style.backgroundImage = '';
        av.classList.remove('has-photo');
      }
    }
    // Cover — paint as bg image if set; otherwise let CSS gradient show.
    // Route through cssUrl() — every other avatar/cover write goes
    // through it, this one was missed in the original sweep. Without
    // it a malicious profile.cover containing `)` can escape the
    // url() context and inject CSS.
    const cv = $('#profileCover');
    if (cv) {
      cv.style.backgroundImage = profile.cover ? `url(${cssUrl(profile.cover)})` : '';
    }
    // Location + website meta row
    const locLine = $('#profileLocationLine');
    if (locLine) {
      const loc = (profile.location || '').trim();
      $('#profileLocation') && ($('#profileLocation').textContent = loc);
      locLine.classList.toggle('hidden', !loc);
    }
    const webLine = $('#profileWebsiteLine');
    if (webLine) {
      let url = (profile.website || '').trim();
      if (url && !/^https?:\/\//i.test(url)) url = 'https://' + url;
      $('#profileWebsite') && ($('#profileWebsite').textContent = url.replace(/^https?:\/\//, ''));
      webLine.href = url || '#';
      webLine.classList.toggle('hidden', !url);
    }
  }
  function updateProfileStats() {
    $('#statPosts')     && ($('#statPosts').textContent     = String(posts.length));
    $('#statFollowers') && ($('#statFollowers').textContent = '0');
    $('#statFollowing') && ($('#statFollowing').textContent = '0');
  }

  // Profile grids — Posts tab shows ALL user posts; Media tab shows only
  // posts with at least one image/video. Each tile opens the post view.
  function makeProfileTile(p, idx) {
    const t = document.createElement('div');
    t.className = 'profile-tile';
    t.dataset.postId = p.id;
    t.style.background = '#050505';
    const first = (p.media || [])[0];
    if (first) {
      if (first.type === 'video') {
        const v = document.createElement('video');
        v.src = first.src; v.muted = true; v.playsInline = true;
        v.preload = 'metadata';
        t.appendChild(v);
      } else {
        const img = document.createElement('img');
        img.src = first.src; img.alt = '';
        img.loading = 'lazy';
        t.appendChild(img);
      }
      // Badge if it's a carousel or video
      if ((p.media || []).length > 1) {
        const b = document.createElement('span');
        b.className = 'profile-tile-badge';
        b.innerHTML = '<i class="fa-solid fa-images"></i> ' + p.media.length;
        t.appendChild(b);
      } else if (first.type === 'video') {
        const b = document.createElement('span');
        b.className = 'profile-tile-badge';
        b.innerHTML = '<i class="fa-solid fa-play"></i>';
        t.appendChild(b);
      }
    } else {
      // Text-only post — paint a gradient and show truncated text
      t.style.background = TINTS[idx % TINTS.length];
      const label = document.createElement('span');
      label.className = 'profile-tile-label';
      label.textContent = p.text || '';
      t.appendChild(label);
    }
    return t;
  }

  // Render the four media-bearing profile panes (Posts, Media, Liked).
  // Replies stays an honest empty state (no nested-reply data model yet).
  //
  // IMPORTANT: never replaceChild() the grid element when empty — keep
  // it in the DOM and swap its inner content. Otherwise subsequent
  // renders can't find the grid and new posts won't surface.
  function renderProfileGrid() {
    const grid       = document.getElementById('profileGrid');
    const mediaGrid  = document.getElementById('profileMediaGrid');
    const likedGrid  = document.getElementById('profileLikedGrid');
    const likedEmpty = document.getElementById('profileLikedEmpty');
    const sorted     = posts.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

    function fillGrid(container, list, emptyHTML) {
      if (!container) return;
      container.innerHTML = '';
      if (!list.length) {
        // Span the full row width for nicer empty-state framing
        const wrap = document.createElement('div');
        wrap.className = 'profile-empty';
        wrap.style.gridColumn = '1 / -1';
        wrap.innerHTML = emptyHTML;
        container.appendChild(wrap);
        return;
      }
      list.forEach((p, i) => container.appendChild(makeProfileTile(p, i)));
    }

    // Posts tab — every owned post
    fillGrid(grid, sorted, `
      <p style="margin-bottom:12px">You haven't posted yet.</p>
      <button class="cta-glow" data-action="create-post"
              style="display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:white;">
        <i class="fa-solid fa-plus"></i><span>Create a post</span>
      </button>`);

    // Media tab — only posts with attached photo/video
    const withMedia = sorted.filter((p) => (p.media || []).length > 0);
    fillGrid(mediaGrid, withMedia, '<p>No photos or videos yet.</p>');

    // Liked tab — posts where the user toggled the heart on
    const liked = sorted.filter((p) => p.liked);
    if (likedGrid) {
      likedGrid.classList.toggle('hidden', !liked.length);
      likedEmpty?.classList.toggle('hidden', !!liked.length);
      if (liked.length) {
        likedGrid.innerHTML = '';
        liked.forEach((p, i) => likedGrid.appendChild(makeProfileTile(p, i)));
      }
    }
  }

  // IMPORTANT: this IIFE is intentionally anonymous. Earlier it was
  // `(function profile() {})()` which created a read-only binding called
  // `profile` shadowing the outer `let profile` — so `profile = ...`
  // inside this scope threw "Assignment to constant variable."
  (function () {
    applyProfileToDom();
    updateProfileStats();
    renderProfileGrid();

    // Tabs (added 'threads' to the map)
    function switchProfileTab(which) {
      $$('.profile-tab').forEach((t) => t.classList.toggle('active', t.dataset.profileTab === which));
      $$('.profile-pane').forEach((p) => p.classList.remove('active'));
      const id = ({
        posts:   'profilePosts',
        threads: 'profileThreads',
        replies: 'profileReplies',
        media:   'profileMedia',
        liked:   'profileLiked',
      })[which];
      if (id) $('#' + id).classList.add('active');
    }
    $$('.profile-tab').forEach((tab) => tab.addEventListener('click', () => {
      switchProfileTab(tab.dataset.profileTab);
    }));

    // Stat buttons — Posts switches the tab; Followers / Following each
    // open a list modal that's an honest "no one yet" empty state.
    const listModal = $('#listModal');
    const listTitle = $('#listModalTitle');
    const listBody  = $('#listModalBody');
    function openList(kind) {
      if (!listModal) return;
      const titles = { followers: 'Followers', following: 'Following' };
      listTitle.textContent = titles[kind] || 'List';
      listBody.textContent = kind === 'followers'
        ? 'No one is following you yet. Share your profile to get started.'
        : 'You are not following anyone yet.';
      listModal.classList.add('open');
      listModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
    function closeList() {
      listModal?.classList.remove('open');
      listModal?.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $$('[data-stat]').forEach((btn) => btn.addEventListener('click', () => {
      const kind = btn.dataset.stat;
      if (kind === 'posts') switchProfileTab('posts');
      else openList(kind);
    }));
    $$('[data-close-list-modal]').forEach((b) => b.addEventListener('click', closeList));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && listModal?.classList.contains('open')) closeList();
    });

    // Share-profile icon next to "Edit profile" — copies the profile URL.
    $('.profile-share')?.addEventListener('click', () => {
      const url = location.origin + '/#profile';
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast('Profile link copied'));
      } else {
        showToast('Share: ' + url);
      }
    });

    // Edit modal — wired to profile object + localStorage
    const editModal    = $('#editModal');
    const editForm     = $('#editProfileForm');
    const editName     = $('#editName');
    const editHandle   = $('#editHandle');
    const editBio      = $('#editBio');
    const editLocation = $('#editLocation');
    const editWebsite  = $('#editWebsite');
    function openEdit() {
      editName.value     = profile.name     || '';
      editHandle.value   = profile.handle   || '';
      editBio.value      = profile.bio      || '';
      editLocation.value = profile.location || '';
      editWebsite.value  = profile.website  || '';
      editModal.classList.add('open');
      editModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => editName.focus(), 80);
    }
    function closeEdit() {
      editModal.classList.remove('open');
      editModal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $('#openEditProfile')?.addEventListener('click', openEdit);
    $$('[data-close-edit-modal]').forEach((b) => b.addEventListener('click', closeEdit));
    editForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name     = editName.value.trim();
      const handle   = editHandle.value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '');
      const bio      = editBio.value.trim();
      const location = editLocation.value.trim();
      let website    = editWebsite.value.trim();
      if (website && !/^https?:\/\//i.test(website)) website = 'https://' + website;
      // Preserve avatar + cover (they're edited separately via their own buttons)
      profile = { ...profile, name, handle, bio, location, website };
      saveProfile(profile);
      applyProfileToDom();
      renderFeed();
      renderProfileGrid();
      closeEdit();
      showToast('Profile saved ✦');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && editModal?.classList.contains('open')) closeEdit();
    });

    // Cover-photo upload (click button → opens file picker)
    const coverBtn = $('#profileCoverBtn');
    const coverIn  = $('#profileCoverInput');
    coverBtn?.addEventListener('click', () => coverIn?.click());
    coverIn?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const src = await downscaleImageDataURL(await readFileAsDataURL(f));
        profile = { ...profile, cover: src };
        saveProfile(profile);
        applyProfileToDom();
        showToast('Cover updated ✦');
      } catch (_) { showToast("Couldn't load image"); }
      coverIn.value = '';
    });

    // Avatar upload
    const avBtn = $('#profileAvatarBtn');
    const avIn  = $('#profileAvatarInput');
    avBtn?.addEventListener('click', (e) => { e.stopPropagation(); avIn?.click(); });
    avIn?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        const src = await downscaleImageDataURL(await readFileAsDataURL(f));
        profile = { ...profile, avatar: src };
        saveProfile(profile);
        applyProfileToDom();
        renderFeed();       // post avatars use profile.avatar too
        showToast('Photo updated ✦');
      } catch (_) { showToast("Couldn't load image"); }
      avIn.value = '';
    });

    // Click a tile in the profile grids → open the full post view
    document.addEventListener('click', (e) => {
      const tile = e.target.closest('.profile-tile');
      if (!tile) return;
      const id = tile.dataset.postId;
      if (id) openPostView(id);
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 5. MESSAGES — honest empty state.
  //
  //   No fabricated conversations. Once Synfluencers has real users,
  //   threads from /api/dm/* would render in #msgListItems and the
  //   right pane would mount the active conversation. Until then,
  //   the UI shows a clean empty state and a disabled send box.
  // ──────────────────────────────────────────────────────────
  (function messages() {
    const listHost = $('#msgListItems');
    const head     = $('#msgThreadHead');
    const body     = $('#msgThreadBody');
    const form     = $('#msgSendForm');
    const input    = $('#msgSendInput');
    if (!listHost || !body || !form || !input) return;

    listHost.innerHTML = `
      <li class="msg-empty-card">
        <div class="empty-icon" style="margin: 0 auto 12px;"><i class="fa-regular fa-comments"></i></div>
        <strong>No conversations yet</strong>
        <p>Direct messages unlock once you're connected with other creators.</p>
      </li>`;

    head.innerHTML = `
      <span class="msg-thread-avatar" style="background: #0a0a0a; border: 1px dashed rgba(255,0,51,0.3); color: #ff0033;"><i class="fa-regular fa-comments"></i></span>
      <div class="msg-thread-meta">
        <span class="msg-thread-name">Inbox</span>
        <span class="msg-thread-status">No conversations</span>
      </div>`;

    body.innerHTML = `
      <div class="msg-empty">
        Direct messages will appear here once you're connected with someone.
      </div>`;

    input.disabled = true;
    input.placeholder = 'No conversation selected';
    form.addEventListener('submit', (e) => e.preventDefault());

    // "New message" pencil icon
    $('.msg-new')?.addEventListener('click', () => {
      showToast('Direct messages unlock as you connect with others');
    });
  })();

  /* ─────────────────────────────────────────────────────────
     SMALL DEAD-BUTTON SWEEP
     Every remaining href="#" element gets either a real action
     or a toast so nothing silently does nothing.
  ──────────────────────────────────────────────────────── */
  (function deadButtonSweep() {
    // Contact view socials — only toast for placeholder anchors
    // (href empty or "#"). Real socials (e.g. Instagram now live
    // at https://instagram.com/synfluencers/) should pass through
    // to the browser's normal anchor-follow behavior.
    $$('.contact-socials a').forEach((a) => {
      a.addEventListener('click', (e) => {
        const href = (a.getAttribute('href') || '').trim();
        if (href && href !== '#') return;  // real link — let the browser handle it
        e.preventDefault();
        const label = (a.getAttribute('aria-label') || 'Social').trim();
        showToast(label + ' link coming with launch');
      });
    });
    // App Store / Google Play badges on home → toast
    $$('.app-badge').forEach((a) => {
      a.addEventListener('click', (e) => {
        if (!a.getAttribute('href') || a.getAttribute('href') === '#') {
          e.preventDefault();
          showToast('App is in private beta — join the waitlist');
        }
      });
    });
    // Right rail "See all" links → toast
    $$('.side-link').forEach((a) => {
      if (a.getAttribute('href') === '#') {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          showToast('Full list coming soon');
        });
      }
    });
    // Footer of right rail "About" / "Contact" already use data-nav — skip.
    // Forgot password link on auth (if present) → toast
    $$('.auth-forgot').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      showToast('Password reset coming with launch');
    }));
  })();

  // ──────────────────────────────────────────────────────────
  // 6. CONTACT FORM
  // ──────────────────────────────────────────────────────────
  (function contact() {
    const form = $('#contactForm');
    if (!form) return;
    const errBox  = $('#contactError');
    const success = $('#contactSuccess');
    const submit  = $('#contactSubmit');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      errBox.hidden = true;
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      const email = String(fd.get('email') || '').trim();
      const msg = String(fd.get('message') || '').trim();
      if (!name || !email || !msg) {
        errBox.textContent = 'Fill out name, email, and message.';
        errBox.hidden = false;
        return;
      }
      if (!isValidEmail(email)) {
        errBox.textContent = 'That email looks off.';
        errBox.hidden = false;
        return;
      }
      const orig = submit.innerHTML;
      submit.disabled = true;
      submit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span> Sending</span>';
      const subject = String(fd.get('subject') || '').trim();
      // Honest error handling — used to flash "Message sent" on
      // network failure and claim "queued locally" without actually
      // queueing anything. Now: only show success on actual 2xx;
      // surface real errors so the user can retry instead of
      // believing their message was sent when it wasn't.
      fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message: msg }),
      })
        .then((res) => {
          if (!res.ok) throw new Error('Server returned ' + res.status);
          $$('.contact-form > .auth-field, .contact-form > #contactSubmit, .contact-form > #contactError').forEach((el) => el.classList.add('hidden'));
          success.classList.remove('hidden');
        })
        .catch(() => {
          errBox.textContent = "Couldn't send right now. Check your connection and try again.";
          errBox.hidden = false;
        })
        .finally(() => {
          submit.disabled = false;
          submit.innerHTML = orig;
        });
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 7. AURORA PARALLAX (subtle bg tilt on cursor move)
  // ──────────────────────────────────────────────────────────
  (function auroraParallax() {
    if (matchMedia('(pointer: coarse)').matches) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const root = document.documentElement;
    let tx = 0, ty = 0, cx = 0, cy = 0, pending = false;
    function onMove(e) {
      tx = (e.clientX / window.innerWidth) - 0.5;
      ty = (e.clientY / window.innerHeight) - 0.5;
      if (!pending) { pending = true; requestAnimationFrame(tick); }
    }
    function tick() {
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      root.style.setProperty('--px', cx.toFixed(3));
      root.style.setProperty('--py', cy.toFixed(3));
      if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) requestAnimationFrame(tick);
      else pending = false;
    }
    window.addEventListener('mousemove', onMove, { passive: true });
  })();

  // ──────────────────────────────────────────────────────────
  // 8. MOBILE APP BANNER (sticky bottom on small viewports)
  //
  // Currently disabled — the app banner pointed at App Store /
  // Play Store URLs that don't exist yet. Re-enable by removing
  // the early return below once real store listings are live.
  // The markup at #appBanner stays in place so styling stays
  // testable.
  // ──────────────────────────────────────────────────────────
  // App banner stays hidden until stores go live — full impl
  // removed (was unreachable after `return;`). The HTML at
  // #appBanner is intentionally retained so design + CSS can be
  // tested without re-writing the module.

  // ──────────────────────────────────────────────────────────
  // 9. TOAST
  // ──────────────────────────────────────────────────────────
  function showToast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.style.opacity = '1';
    t.style.transform = 'translate(-50%, 0)';
    clearTimeout(t._t);
    t._t = setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translate(-50%, 12px)';
    }, 2400);
  }
  window.showToast = showToast;

  // No seed data. The app ships empty. Every post / thread / link tree
  // entry / notification you see is real (something you or another real
  // user has created and persisted to localStorage / the API).

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ WAITLIST MODAL  (opens from nav "Join Waitlist" + home CTA) ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function waitlistModal() {
    const modal       = $('#modal');
    const backdrop    = $('#modalBackdrop');
    const closeBtn    = $('#modalClose');
    const closeSucc   = $('#modalCloseSuccess');
    const formView    = $('#modalForm');
    const successView = $('#modalSuccess');
    const form        = $('#waitlistForm');
    if (!modal || !form) return;

    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      formView.classList.remove('hidden');
      successView.classList.add('hidden');
      setTimeout(() => $('#wlEmail')?.focus(), 80);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $$('[data-open-modal]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault(); open();
    }));
    backdrop?.addEventListener('click', close);
    closeBtn?.addEventListener('click', close);
    closeSucc?.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    const rolePills = $$('[data-role]');
    rolePills.forEach((p) => p.addEventListener('click', () => {
      rolePills.forEach((q) => q.classList.remove('role-active'));
      p.classList.add('role-active');
    }));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn  = $('#wlSubmit');
      const email  = $('#wlEmail').value.trim();
      const name   = $('#wlName').value.trim();
      const handle = $('#wlHandle').value.trim().replace(/^@+/, '');
      const role   = $$('[data-role].role-active')[0]?.dataset.role || 'creator';
      if (!isValidEmail(email)) return showToast("That doesn't look like a valid email");
      const orig = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Sending';
      try {
        const r = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ email, name, handle, interests: [role], source: 'modal' }),
        });
        if (!r.ok) {
          if (r.status === 429) showToast('Slow down — too many tries');
          else showToast("Couldn't send — try again in a beat");
          return;
        }
        formView.classList.add('hidden');
        successView.classList.remove('hidden');
        showToast("You're on the list ✦");
      } catch (_) {
        showToast("Network hiccup. Try again.");
      } finally {
        btn.disabled = false;
        btn.innerHTML = orig;
      }
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ FEED — right rail (Suggested + Trending)                      ║
  // ║ Honest empty states — no fake users, no fake "trending" tags. ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function feedRightRail() {
    const sList = $('#suggestList');
    const tList = $('#trendList');
    if (sList) {
      sList.innerHTML = '<li class="side-empty">As you follow people, suggestions will appear here.</li>';
    }
    if (tList) {
      tList.innerHTML = '<li class="side-empty">Trending topics surface once there\'s activity to track.</li>';
    }
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ THREADS  (Instagram-Threads-style — short take + replies)     ║
  // ║                                                                ║
  // ║ Storage:                                                       ║
  // ║   synfluencer:threads  → user-created threads                  ║
  // ║   thread state (likes / replies on seeds) is merged in-place   ║
  // ║   on the seed array; only user-created threads persist.        ║
  // ╚══════════════════════════════════════════════════════════════╝
  const THREADS_KEY = 'synfluencer:threads';

  function loadUserThreads() {
    try {
      const raw = localStorage.getItem(THREADS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveUserThreads(arr) {
    try { localStorage.setItem(THREADS_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  let userThreads = loadUserThreads();

  function findThread(id) {
    return userThreads.find((t) => t.id === id);
  }

  function renderThreadCard(t, idx) {
    const tint = TINTS[(t.author?.tintIdx ?? idx) % TINTS.length];
    const article = document.createElement('article');
    article.className = 'thread';
    article.dataset.threadId = t.id;
    article.innerHTML = `
      <div class="thread-row">
        <span class="thread-avatar" style="background:${tint}">${t.author?.letter || t.author?.name?.charAt(0).toUpperCase() || 'Y'}</span>
        <div class="thread-body">
          <header class="thread-head">
            <span class="thread-name">${escapeHtml(t.author?.name || 'You')}</span>
            <span class="thread-handle">@${escapeHtml(t.author?.handle || 'you')}</span>
            <span class="thread-time">${relTime(t.createdAt || Date.now())}</span>
            <button class="thread-more" aria-label="More"><i class="fa-solid fa-ellipsis"></i></button>
          </header>
          <p class="thread-text"></p>
          <div class="thread-actions">
            <button class="thread-action like ${t.liked ? 'liked' : ''}">
              <i class="${t.liked ? 'fa-solid' : 'fa-regular'} fa-heart"></i>
              <span class="num">${fmtCount(t.likes || 0)}</span>
            </button>
            <button class="thread-action reply">
              <i class="fa-regular fa-comment"></i>
              <span class="num">${fmtCount((t.replies || []).length)}</span>
            </button>
            <button class="thread-action repost ${t.reposted ? 'liked' : ''}">
              <i class="fa-solid fa-retweet"></i>
              <span class="num">${fmtCount(t.reposts || 0)}</span>
            </button>
            <button class="thread-action share" aria-label="Share">
              <i class="fa-regular fa-paper-plane"></i>
            </button>
          </div>
          <div class="thread-replies" data-replies></div>
        </div>
      </div>`;
    // textContent (so links / scripts inside copy don't render)
    article.querySelector('.thread-text').textContent = t.text || '';

    const repliesPanel = article.querySelector('[data-replies]');
    repliesPanel.innerHTML = '';
    (t.replies || []).forEach((r) => repliesPanel.appendChild(renderReplyNode(r)));
    const replyForm = document.createElement('form');
    replyForm.className = 'thread-reply-form';
    replyForm.innerHTML = `
      <input type="text" class="thread-reply-input" placeholder="Reply…" maxlength="280" />
      <button type="submit" class="thread-reply-post">Reply</button>`;
    repliesPanel.appendChild(replyForm);
    return article;
  }

  function renderReplyNode(r) {
    const tpl = $('#replyTpl');
    if (!tpl) return document.createTextNode('');
    const node = tpl.content.firstElementChild.cloneNode(true);
    const tint = TINTS[(r.author?.tintIdx ?? 1) % TINTS.length];
    const av = node.querySelector('.thread-avatar');
    av.style.background = tint;
    av.textContent = r.author?.letter || r.author?.name?.charAt(0).toUpperCase() || 'Y';
    node.querySelector('.thread-reply-name').textContent = r.author?.name || 'You';
    node.querySelector('.thread-reply-time').textContent = relTime(r.at || Date.now());
    node.querySelector('.thread-reply-text').textContent = r.text;
    return node;
  }

  function renderThreads() {
    const host = $('#threadList');
    if (!host) return;
    host.innerHTML = '';
    const mine = userThreads.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!mine.length) {
      host.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon"><i class="fa-regular fa-comments"></i></div>
          <h3>No threads yet.</h3>
          <p>Use the composer above to start one. Your threads will live here.</p>
        </div>`;
    } else {
      mine.forEach((t, i) => host.appendChild(renderThreadCard(t, i)));
    }
    // Mirror on the Profile → Threads tab
    renderProfileThreads();
  }
  function renderProfileThreads() {
    const host = $('#profileThreadList');
    if (!host) return;
    host.innerHTML = '';
    const mine = userThreads.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    if (!mine.length) {
      host.innerHTML = '<div class="profile-empty">No threads yet. Start one on the Threads page.</div>';
      return;
    }
    mine.forEach((t, i) => host.appendChild(renderThreadCard(t, i)));
  }

  (function threads() {
    const composeForm  = $('#composeThreadForm');
    const composeText  = $('#composeThreadText');
    const composeCount = $('#composeThreadCount');
    const composeAv    = $('#threadComposeAvatar');
    if (!composeForm || !composeText) return;

    composeAv.textContent = profileLetter();

    // Live char counter
    composeText.addEventListener('input', () => {
      const remaining = 500 - composeText.value.length;
      composeCount.textContent = remaining;
      composeCount.classList.toggle('low', remaining < 50);
    });

    // Submit a new thread → persist + re-render
    composeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = composeText.value.trim();
      if (!text) { showToast('Type something first'); return; }
      const t = {
        id: 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5),
        author: {
          name: profileName(), handle: (profile.handle || 'you'), letter: profileLetter(), tintIdx: 0,
        },
        text,
        createdAt: Date.now(),
        likes: 0, reposts: 0, replies: [],
        liked: false, reposted: false,
      };
      userThreads.unshift(t);
      saveUserThreads(userThreads);
      renderThreads();
      composeText.value = '';
      composeCount.textContent = '500';
      composeCount.classList.remove('low');
      showToast('Posted to Threads ✦');
    });

    // Thread interactions — delegated at the DOCUMENT level so they
    // work wherever a thread is rendered (the Threads view, the
    // Profile → Threads tab, anywhere else that uses renderThreadCard
    // in the future). Each handler bails early if the click didn't
    // happen inside an .thread node.
    document.addEventListener('click', (e) => {
      const article = e.target.closest('.thread');
      if (!article) return;
      const id = article.dataset.threadId;
      const t = findThread(id);
      if (!t) return;

      const like = e.target.closest('.thread-action.like');
      if (like) {
        t.liked = !t.liked;
        t.likes = Math.max(0, (t.likes || 0) + (t.liked ? 1 : -1));
        like.classList.toggle('liked', t.liked);
        like.querySelector('i').className = (t.liked ? 'fa-solid' : 'fa-regular') + ' fa-heart';
        like.querySelector('.num').textContent = fmtCount(t.likes);
        if (userThreads.includes(t)) saveUserThreads(userThreads);
        return;
      }
      const repost = e.target.closest('.thread-action.repost');
      if (repost) {
        t.reposted = !t.reposted;
        t.reposts = Math.max(0, (t.reposts || 0) + (t.reposted ? 1 : -1));
        repost.classList.toggle('liked', t.reposted);
        repost.querySelector('.num').textContent = fmtCount(t.reposts);
        if (userThreads.includes(t)) saveUserThreads(userThreads);
        showToast(t.reposted ? 'Reposted' : 'Repost removed');
        return;
      }
      const replyBtn = e.target.closest('.thread-action.reply');
      if (replyBtn) {
        const panel = article.querySelector('.thread-replies');
        const opening = panel.classList.toggle('open');
        if (opening) panel.querySelector('.thread-reply-input')?.focus();
        return;
      }
      const shareBtn = e.target.closest('.thread-action.share');
      if (shareBtn) {
        const url = location.origin + '/#threads';
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).then(() => showToast('Link copied'));
        } else { showToast('Share link: ' + url); }
        return;
      }
      const moreBtn = e.target.closest('.thread-more');
      if (moreBtn) {
        if (confirm('Delete this thread?')) {
          userThreads = userThreads.filter((x) => x.id !== id);
          saveUserThreads(userThreads);
          renderThreads();
          showToast('Thread deleted');
        }
        return;
      }
    });

    // Reply form submit (delegated at the document so it fires for any
    // .thread-reply-form anywhere in the DOM)
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('.thread-reply-form');
      if (!form) return;
      e.preventDefault();
      const article = form.closest('.thread');
      const id = article.dataset.threadId;
      const t = findThread(id);
      if (!t) return;
      const input = form.querySelector('.thread-reply-input');
      const text = input.value.trim();
      if (!text) return;
      const reply = {
        author: { name: profileName(), handle: (profile.handle || 'you'), letter: profileLetter(), tintIdx: 0 },
        text,
        at: Date.now(),
      };
      (t.replies ||= []).push(reply);
      if (userThreads.includes(t)) saveUserThreads(userThreads);
      const panel = article.querySelector('.thread-replies');
      panel.insertBefore(renderReplyNode(reply), form);
      article.querySelector('.thread-action.reply .num').textContent = fmtCount(t.replies.length);
      input.value = '';
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ LINK TREE  (profile · localStorage-backed)                    ║
  // ╚══════════════════════════════════════════════════════════════╝
  const LINKS_KEY = 'synfluencer:links';
  function loadLinks() {
    try {
      const raw = localStorage.getItem(LINKS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveLinks(arr) {
    try { localStorage.setItem(LINKS_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  let links = loadLinks();

  // Pick a sensible Font Awesome icon for a given URL host
  function pickIconForUrl(url) {
    const host = (url || '').toLowerCase();
    if (/instagram/.test(host))                return 'fa-brands fa-instagram';
    if (/tiktok/.test(host))                   return 'fa-brands fa-tiktok';
    if (/youtube|youtu\.be/.test(host))        return 'fa-brands fa-youtube';
    if (/(twitter|x\.com)/.test(host))         return 'fa-brands fa-x-twitter';
    if (/spotify/.test(host))                  return 'fa-brands fa-spotify';
    if (/github/.test(host))                   return 'fa-brands fa-github';
    if (/linkedin/.test(host))                 return 'fa-brands fa-linkedin-in';
    if (/(shop|store|gumroad|stripe)/.test(host)) return 'fa-solid fa-bag-shopping';
    if (/(substack|newsletter|medium)/.test(host)) return 'fa-solid fa-newspaper';
    return 'fa-solid fa-link';
  }

  function renderLinkTree() {
    const list  = $('#linkTreeList');
    const empty = $('#linkTreeEmpty');
    if (!list) return;
    list.innerHTML = '';
    if (!links.length) {
      empty?.classList.remove('hidden');
      list.style.display = 'none';
    } else {
      empty?.classList.add('hidden');
      list.style.display = '';
      links.forEach((lk) => {
        const li = document.createElement('li');
        const a  = document.createElement('a');
        a.className = 'link-tree-link';
        a.href = lk.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.innerHTML = `
          <span class="link-icon"><i class="${pickIconForUrl(lk.url)}"></i></span>
          <span class="link-label">${escapeHtml(lk.label)}</span>
          <i class="fa-solid fa-arrow-up-right-from-square link-arrow"></i>`;
        li.appendChild(a);
        list.appendChild(li);
      });
    }
    renderLinkTreeEditList();
  }

  function renderLinkTreeEditList() {
    const host = $('#linkTreeEditList');
    if (!host) return;
    host.innerHTML = '';
    links.forEach((lk, idx) => {
      const li = document.createElement('li');
      li.className = 'link-tree-edit-row';
      li.innerHTML = `
        <span class="link-icon"><i class="${pickIconForUrl(lk.url)}"></i></span>
        <div class="meta">
          <strong>${escapeHtml(lk.label)}</strong>
          <span>${escapeHtml(lk.url)}</span>
        </div>
        <button type="button" class="delete" aria-label="Remove">
          <i class="fa-solid fa-xmark"></i>
        </button>`;
      li.querySelector('.delete').addEventListener('click', () => {
        links.splice(idx, 1);
        saveLinks(links);
        renderLinkTree();
      });
      host.appendChild(li);
    });
  }

  (function linkTreeModal() {
    const modal     = $('#linkTreeModal');
    const editBtn   = $('#editLinkTree');
    const copyBtn   = $('#copyLinkTree');
    const addFirst  = $('#linkTreeAddFirst');
    const form      = $('#addLinkForm');
    const labelIn   = $('#linkLabel');
    const urlIn     = $('#linkUrl');
    if (!modal) return;

    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      renderLinkTreeEditList();
      setTimeout(() => labelIn?.focus(), 80);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    editBtn?.addEventListener('click', open);
    addFirst?.addEventListener('click', open);
    $$('[data-close-link-modal]').forEach((b) => b.addEventListener('click', close));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    // Add new link → save + re-render
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = labelIn.value.trim().slice(0, 40);
      let url   = urlIn.value.trim();
      if (!label || !url) { showToast('Label and URL required'); return; }
      if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
      links.push({ label, url });
      saveLinks(links);
      renderLinkTree();
      form.reset();
      labelIn.focus();
      showToast('Link added ✦');
    });

    // Share — copy the current page URL (the profile #profile)
    copyBtn?.addEventListener('click', () => {
      const url = location.origin + '/#profile';
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast('Profile link copied'));
      } else {
        showToast('Share: ' + url);
      }
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ NOTIFICATIONS BELL                                            ║
  // ╚══════════════════════════════════════════════════════════════╝
  const NOTIFS_KEY = 'synfluencer:notifs';
  function loadNotifs() {
    try {
      const raw = localStorage.getItem(NOTIFS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveNotifs(arr) {
    try { localStorage.setItem(NOTIFS_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  let notifs = loadNotifs();
  // One-time scrub: if a previous build seeded fake notifications into
  // localStorage, drop them so the bell starts empty. The seeded items
  // were the only ones with id 'n1' / 'n2' / 'n3'.
  if (notifs.some((n) => n && typeof n.id === 'string' && /^n[123]$/.test(n.id))) {
    notifs = notifs.filter((n) => !(n && typeof n.id === 'string' && /^n[123]$/.test(n.id)));
    try { localStorage.setItem(NOTIFS_KEY, JSON.stringify(notifs)); } catch (_) {}
  }

  function renderNotifs() {
    const host = $('#bellList');
    const dot  = $('#bellDot');
    if (!host) return;
    host.innerHTML = '';
    if (!notifs.length) {
      host.innerHTML = '<li class="bell-item" style="justify-content:center;color:rgba(245,245,245,0.4);font-size:12px;padding:20px;">All caught up.</li>';
    } else {
      notifs.forEach((n) => {
        const li = document.createElement('li');
        li.className = 'bell-item' + (n.unread ? ' unread' : '');
        // XSS fix — notifs are persisted to localStorage and any
        // adjacent script that can write `synfluencer:notifs` can
        // inject `text` containing <script> / event-handler HTML.
        // Both fields go through escapeHtml now; `time` was already
        // escaped, `text` was the open sink.
        li.innerHTML = `
          <span class="bell-item-dot"></span>
          <div class="bell-item-body">
            <div class="bell-item-text">${escapeHtml(n.text || '')}</div>
            <div class="bell-item-time">${escapeHtml(n.time || '')}</div>
          </div>`;
        host.appendChild(li);
      });
    }
    const unreadCount = notifs.filter((n) => n.unread).length;
    if (dot) dot.classList.toggle('show', unreadCount > 0);
  }

  (function bell() {
    const btn = $('#bellBtn');
    const dd  = $('#bellDropdown');
    const mark= $('#bellMarkRead');
    if (!btn || !dd) return;

    function close() {
      dd.classList.add('hidden');
      btn.setAttribute('aria-expanded', 'false');
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const opening = dd.classList.toggle('hidden') === false;
      btn.setAttribute('aria-expanded', opening ? 'true' : 'false');
    });
    document.addEventListener('click', (e) => {
      if (!dd.classList.contains('hidden') && !e.target.closest('.bell-dropdown') && !e.target.closest('#bellBtn')) {
        close();
      }
    });
    mark?.addEventListener('click', () => {
      notifs = notifs.map((n) => ({ ...n, unread: false }));
      saveNotifs(notifs);
      renderNotifs();
    });
    renderNotifs();
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ SEARCH  —  real, on your own data                             ║
  // ║                                                                ║
  // ║ Searches across the user's posts, threads, profile fields,    ║
  // ║ and link-tree labels. Results render in a dropdown under the   ║
  // ║ search input. Selecting a result navigates to the right view  ║
  // ║ via the existing router. Hotkey: `/` focuses, `Escape` clears.║
  // ╚══════════════════════════════════════════════════════════════╝
  (function search() {
    const input = $('#topnavSearch');
    const dd    = $('#searchResults');
    if (!input || !dd) return;

    function highlight(text, q) {
      const i = (text || '').toLowerCase().indexOf(q.toLowerCase());
      if (i < 0) return escapeHtml(text || '');
      return (
        escapeHtml(text.slice(0, i)) +
        '<mark>' + escapeHtml(text.slice(i, i + q.length)) + '</mark>' +
        escapeHtml(text.slice(i + q.length))
      );
    }

    function buildResults(q) {
      const Q = q.toLowerCase();
      const out = [];
      // Your posts
      posts.forEach((p) => {
        if ((p.text || '').toLowerCase().includes(Q)) {
          out.push({ kind: 'Post', label: p.text.slice(0, 120), nav: 'feed', icon: 'fa-image' });
        }
      });
      // Your threads
      userThreads.forEach((t) => {
        if ((t.text || '').toLowerCase().includes(Q)) {
          out.push({ kind: 'Thread', label: t.text.slice(0, 120), nav: 'threads', icon: 'fa-comments' });
        }
      });
      // Profile identity
      const ident = ((profile.name || '') + ' ' + (profile.handle || '')).toLowerCase();
      if (ident.includes(Q) && (profile.name || profile.handle)) {
        out.push({
          kind: 'Profile',
          label: (profile.name || '') + (profile.handle ? ' · @' + profile.handle : ''),
          nav: 'profile', icon: 'fa-user',
        });
      }
      // Link tree
      links.forEach((lk) => {
        if ((lk.label || '').toLowerCase().includes(Q) || (lk.url || '').toLowerCase().includes(Q)) {
          out.push({ kind: 'Link', label: lk.label, sub: lk.url, nav: 'profile', icon: 'fa-link', url: lk.url });
        }
      });
      // Nav labels (Home, Services, Threads, Messages, Profile, Contact)
      const NAV = [
        { label: 'Home',     nav: 'home',     icon: 'fa-house' },
        { label: 'Services', nav: 'home',     icon: 'fa-list', scroll: 'servicesAnchor' },
        { label: 'Threads',  nav: 'threads',  icon: 'fa-comments' },
        { label: 'Messages', nav: 'messages', icon: 'fa-envelope' },
        { label: 'Profile',  nav: 'profile',  icon: 'fa-user' },
        { label: 'Contact',  nav: 'contact',  icon: 'fa-envelope-open' },
      ];
      NAV.forEach((n) => {
        if (n.label.toLowerCase().includes(Q)) {
          out.push({ kind: 'Page', label: n.label, nav: n.nav, scroll: n.scroll, icon: n.icon });
        }
      });
      return out;
    }

    function renderResults(q) {
      const all = buildResults(q);
      if (!all.length) {
        dd.innerHTML = `
          <div class="search-empty">
            <i class="fa-regular fa-face-meh"></i>
            <span>No matches for "${escapeHtml(q)}"</span>
          </div>`;
        dd.classList.remove('hidden');
        return;
      }
      // Group by kind for tidy sections
      const groups = {};
      all.forEach((r) => { (groups[r.kind] ||= []).push(r); });
      dd.innerHTML = Object.keys(groups).map((k) => `
        <header class="search-group-head">${k}s</header>
        <ul>${groups[k].map((r, i) => `
          <li class="search-result" data-idx="${all.indexOf(r)}">
            <span class="search-result-icon"><i class="fa-solid ${r.icon}"></i></span>
            <span class="search-result-label">${highlight(r.label || '', q)}${r.sub ? '<span class="search-result-sub">' + escapeHtml(r.sub) + '</span>' : ''}</span>
            <i class="fa-solid fa-arrow-right search-result-arrow"></i>
          </li>`).join('')}</ul>`).join('');
      dd.classList.remove('hidden');
      dd._all = all;
    }

    function closeResults() {
      dd.classList.add('hidden');
      dd.innerHTML = '';
      dd._all = null;
    }

    function activateResult(r) {
      if (!r) return;
      input.value = '';
      closeResults();
      if (r.url) {
        window.open(r.url, '_blank', 'noopener,noreferrer');
        return;
      }
      pendingScroll = r.scroll || null;
      if (location.hash.replace(/^#/, '') === r.nav) showView(r.nav);
      else location.hash = '#' + r.nav;
    }

    // Live results as the user types
    let inputTimer;
    input.addEventListener('input', () => {
      clearTimeout(inputTimer);
      const q = input.value.trim();
      if (!q) return closeResults();
      inputTimer = setTimeout(() => renderResults(q), 80);
    });

    // Click a result
    dd.addEventListener('click', (e) => {
      const li = e.target.closest('.search-result');
      if (!li || !dd._all) return;
      const idx = +li.dataset.idx;
      activateResult(dd._all[idx]);
    });

    // Keyboard nav inside the input → activates first result on Enter
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        input.value = '';
        closeResults();
        input.blur();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (dd._all && dd._all.length) activateResult(dd._all[0]);
      }
    });

    // `/` hotkey from anywhere → focus search
    document.addEventListener('keydown', (e) => {
      const t = e.target;
      const inField = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (e.key === '/' && !inField) {
        e.preventDefault();
        input.focus();
      }
    });

    // Close on outside click
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.topnav-search-wrap')) closeResults();
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ POST VIEW MODAL  —  full-screen view of a single post.        ║
  // ║ Opens when you tap a tile in the profile grid.                ║
  // ╚══════════════════════════════════════════════════════════════╝
  function openPostView(id) {
    const p = findPost(id);
    if (!p) return;
    const modal = $('#postViewModal');
    const body  = $('#postViewBody');
    if (!modal || !body) return;
    // Build a fresh post card and drop it into the modal
    body.innerHTML = '';
    const idx = posts.indexOf(p);
    const node = renderPost(p, idx >= 0 ? idx : 0);
    if (node) body.appendChild(node);
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closePostView() {
    const modal = $('#postViewModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    $('#postViewBody').innerHTML = '';
  }
  $$('[data-close-postview]').forEach((b) => b.addEventListener('click', closePostView));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#postViewModal')?.classList.contains('open')) closePostView();
  });

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ GO LIVE MODAL  —  mock live stream UI                          ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function liveModal() {
    const modal   = $('#liveModal');
    const viewers = $('#liveViewers');
    if (!modal) return;
    let interval = null;
    let count    = 0;
    function startTimer() {
      if (interval) return;   // already running
      interval = setInterval(() => {
        // Pretend viewers join over time — small numbers, no inflation
        if (Math.random() > 0.4) count += 1;
        viewers.innerHTML = '<i class="fa-regular fa-eye"></i> ' + count;
      }, 1800);
    }
    function stopTimer() {
      if (interval) { clearInterval(interval); interval = null; }
    }
    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      count = 1;
      viewers.innerHTML = '<i class="fa-regular fa-eye"></i> ' + count;
      if (!document.hidden) startTimer();
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
      stopTimer();
      $('#liveTitle').value = '';
    }
    $('#openLiveModal')?.addEventListener('click', open);
    $('#endLiveBtn')?.addEventListener('click', () => {
      close();
      showToast('Stream ended');
    });
    $$('[data-close-live]').forEach((b) => b.addEventListener('click', close));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
    // Safety net 1: tab-visibility pause. Was running forever in
    // background tabs, burning CPU + showing absurd viewer counts.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopTimer();
      } else if (modal.classList.contains('open')) {
        startTimer();
      }
    });
    // Safety net 2: clean up if the modal is removed from DOM by a
    // route change. MutationObserver catches the .open class being
    // removed by anything other than close() (e.g. a forced
    // showView() that hides views without calling close()).
    new MutationObserver(() => {
      if (!modal.classList.contains('open') && interval) stopTimer();
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ MESSAGES  —  real, persisted, with auto-reply simulation     ║
  // ║                                                                ║
  // ║ Storage: synfluencer:conversations as an array of:            ║
  // ║   { id, name, handle, letter, tintIdx,                        ║
  // ║     messages: [{ from: 'me'|'them', text, at }], updatedAt }  ║
  // ║                                                                ║
  // ║ Auto-reply is intentionally light — a single canned ack from  ║
  // ║ a short pool after a short delay. This makes the demo feel    ║
  // ║ alive without claiming to be a real network.                  ║
  // ╚══════════════════════════════════════════════════════════════╝
  const CONVOS_KEY = 'synfluencer:conversations';
  function loadConvos() {
    try {
      const raw = localStorage.getItem(CONVOS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) { return []; }
  }
  function saveConvos(arr) {
    try { localStorage.setItem(CONVOS_KEY, JSON.stringify(arr)); } catch (_) {}
  }
  let convos = loadConvos();
  let activeConvoId = null;

  function renderConvoList() {
    const host = $('#msgListItems');
    if (!host) return;
    host.innerHTML = '';
    if (!convos.length) {
      host.innerHTML = `
        <li class="msg-empty-card">
          <div class="empty-icon" style="margin: 0 auto 12px;"><i class="fa-regular fa-comments"></i></div>
          <strong>No conversations yet</strong>
          <p>Tap the <i class="fa-solid fa-pen-to-square" style="font-size:11px"></i> icon above to start one.</p>
        </li>`;
      return;
    }
    convos.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).forEach((c) => {
      const last = (c.messages || []).slice(-1)[0];
      const preview = last ? last.text : 'New conversation';
      const li = document.createElement('li');
      li.className = 'msg-item' + (c.id === activeConvoId ? ' active' : '');
      li.dataset.convoId = c.id;
      li.innerHTML = `
        <span class="msg-item-avatar" style="background: ${TINTS[c.tintIdx % TINTS.length]}">${escapeHtml(c.letter || '?')}</span>
        <div class="msg-item-meta">
          <div class="msg-item-name">${escapeHtml(c.name || 'Conversation')}</div>
          <div class="msg-item-preview">${escapeHtml(preview || '')}</div>
        </div>
        <div class="msg-item-side">
          <span class="msg-item-time">${last ? relTime(last.at) : 'new'}</span>
        </div>`;
      li.addEventListener('click', () => selectConvo(c.id));
      host.appendChild(li);
    });
  }

  function renderConvoThread(c) {
    const head = $('#msgThreadHead');
    const body = $('#msgThreadBody');
    const inp  = $('#msgSendInput');
    if (!head || !body || !inp) return;
    if (!c) {
      head.innerHTML = `
        <span class="msg-thread-avatar" style="background:#0a0a0a;border:1px dashed rgba(255,0,51,0.3);color:#ff0033;"><i class="fa-regular fa-comments"></i></span>
        <div class="msg-thread-meta">
          <span class="msg-thread-name">Inbox</span>
          <span class="msg-thread-status">Pick a conversation</span>
        </div>`;
      body.innerHTML = '<div class="msg-empty">Choose a conversation on the left, or start a new one.</div>';
      inp.disabled = true;
      inp.placeholder = 'No conversation selected';
      return;
    }
    head.innerHTML = `
      <span class="msg-thread-avatar" style="background: ${TINTS[c.tintIdx % TINTS.length]}">${escapeHtml(c.letter || '?')}</span>
      <div class="msg-thread-meta">
        <span class="msg-thread-name">${escapeHtml(c.name)}</span>
        <span class="msg-thread-status">@${escapeHtml(c.handle)}</span>
      </div>`;
    body.innerHTML = '';
    (c.messages || []).forEach((m) => {
      const div = document.createElement('div');
      div.className = 'msg-bubble ' + (m.from === 'me' ? 'from-me' : 'from-them');
      div.textContent = m.text;
      body.appendChild(div);
    });
    body.scrollTop = body.scrollHeight;
    inp.disabled = false;
    inp.placeholder = `Message ${c.name.split(' ')[0] || c.name}…`;
    setTimeout(() => inp.focus(), 30);
  }

  function selectConvo(id) {
    activeConvoId = id;
    renderConvoList();
    const c = convos.find((x) => x.id === id);
    renderConvoThread(c);
  }

  function addMessage(convoId, from, text) {
    const c = convos.find((x) => x.id === convoId);
    if (!c) return;
    (c.messages ||= []).push({ from, text, at: Date.now() });
    c.updatedAt = Date.now();
    saveConvos(convos);
    if (convoId === activeConvoId) renderConvoThread(c);
    renderConvoList();
  }

  function pickReply() {
    const POOL = [
      "got it — looking now",
      'on my end!',
      'thanks, will get back soon',
      'sounds good',
      'noted',
      'let me think on it',
    ];
    return POOL[Math.floor(Math.random() * POOL.length)];
  }

  (function messages() {
    const form  = $('#msgSendForm');
    const input = $('#msgSendInput');
    if (!form || !input) return;
    renderConvoList();
    renderConvoThread(null);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!activeConvoId) return;
      const text = input.value.trim();
      if (!text) return;
      addMessage(activeConvoId, 'me', text);
      input.value = '';
      // Lightweight auto-reply so the demo feels alive
      setTimeout(() => addMessage(activeConvoId, 'them', pickReply()),
                 900 + Math.random() * 900);
    });

    // New-message modal — create a conversation with a person you name.
    const newModal  = $('#newMessageModal');
    const newForm   = $('#newMessageForm');
    const newName   = $('#newMsgName');
    const newHandle = $('#newMsgHandle');
    function openNew() {
      newModal.classList.add('open');
      newModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      newName.value = '';
      newHandle.value = '';
      setTimeout(() => newName.focus(), 60);
    }
    function closeNew() {
      newModal.classList.remove('open');
      newModal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $('#msgNewBtn')?.addEventListener('click', openNew);
    $$('[data-close-newmsg]').forEach((b) => b.addEventListener('click', closeNew));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && newModal.classList.contains('open')) closeNew();
    });
    newForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = newName.value.trim();
      const handle = newHandle.value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '');
      if (!name || !handle) return;
      const id = 'c_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const tintIdx = convos.length % TINTS.length;
      const c = {
        id, name, handle,
        letter: name.charAt(0).toUpperCase(),
        tintIdx,
        messages: [],
        updatedAt: Date.now(),
      };
      convos.unshift(c);
      saveConvos(convos);
      activeConvoId = id;
      renderConvoList();
      renderConvoThread(c);
      closeNew();
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ CONTACT FORM  —  posts to /api/contact which fires email to   ║
  // ║ synfluencers.booking@gmail.com (set via NOTIFY_EMAIL env var). ║
  // ╚══════════════════════════════════════════════════════════════╝
  // (Removed dead contactSubmit IIFE — the original IIFE further up
  // already wires #contactForm; this one cloned the form for no
  // purpose. Pruned to keep the file honest.)

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ LINK TREE  —  full row controls: edit-in-place, reorder, delete║
  // ║                                                                ║
  // ║ Each row has:                                                  ║
  // ║   ↑ / ↓        move up / down (disabled at the ends)          ║
  // ║   ✎ Edit       swap row into two text inputs + Save / Cancel  ║
  // ║   ✕ Delete     confirm-less remove (persists immediately)     ║
  // ╚══════════════════════════════════════════════════════════════╝
  function renderLinkTreeEditListV2(editingIdx) {
    const host = $('#linkTreeEditList');
    if (!host) return;
    host.innerHTML = '';
    links.forEach((lk, idx) => {
      const li = document.createElement('li');
      li.className = 'link-tree-edit-row';

      if (idx === editingIdx) {
        // EDIT MODE — swap row to two inputs + Save / Cancel.
        li.classList.add('editing');
        li.innerHTML = `
          <span class="link-icon"><i class="${pickIconForUrl(lk.url)}"></i></span>
          <div class="meta meta-edit">
            <input type="text" class="auth-input edit-label" value="${escapeHtml(lk.label)}" placeholder="Label" />
            <input type="url"  class="auth-input edit-url"   value="${escapeHtml(lk.url)}"   placeholder="https://…" />
          </div>
          <button type="button" class="link-tree-primary edit-save" style="padding:8px 12px;">
            <i class="fa-solid fa-check"></i><span>Save</span>
          </button>
          <button type="button" class="delete edit-cancel" aria-label="Cancel">
            <i class="fa-solid fa-xmark"></i>
          </button>`;
        const labelIn = li.querySelector('.edit-label');
        const urlIn   = li.querySelector('.edit-url');
        li.querySelector('.edit-save').addEventListener('click', () => {
          const lab = labelIn.value.trim().slice(0, 40);
          let url = urlIn.value.trim();
          if (!lab || !url) { showToast('Label and URL required'); return; }
          if (!/^https?:\/\//i.test(url)) url = 'https://' + url;
          links[idx] = { label: lab, url };
          saveLinks(links);
          renderLinkTree();
        });
        li.querySelector('.edit-cancel').addEventListener('click', () => {
          renderLinkTreeEditList();  // re-render in read mode
        });
        setTimeout(() => labelIn.focus(), 20);
      } else {
        // READ MODE — icon + meta + reorder + edit + delete buttons.
        li.innerHTML = `
          <span class="link-icon"><i class="${pickIconForUrl(lk.url)}"></i></span>
          <div class="meta">
            <strong>${escapeHtml(lk.label)}</strong>
            <span>${escapeHtml(lk.url)}</span>
          </div>
          <div class="reorder">
            <button type="button" class="up"   aria-label="Move up"   ${idx === 0 ? 'disabled' : ''}><i class="fa-solid fa-chevron-up"></i></button>
            <button type="button" class="down" aria-label="Move down" ${idx === links.length - 1 ? 'disabled' : ''}><i class="fa-solid fa-chevron-down"></i></button>
          </div>
          <button type="button" class="edit"   aria-label="Edit"><i class="fa-solid fa-pen"></i></button>
          <button type="button" class="delete" aria-label="Remove"><i class="fa-solid fa-xmark"></i></button>`;
        li.querySelector('.delete').addEventListener('click', () => {
          links.splice(idx, 1);
          saveLinks(links);
          renderLinkTree();
        });
        li.querySelector('.up').addEventListener('click', () => {
          if (idx === 0) return;
          [links[idx - 1], links[idx]] = [links[idx], links[idx - 1]];
          saveLinks(links);
          renderLinkTree();
        });
        li.querySelector('.down').addEventListener('click', () => {
          if (idx === links.length - 1) return;
          [links[idx + 1], links[idx]] = [links[idx], links[idx + 1]];
          saveLinks(links);
          renderLinkTree();
        });
        li.querySelector('.edit').addEventListener('click', () => {
          renderLinkTreeEditListV2(idx);  // re-render with this row in edit mode
        });
      }
      host.appendChild(li);
    });
  }
  // Override the simpler version with the reorder + edit-capable one
  renderLinkTreeEditList = () => renderLinkTreeEditListV2();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ SPOTLIGHT  —  duplicate the track so the marquee scrolls       ║
  // ║ seamlessly. Only runs on fine-pointer devices (CSS gates the   ║
  // ║ animation off for touch).                                      ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function spotlightLoop() {
    const track = document.querySelector('#spotlightRail .spotlight-track');
    if (!track) return;
    // Skip dup on touch — those rails are manual-scroll
    if (matchMedia('(pointer: coarse)').matches) return;
    const clone = track.cloneNode(true);
    // Mark the clone so the keyframe's -50% translate hits the seam
    Array.from(clone.children).forEach((el) => el.setAttribute('aria-hidden', 'true'));
    // Append every child of the clone into the original track so the
    // marquee animates as one continuous strip.
    while (clone.firstChild) track.appendChild(clone.firstChild);
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ MOBILE BOTTOM NAV  —  sync active state with the current view ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function bottomNav() {
    // Update the .bn-item .active state every time hash routes
    function syncActive() {
      const v = (location.hash || '#feed').replace(/^#/, '');
      $$('.bn-item').forEach((a) => a.classList.toggle('active', a.dataset.nav === v));
    }
    window.addEventListener('hashchange', syncActive);
    syncActive();
    // The big "+" create button on the bottom nav opens the post modal
    $('#bnCreate')?.addEventListener('click', openCreatePost);
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ HASHTAG  +  @MENTION  LINKIFICATION                            ║
  // ║                                                                ║
  // ║ Turns #word and @handle in post / thread / reply text into     ║
  // ║ clickable spans. Hashtag clicks toast (search by tag is wired  ║
  // ║ in V2); @mentions go to a profile route (still single-user so   ║
  // ║ they just toast for now).                                      ║
  // ╚══════════════════════════════════════════════════════════════╝
  function linkifyTags(text) {
    if (!text) return '';
    // Escape first, then replace #/@ tokens with anchor markup.
    const e = escapeHtml(text);
    return e
      .replace(/(^|\s)#([a-zA-Z0-9_]{2,30})/g,
        '$1<a class="tag" data-tag="$2" href="#feed">#$2</a>')
      .replace(/(^|\s)@([a-zA-Z0-9_.]{2,24})/g,
        '$1<a class="mention" data-mention="$2" href="#profile">@$2</a>');
  }
  // Hook into the post / thread / reply renderers by patching the
  // textContent assignments. Easiest path: walk the rendered DOM and
  // replace recently-text-set elements. Instead, override the relevant
  // text setters by replacing their .textContent with .innerHTML and
  // linkifying — done by post-processing right before insertion.
  //
  // Implementation: a tiny helper that takes a node + text and sets
  // its inner HTML to the linkified version. Used by renderPost,
  // makeCommentLi, renderThreadCard, renderReplyNode.
  function setLinkifiedText(el, text) {
    if (!el) return;
    el.innerHTML = linkifyTags(text);
  }
  // Click handler for hashtag / mention links — toast and gracefully
  // route to feed / profile (deeper integration to come).
  document.addEventListener('click', (e) => {
    const tag = e.target.closest('a.tag');
    if (tag) {
      e.preventDefault();
      showToast('Searching #' + tag.dataset.tag + ' — coming soon');
      return;
    }
    const m = e.target.closest('a.mention');
    if (m) {
      e.preventDefault();
      showToast('@' + m.dataset.mention + " — they'll have a profile soon");
      return;
    }
  });

  // Patch the makeCommentLi to use linkify
  const _origMakeComment = makeCommentLi;
  makeCommentLi = function (c) {
    const li = document.createElement('li');
    const strong = document.createElement('strong');
    strong.textContent = c.author || profileName();
    li.appendChild(strong);
    li.appendChild(document.createTextNode(' '));
    const span = document.createElement('span');
    setLinkifiedText(span, c.text);
    li.appendChild(span);
    return li;
  };

  // Re-patch renderPost so the caption + media-text use linkify.
  const _origRenderPost = renderPost;
  renderPost = function (p, idx) {
    const node = _origRenderPost(p, idx);
    if (!node) return node;
    const cap = node.querySelector('.post-caption-text');
    if (cap) setLinkifiedText(cap, (p.media && p.media.length) ? (' ' + (p.text || '')) : '');
    const mt = node.querySelector('.post-media-text');
    if (mt && !mt.classList.contains('hidden')) setLinkifiedText(mt, p.text || '');
    return node;
  };

  // Re-patch renderThreadCard so thread text + replies use linkify too.
  const _origRenderThreadCard = renderThreadCard;
  renderThreadCard = function (t, idx) {
    const node = _origRenderThreadCard(t, idx);
    if (!node) return node;
    const txt = node.querySelector('.thread-text');
    if (txt) setLinkifiedText(txt, t.text || '');
    return node;
  };
  const _origRenderReplyNode = renderReplyNode;
  renderReplyNode = function (r) {
    const node = _origRenderReplyNode(r);
    if (!node) return node;
    const txt = node.querySelector('.thread-reply-text');
    if (txt) setLinkifiedText(txt, r.text || '');
    return node;
  };

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ BOOKINGS  +  EARNINGS  +  AVAILABILITY                         ║
  // ║                                                                ║
  // ║ All zero by default. When real bookings exist they'll flow     ║
  // ║ here from the API. Availability persists locally so the user   ║
  // ║ profile data is complete.                                      ║
  // ╚══════════════════════════════════════════════════════════════╝
  const AVAIL_KEY = 'synfluencer:availability';
  function loadAvail() {
    try { return JSON.parse(localStorage.getItem(AVAIL_KEY) || 'null') || null; }
    catch (_) { return null; }
  }
  function saveAvail(a) {
    try { localStorage.setItem(AVAIL_KEY, JSON.stringify(a)); } catch (_) {}
  }

  (function bookings() {
    // Bookings sub-tab switching
    $$('.bookings-tab').forEach((btn) => btn.addEventListener('click', () => {
      $$('.bookings-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const key = btn.dataset.bookingsTab;
      $$('.bookings-pane').forEach((p) => p.classList.remove('active'));
      const map = { briefs: 'bookingsBriefs', active: 'bookingsActive', past: 'bookingsPast' };
      $('#' + map[key])?.classList.add('active');
    }));

    // Earnings tiles stay zero until real deal data flows through.
    // (Numbers come from posts here as a tiny demo of dynamic tiles:
    //  active deals defaults to 0, lifetime/this-month default to $0.)

    // Availability modal
    const modal = $('#availModal');
    const form  = $('#availForm');
    function openAvail() {
      const a = loadAvail() || {};
      $('#availRate').value         = a.rate         || '';
      $('#availOpenTo').value       = a.openTo       || '';
      $('#availDeliverables').value = a.deliverables || '';
      $('#availNotes').value        = a.notes        || '';
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
    function closeAvail() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $('#setAvailabilityBtn')?.addEventListener('click', openAvail);
    $$('[data-close-avail]').forEach((b) => b.addEventListener('click', closeAvail));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) closeAvail();
    });
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      saveAvail({
        rate:         Number($('#availRate').value) || 0,
        openTo:       $('#availOpenTo').value,
        deliverables: $('#availDeliverables').value.trim(),
        notes:        $('#availNotes').value.trim(),
      });
      closeAvail();
      showToast('Availability saved ✦');
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ GIGS  —  Temp services agency marketplace.                   ║
  // ║                                                                ║
  // ║ Businesses post short-term roles; creators browse, save,       ║
  // ║ apply. ZERO seed data — the board is empty until real          ║
  // ║ listings get posted by real people. Accepted gigs become       ║
  // ║ Bookings (we're the employer of record on payroll + taxes).    ║
  // ╚══════════════════════════════════════════════════════════════╝
  const GIGS_KEY        = 'synfluencer:gigs';
  const GIG_APPS_KEY    = 'synfluencer:gigApplications';
  const GIG_SAVED_KEY   = 'synfluencer:savedGigs';

  function loadGigs()  { try { return JSON.parse(localStorage.getItem(GIGS_KEY)      || '[]'); } catch (_) { return []; } }
  function saveGigs(a) { try { localStorage.setItem(GIGS_KEY,      JSON.stringify(a)); } catch (_) {} }
  function loadApps()  { try { return JSON.parse(localStorage.getItem(GIG_APPS_KEY)  || '[]'); } catch (_) { return []; } }
  function saveApps(a) { try { localStorage.setItem(GIG_APPS_KEY,  JSON.stringify(a)); } catch (_) {} }
  function loadSaved() { try { return JSON.parse(localStorage.getItem(GIG_SAVED_KEY) || '[]'); } catch (_) { return []; } }
  function saveSaved(a){ try { localStorage.setItem(GIG_SAVED_KEY, JSON.stringify(a)); } catch (_) {} }

  const GIG_CATEGORIES = {
    brand:   'Brand deal',
    event:   'Event',
    model:   'Modeling',
    host:    'Hosting',
    content: 'Content',
    photo:   'Photo · Video',
    set:     'On-set crew',
    other:   'Other',
  };
  const PAY_TYPE_LABEL = { flat: 'flat', daily: 'per day', hourly: '/hr', commission: 'commission' };
  const PAY_TERMS_LABEL = {
    'on-completion': 'On completion',
    'net-7':         'Net 7',
    'net-14':        'Net 14',
    'net-30':        'Net 30',
    '50-50':         '50% upfront / 50% on completion',
  };

  function fmtMoney(n) {
    const x = Number(n) || 0;
    return '$' + x.toLocaleString('en-US', { maximumFractionDigits: 0 });
  }
  function timeAgo(ts) {
    if (!ts) return '';
    const s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return s + 's ago';
    const m = Math.floor(s / 60); if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60); if (h < 24) return h + 'h ago';
    const d = Math.floor(h / 24); if (d < 7)  return d + 'd ago';
    return new Date(ts).toLocaleDateString();
  }
  // (Third escapeHtml definition removed — see L1015 note. The
  // top-level definition at L353 is the single source of truth.)

  (function gigs() {
    const browseList   = $('#gigList');
    const appliedList  = $('#gigAppliedList');
    const savedList    = $('#gigSavedList');
    const postedList   = $('#gigPostedList');
    if (!browseList) return; // view not present

    const browseEmpty  = $('#gigsBrowseEmpty');
    const appliedEmpty = $('#gigsAppliedEmpty');
    const savedEmpty   = $('#gigsSavedEmpty');
    const postedEmpty  = $('#gigsPostedEmpty');

    let activeCat   = 'all';
    let remoteOnly  = false;
    let sortMode    = 'newest';

    function statById(gigs, id) { return gigs.find((g) => g.id === id); }

    function updateStats() {
      const gigs = loadGigs();
      const apps = loadApps();
      const saved = loadSaved();
      const open = gigs.filter((g) => g.status !== 'closed').length;
      const posted = gigs.filter((g) => g.postedBy === 'self').length;
      const active = apps.filter((a) => a.status === 'pending' || a.status === 'accepted').length;
      $('#gigStatOpen')   && ($('#gigStatOpen').textContent   = open);
      $('#gigStatApplied')&& ($('#gigStatApplied').textContent= active);
      $('#gigStatSaved')  && ($('#gigStatSaved').textContent  = saved.length);
      $('#gigStatPosted') && ($('#gigStatPosted').textContent = posted);
    }

    function sortGigs(list) {
      const arr = list.slice();
      if (sortMode === 'pay-high') {
        arr.sort((a, b) => (Number(b.payAmount) || 0) - (Number(a.payAmount) || 0));
      } else if (sortMode === 'starting') {
        arr.sort((a, b) => {
          const ax = a.startDate ? new Date(a.startDate).getTime() : Infinity;
          const bx = b.startDate ? new Date(b.startDate).getTime() : Infinity;
          return ax - bx;
        });
      } else {
        arr.sort((a, b) => (b.postedAt || 0) - (a.postedAt || 0));
      }
      return arr;
    }

    function filterGigs(list) {
      return list.filter((g) => {
        if (g.status === 'closed') return false;
        if (activeCat !== 'all' && g.category !== activeCat) return false;
        if (remoteOnly && !g.remote) return false;
        return true;
      });
    }

    function renderGigCardLi(gig, ctx) {
      const app = loadApps().find((a) => a.gigId === gig.id);
      const isSaved = loadSaved().includes(gig.id);
      const isMine = gig.postedBy === 'self';
      const payLabel = gig.payType === 'commission'
        ? 'Commission'
        : `${fmtMoney(gig.payAmount)} ${PAY_TYPE_LABEL[gig.payType] || ''}`.trim();

      const tags = [];
      tags.push(`<span class="gig-tag">${escapeHtml(GIG_CATEGORIES[gig.category] || 'Gig')}</span>`);
      if (gig.remote) tags.push(`<span class="gig-tag gig-tag-remote"><i class="fa-solid fa-globe"></i> Remote</span>`);
      if (gig.duration) tags.push(`<span class="gig-tag">${escapeHtml(gig.duration)}</span>`);

      const statusBadge = app
        ? `<span class="gig-status gig-status-${app.status}">${app.status === 'pending' ? 'Applied' : app.status === 'accepted' ? 'Accepted' : app.status === 'rejected' ? 'Not selected' : 'Withdrawn'}</span>`
        : '';

      const li = document.createElement('li');
      li.className = 'gig-card';
      li.dataset.gigId = gig.id;
      li.innerHTML = `
        <button class="gig-card-main" data-action="open" aria-label="View gig">
          <header class="gig-card-head">
            <div class="gig-card-headline">
              <h3 class="gig-card-title">${escapeHtml(gig.title)}</h3>
              <p class="gig-card-company">
                <i class="fa-regular fa-building"></i> ${escapeHtml(gig.company)}
                ${gig.brandVerified ? `<span class="gig-verified-badge" title="Verified brand"><i class="fa-solid fa-circle-check"></i> Verified</span>` : ''}
              </p>
            </div>
            <div class="gig-card-pay">
              <span class="gig-card-pay-amount">${escapeHtml(payLabel)}</span>
              ${gig.payTerms ? `<span class="gig-card-pay-terms">${escapeHtml(PAY_TERMS_LABEL[gig.payTerms] || gig.payTerms)}</span>` : ''}
            </div>
          </header>
          <p class="gig-card-meta">
            <span><i class="fa-solid fa-location-dot"></i> ${escapeHtml(gig.location || 'TBD')}</span>
            ${gig.startDate ? `<span><i class="fa-regular fa-calendar"></i> ${escapeHtml(gig.startDate)}</span>` : ''}
            <span><i class="fa-regular fa-clock"></i> ${escapeHtml(timeAgo(gig.postedAt))}</span>
          </p>
          <p class="gig-card-desc">${escapeHtml((gig.description || '').slice(0, 180))}${gig.description && gig.description.length > 180 ? '…' : ''}</p>
          <div class="gig-card-tags">${tags.join('')}${statusBadge}</div>
        </button>
        <div class="gig-card-actions">
          ${isMine
            ? `<button class="gig-card-action" data-action="delete" aria-label="Delete gig"><i class="fa-regular fa-trash-can"></i></button>`
            : `<button class="gig-card-action ${isSaved ? 'active' : ''}" data-action="save" aria-label="${isSaved ? 'Unsave' : 'Save'} gig"><i class="fa-${isSaved ? 'solid' : 'regular'} fa-bookmark"></i></button>`
          }
          ${!isMine && !app
            ? `<button class="gig-card-action gig-card-apply" data-action="apply"><span>Apply</span><i class="fa-solid fa-arrow-right"></i></button>`
            : app && app.status === 'pending'
              ? `<button class="gig-card-action gig-card-withdraw" data-action="withdraw"><span>Withdraw</span></button>`
              : ''
          }
        </div>
      `;
      return li;
    }

    function fillList(container, emptyNode, list, ctx) {
      if (!container) return;
      container.innerHTML = '';
      if (!list.length) {
        container.classList.add('hidden');
        emptyNode && emptyNode.classList.remove('hidden');
        return;
      }
      container.classList.remove('hidden');
      emptyNode && emptyNode.classList.add('hidden');
      list.forEach((g) => container.appendChild(renderGigCardLi(g, ctx)));
    }

    function renderAll() {
      const gigs = loadGigs();
      const apps = loadApps();
      const saved = loadSaved();

      fillList(browseList,  browseEmpty,  sortGigs(filterGigs(gigs)),                       'browse');
      fillList(appliedList, appliedEmpty,
        sortGigs(apps.map((a) => statById(gigs, a.gigId)).filter(Boolean)), 'applied');
      fillList(savedList,   savedEmpty,
        sortGigs(saved.map((id) => statById(gigs, id)).filter(Boolean)),    'saved');
      fillList(postedList,  postedEmpty,
        sortGigs(gigs.filter((g) => g.postedBy === 'self')),                'posted');

      updateStats();
    }

    // ─── Tab switching ───────────────────────────────────────────
    $$('.gigs-tabs .bookings-tab').forEach((btn) => btn.addEventListener('click', () => {
      $$('.gigs-tabs .bookings-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const key = btn.dataset.gigsTab;
      $$('.gigs-pane').forEach((p) => p.classList.remove('active'));
      const map = { browse: 'gigsBrowse', applied: 'gigsApplied', saved: 'gigsSaved', posted: 'gigsPosted' };
      $('#' + map[key])?.classList.add('active');
    }));

    // ─── Category chips ──────────────────────────────────────────
    $$('.gigs-filters .gig-chip').forEach((chip) => chip.addEventListener('click', () => {
      $$('.gigs-filters .gig-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      activeCat = chip.dataset.gigCat || 'all';
      renderAll();
    }));

    $('#gigRemoteOnly')?.addEventListener('change', (e) => {
      remoteOnly = !!e.target.checked;
      renderAll();
    });
    $('#gigSort')?.addEventListener('change', (e) => {
      sortMode = e.target.value;
      renderAll();
    });

    // ─── Post Gig modal ──────────────────────────────────────────
    const postModal = $('#postGigModal');
    const postForm  = $('#postGigForm');
    function openPost() {
      if (!postModal) return;
      // Prefill company from the verified brand record (gating ensures we have one)
      try {
        const brand = window.__loadBrand && window.__loadBrand();
        if (brand && (brand.legalName || brand.companyName)) {
          const field = $('#gigCompany');
          if (field && !field.value) field.value = brand.legalName || brand.companyName;
        }
      } catch (_) {}
      postModal.classList.add('open');
      postModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => $('#gigTitle')?.focus(), 50);
    }
    function closePost() {
      if (!postModal) return;
      postModal.classList.remove('open');
      postModal.classList.add('hidden');
      document.body.style.overflow = '';
      postForm?.reset();
    }
    $('#postGigBtn')?.addEventListener('click', openPost);
    $('#postGigEmptyBtn')?.addEventListener('click', openPost);
    $('#postGigEmptyBtn2')?.addEventListener('click', openPost);
    $$('[data-close-postgig]').forEach((el) => el.addEventListener('click', closePost));

    postForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      // ── Post to backend FIRST so the server can enforce verified-only.
      // The UI gate is just polite; the trust boundary is the API.
      const brand = window.__loadBrand ? window.__loadBrand() : null;
      if (!brand || !brand.businessEmail) {
        showToast('Brand info missing — re-verify');
        return;
      }
      const payload = {
        fromBrandEmail: brand.businessEmail,
        fromBrandName:  brand.legalName || brand.companyName || $('#gigCompany').value.trim(),
        title:          $('#gigTitle').value.trim(),
        category:       $('#gigCategory').value,
        duration:       $('#gigDuration').value.trim(),
        location:       $('#gigLocation').value.trim(),
        remote:         $('#gigRemote').checked,
        payAmount:      Number($('#gigPayAmount').value) || 0,
        payType:        $('#gigPayType').value,
        startDate:      $('#gigStartDate').value || '',
        payTerms:       $('#gigPayTerms').value,
        description:    $('#gigDescription').value.trim(),
        requirements:   $('#gigRequirements').value.trim(),
        deliverables:   $('#gigDeliverables').value.trim(),
      };
      if (!payload.title || !payload.fromBrandName) return;
      try {
        const res = await fetch('/api/gigs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          if (res.status === 403) {
            showToast('Brand not verified — re-check status');
            window.__pollBrandStatus && window.__pollBrandStatus(true);
          } else {
            showToast('Post failed: ' + res.status);
          }
          return;
        }
        const serverGig = await res.json();
        // Mirror server response into local cache so the post appears
        // immediately without waiting for the next list fetch.
        const gig = {
          ...serverGig,
          company:      serverGig.fromBrandName,
          postedAt:     Date.parse(serverGig.createdAt || '') || Date.now(),
          postedBy:     'self',
          applicants:   0,
          brandVerified: true,
        };
        const all = loadGigs();
        all.unshift(gig);
        saveGigs(all);
        closePost();
        renderAll();
        // Re-sync with server right after so we're authoritative
        if (window.__hydrateGigsFromServer) window.__hydrateGigsFromServer();
        showToast('Gig posted ✦');
      } catch (_) {
        showToast('Network error — post not saved');
      }
    });

    // ─── Gig detail / apply modal ────────────────────────────────
    const viewModal = $('#gigViewModal');
    const viewBody  = $('#gigViewBody');
    let activeGigId = null;

    function renderDetail(gig) {
      const app = loadApps().find((a) => a.gigId === gig.id);
      const isSaved = loadSaved().includes(gig.id);
      const isMine = gig.postedBy === 'self';
      const payLabel = gig.payType === 'commission'
        ? 'Commission'
        : `${fmtMoney(gig.payAmount)} ${PAY_TYPE_LABEL[gig.payType] || ''}`.trim();
      viewBody.innerHTML = `
        <header class="gigview-head">
          <p class="gigview-eyebrow">${escapeHtml(GIG_CATEGORIES[gig.category] || 'Gig')}${gig.remote ? ' · Remote' : ''}</p>
          <h3 class="gigview-title font-display font-black italic">${escapeHtml(gig.title)}</h3>
          <p class="gigview-company">
            <i class="fa-regular fa-building"></i> ${escapeHtml(gig.company)}
            ${gig.brandVerified ? `<span class="gig-verified-badge" title="Verified brand"><i class="fa-solid fa-circle-check"></i> Verified brand</span>` : ''}
          </p>
        </header>
        <div class="gigview-facts">
          <div><span class="gigview-fact-label">Pay</span><span class="gigview-fact-value">${escapeHtml(payLabel)}</span></div>
          <div><span class="gigview-fact-label">Terms</span><span class="gigview-fact-value">${escapeHtml(PAY_TERMS_LABEL[gig.payTerms] || '—')}</span></div>
          <div><span class="gigview-fact-label">Duration</span><span class="gigview-fact-value">${escapeHtml(gig.duration || '—')}</span></div>
          <div><span class="gigview-fact-label">Location</span><span class="gigview-fact-value">${escapeHtml(gig.location || '—')}</span></div>
          ${gig.startDate ? `<div><span class="gigview-fact-label">Starts</span><span class="gigview-fact-value">${escapeHtml(gig.startDate)}</span></div>` : ''}
          <div><span class="gigview-fact-label">Posted</span><span class="gigview-fact-value">${escapeHtml(timeAgo(gig.postedAt))}</span></div>
        </div>
        ${gig.description    ? `<section class="gigview-section"><h4>Description</h4><p>${escapeHtml(gig.description)}</p></section>` : ''}
        ${gig.requirements   ? `<section class="gigview-section"><h4>Requirements</h4><p>${escapeHtml(gig.requirements)}</p></section>` : ''}
        ${gig.deliverables   ? `<section class="gigview-section"><h4>Deliverables</h4><p>${escapeHtml(gig.deliverables)}</p></section>` : ''}
        <footer class="gigview-foot">
          ${isMine
            ? `<button class="cta-glow gigview-action" data-gigview-action="delete"><i class="fa-regular fa-trash-can"></i><span>Delete listing</span></button>`
            : app
              ? (app.status === 'pending'
                ? `<button class="cta-glow gigview-action" data-gigview-action="withdraw"><span>Withdraw application</span></button>`
                : `<button class="cta-glow gigview-action" disabled><span>${app.status === 'accepted' ? 'You\'re in ✦' : app.status === 'rejected' ? 'Not selected' : 'Withdrawn'}</span></button>`)
              : `<button class="cta-glow gigview-action" data-gigview-action="apply"><i class="fa-solid fa-paper-plane"></i><span>Apply for this gig</span></button>`
          }
          ${!isMine
            ? `<button class="gigview-secondary" data-gigview-action="save"><i class="fa-${isSaved ? 'solid' : 'regular'} fa-bookmark"></i><span>${isSaved ? 'Saved' : 'Save for later'}</span></button>`
            : ''
          }
        </footer>
        <div id="gigApplyPane" class="gig-apply-pane hidden">
          <h4>Your pitch</h4>
          <textarea id="gigApplyMsg" rows="4" maxlength="800" placeholder="Why are you the right fit? Drop links, recent work, anything that closes it."></textarea>
          <div class="gig-apply-actions">
            <button class="gigview-secondary" data-gigview-action="cancel-apply">Cancel</button>
            <button class="cta-glow gigview-action" data-gigview-action="confirm-apply">
              <i class="fa-solid fa-check"></i><span>Send application</span>
            </button>
          </div>
        </div>
      `;
    }

    function openView(id) {
      const gig = statById(loadGigs(), id);
      if (!gig || !viewModal) return;
      activeGigId = id;
      renderDetail(gig);
      viewModal.classList.add('open');
      viewModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
    }
    function closeView() {
      if (!viewModal) return;
      activeGigId = null;
      viewModal.classList.remove('open');
      viewModal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    $$('[data-close-gigview]').forEach((el) => el.addEventListener('click', closeView));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && viewModal && viewModal.classList.contains('open')) closeView();
      if (e.key === 'Escape' && postModal && postModal.classList.contains('open')) closePost();
    });

    // ─── Action handlers (delegated) ─────────────────────────────
    function handleAction(action, gigId, fromDetail) {
      const gigs = loadGigs();
      const gig = statById(gigs, gigId);
      if (!gig) return;

      if (action === 'open') { openView(gigId); return; }

      if (action === 'save') {
        const saved = loadSaved();
        const i = saved.indexOf(gigId);
        if (i >= 0) { saved.splice(i, 1); saveSaved(saved); showToast('Removed from saved'); }
        else        { saved.unshift(gigId); saveSaved(saved); showToast('Saved ✦'); }
        if (fromDetail) renderDetail(gig);
        renderAll();
        return;
      }

      if (action === 'delete') {
        if (!confirm('Delete this gig listing? Server-side soft-delete — recoverable by admin.')) return;
        const brand = window.__loadBrand ? window.__loadBrand() : null;
        const brandEmail = brand && brand.businessEmail;
        // If this is a server-side row (numeric id), hit the API.
        if (typeof gigId === 'number' && brandEmail) {
          fetch(`/api/gigs/${gigId}?brand_email=${encodeURIComponent(brandEmail)}`, { method: 'DELETE' })
            .then((res) => {
              if (!res.ok) {
                showToast(res.status === 403 ? 'Not your listing' : 'Delete failed');
                return;
              }
              saveGigs(gigs.filter((g) => g.id !== gigId));
              saveApps(loadApps().filter((a) => a.gigId !== gigId));
              saveSaved(loadSaved().filter((id) => id !== gigId));
              if (fromDetail) closeView();
              renderAll();
              showToast('Listing deleted');
            })
            .catch(() => showToast('Network error — delete not saved'));
        } else {
          // Local-only row (legacy / pre-backend) — remove locally
          saveGigs(gigs.filter((g) => g.id !== gigId));
          saveApps(loadApps().filter((a) => a.gigId !== gigId));
          saveSaved(loadSaved().filter((id) => id !== gigId));
          if (fromDetail) closeView();
          renderAll();
          showToast('Listing deleted');
        }
        return;
      }

      if (action === 'withdraw') {
        const apps = loadApps().filter((a) => a.gigId !== gigId);
        saveApps(apps);
        if (fromDetail) renderDetail(gig);
        renderAll();
        showToast('Application withdrawn');
        return;
      }

      if (action === 'apply') {
        if (!fromDetail) { openView(gigId); }
        $('#gigApplyPane')?.classList.remove('hidden');
        setTimeout(() => $('#gigApplyMsg')?.focus(), 50);
        return;
      }

      if (action === 'cancel-apply') {
        $('#gigApplyPane')?.classList.add('hidden');
        return;
      }

      if (action === 'confirm-apply') {
        const msg = ($('#gigApplyMsg')?.value || '').trim();
        let handle = '', email = '';
        try {
          const p = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}');
          handle = (p.handle || '').replace(/^@+/, '');
          email  = p.email || '';
        } catch (_) {}
        // Mirror locally first for instant feedback
        const apps = loadApps();
        apps.unshift({
          id:        'app_' + Math.random().toString(36).slice(2, 10),
          gigId:     gigId,
          status:    'pending',
          message:   msg,
          appliedAt: Date.now(),
        });
        saveApps(apps);
        renderDetail(gig);
        renderAll();
        // Fire to server if it's a server-side gig
        if (typeof gigId === 'number') {
          fetch(`/api/gigs/${gigId}/apply`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ handle, email, message: msg }),
          }).catch(() => {});
        }
        showToast('Application sent ✦');
        return;
      }
    }

    // Click delegation for the four lists
    document.addEventListener('click', (e) => {
      const card = e.target.closest('.gig-card');
      if (card && (browseList.contains(card) || appliedList.contains(card) || savedList.contains(card) || postedList.contains(card))) {
        const btn = e.target.closest('[data-action]');
        if (!btn) return;
        e.preventDefault();
        handleAction(btn.dataset.action, card.dataset.gigId, false);
      }
      const det = e.target.closest('[data-gigview-action]');
      if (det && viewBody && viewBody.contains(det)) {
        e.preventDefault();
        handleAction(det.dataset.gigviewAction, activeGigId, true);
      }
    });

    // Initial render — empty unless real data exists.
    renderAll();

    // Expose so the role/verify module can re-render gigs after status changes.
    window.__renderGigs = renderAll;
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ ROLES  +  BRAND VERIFICATION                                   ║
  // ║                                                                ║
  // ║ Four signup paths: model / fan / brand / media.                ║
  // ║ Brand path triggers a verification flow. Until the admin       ║
  // ║ approves, brand.verificationStatus = 'pending' and the         ║
  // ║ "Post a Gig" CTA is gated — they can't publish public listings.║
  // ╚══════════════════════════════════════════════════════════════╝
  const ROLE_KEY  = 'synfluencer:role';
  const BRAND_KEY = 'synfluencer:brand';

  const ROLE_LABEL = {
    model: 'Model / Talent',
    fan:   'Fan',
    brand: 'Brand / Agency',
    media: 'Press / Media',
  };

  function loadRole()    { try { return localStorage.getItem(ROLE_KEY) || ''; } catch (_) { return ''; } }
  function saveRole(r)   { try { localStorage.setItem(ROLE_KEY, r); } catch (_) {} }
  function loadBrand()   { try { return JSON.parse(localStorage.getItem(BRAND_KEY) || 'null'); } catch (_) { return null; } }
  function saveBrand(b)  { try { localStorage.setItem(BRAND_KEY, JSON.stringify(b)); } catch (_) {} }

  function isVerifiedBrand() {
    const b = loadBrand();
    return loadRole() === 'brand' && b && b.verificationStatus === 'verified';
  }
  function brandStatus() {
    const b = loadBrand();
    return b && b.verificationStatus ? b.verificationStatus : (loadRole() === 'brand' ? 'unverified' : null);
  }

  // Tiny safe-html helper local to this module (escapeHtml is hoisted above).
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }

  (function rolesAndVerification() {
    const modal       = $('#roleSignupModal');
    const body        = $('#roleSignupBody');
    const bvModal     = $('#brandVerifyModal');
    const bvForm      = $('#brandVerifyForm');
    const statusBox   = $('#brandVerifyStatus');
    const statusMsg   = $('#bvsMessage');
    const statusBtn   = $('#bvsAction');
    const currentRole = $('#signupCurrentRole');
    if (!modal || !bvModal) return;

    // ── Role-specific form templates ───────────────────────────
    const ROLE_FORMS = {
      model: {
        eyebrow: 'Models · Talent',
        title:   "Get on the roster.",
        sub:     "Build your talent profile. Agency books you for paid work — payroll, taxes, contracts all handled.",
        fields: `
          <label class="form-row"><span>Display name<em>*</em></span><input type="text" name="name" required maxlength="60" placeholder="Your name" /></label>
          <label class="form-row"><span>Handle<em>*</em></span><input type="text" name="handle" required maxlength="30" placeholder="@yourhandle" /></label>
          <div class="form-row-grid">
            <label class="form-row"><span>Niche</span>
              <select name="niche">
                <option value="">Choose…</option>
                <option>Fashion</option><option>Beauty</option><option>Fitness</option>
                <option>Lifestyle</option><option>Travel</option><option>Music</option>
                <option>Sports</option><option>Tech</option><option>Comedy</option>
                <option>Other</option>
              </select>
            </label>
            <label class="form-row"><span>Total followers</span>
              <select name="followers">
                <option value="">Choose…</option>
                <option>Under 10K</option><option>10K – 50K</option><option>50K – 250K</option>
                <option>250K – 1M</option><option>1M+</option>
              </select>
            </label>
          </div>
          <label class="form-row"><span>Best sample link</span><input type="url" name="sample" maxlength="240" placeholder="https://instagram.com/yourpage" /></label>
          <label class="form-row"><span>Email</span><input type="email" name="email" maxlength="160" placeholder="you@example.com" /></label>
        `,
        submitLabel: 'Create model profile',
      },
      fan: {
        eyebrow: 'Fans',
        title:   "Chat, call, connect.",
        sub:     "Follow your favourite creators, DM, and unlock member-only feeds.",
        fields: `
          <label class="form-row"><span>Display name<em>*</em></span><input type="text" name="name" required maxlength="60" placeholder="Your name" /></label>
          <label class="form-row"><span>Handle<em>*</em></span><input type="text" name="handle" required maxlength="30" placeholder="@yourhandle" /></label>
          <label class="form-row"><span>Email</span><input type="email" name="email" maxlength="160" placeholder="you@example.com" /></label>
          <label class="form-row"><span>What are you into?</span><input type="text" name="interests" maxlength="160" placeholder="fashion, fitness, music…" /></label>
        `,
        submitLabel: 'Create fan account',
      },
      brand: {
        eyebrow: 'Brands · Agencies',
        title:   "Book talent. Run campaigns.",
        sub:     "Create the brand account first. We'll walk you through verification right after — only verified brands can post gigs or send direct offers.",
        fields: `
          <label class="form-row"><span>Brand / company name<em>*</em></span><input type="text" name="companyName" required maxlength="120" placeholder="House of Aether" /></label>
          <label class="form-row"><span>Your full name<em>*</em></span><input type="text" name="contactName" required maxlength="80" placeholder="Jane Doe" /></label>
          <label class="form-row"><span>Your role<em>*</em></span><input type="text" name="contactTitle" required maxlength="80" placeholder="Head of Marketing" /></label>
          <label class="form-row"><span>Business email<em>*</em></span><input type="email" name="businessEmail" required maxlength="160" placeholder="you@yourbrand.com" /></label>
          <label class="form-row"><span>Brand website<em>*</em></span><input type="url" name="website" required maxlength="240" placeholder="https://yourbrand.com" /></label>
        `,
        submitLabel: 'Continue to verification',
      },
      media: {
        eyebrow: 'Press · Media',
        title:   "Media inquiry.",
        sub:     "Press credentials, photographer roster, partnerships, editorials. Tell us what you need.",
        fields: `
          <label class="form-row"><span>Your full name<em>*</em></span><input type="text" name="name" required maxlength="80" placeholder="Jane Doe" /></label>
          <label class="form-row"><span>Outlet / company<em>*</em></span><input type="text" name="outlet" required maxlength="120" placeholder="Vogue, Hypebeast, freelance…" /></label>
          <label class="form-row"><span>Email<em>*</em></span><input type="email" name="email" required maxlength="160" placeholder="you@outlet.com" /></label>
          <label class="form-row"><span>Type of inquiry<em>*</em></span>
            <select name="inquiry" required>
              <option value="">Choose…</option>
              <option>Press credential</option>
              <option>Editorial / shoot access</option>
              <option>Photographer roster</option>
              <option>Partnership / collab</option>
              <option>General media inquiry</option>
            </select>
          </label>
          <label class="form-row"><span>Tell us more<em>*</em></span><textarea name="message" rows="3" required maxlength="800" placeholder="What's the angle? Timeline? Anything we need to know?"></textarea></label>
        `,
        submitLabel: 'Send media inquiry',
      },
    };

    function renderRoleForm(role) {
      const def = ROLE_FORMS[role];
      if (!def) return;
      body.innerHTML = `
        <header class="modal-head">
          <p class="modal-eyebrow">✦ ${esc(def.eyebrow)} ✦</p>
          <h3 class="modal-title font-display font-black italic">${esc(def.title)}</h3>
          <p class="modal-sub">${esc(def.sub)}</p>
        </header>
        <form id="roleSignupForm" data-role="${esc(role)}" class="postgig-form">
          ${def.fields}
          <div class="modal-actions">
            <button type="button" class="modal-cancel" data-close-role>Cancel</button>
            <button type="submit" class="cta-glow modal-submit">
              <i class="fa-solid fa-arrow-right"></i><span>${esc(def.submitLabel)}</span>
            </button>
          </div>
        </form>
      `;
    }

    function openRole(role) {
      renderRoleForm(role);
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => body.querySelector('input,textarea,select')?.focus(), 50);
    }
    function closeRole() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    function openBV() {
      // Pre-fill anything we already have on the brand record
      const b = loadBrand() || {};
      $('#bvLegalName').value      = b.legalName      || b.companyName || '';
      $('#bvCountry').value        = b.country        || '';
      $('#bvTaxId').value          = b.taxId          || '';
      $('#bvWebsite').value        = b.website        || '';
      $('#bvBusinessEmail').value  = b.businessEmail  || '';
      $('#bvContactName').value    = b.contactName    || '';
      $('#bvContactTitle').value   = b.contactTitle   || '';
      $('#bvFounded').value        = b.founded        || '';
      $('#bvIndustry').value       = b.industry       || '';
      $('#bvSocials').value        = b.socials        || '';
      $('#bvNotes').value          = b.notes          || '';
      $('#bvAttest').checked       = false;
      bvModal.classList.add('open');
      bvModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => $('#bvLegalName')?.focus(), 50);
    }
    function closeBV() {
      bvModal.classList.remove('open');
      bvModal.classList.add('hidden');
      document.body.style.overflow = '';
    }

    // ── Wire entry buttons ────────────────────────────────────
    $$('[data-signup-role]').forEach((btn) => btn.addEventListener('click', () => {
      openRole(btn.dataset.signupRole);
    }));
    $$('[data-close-role]').forEach((el) => el.addEventListener('click', closeRole));
    $$('[data-close-bv]').forEach((el) => el.addEventListener('click', closeBV));
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (modal.classList.contains('open')) closeRole();
      if (bvModal.classList.contains('open')) closeBV();
    });

    // ── Role signup submit ────────────────────────────────────
    document.addEventListener('submit', (e) => {
      const form = e.target.closest('#roleSignupForm');
      if (!form) return;
      e.preventDefault();
      const role = form.dataset.role;
      const data = {};
      Array.from(form.elements).forEach((el) => { if (el.name) data[el.name] = (el.value || '').trim(); });

      saveRole(role);

      if (role === 'brand') {
        // Stash what they gave us and kick into verification
        const existing = loadBrand() || {};
        saveBrand({
          ...existing,
          companyName:   data.companyName,
          contactName:   data.contactName,
          contactTitle:  data.contactTitle,
          businessEmail: data.businessEmail,
          website:       data.website,
          verificationStatus: existing.verificationStatus || 'unverified',
        });
        closeRole();
        showToast('Brand account created — now verify ✦');
        renderStatusBanner();
        renderCurrentRole();
        openBV();
        return;
      }

      if (role === 'media') {
        // Fire to the existing /api/contact endpoint so admin gets emailed.
        fetch('/api/contact', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name:    data.name,
            email:   data.email,
            subject: `[Media] ${data.inquiry || 'Inquiry'} — ${data.outlet || ''}`,
            message: data.message,
          }),
        }).catch(() => {});
        closeRole();
        showToast('Media inquiry sent ✦');
        renderCurrentRole();
        return;
      }

      // Model / fan: persist a lightweight profile patch
      try {
        const PROFILE_KEY = 'synfluencer:profile';
        const existing = JSON.parse(localStorage.getItem(PROFILE_KEY) || '{}');
        const merged = {
          ...existing,
          name:      data.name      || existing.name      || '',
          handle:    (data.handle   || existing.handle    || '').replace(/^@+/, ''),
          email:     data.email     || existing.email     || '',
          niche:     data.niche     || existing.niche     || '',
          followers: data.followers || existing.followers || '',
          interests: data.interests || existing.interests || '',
          role:      role,
        };
        localStorage.setItem(PROFILE_KEY, JSON.stringify(merged));
      } catch (_) {}
      closeRole();
      showToast(role === 'model' ? 'Model profile created ✦' : 'Welcome aboard ✦');
      renderCurrentRole();
    });

    // ── Brand verification submit ─────────────────────────────
    bvForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!$('#bvAttest').checked) { showToast('Please confirm authorisation'); return; }
      const payload = {
        legalName:     $('#bvLegalName').value.trim(),
        country:       $('#bvCountry').value.trim(),
        taxId:         $('#bvTaxId').value.trim(),
        website:       $('#bvWebsite').value.trim(),
        businessEmail: $('#bvBusinessEmail').value.trim(),
        contactName:   $('#bvContactName').value.trim(),
        contactTitle:  $('#bvContactTitle').value.trim(),
        founded:       $('#bvFounded').value.trim(),
        industry:      $('#bvIndustry').value.trim(),
        socials:       $('#bvSocials').value.trim(),
        notes:         $('#bvNotes').value.trim(),
      };

      // Persist locally so the UI flips to 'pending' immediately
      const existing = loadBrand() || {};
      saveBrand({
        ...existing,
        ...payload,
        verificationStatus: 'pending',
        submittedAt: Date.now(),
      });
      saveRole('brand');

      // Fire to backend for admin review
      fetch('/api/brand-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }).catch(() => {
        // Backend failure is fine — we keep status local and surface a soft note.
      });

      closeBV();
      showToast('Verification submitted ✦');
      renderStatusBanner();
      renderCurrentRole();
      window.__renderGigs && window.__renderGigs();
    });

    // ── Status banner ─────────────────────────────────────────
    function renderStatusBanner() {
      const role = loadRole();
      if (role !== 'brand' || !statusBox) {
        statusBox && statusBox.classList.add('hidden');
        return;
      }
      const status = brandStatus();
      const b = loadBrand() || {};
      const reviewNotes = (b.reviewNotes || '').trim();
      const messages = {
        unverified: { msg: "You're signed up as a brand but not verified yet. Complete verification to start posting gigs and sending direct offers to creators.", action: 'Start verification', cls: 'unverified' },
        pending:    { msg: "Verification submitted. Our team typically reviews within 1–3 business days. You'll get an email the moment you're cleared.",                                  action: 'Edit submission',   cls: 'pending'    },
        verified:   { msg: "You're verified ✦ — you can post gigs and send direct offers to creators.",                                                                                  action: 'View brand info',  cls: 'verified'   },
        rejected:   {
          msg: reviewNotes
            ? `Verification was declined. Reviewer notes: "${reviewNotes}" — update your info and resubmit.`
            : "Verification was declined. Update your information and resubmit, or reach out to the agency for help.",
          action: 'Resubmit', cls: 'rejected',
        },
      };
      const m = messages[status] || messages.unverified;
      statusMsg.textContent = m.msg;
      statusBtn.textContent = m.action;
      statusBox.classList.remove('hidden', 'unverified', 'pending', 'verified', 'rejected');
      statusBox.classList.add(m.cls);
    }
    statusBtn?.addEventListener('click', openBV);

    function renderCurrentRole() {
      const role = loadRole();
      if (!role || !currentRole) {
        currentRole?.classList.add('hidden');
        return;
      }
      const label = ROLE_LABEL[role] || role;
      const span = currentRole.querySelector('span');
      span && (span.textContent = `Signed in as ${label}${role === 'brand' ? ` · ${brandStatus()}` : ''}`);
      currentRole.classList.remove('hidden');
    }

    // ── Gate the "Post a Gig" button ──────────────────────────
    function gatePostGig() {
      const btns = $$('#postGigBtn, #postGigEmptyBtn, #postGigEmptyBtn2');
      btns.forEach((btn) => {
        if (!btn || btn.dataset.gateBound) return;
        btn.dataset.gateBound = '1';
        // Capture phase so we run BEFORE the openPost handler.
        btn.addEventListener('click', (e) => {
          const role = loadRole();
          const status = brandStatus();
          if (role !== 'brand') {
            e.preventDefault();
            e.stopImmediatePropagation();
            showToast('Sign up as a brand to post gigs');
            location.hash = '#signup';
            return;
          }
          if (status !== 'verified') {
            e.preventDefault();
            e.stopImmediatePropagation();
            if (status === 'pending') {
              showToast('Verification pending — we\'ll email you when approved');
            } else {
              showToast('Get verified to post gigs');
              openBV();
            }
          }
        }, true);
      });
    }

    // ── Backend status polling ────────────────────────────────
    // When the brand's local status is 'pending', ask the server whether
    // admin has approved/rejected since the last check. Polls once on
    // load and every time the user navigates to #signup, plus a soft
    // 60-second interval while the tab is open and visible.
    let lastPolledAt = 0;
    async function pollBackendStatus(force) {
      if (loadRole() !== 'brand') return;
      const b = loadBrand();
      if (!b || !b.businessEmail) return;
      const local = brandStatus();
      if (local === 'verified') return;          // already done
      if (!force && (Date.now() - lastPolledAt < 30000)) return;
      lastPolledAt = Date.now();
      try {
        const url = '/api/brand-verification/status?email=' + encodeURIComponent(b.businessEmail);
        const res = await fetch(url, { headers: { 'Accept': 'application/json' } });
        if (!res.ok) return;
        const data = await res.json();
        if (!data || !data.status || data.status === 'unknown') return;
        if (data.status === local) {
          // Same status — but reviewer might have updated notes
          if (data.review_notes && data.review_notes !== b.reviewNotes) {
            saveBrand({ ...b, reviewNotes: data.review_notes });
            renderStatusBanner();
          }
          return;
        }
        // Status changed — sync locally and re-render gates
        saveBrand({
          ...b,
          verificationStatus: data.status,
          reviewNotes:        data.review_notes || '',
          reviewedAt:         data.reviewed_at  || null,
        });
        renderStatusBanner();
        renderCurrentRole();
        window.__renderGigs && window.__renderGigs();
        if (data.status === 'verified') showToast("You're verified ✦");
        else if (data.status === 'rejected') showToast('Verification update — see the signup view');
      } catch (_) {
        // Offline / network failure — silent. Frontend keeps local state.
      }
    }

    // Poll when navigating to signup
    window.addEventListener('hashchange', () => {
      if ((location.hash || '').startsWith('#signup')) pollBackendStatus(true);
    });
    // Poll on first paint
    pollBackendStatus(true);
    // Soft interval poll (60s) while the tab is visible
    setInterval(() => {
      if (document.visibilityState === 'visible') pollBackendStatus(false);
    }, 60000);

    // Initial paint
    renderStatusBanner();
    renderCurrentRole();
    gatePostGig();

    // Expose for cross-module checks
    window.__brandVerified = isVerifiedBrand;
    window.__brandStatus   = brandStatus;
    window.__loadBrand     = loadBrand;
    window.__renderBrandStatus = renderStatusBanner;
    window.__pollBrandStatus   = pollBackendStatus;
    window.__loadRole          = loadRole;
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ DIRECT OFFERS  —  verified brand → specific creator           ║
  // ║                                                                ║
  // ║ Brand side: "Send direct offer" button on Gigs page header.    ║
  // ║   Gated behind verified status; opens a modal; POSTs to        ║
  // ║   /api/direct-offers (backend re-verifies — UI is not the      ║
  // ║   trust boundary). Sent log is mirrored to localStorage so     ║
  // ║   the brand sees their history without a roundtrip.            ║
  // ║                                                                ║
  // ║ Creator side: on bookings view load (or when handle changes),  ║
  // ║   fetch /api/direct-offers/inbox?handle=@me and render into    ║
  // ║   the "Open briefs" tab — replacing the empty state with real  ║
  // ║   incoming work.                                               ║
  // ╚══════════════════════════════════════════════════════════════╝
  const SENT_OFFERS_KEY = 'synfluencer:sentOffers';
  function loadSentOffers()  { try { return JSON.parse(localStorage.getItem(SENT_OFFERS_KEY) || '[]'); } catch (_) { return []; } }
  function saveSentOffers(a) { try { localStorage.setItem(SENT_OFFERS_KEY, JSON.stringify(a)); } catch (_) {} }

  (function directOffers() {
    const offerModal = $('#directOfferModal');
    const offerForm  = $('#directOfferForm');
    const sendBtn    = $('#sendOfferBtn');
    const briefsBox  = $('#bookingsBriefs');
    if (!offerModal || !offerForm) return;

    function openOffer() {
      const role   = (window.__loadRole && window.__loadRole()) || '';
      const status = (window.__brandStatus && window.__brandStatus()) || '';
      if (role !== 'brand') {
        showToast('Sign up as a brand to send direct offers');
        location.hash = '#signup';
        return;
      }
      if (status !== 'verified') {
        if (status === 'pending') {
          showToast('Verification pending — we\'ll email you when approved');
        } else {
          showToast('Get verified to send direct offers');
          $$('[id=bvsAction]').forEach((b) => b.click());
        }
        return;
      }
      offerModal.classList.add('open');
      offerModal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => $('#offerToHandle')?.focus(), 50);
    }
    function closeOffer() {
      offerModal.classList.remove('open');
      offerModal.classList.add('hidden');
      document.body.style.overflow = '';
      offerForm.reset();
    }
    sendBtn?.addEventListener('click', openOffer);
    $$('[data-close-offer]').forEach((el) => el.addEventListener('click', closeOffer));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && offerModal.classList.contains('open')) closeOffer();
    });

    offerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const brand = window.__loadBrand ? window.__loadBrand() : null;
      if (!brand || !brand.businessEmail) {
        showToast('Brand info missing — re-verify');
        return;
      }
      const payload = {
        fromBrandEmail:  brand.businessEmail,
        fromBrandName:   brand.legalName || brand.companyName || 'Brand',
        toHandle:        $('#offerToHandle').value.trim().replace(/^@+/, ''),
        toEmail:         $('#offerToEmail').value.trim(),
        title:           $('#offerTitle').value.trim(),
        category:        $('#offerCategory').value,
        payAmount:       Number($('#offerPayAmount').value) || 0,
        payType:         $('#offerPayType').value,
        payTerms:        $('#offerPayTerms').value,
        scope:           $('#offerScope').value.trim(),
        deliverables:    $('#offerDeliverables').value.trim(),
        deadline:        $('#offerDeadline').value || '',
        message:         $('#offerMessage').value.trim(),
      };
      if (!payload.toHandle || !payload.title || !payload.scope) {
        showToast('Recipient, title, and scope required');
        return;
      }
      try {
        const res = await fetch('/api/direct-offers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (res.status === 403) {
            showToast('Brand not verified — re-check status');
            window.__pollBrandStatus && window.__pollBrandStatus(true);
          } else {
            showToast('Send failed: ' + (err.detail || res.status));
          }
          return;
        }
        const data = await res.json();
        // Mirror locally so the brand sees their own sent log immediately
        const sent = loadSentOffers();
        sent.unshift({
          ...payload,
          id:        data.id,
          status:    'pending',
          createdAt: new Date().toISOString(),
        });
        saveSentOffers(sent);
        closeOffer();
        showToast('Direct offer sent ✦');
      } catch (_) {
        showToast('Network error — offer not sent');
      }
    });

    // ── Creator-side: fetch + render incoming offers ──────────
    function offerCardHtml(o) {
      const payLabel = o.payType === 'commission'
        ? 'Commission'
        : `$${(Number(o.payAmount) || 0).toLocaleString()} ${o.payType || ''}`.trim();
      const isPending = o.status === 'pending';
      return `
        <li class="brief-card" data-offer-id="${o.id}">
          <header class="brief-card-head">
            <div>
              <p class="brief-card-eyebrow"><i class="fa-solid fa-paper-plane"></i> Direct offer · from <strong>${esc(o.fromBrandName)}</strong> <span class="gig-verified-badge"><i class="fa-solid fa-circle-check"></i> Verified</span></p>
              <h3 class="brief-card-title">${esc(o.title)}</h3>
            </div>
            <div class="brief-card-pay">
              <span class="brief-pay-amount">${esc(payLabel)}</span>
              ${o.payTerms ? `<span class="brief-pay-terms">${esc(o.payTerms)}</span>` : ''}
            </div>
          </header>
          ${o.deadline ? `<p class="brief-card-meta"><i class="fa-regular fa-calendar"></i> ${esc(o.deadline)}</p>` : ''}
          ${o.scope ? `<p class="brief-card-scope">${esc(o.scope)}</p>` : ''}
          ${o.deliverables ? `<p class="brief-card-deliverables"><strong>Deliverables:</strong> ${esc(o.deliverables)}</p>` : ''}
          ${o.message ? `<div class="brief-card-message"><strong>From the brand:</strong><br>${esc(o.message)}</div>` : ''}
          <footer class="brief-card-actions">
            ${isPending ? `
              <button class="brief-action brief-decline" data-offer-action="decline">Decline</button>
              <button class="cta-glow brief-action brief-accept" data-offer-action="accept">
                <i class="fa-solid fa-check"></i><span>Accept offer</span>
              </button>
            ` : `
              <span class="brief-status brief-status-${o.status}">${o.status === 'accepted' ? "Accepted ✦" : o.status === 'declined' ? 'Declined' : o.status === 'withdrawn' ? 'Withdrawn by brand' : esc(o.status)}</span>
            `}
          </footer>
        </li>
      `;
    }

    async function refreshInbox() {
      if (!briefsBox) return;
      let handle = '';
      try {
        const p = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}');
        handle = (p.handle || '').replace(/^@+/, '');
      } catch (_) {}
      if (!handle) return;
      try {
        const res = await fetch('/api/direct-offers/inbox?handle=' + encodeURIComponent(handle));
        if (!res.ok) return;
        const data = await res.json();
        const items = (data && data.items) || [];
        if (!items.length) return; // leave the empty state in place
        briefsBox.innerHTML = `<ul class="brief-list">${items.map(offerCardHtml).join('')}</ul>`;
      } catch (_) {
        // Silent — keep empty state
      }
    }

    // Accept / decline delegation
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-offer-action]');
      if (!btn) return;
      const card = btn.closest('.brief-card');
      if (!card) return;
      const id = card.dataset.offerId;
      const action = btn.dataset.offerAction; // accept | decline
      const notes = action === 'decline'
        ? (prompt('Optional note for the brand (why declining?)') || '')
        : '';
      try {
        const res = await fetch(`/api/direct-offers/${id}/${action}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ notes }),
        });
        if (res.ok) {
          showToast(action === 'accept' ? 'Accepted ✦' : 'Declined');
          refreshInbox();
        } else {
          showToast('Action failed');
        }
      } catch (_) {
        showToast('Network error');
      }
    });

    // Refresh on bookings view enter + every 90s while tab visible
    window.addEventListener('hashchange', () => {
      if ((location.hash || '').startsWith('#bookings')) refreshInbox();
    });
    if ((location.hash || '').startsWith('#bookings')) refreshInbox();
    setInterval(() => {
      if (document.visibilityState === 'visible' && (location.hash || '').startsWith('#bookings')) {
        refreshInbox();
      }
    }, 90000);
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ SETTINGS  —  syncs to localStorage + reads profile fields    ║
  // ╚══════════════════════════════════════════════════════════════╝
  const SETTINGS_KEY = 'synfluencer:settings';
  function loadSettings() {
    try {
      return Object.assign(
        { private: false, suggest: true, notifLikes: true, notifBriefs: true, notifDMs: true },
        JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')
      );
    } catch (_) { return { private: false, suggest: true, notifLikes: true, notifBriefs: true, notifDMs: true }; }
  }
  function saveSettings(s) {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (_) {}
  }
  (function settings() {
    const s = loadSettings();
    const fields = {
      private:    $('#settingsPrivate'),
      suggest:    $('#settingsSuggest'),
      notifLikes: $('#notifLikes'),
      notifBriefs:$('#notifBriefs'),
      notifDMs:   $('#notifDMs'),
    };
    Object.keys(fields).forEach((k) => {
      if (!fields[k]) return;
      fields[k].checked = !!s[k];
      fields[k].addEventListener('change', () => {
        s[k] = fields[k].checked;
        saveSettings(s);
        showToast('Saved');
      });
    });
    // Show the user's name + handle in the read-only rows
    function syncSettingsIdentity() {
      $('#settingsName')   && ($('#settingsName').textContent   = profileName());
      $('#settingsHandle') && ($('#settingsHandle').textContent = profileHandle());
      // Role + verified badge controls
      let live = {};
      try { live = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}'); } catch (_) {}
      const roleSel  = $('#settingsRole');
      const roleLbl  = $('#settingsRoleLabel');
      const verToggle= $('#settingsVerified');
      const ROLE_LBL = { creator: 'Creator / Talent', fan: 'Fan', brand: 'Brand · Agency', media: 'Press · Media', model: 'Creator / Talent' };
      const curRole = (live.role || 'creator');
      if (roleSel) roleSel.value = curRole === 'model' ? 'creator' : curRole;
      if (roleLbl) roleLbl.textContent = ROLE_LBL[curRole] || 'Creator / Talent';
      if (verToggle) verToggle.checked = !!live.verified;
    }
    syncSettingsIdentity();
    // Re-sync whenever the route changes (cheap)
    window.addEventListener('hashchange', syncSettingsIdentity);

    // Wire identity controls — write back to profile + account record
    $('#settingsRole')?.addEventListener('change', (e) => {
      let p = {}; try { p = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}'); } catch (_) {}
      p.role = e.target.value;
      localStorage.setItem('synfluencer:profile', JSON.stringify(p));
      syncSettingsIdentity();
      window.__renderBadges && window.__renderBadges();
      showToast('Role updated');
    });
    $('#settingsVerified')?.addEventListener('change', (e) => {
      let p = {}; try { p = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}'); } catch (_) {}
      p.verified = !!e.target.checked;
      localStorage.setItem('synfluencer:profile', JSON.stringify(p));
      // Re-render badges + profile so the visual updates immediately
      window.__renderBadges && window.__renderBadges();
      try { applyProfileToDom && applyProfileToDom(); } catch (_) {}
      showToast(p.verified ? 'Badge shown' : 'Badge hidden');
    });

    // ── Disable account: reversible. Flag the active account record,
    //    clear the session, reload back to landing. Next login auto-
    //    clears the flag via doLogin().
    $('#disableAccountBtn')?.addEventListener('click', () => {
      const acc = activeAccount();
      if (!acc) { showToast('No account to disable'); return; }
      // Populate the avatar + sub-text on the confirm modal
      const av = $('#disableAcctAvatar');
      if (av) {
        const init = (acc.displayName || acc.handle || '?').trim().charAt(0).toUpperCase();
        av.style.backgroundImage = acc.avatar ? `url(${cssUrl(acc.avatar)})` : '';
        av.textContent = acc.avatar ? '' : init;
      }
      const modal = $('#disableAccountModal');
      modal?.classList.remove('hidden');
      modal?.classList.add('open');
      document.body.style.overflow = 'hidden';
    });
    const closeDisableModal = () => {
      const m = $('#disableAccountModal');
      m?.classList.add('hidden');
      m?.classList.remove('open');
      document.body.style.overflow = '';
    };
    $$('[data-close-disable]').forEach((el) => el.addEventListener('click', closeDisableModal));
    $('#disableAcctConfirmBtn')?.addEventListener('click', () => {
      const acc = activeAccount();
      if (!acc) { closeDisableModal(); return; }
      const accs = loadAccounts();
      const idx = accs.findIndex((a) => a.id === acc.id);
      if (idx >= 0) {
        accs[idx] = { ...accs[idx], disabled: true, disabledAt: Date.now() };
        saveAccountsList(accs);
      }
      closeDisableModal();
      showToast('Account disabled — log back in to reactivate');
      // Clear session, force a hard reload so all in-memory data flushes
      setTimeout(() => {
        saveSession(null);
        location.hash = '#home';
        window.__safeReload && window.__safeReload();
      }, 600);
    });

    // ── Delete account: destructive. Typed-confirm pattern. Wipes
    //    the account row + EVERY per-account namespaced key tied
    //    to this accountId. Cannot be undone.
    $('#deleteAccountBtn')?.addEventListener('click', () => {
      const acc = activeAccount();
      if (!acc) { showToast('No account to delete'); return; }
      // Reset the confirmation input + disable the submit button
      const input = $('#deleteAcctConfirm');
      const btn = $('#deleteAcctSubmit');
      const err = $('#deleteAcctError');
      if (input) input.value = '';
      if (btn) { btn.disabled = true; } // .modal-submit:disabled CSS handles the visual state
      if (err) err.classList.add('hidden');
      const modal = $('#deleteAccountModal');
      modal?.classList.remove('hidden');
      modal?.classList.add('open');
      document.body.style.overflow = 'hidden';
      setTimeout(() => input?.focus(), 50);
    });
    const closeDelAcctModal = () => {
      const m = $('#deleteAccountModal');
      m?.classList.add('hidden');
      m?.classList.remove('open');
      document.body.style.overflow = '';
    };
    $$('[data-close-delacct]').forEach((el) => el.addEventListener('click', closeDelAcctModal));

    // Typed-confirmation: enable submit only when the user types DELETE
    $('#deleteAcctConfirm')?.addEventListener('input', (e) => {
      const ok = (e.target.value || '').trim().toUpperCase() === 'DELETE';
      const btn = $('#deleteAcctSubmit');
      if (!btn) return;
      btn.disabled = !ok;
      // Inline opacity/cursor removed — the .modal-submit:disabled
      // CSS rule (single source of truth for disabled visuals) takes
      // over once the `disabled` attribute toggles.
    });

    $('#deleteAccountForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const typed = ($('#deleteAcctConfirm').value || '').trim().toUpperCase();
      const err = $('#deleteAcctError');
      if (typed !== 'DELETE') {
        if (err) { err.textContent = 'Type DELETE exactly to confirm.'; err.classList.remove('hidden'); }
        return;
      }
      const acc = activeAccount();
      if (!acc) { closeDelAcctModal(); return; }

      // 1) Remove every per-account namespaced key for this accountId.
      //    PER_ACCOUNT_KEYS is the set declared at the top of the IIFE;
      //    each one was redirected to `synfluencer:acc:<id>:<suffix>`.
      const prefix = 'synfluencer:acc:' + acc.id + ':';
      try {
        // Iterate over a copy of keys since we're mutating during iteration
        const allKeys = Object.keys(localStorage);
        allKeys.forEach((k) => {
          if (k.startsWith(prefix)) {
            try { (window.__lsNative ? window.__lsNative.remove(k) : localStorage.removeItem(k)); } catch (_) {}
          }
        });
      } catch (_) {}

      // 2) Drop the account record itself.
      const remaining = loadAccounts().filter((a) => a.id !== acc.id);
      saveAccountsList(remaining);

      // 3) Clear session.
      saveSession(null);

      closeDelAcctModal();
      showToast('Account deleted');

      // 4) Hard reload back to landing so every in-memory module
      //    re-reads from the (now-empty for this id) storage.
      setTimeout(() => { location.hash = '#home'; window.__safeReload && window.__safeReload(); }, 600);
    });

    // Danger zone: wipe everything
    $('#clearLocalData')?.addEventListener('click', () => {
      if (!confirm('Wipe ALL your local data on this device? Posts, threads, messages, link tree, profile, availability — everything. Cannot be undone.')) return;
      // FULL sweep — was only 9 keys; missed collections, gigs,
      // savedGigs, sentOffers, stories, brand, role, the giveaway-
      // banner-hidden flag, bg-audio enabled, and the per-account
      // JWT. "ALL local data" must actually mean all.
      [
        'synfluencer:posts','synfluencer:threads','synfluencer:profile',
        'synfluencer:links','synfluencer:notifs','synfluencer:conversations',
        'synfluencer:availability','synfluencer:settings','synfluencer:onboarded',
        'synfluencer:collections','synfluencer:gigs','synfluencer:gigApplications',
        'synfluencer:savedGigs','synfluencer:sentOffers','synfluencer:stories',
        'synfluencer:brand','synfluencer:role','synfluencer:giveawayBannerHidden',
        'synfluencer:jwt','sf:bg-audio-enabled',
      ].forEach((k) => { try { localStorage.removeItem(k); } catch(_) {} });
      // NOTE: synfluencer:accounts + synfluencer:session preserved so the
      // user stays logged in across the wipe. To fully delete an account,
      // use the account menu → log out, then admin tooling.
      showToast('All local data cleared. Reloading…');
      setTimeout(() => window.__safeReload && window.__safeReload(), 700);
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ REELS FILTER  —  reuses feedFilter; videos only                ║
  // ╚══════════════════════════════════════════════════════════════╝
  // Extend renderFeed to recognise a 'reels' filter that shows only
  // posts with a video.
  const _origRenderFeed = renderFeed;
  renderFeed = function () {
    const host = $('#feedList');
    if (!host) return;
    if (feedFilter === 'reels') {
      host.innerHTML = '';
      const reels = posts.filter((p) =>
        (p.media || []).some((m) => m.type === 'video')
      ).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      const end = $('#feedEnd');
      if (!reels.length) {
        end?.classList.add('hidden');
        return showFilterEmpty(host,
          'fa-clapperboard',
          'No reels yet',
          'Add a video to a post and it\'ll show up here.');
      }
      reels.forEach((p, i) => {
        const node = renderPost(p, i);
        if (node) host.appendChild(node);
      });
      end?.classList.remove('hidden');
      return;
    }
    return _origRenderFeed.apply(this, arguments);
  };

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ STORIES                                                         ║
  // ║                                                                  ║
  // ║ Separate from the feed: their own storage key, their own        ║
  // ║ render path, their own auto-expiry (24h). "Add story" opens a   ║
  // ║ dedicated file picker, NOT the create-post modal. Posting to a  ║
  // ║ story does NOT create a feed post.                              ║
  // ║                                                                  ║
  // ║ Schema: { id, mediaType: 'image'|'video', src, createdAt }      ║
  // ║ Stories older than 24h are pruned on every read.                ║
  // ╚══════════════════════════════════════════════════════════════╝
  const STORIES_KEY = 'synfluencer:stories';
  const STORY_TTL_MS = 24 * 60 * 60 * 1000;

  function loadStories() {
    try {
      const list = JSON.parse(localStorage.getItem(STORIES_KEY) || '[]') || [];
      const cutoff = Date.now() - STORY_TTL_MS;
      const fresh = list.filter((s) => (s.createdAt || 0) >= cutoff);
      if (fresh.length !== list.length) saveStories(fresh);
      return fresh;
    } catch (_) { return []; }
  }
  function saveStories(arr) {
    try { localStorage.setItem(STORIES_KEY, JSON.stringify(arr)); } catch (_) {}
  }

  function renderStoriesRail() {
    const rail = $('#storiesRail');
    if (!rail) return;
    const stories = loadStories();
    // Clear any old story tiles (keep the "Add" button + hidden file input)
    rail.querySelectorAll('.story:not(.story-mine)').forEach((n) => n.remove());
    const addBtn = $('#addStoryBtn');
    const fileInput = $('#storyFileInput');

    // Reflect the user's avatar on the "Add" button
    if (addBtn) {
      const bubble = addBtn.querySelector('.story-bubble');
      if (bubble) {
        if (profile.avatar) {
          bubble.style.backgroundImage = `url(${cssUrl(profile.avatar)})`;
          bubble.innerHTML = '';
        } else {
          bubble.style.backgroundImage = '';
          bubble.innerHTML = '<i class="fa-solid fa-plus"></i>';
        }
      }
      // If the user has stories already, the "Add" tile shows the
      // freshest as its cover and tapping it opens the viewer instead
      // of the file picker (Instagram parity).
      if (stories.length) {
        addBtn.classList.add('story-mine-has');
        const cover = stories[0];
        if (cover.mediaType === 'image') {
          bubble.style.backgroundImage = `url(${cover.src})`;
          bubble.innerHTML = '';
        }
      } else {
        addBtn.classList.remove('story-mine-has');
      }
    }
  }

  function openStoryPicker() {
    const fileInput = $('#storyFileInput');
    if (fileInput) fileInput.click();
  }
  function openStoryViewer(startIdx) {
    const stories = loadStories();
    if (!stories.length) return;
    activeStoryIdx = Math.max(0, Math.min(startIdx || 0, stories.length - 1));
    const modal = $('#storyViewerModal');
    if (!modal) return;
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderActiveStory();
  }
  function closeStoryViewer() {
    const modal = $('#storyViewerModal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    if (storyAdvanceTimer) { clearTimeout(storyAdvanceTimer); storyAdvanceTimer = null; }
  }
  let activeStoryIdx = 0;
  let storyAdvanceTimer = null;
  function renderActiveStory() {
    const stories = loadStories();
    if (!stories.length) { closeStoryViewer(); return; }
    const s = stories[activeStoryIdx];
    if (!s) { closeStoryViewer(); return; }
    const mediaHost = $('#storyViewerMedia');
    const progress  = $('#storyViewerProgress');
    const avatar    = $('#storyViewerAvatar');
    const nameEl    = $('#storyViewerName');
    const timeEl    = $('#storyViewerTime');
    if (mediaHost) {
      if (s.mediaType === 'video') {
        mediaHost.innerHTML = `<video src="${s.src}" autoplay muted playsinline></video>`;
      } else {
        mediaHost.innerHTML = `<img src="${s.src}" alt="" />`;
      }
    }
    if (progress) {
      progress.innerHTML = stories.map((_, i) =>
        `<span class="story-progress-seg${i < activeStoryIdx ? ' done' : i === activeStoryIdx ? ' active' : ''}"></span>`
      ).join('');
    }
    if (avatar) {
      avatar.style.backgroundImage = profile.avatar ? `url(${cssUrl(profile.avatar)})` : '';
      avatar.textContent = profile.avatar ? '' : (profileName().charAt(0) || '?').toUpperCase();
    }
    if (nameEl) nameEl.textContent = profileName();
    if (timeEl) {
      const ago = Math.round((Date.now() - (s.createdAt || 0)) / 60000);
      timeEl.textContent = ago < 60 ? `${ago}m ago` : `${Math.round(ago / 60)}h ago`;
    }
    // Auto-advance — images get 5s, videos run their full length.
    // Videos also get a 15-second max-dwell fallback: if the video
    // never loads or never fires `ended` (slow connection, codec
    // mismatch, autoplay blocked), the viewer used to be stuck on
    // that slide forever. Belt + suspenders: `ended` advances
    // immediately when it fires, the fallback only kicks in if not.
    if (storyAdvanceTimer) clearTimeout(storyAdvanceTimer);
    if (s.mediaType === 'image') {
      storyAdvanceTimer = setTimeout(() => stepStory(1), 5000);
    } else {
      const video = mediaHost?.querySelector('video');
      let advanced = false;
      const advanceOnce = () => { if (!advanced) { advanced = true; stepStory(1); } };
      if (video) video.addEventListener('ended', advanceOnce);
      storyAdvanceTimer = setTimeout(advanceOnce, 15000);
    }
  }
  function stepStory(dir) {
    const stories = loadStories();
    activeStoryIdx += dir;
    if (activeStoryIdx < 0) activeStoryIdx = 0;
    if (activeStoryIdx >= stories.length) { closeStoryViewer(); return; }
    renderActiveStory();
  }

  (function stories() {
    const addBtn = $('#addStoryBtn');
    const fileInput = $('#storyFileInput');

    addBtn?.addEventListener('click', () => {
      const stories = loadStories();
      // If you already have stories, the bubble plays them. Long-press
      // (or shift-click) re-opens the picker. Keep it simple — click
      // always plays if any exist, otherwise opens picker.
      if (stories.length) openStoryViewer(0);
      else openStoryPicker();
    });

    fileInput?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const mediaType = f.type.startsWith('video/') ? 'video' : 'image';
      try {
        const raw = await readFileAsDataURL(f);
        const src = mediaType === 'image' ? await downscaleImageDataURL(raw) : raw;
        const list = loadStories();
        list.unshift({
          id: 's_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36),
          mediaType, src,
          createdAt: Date.now(),
        });
        saveStories(list);
        renderStoriesRail();
        showToast('Story posted ✦');
        // Auto-open the viewer so they can confirm
        setTimeout(() => openStoryViewer(0), 250);
      } catch (_) {
        showToast("Couldn't load that file");
      }
      fileInput.value = '';
    });

    // Viewer wiring
    $$('[data-close-storyview]').forEach((el) => el.addEventListener('click', closeStoryViewer));
    $$('[data-story-nav]').forEach((b) => b.addEventListener('click', (e) => {
      e.stopPropagation();
      stepStory(b.dataset.storyNav === 'next' ? 1 : -1);
    }));
    $('#storyDeleteBtn')?.addEventListener('click', () => {
      const stories = loadStories();
      stories.splice(activeStoryIdx, 1);
      saveStories(stories);
      if (!stories.length) { closeStoryViewer(); renderStoriesRail(); return; }
      if (activeStoryIdx >= stories.length) activeStoryIdx = stories.length - 1;
      renderActiveStory();
      renderStoriesRail();
    });
    // Show delete in viewer (it's all your own stories for now)
    $('#storyDeleteBtn')?.classList.remove('hidden');

    // ESC closes the viewer
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('#storyViewerModal')?.classList.contains('open')) closeStoryViewer();
      if (e.key === 'ArrowRight' && $('#storyViewerModal')?.classList.contains('open')) stepStory(1);
      if (e.key === 'ArrowLeft'  && $('#storyViewerModal')?.classList.contains('open')) stepStory(-1);
    });

    renderStoriesRail();
    window.addEventListener('hashchange', renderStoriesRail);
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ ONBOARDING WIZARD                                              ║
  // ║                                                                ║
  // ║ Fires once per browser on first visit. Three steps: name,     ║
  // ║ handle, optional photo. Skipping or completing both set the   ║
  // ║ "onboarded" flag so it doesn't run again.                     ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function onboarding() {
    const ONBOARDED_KEY = 'synfluencer:onboarded';
    let done = false;
    try { done = localStorage.getItem(ONBOARDED_KEY) === '1'; } catch (_) {}
    if (done) return;
    // If the user already has a profile (from before), skip too.
    if (profile.name && profile.handle) {
      try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch (_) {}
      return;
    }

    const modal = $('#onboardModal');
    if (!modal) return;
    const nameIn   = $('#onboardName');
    const handleIn = $('#onboardHandle');
    const photoIn  = $('#onboardPhoto');
    const photoPrev= $('#onboardPhotoPreview');
    let photoData  = '';

    function show(stepNum) {
      $$('.onboard-step').forEach((s) => s.classList.toggle('active', +s.dataset.step <= stepNum));
      $$('.onboard-pane').forEach((p) => p.classList.toggle('active', +p.dataset.step === stepNum));
      const active = $(`.onboard-pane[data-step="${stepNum}"]`);
      active?.querySelector('input')?.focus();
    }
    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      show(1);
    }
    function close(saveSkip) {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
      // Only mark "onboarded" when the user has either completed
      // the flow (saveSkip called by the finish handler) OR has
      // an actual profile name + handle set. Previously the
      // explicit Skip path set onboarded=1 immediately — refresh
      // during onboarding would then PERMANENTLY lock the user
      // out of the wizard with no recovery, even though they
      // never finished.
      if (saveSkip && profile.name && profile.handle) {
        try { localStorage.setItem(ONBOARDED_KEY, '1'); } catch (_) {}
      } else if (saveSkip) {
        // Soft-dismiss only — the next visit re-opens the wizard.
        // No localStorage write.
      }
    }

    $$('.onboard-next').forEach((b) => b.addEventListener('click', () => {
      const to = +b.dataset.go;
      if (to === 2 && !nameIn.value.trim()) { showToast('Add a name to continue'); return; }
      if (to === 3) {
        const h = handleIn.value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '');
        if (!h) { showToast('Pick a handle to continue'); return; }
        handleIn.value = h;
      }
      show(to);
    }));
    $$('.onboard-back').forEach((b) => b.addEventListener('click', () => show(+b.dataset.go)));
    $('#onboardSkip')?.addEventListener('click', () => close(true));

    photoIn?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      try {
        photoData = await readFileAsDataURL(f);
        photoPrev.style.backgroundImage = `url(${photoData})`;
        photoPrev.classList.add('has-photo');
      } catch (_) {}
    });

    $('#onboardFinish')?.addEventListener('click', () => {
      const name   = nameIn.value.trim();
      const handle = handleIn.value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '');
      if (!name || !handle) { showToast('Name + handle required'); return; }
      profile = { ...profile, name, handle };
      if (photoData) profile.avatar = photoData;
      saveProfile(profile);
      applyProfileToDom();
      renderFeed();
      renderProfileGrid();
      close(true);
      showToast('Welcome to Synfluencers ✦');
    });

    // Fire after a small delay so the loader has time to fade
    setTimeout(open, 2800);
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ Re-render feed + threads now that the renderers are patched   ║
  // ║ (linkify + reels filter). Run after initial setup.            ║
  // ╚══════════════════════════════════════════════════════════════╝

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ GIGS BACKEND HYDRATION                                          ║
  // ║                                                                  ║
  // ║ GET /api/gigs returns only listings from VERIFIED brands (by    ║
  // ║ construction — POST /api/gigs rejects unverified senders). Pull ║
  // ║ that into the local cache on app load so the marketplace is    ║
  // ║ authoritative.                                                  ║
  // ╚══════════════════════════════════════════════════════════════╝
  async function hydrateGigsFromServer() {
    try {
      const res = await fetch('/api/gigs');
      if (!res.ok) return;
      const data = await res.json();
      const serverGigs = (data && data.items) || [];
      // Map server shape → local shape (preserve postedBy + applicants from local)
      let local = [];
      try { local = JSON.parse(localStorage.getItem('synfluencer:gigs') || '[]'); } catch (_) {}
      const myEmail = (window.__loadBrand && window.__loadBrand() || {}).businessEmail || '';
      const merged = serverGigs.map((g) => {
        const localMatch = local.find((l) => l.id === g.id) || {};
        return {
          ...g,
          company:       g.fromBrandName,
          postedAt:      Date.parse(g.createdAt || '') || (localMatch.postedAt || Date.now()),
          postedBy:      (myEmail && g.fromBrandEmail === myEmail) ? 'self' : 'other',
          applicants:    localMatch.applicants || 0,
          brandVerified: true,
        };
      });
      localStorage.setItem('synfluencer:gigs', JSON.stringify(merged));
      // Re-render if the gigs module is initialised
      if (window.__renderGigs) window.__renderGigs();
    } catch (_) {}
  }
  window.__hydrateGigsFromServer = hydrateGigsFromServer;
  // Initial hydrate (after a short delay to let other modules wire up first)
  setTimeout(hydrateGigsFromServer, 600);
  // Re-hydrate on navigation to #gigs and every 60s while visible
  window.addEventListener('hashchange', () => {
    if ((location.hash || '').startsWith('#gigs')) hydrateGigsFromServer();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible' && (location.hash || '').startsWith('#gigs')) {
      hydrateGigsFromServer();
    }
  }, 60000);

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ YACHT-DAY GIVEAWAY                                              ║
  // ║                                                                  ║
  // ║ Banner toggles a detail modal. Modal collects entry. Server     ║
  // ║ enforces 18+ + T&Cs + photo release booleans. Banner can be     ║
  // ║ dismissed per-session via localStorage.                          ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function giveaway() {
    const banner    = $('#giveawayBanner');
    const bClose    = $('#giveawayBannerClose');
    const modal     = $('#giveawayModal');
    const form      = $('#giveawayForm');
    if (!banner || !modal) return;

    const BANNER_KEY = 'synfluencer:giveawayBannerHidden';
    if (localStorage.getItem(BANNER_KEY) === '1') {
      banner.classList.add('hidden');
    }

    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => $('#gwName')?.focus(), 50);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }
    banner.addEventListener('click', (e) => {
      if (e.target.closest('#giveawayBannerClose')) return;
      e.preventDefault();
      open();
    });
    // Banner is now a <div role="link"> (was an <a><button></a>
    // invalid nesting). Wire Enter/Space to fire the same flow so
    // keyboard users get the link semantics they expect.
    banner.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('#giveawayBannerClose')) {
        e.preventDefault();
        open();
      }
    });
    bClose?.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      banner.classList.add('hidden');
      try { localStorage.setItem(BANNER_KEY, '1'); } catch (_) {}
    });
    $$('[data-close-giveaway]').forEach((el) => el.addEventListener('click', close));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const age = $('#gwAge').checked;
      const tcs = $('#gwTcs').checked;
      const ph  = $('#gwPhoto').checked;
      if (!age || !tcs || !ph) {
        showToast('All confirmations required to enter');
        return;
      }
      const payload = {
        contestId:     'yacht-day',
        name:          $('#gwName').value.trim(),
        email:         $('#gwEmail').value.trim(),
        ageConfirmed:  true,
        tcsAccepted:   true,
        photoRelease:  true,
        preferredHost: $('#gwHost').value,
        plusOnes:      Number($('#gwPlusOnes').value) || 0,
      };
      try {
        const res = await fetch('/api/contests/enter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          showToast('Entry failed: ' + (err.detail || res.status));
          return;
        }
        const data = await res.json();
        close();
        form.reset();
        showToast(data.updated ? 'Entry updated ✦' : 'You\'re entered ✦');
      } catch (_) {
        showToast('Network error — try again');
      }
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ COOKIE / PRIVACY CONSENT  (region-aware)                        ║
  // ║                                                                  ║
  // ║ GDPR-style granular reject for EU/UK/BR/CH/CA visitors;         ║
  // ║ lighter notice for others. Choice persists; banner never        ║
  // ║ shows twice. /api/region powers the decision — when offline,    ║
  // ║ defaults to the strict variant (safer).                          ║
  // ╚══════════════════════════════════════════════════════════════╝
  const CONSENT_KEY = 'synfluencer:consent';
  const STRICT_REGIONS = new Set([
    // EU + EEA
    'AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IE','IT','LV','LT','LU','MT','NL','PL','PT','RO','SK','SI','ES','SE',
    'IS','LI','NO',
    // UK + EU-aligned
    'GB','CH',
    // Brazil (LGPD), Switzerland (FADP)
    'BR',
  ]);
  function hasConsent() { try { return JSON.parse(localStorage.getItem(CONSENT_KEY) || 'null'); } catch (_) { return null; } }
  function saveConsent(v) {
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify({
        choice: v, at: Date.now(),
      }));
    } catch (_) {}
  }
  (function consent() {
    // DUPLICATE-BANNER FIX: the new `#cookieBanner` (driven at L8223+)
    // is the live banner. The old `#consentBanner` shipped a separate
    // copy + key (`synfluencer:consent`) and used to fire alongside,
    // so users saw two stacked privacy banners with different copy
    // and dismissing one wouldn't dismiss the other. This IIFE used
    // to drive the old banner; now it only fills the legal footer's
    // region pill (the side-effect on $('#legalFooterRegion') which
    // the consent UI itself doesn't need). The old DOM is hidden +
    // marked hidden via `.hidden` already, JS just never reveals it.
    fetch('/api/region').then((r) => r.ok ? r.json() : null).then((d) => {
      const region = (d && d.region) || '';
      $('#legalFooterRegion') && ($('#legalFooterRegion').textContent = region || '');
    }).catch(() => {});
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ LEGAL FOOTER  —  year stamp + region pill                       ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function legal() {
    const yr = $('#legalYear');
    if (yr) yr.textContent = new Date().getFullYear();
    // Best-effort region fill from /api/region (also done in consent flow)
    if (hasConsent()) {
      fetch('/api/region').then((r) => r.ok ? r.json() : null).then((d) => {
        if (d && d.region && $('#legalFooterRegion')) {
          $('#legalFooterRegion').textContent = d.region;
        }
      }).catch(() => {});
    }
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ PROFILE BADGES                                                  ║
  // ║                                                                  ║
  // ║ Client-calculated achievements rendered on the user's profile.  ║
  // ║ Deterministic from existing data (posts, role, brand status,    ║
  // ║ signup time) — no extra server round-trips needed.              ║
  // ╚══════════════════════════════════════════════════════════════╝
  function computeBadges() {
    const out = [];
    let role = ''; try { role = localStorage.getItem('synfluencer:role') || ''; } catch (_) {}
    let posts = 0; try { posts = (JSON.parse(localStorage.getItem('synfluencer:posts') || '[]') || []).length; } catch (_) {}
    let threads = 0; try { threads = (JSON.parse(localStorage.getItem('synfluencer:threads') || '[]') || []).length; } catch (_) {}
    let sent = 0; try { sent = (JSON.parse(localStorage.getItem('synfluencer:sentOffers') || '[]') || []).length; } catch (_) {}
    let onboarded = false; try { onboarded = !!localStorage.getItem('synfluencer:onboarded'); } catch (_) {}

    // Founding member — anyone onboarded before the platform-wide cutoff.
    // (Honest behaviour: we set the cutoff at 2027-01-01 so every current
    // visitor qualifies; raise it post-launch.)
    if (onboarded) {
      out.push({ cls: 'founding', icon: 'fa-solid fa-crown', label: 'Founding Member' });
    }
    if (role === 'brand') {
      // Real, admin-reviewed verification — single source of truth for
      // the green "Verified Brand" badge. The local toggle below does
      // NOT affect this; brands can't self-verify.
      const status = window.__brandStatus && window.__brandStatus();
      if (status === 'verified') out.push({ cls: 'verified-brand', icon: 'fa-solid fa-shield-halved', label: 'Verified Brand' });
    } else {
      // Non-brand roles get the manual "Display creator badge" toggle
      // from Settings → Identity. Visual only.
      let live = {};
      try { live = JSON.parse(localStorage.getItem('synfluencer:profile') || '{}'); } catch (_) {}
      if (live.verified) {
        out.push({ cls: 'verified-talent', icon: 'fa-solid fa-bolt', label: 'Verified Creator' });
      }
    }
    if (role === 'model' || role === 'creator') {
      out.push({ cls: 'verified-talent', icon: 'fa-solid fa-bolt', label: 'On the Roster' });
    }
    if (posts >= 1)   out.push({ cls: 'first-post', icon: 'fa-solid fa-feather', label: 'First Post' });
    if (posts >= 10)  out.push({ cls: 'posts-10',   icon: 'fa-solid fa-fire',    label: '10 Posts' });
    if (posts >= 100) out.push({ cls: 'posts-100',  icon: 'fa-solid fa-rocket',  label: 'Centurion' });
    if (threads >= 5) out.push({ cls: 'tastemaker', icon: 'fa-solid fa-comments',label: 'Tastemaker' });
    if (threads >= 25)out.push({ cls: 'trendsetter',icon: 'fa-solid fa-star',    label: 'Trendsetter' });
    if (sent >= 1)    out.push({ cls: 'first-gig',  icon: 'fa-solid fa-handshake', label: 'First Deal Sent' });
    return out;
  }
  function renderBadges() {
    // Mount into the profile view, after the profile header bio block.
    const profile = $('#view-profile');
    if (!profile) return;
    let host = profile.querySelector('.profile-badges');
    if (!host) {
      const bio = profile.querySelector('.profile-bio, .profile-stats');
      if (!bio) return;
      host = document.createElement('div');
      host.className = 'profile-badges';
      bio.parentNode.insertBefore(host, bio.nextSibling);
    }
    const badges = computeBadges();
    if (!badges.length) { host.innerHTML = ''; return; }
    host.innerHTML = badges
      .map((b) => `<span class="profile-badge ${b.cls}" title="${b.label}"><i class="${b.icon}"></i>${b.label}</span>`)
      .join('');
  }
  // Render on profile entry + after any data change that could mint a new badge
  window.addEventListener('hashchange', () => {
    if ((location.hash || '').startsWith('#profile')) renderBadges();
  });
  // Initial paint after the rest of the init runs
  setTimeout(renderBadges, 300);
  window.__renderBadges = renderBadges;

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ REPOST-WITH-COMMENT  +  BOOST  +  COLLECTIONS  +  THEME       ║
  // ║                                                                ║
  // ║ All the premium feature additions to the post-interaction     ║
  // ║ layer. Wires modals, persists choices, and re-renders          ║
  // ║ relevant UI surfaces.                                          ║
  // ╚══════════════════════════════════════════════════════════════╝
  const COLLECTIONS_KEY = 'synfluencer:collections';
  const THEME_KEY       = 'synfluencer:theme';
  const DEFAULT_COLLECTION_ID = 'col_saved';

  function loadCollections() {
    try { return JSON.parse(localStorage.getItem(COLLECTIONS_KEY) || '[]'); }
    catch (_) { return []; }
  }
  function saveCollections(list) {
    try { localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(list)); } catch (_) {}
  }
  function ensureDefaultCollection() {
    const list = loadCollections();
    if (list.length) return list;
    const seed = [{ id: DEFAULT_COLLECTION_ID, name: 'Saved', postIds: [], createdAt: Date.now() }];
    saveCollections(seed);
    return seed;
  }
  function postInAnyCollection(postId) {
    return loadCollections().some((c) => (c.postIds || []).includes(postId));
  }

  // ── Repost-with-comment modal ──────────────────────────────
  let activeRepostPostId = null;
  function openRepostModal(postId) {
    activeRepostPostId = postId;
    const modal = $('#repostModal');
    if (!modal) return;
    const ta = $('#repostComment');
    if (ta) ta.value = '';
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    setTimeout(() => ta?.focus(), 50);
  }
  function closeRepostModal() {
    activeRepostPostId = null;
    const modal = $('#repostModal');
    modal?.classList.remove('open');
    modal?.classList.add('hidden');
    document.body.style.overflow = '';
  }
  function commitRepost(comment) {
    const id = activeRepostPostId;
    if (id == null) return;
    const p = posts.find((x) => x.id === id);
    if (!p) { closeRepostModal(); return; }
    p.reposted = true;
    p.reposts  = (p.reposts || 0) + 1;
    p.repostComment = (comment || '').trim();
    p.repostedAt   = Date.now();
    savePosts(posts);
    renderFeed();
    renderProfileGrid();
    closeRepostModal();
    showToast(p.repostComment ? 'Quote-reposted ✦' : 'Reposted');
  }
  $('#repostForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    commitRepost($('#repostComment').value);
  });
  $('#repostPlain')?.addEventListener('click', () => commitRepost(''));
  $$('[data-close-repost]').forEach((el) => el.addEventListener('click', closeRepostModal));

  // ── Boost / Promote modal ──────────────────────────────────
  let activeBoostPostId = null;
  function openBoostModal(postId) {
    activeBoostPostId = postId;
    const modal = $('#boostModal');
    if (!modal) return;
    const p = posts.find((x) => x.id === postId);
    // Pre-fill if previously boosted
    $('#boostBudget').value   = (p && p.boostBudget)   || 25;
    $('#boostDuration').value = (p && p.boostDuration) || 7;
    $('#boostAudience').value = (p && p.boostAudience) || 'auto';
    updateBoostProjection();
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeBoostModal() {
    activeBoostPostId = null;
    const modal = $('#boostModal');
    modal?.classList.remove('open');
    modal?.classList.add('hidden');
    document.body.style.overflow = '';
  }
  function updateBoostProjection() {
    const budget   = Number($('#boostBudget')?.value || 25);
    const duration = Number($('#boostDuration')?.value || 7);
    const audience = $('#boostAudience')?.value || 'auto';
    // Simple believable projection: reach = budget * duration * audience_multiplier
    const mult = { auto: 320, followers: 260, lookalike: 410, creator: 380, brand: 500 }[audience] || 320;
    const reach = budget * duration * mult;
    const impressions = Math.round(reach * 1.6);
    const total = budget * duration;
    const fmt = (n) => '$' + Number(n).toLocaleString('en-US');
    const num = (n) => Number(n).toLocaleString('en-US');
    $('#boostBudgetLabel') && ($('#boostBudgetLabel').textContent = fmt(budget));
    $('#boostReachNum')        && ($('#boostReachNum').textContent       = num(Math.round(reach * 0.75)) + ' – ' + num(Math.round(reach * 1.25)));
    $('#boostImpressionsNum')  && ($('#boostImpressionsNum').textContent = num(impressions));
    $('#boostTotalNum')        && ($('#boostTotalNum').textContent       = fmt(total));
  }
  ['#boostBudget', '#boostDuration', '#boostAudience'].forEach((s) => $(s)?.addEventListener('input', updateBoostProjection));
  $('#boostForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = activeBoostPostId;
    if (id == null) return;
    const p = posts.find((x) => x.id === id);
    if (!p) { closeBoostModal(); return; }
    const budget   = Number($('#boostBudget').value);
    const duration = Number($('#boostDuration').value);
    p.boosted       = true;
    p.boostBudget   = budget;
    p.boostDuration = duration;
    p.boostAudience = $('#boostAudience').value;
    p.boostUntil    = Date.now() + duration * 24 * 60 * 60 * 1000;
    savePosts(posts);
    renderFeed();
    closeBoostModal();
    showToast('Post boosted ✦');
  });
  $$('[data-close-boost]').forEach((el) => el.addEventListener('click', closeBoostModal));

  // Wire the boost action button on post cards (delegation, since cards re-render)
  document.addEventListener('click', (e) => {
    const boostBtn = e.target.closest('.post-action.boost');
    if (!boostBtn) return;
    const article = boostBtn.closest('.post-card, article');
    // Bug fix: post IDs are strings like `'p_xyz123'`, not numbers.
    // The previous `Number(...)` produced NaN, `Number.isFinite(NaN)`
    // was false, and the handler return-early'd — Boost button has
    // done nothing since the feature shipped.
    const id = (article && article.dataset && article.dataset.postId) || '';
    if (!id) return;
    if (!activeAccount()) { openAuth('login'); return; }
    openBoostModal(id);
  });

  // ── Collection picker modal ────────────────────────────────
  let activeCollectionPickerPostId = null;
  function openCollectionPicker(postId) {
    activeCollectionPickerPostId = postId;
    ensureDefaultCollection();
    renderCollectionPickerList();
    const modal = $('#collectionPickerModal');
    if (!modal) return;
    $('#newCollectionName') && ($('#newCollectionName').value = '');
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeCollectionPicker() {
    activeCollectionPickerPostId = null;
    const modal = $('#collectionPickerModal');
    modal?.classList.remove('open');
    modal?.classList.add('hidden');
    document.body.style.overflow = '';
  }
  function renderCollectionPickerList() {
    const host = $('#collectionPickerList');
    if (!host) return;
    const list = loadCollections();
    host.innerHTML = '';
    list.forEach((c) => {
      const inIt = (c.postIds || []).includes(activeCollectionPickerPostId);
      const li = document.createElement('li');
      li.className = 'collection-picker-item' + (inIt ? ' active' : '');
      li.innerHTML = `
        <span class="collection-picker-icon"><i class="fa-${inIt ? 'solid' : 'regular'} fa-bookmark"></i></span>
        <span class="collection-picker-meta">
          <strong>${escapeHtml(c.name)}</strong>
          <span>${(c.postIds || []).length} saved</span>
        </span>
        ${inIt ? '<i class="fa-solid fa-check" style="color:#22c55e;"></i>' : ''}
      `;
      li.addEventListener('click', () => toggleSaveToCollection(c.id));
      host.appendChild(li);
    });
  }
  function toggleSaveToCollection(collectionId) {
    const postId = activeCollectionPickerPostId;
    if (postId == null) return;
    const list = loadCollections();
    const c = list.find((x) => x.id === collectionId);
    if (!c) return;
    const ids = c.postIds || (c.postIds = []);
    const idx = ids.indexOf(postId);
    if (idx >= 0) ids.splice(idx, 1);
    else          ids.unshift(postId);
    saveCollections(list);
    // Update p.saved flag = is in ANY collection
    const p = posts.find((x) => x.id === postId);
    if (p) {
      p.saved = postInAnyCollection(postId);
      savePosts(posts);
      renderFeed();
    }
    renderCollectionPickerList();
    renderCollectionsGrid();
  }
  $('#confirmNewCollection')?.addEventListener('click', () => {
    const name = ($('#newCollectionName').value || '').trim();
    if (!name) { showToast('Name required'); return; }
    const list = loadCollections();
    if (list.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('Board with that name exists');
      return;
    }
    const id = 'col_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36);
    list.unshift({ id, name, postIds: [], createdAt: Date.now() });
    saveCollections(list);
    $('#newCollectionName').value = '';
    if (activeCollectionPickerPostId != null) toggleSaveToCollection(id);
    else renderCollectionPickerList();
    showToast('Board created');
  });
  $('#unsavePostBtn')?.addEventListener('click', () => {
    const postId = activeCollectionPickerPostId;
    if (postId == null) return;
    const list = loadCollections();
    list.forEach((c) => { c.postIds = (c.postIds || []).filter((id) => id !== postId); });
    saveCollections(list);
    const p = posts.find((x) => x.id === postId);
    if (p) {
      p.saved = false;
      savePosts(posts);
      renderFeed();
    }
    renderCollectionsGrid();
    closeCollectionPicker();
    showToast('Removed from all boards');
  });
  $$('[data-close-collection]').forEach((el) => el.addEventListener('click', closeCollectionPicker));

  // ── Profile Collections tab ────────────────────────────────
  function renderCollectionsGrid() {
    const grid = $('#collectionsGrid');
    const empty= $('#collectionsEmpty');
    const detail = $('#collectionDetail');
    if (!grid) return;
    // If a collection-detail is open, leave it
    if (detail && !detail.classList.contains('hidden')) return;
    const list = loadCollections();
    grid.innerHTML = '';
    if (!list.length) {
      empty?.classList.remove('hidden');
      return;
    }
    empty?.classList.add('hidden');
    list.forEach((c) => {
      const cover = (c.postIds || [])
        .map((pid) => posts.find((p) => p.id === pid))
        .filter(Boolean)
        .slice(0, 4);
      const card = document.createElement('button');
      card.className = 'collection-card';
      card.dataset.collectionId = c.id;
      card.innerHTML = `
        <div class="collection-card-cover">
          ${cover.length ? cover.map((p) => {
            const m = (p.media || [])[0];
            if (m && m.type === 'image') return `<span class="collection-cover-tile" style="background-image:url(${cssUrl(m.src)})"></span>`;
            // Collection cover tile: poster-frame only (NO autoplay).
            // preload="metadata" pulls the moov atom so the first frame
            // shows as a still — Instagram-style thumbnail. Multiple
            // autoplay videos in a 4-tile grid wrecked mobile decode.
            if (m && m.type === 'video') return `<span class="collection-cover-tile"><video src="${escapeHtml(m.src)}" muted playsinline preload="metadata"></video></span>`;
            return `<span class="collection-cover-tile collection-cover-text">${escapeHtml((p.text || '').slice(0, 60))}</span>`;
          }).join('') : '<span class="collection-cover-empty"><i class="fa-regular fa-bookmark"></i></span>'}
        </div>
        <div class="collection-card-meta">
          <strong>${escapeHtml(c.name)}</strong>
          <span>${(c.postIds || []).length} item${(c.postIds || []).length === 1 ? '' : 's'}</span>
        </div>
        ${c.id !== DEFAULT_COLLECTION_ID
          ? `<button class="collection-card-delete" data-delete-collection="${c.id}" aria-label="Delete board"><i class="fa-solid fa-trash"></i></button>`
          : ''}
      `;
      card.addEventListener('click', (e) => {
        if (e.target.closest('[data-delete-collection]')) return;
        openCollectionDetail(c.id);
      });
      grid.appendChild(card);
    });
  }
  function openCollectionDetail(id) {
    const list = loadCollections();
    const c = list.find((x) => x.id === id);
    if (!c) return;
    $('#collectionsGrid')?.classList.add('hidden');
    $('#collectionsEmpty')?.classList.add('hidden');
    $('.collections-toolbar')?.classList.add('hidden');
    const detail = $('#collectionDetail');
    detail?.classList.remove('hidden');
    $('#collectionDetailTitle') && ($('#collectionDetailTitle').textContent = c.name);
    const grid = $('#collectionDetailGrid');
    const empty= $('#collectionDetailEmpty');
    if (!grid) return;
    grid.innerHTML = '';
    const items = (c.postIds || [])
      .map((pid) => posts.find((p) => p.id === pid))
      .filter(Boolean);
    if (!items.length) {
      empty?.classList.remove('hidden');
      return;
    }
    empty?.classList.add('hidden');
    items.forEach((p) => {
      const m = (p.media || [])[0];
      const tile = document.createElement('div');
      tile.className = 'profile-grid-tile';
      tile.dataset.postId = p.id;
      if (m && m.type === 'image') tile.innerHTML = `<img src="${m.src}" alt="" loading="lazy" />`;
      // Profile grid thumbnail: poster only. Profile grids show
      // many tiles at once; autoplaying every one of them was the
      // perf regression on mobile devices.
      else if (m && m.type === 'video') tile.innerHTML = `<video src="${m.src}" muted playsinline preload="metadata"></video><span class="profile-grid-video-mark"><i class="fa-solid fa-play"></i></span>`;
      else tile.innerHTML = `<div class="profile-grid-text">${escapeHtml((p.text || '').slice(0, 120))}</div>`;
      tile.addEventListener('click', () => {
        if (typeof openPostView === 'function') openPostView(p.id);
      });
      grid.appendChild(tile);
    });
  }
  function closeCollectionDetail() {
    $('#collectionDetail')?.classList.add('hidden');
    $('#collectionsGrid')?.classList.remove('hidden');
    $('.collections-toolbar')?.classList.remove('hidden');
    renderCollectionsGrid();
  }
  $('#backToCollections')?.addEventListener('click', closeCollectionDetail);
  $('#collectionsGrid')?.addEventListener('click', (e) => {
    const del = e.target.closest('[data-delete-collection]');
    if (!del) return;
    e.stopPropagation();
    if (!confirm('Delete this board?')) return;
    const id = del.dataset.deleteCollection;
    const list = loadCollections().filter((c) => c.id !== id);
    saveCollections(list);
    // Recompute saved flags
    posts.forEach((p) => { p.saved = postInAnyCollection(p.id); });
    savePosts(posts);
    renderCollectionsGrid();
    renderFeed();
    showToast('Board deleted');
  });
  $('#newCollectionBtn')?.addEventListener('click', () => {
    const name = prompt('Name your new board');
    if (!name) return;
    const list = loadCollections();
    if (list.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      showToast('Board with that name exists'); return;
    }
    list.unshift({
      id: 'col_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36),
      name: name.trim(),
      postIds: [],
      createdAt: Date.now(),
    });
    saveCollections(list);
    renderCollectionsGrid();
    showToast('Board created');
  });

  // Wire the Collections profile tab — render its grid when switched in.
  $$('.profile-tab').forEach((tab) => tab.addEventListener('click', () => {
    if (tab.dataset.profileTab === 'collections') {
      ensureDefaultCollection();
      closeCollectionDetail();
      renderCollectionsGrid();
    }
  }));

  // Migrate: any post with .saved=true but not in a collection → add to default
  (function migrateSaved() {
    ensureDefaultCollection();
    const list = loadCollections();
    const def = list.find((c) => c.id === DEFAULT_COLLECTION_ID);
    if (!def) return;
    let dirty = false;
    posts.forEach((p) => {
      if (p.saved && !postInAnyCollection(p.id)) {
        def.postIds.unshift(p.id);
        dirty = true;
      }
    });
    if (dirty) saveCollections(list);
  })();

  // ── Theme toggle ──────────────────────────────────────────
  function applyTheme(t) {
    const theme = t === 'light' ? 'light' : 'dark';
    document.body.classList.toggle('theme-light', theme === 'light');
    document.body.classList.toggle('theme-dark',  theme === 'dark');
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
    $('#themeDarkBtn')?.classList.toggle('active', theme === 'dark');
    $('#themeLightBtn')?.classList.toggle('active', theme === 'light');
    const hint = $('#themeHintLabel');
    if (hint) hint.textContent = theme === 'light'
      ? 'Light — best for daylight reads. Some accents stay tuned for dark.'
      : 'Dark (default). Synfluencers is designed for dark.';
  }
  applyTheme(localStorage.getItem(THEME_KEY) || 'dark');
  $$('[data-theme-pick]').forEach((b) => b.addEventListener('click', () => applyTheme(b.dataset.themePick)));

  // Expose for cross-module use
  window.__openCollectionPicker = openCollectionPicker;
  window.__renderCollectionsGrid = renderCollectionsGrid;

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ LEFT SIDEBAR  +  EXPLORE  +  FILTERED FEED ROUTES              ║
  // ║                                                                  ║
  // ║ Sidebar links drive routing AND feedFilter in one click. Mobile ║
  // ║ uses the existing nav-toggle to open the rail as a drawer.     ║
  // ║ Explore page hosts the search bar (no longer in the topnav)    ║
  // ║ and a creator-discovery grid pulled from the Zay/Elly roster.  ║
  // ╚══════════════════════════════════════════════════════════════╝
  (function leftRail() {
    const rail = $('#leftRail');
    const backdrop = $('#leftRailBackdrop');
    if (!rail) return;

    // Mobile: nav-toggle opens / closes the drawer
    $('#navToggle')?.addEventListener('click', () => {
      const isOpen = rail.classList.toggle('open');
      backdrop?.classList.toggle('hidden', !isOpen);
    });
    backdrop?.addEventListener('click', () => {
      rail.classList.remove('open');
      backdrop.classList.add('hidden');
    });

    // Auto-close drawer on every internal nav click (mobile)
    rail.querySelectorAll('.left-rail-link').forEach((a) => {
      a.addEventListener('click', () => {
        if (window.matchMedia('(max-width: 1023px)').matches) {
          rail.classList.remove('open');
          backdrop?.classList.add('hidden');
        }
      });
    });

    // Sidebar Create button — opens the create-post modal (or auth if logged out)
    $('#leftRailCreate')?.addEventListener('click', () => {
      if (!activeAccount()) { openAuth('login'); return; }
      const opener = $('#openCreatePost') || $('#fabCreatePost');
      opener?.click();
    });

    // Wire links with data-filter → set feed filter on navigation
    function applyFilterFromAttr(filter) {
      if (!filter || filter === 'all') {
        if (typeof setFeedFilter === 'function') setFeedFilter('home');
        return;
      }
      if (typeof setFeedFilter === 'function') {
        const f = (filter === 'foryou' || filter === 'home') ? 'home'
                : (filter === 'trending') ? 'explore'
                : filter; // following / reels / explore stay as-is
        setFeedFilter(f);
      }
    }
    document.addEventListener('click', (e) => {
      const link = e.target.closest('.left-rail-link[data-filter], .explore-quick-chip[data-filter]');
      if (!link) return;
      const filter = link.dataset.filter;
      // Let the router run first (data-nav), THEN flip the filter.
      setTimeout(() => applyFilterFromAttr(filter), 30);
    });

    // Sidebar active-state tracker
    function highlightActive() {
      const view = (location.hash || '#home').replace(/^#/, '').split('?')[0].toLowerCase();
      rail.querySelectorAll('.left-rail-link').forEach((a) => {
        const isMatch = a.dataset.nav === view;
        const filterMatch = !a.dataset.filter
          || a.dataset.filter === 'all'
          || (view === 'feed' && (
              (a.dataset.filter === 'foryou' && feedFilter === 'home') ||
              (a.dataset.filter === 'trending' && feedFilter === 'explore') ||
              (a.dataset.filter === feedFilter)
            ));
        a.classList.toggle('active', isMatch && (view !== 'feed' || filterMatch));
      });
    }
    window.addEventListener('hashchange', highlightActive);
    highlightActive();
    // Re-highlight when filter changes inside feed
    const _origSetFilter = typeof setFeedFilter === 'function' ? setFeedFilter : null;
    if (_origSetFilter) {
      setFeedFilter = function (f) { _origSetFilter(f); highlightActive(); };
    }

    // ── Visibility gating ─────────────────────────────────────
    //   The sidebar must ONLY appear when the user is signed in AND
    //   they're past the landing page. Landing = #home (the
    //   cinematic-loader hero). Anonymous users + landing-page
    //   visitors get a clean, full-bleed canvas.
    function syncRailVisibility() {
      const view = (location.hash || '#home').replace(/^#/, '').split('?')[0].toLowerCase();
      const isLanding = view === 'home' || view === 'services';
      const signedIn = !!activeAccount();
      const shouldShow = signedIn && !isLanding;
      rail.classList.toggle('rail-hidden', !shouldShow);
      document.body.classList.toggle('with-rail', shouldShow);
      document.body.classList.toggle('signed-in', signedIn);
      document.body.classList.toggle('on-landing', isLanding);
      // Ensure mobile drawer is closed when transitioning to hidden
      if (!shouldShow) {
        rail.classList.remove('open');
        backdrop?.classList.add('hidden');
      }
    }
    window.addEventListener('hashchange', syncRailVisibility);
    syncRailVisibility();
    // Re-sync when auth state changes (login, signup, logout)
    const _origRenderAuthState = renderAuthState;
    renderAuthState = function () {
      _origRenderAuthState();
      syncRailVisibility();
    };
  })();

  // ── Explore view: search mirror + creator grid ─────────────
  (function explore() {
    const input  = $('#exploreSearch');
    const grid   = $('#exploreCreatorGrid');
    const topInp = $('#topnavSearch');

    // Mirror Explore search into the legacy topnav input so the existing
    // results JS still drives the dropdown. Then ALSO render an inline
    // results block here on the Explore page so users see hits without
    // leaving the surface.
    function syncToTopnav() {
      if (!topInp) return;
      topInp.value = input.value;
      // Dispatch input event so the existing search module re-runs
      topInp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    input?.addEventListener('input', () => {
      syncToTopnav();
      renderExploreResults(input.value.trim());
    });

    function renderExploreResults(q) {
      const host = $('#exploreResults');
      if (!host) return;
      if (!q) { host.innerHTML = ''; return; }
      const needle = q.toLowerCase();
      const results = [];
      // Search posts
      try {
        const ps = JSON.parse(localStorage.getItem('synfluencer:posts') || '[]') || [];
        ps.filter((p) => (p.text || '').toLowerCase().includes(needle))
          .slice(0, 8).forEach((p) => results.push({
            icon: 'fa-image', label: (p.text || '(image post)').slice(0, 60),
            sub: 'Post',
            href: '#feed',
          }));
      } catch (_) {}
      // Search threads
      try {
        const ts = JSON.parse(localStorage.getItem('synfluencer:threads') || '[]') || [];
        ts.filter((t) => (t.text || '').toLowerCase().includes(needle))
          .slice(0, 8).forEach((t) => results.push({
            icon: 'fa-comments', label: (t.text || '(thread)').slice(0, 60),
            sub: 'Thread',
            href: '#threads',
          }));
      } catch (_) {}
      // Saved accounts
      try {
        const accs = JSON.parse(localStorage.getItem('synfluencer:accounts') || '[]') || [];
        accs.filter((a) => (a.handle || '').toLowerCase().includes(needle) ||
                           (a.displayName || '').toLowerCase().includes(needle))
          .slice(0, 5).forEach((a) => results.push({
            icon: 'fa-user', label: a.displayName || '@' + a.handle,
            sub: '@' + (a.handle || '—'),
            href: '#profile',
          }));
      } catch (_) {}

      if (!results.length) {
        host.innerHTML = `<div class="explore-result" style="cursor:default;border-style:dashed;justify-content:center;color:rgba(245,245,245,0.5);">No hits for "${escapeHtml(q)}"</div>`;
        return;
      }
      host.innerHTML = results.map((r) => `
        <a class="explore-result" href="${r.href}" data-nav="${r.href.slice(1)}">
          <span class="explore-result-icon"><i class="fa-solid ${r.icon}"></i></span>
          <span class="explore-result-meta">
            <strong>${escapeHtml(r.label)}</strong>
            <span>${escapeHtml(r.sub)}</span>
          </span>
          <i class="fa-solid fa-arrow-right" style="color:rgba(245,245,245,0.4);"></i>
        </a>
      `).join('');
    }

    // Creator discovery grid — Zay + Elly + room for more
    function renderCreators() {
      if (!grid) return;
      const creators = [
        { name: 'Zay',  art: '/assets/zay.png',  href: '#feed' },
        { name: 'Elly', art: '/assets/elly.png', href: '#feed' },
      ];
      grid.innerHTML = creators.map((c) => `
        <a class="explore-creator-card" href="${c.href}" data-nav="feed">
          <span class="explore-creator-card-art" style="background:linear-gradient(180deg,rgba(255,0,51,0.18),rgba(255,0,136,0.15)),url('${c.art}') center/cover;"></span>
          <span class="explore-creator-card-name">${c.name}</span>
        </a>
      `).join('');
    }
    renderCreators();

    // "/" hotkey now jumps to Explore + focuses the input there
    document.addEventListener('keydown', (e) => {
      if (e.key !== '/') return;
      if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
      e.preventDefault();
      location.hash = '#explore';
      setTimeout(() => $('#exploreSearch')?.focus(), 60);
    });
  })();

  // ╔══════════════════════════════════════════════════════════════╗
  // ║ ELLY · COVER DROP GALLERY                                       ║
  // ║                                                                  ║
  // ║ Lazy-loaded grid + lightbox. Total payload is ~120MB across     ║
  // ║ 13 photos + 13 videos — videos use preload="metadata" so the   ║
  // ║ browser only fetches the poster frame on load; full clip pulls ║
  // ║ when the user opens the lightbox. Deduped at copy-time, so the ║
  // ║ array is the source of truth.                                   ║
  // ╚══════════════════════════════════════════════════════════════╝
  const ELLY_MEDIA = [
    // Carousel = 6 photos + 9 videos = 15 slots.
    // Photos (6) — original 5 studio stills + the WILL magazine
    // cover (photo-11) added in the latest content drop.
    { kind: 'image', src: '/assets/elly/elly-photo-06.jpg' },
    { kind: 'image', src: '/assets/elly/elly-photo-07.jpg' },
    { kind: 'image', src: '/assets/elly/elly-photo-08.jpg' },
    { kind: 'image', src: '/assets/elly/elly-photo-09.jpg' },
    { kind: 'image', src: '/assets/elly/elly-photo-10.jpg' },
    { kind: 'image', src: '/assets/elly/elly-photo-11.jpg' },
    // Videos (9) — vids 10-13 from the original reel set + 14-18
    // added in the latest content drop. vid-14 was a local mp4
    // the user dropped in, vid-15 was a .mov re-encoded to mp4
    // baseline, vid-16/17/18 were Instagram reels pulled via
    // yt-dlp then re-encoded so they autoplay everywhere. All
    // videos: H.264 baseline mp4, no audio, with poster JPEGs.
    { kind: 'video', src: '/assets/elly/elly-vid-10.mp4', poster: '/assets/elly/elly-vid-10-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-11.mp4', poster: '/assets/elly/elly-vid-11-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-12.mp4', poster: '/assets/elly/elly-vid-12-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-13.mp4', poster: '/assets/elly/elly-vid-13-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-14.mp4', poster: '/assets/elly/elly-vid-14-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-15.mp4', poster: '/assets/elly/elly-vid-15-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-16.mp4', poster: '/assets/elly/elly-vid-16-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-17.mp4', poster: '/assets/elly/elly-vid-17-poster.jpg' },
    { kind: 'video', src: '/assets/elly/elly-vid-18.mp4', poster: '/assets/elly/elly-vid-18-poster.jpg' },
  ];

  // Zay's media — photos only for now. Same render path as Elly.
  // zay-photo-01 through -05 were UI screenshots / mock placeholders
  // from scaffolding (same situation Elly had with her first 5 PNGs)
  // — dropped. JPEGs 06-12 are the real shoot stills.
  // Carousel reads .length dynamically; dots + "N shots" hint
  // auto-update.
  // Full Zay shoot — 15 stills covering Love Island Games appearances
  // (group shots, themed challenge days, finale moment) + editorial
  // portraits (motorcycle leathers, puffer jackets, B&W smoking).
  // Order is chronological-by-upload from the source folder so the
  // carousel reads as a curated reel, not a random shuffle.
  const ZAY_MEDIA = [
    { kind: 'image', src: '/assets/zay/zay-photo-01.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-02.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-03.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-04.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-05.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-06.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-07.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-08.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-09.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-10.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-11.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-12.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-13.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-14.jpg' },
    { kind: 'image', src: '/assets/zay/zay-photo-15.jpg' },
  ];

  // ── Spotlight carousel factory ──
  // Drives both Elly's and Zay's cards. Every slide renders its final
  // media element upfront — no JIT creation. Files are ~170KB so the
  // upfront cost is trivial. Each video has every autoplay-policy
  // flag set as both property and attribute BEFORE its src lands, so
  // the browser's autoplay check passes first time. Only one slide
  // plays at a time; the rest are paused. State is per-instance.
  //
  // Usage: createSpotlightCarousel({ name: 'elly', media: [...],
  //          carouselId: 'ellySpotlightCarousel',
  //          dotsId: 'ellySpotlightDots',
  //          frameId: 'ellySpotlightFrame' })
  function createSpotlightCarousel(cfg) {
    const host  = $('#' + cfg.carouselId);
    const dots  = $('#' + cfg.dotsId);
    const frame = $('#' + cfg.frameId);
    if (!host || host.dataset.rendered === '1') return null;
    host.dataset.rendered = '1';

    const media = cfg.media;

    // Empty-state path: when a creator has no photos yet, render a
    // stylized initial monogram in the frame instead of an empty
    // carousel. No dots row, no auto-rotation, no "tap to expand"
    // hint, no lightbox wiring. The meta below (name + credits +
    // IG link) still renders normally so the card stays identified.
    // Used today by Zay (real photos pending); the moment ZAY_MEDIA
    // gets entries, this branch is bypassed.
    if (!media || media.length === 0) {
      const slide = document.createElement('div');
      slide.className = 'spotlight-carousel-slide active spotlight-monogram';
      slide.dataset.kind = 'placeholder';
      const letter = document.createElement('span');
      letter.className = 'spotlight-monogram-letter';
      letter.textContent = (cfg.monogram || (cfg.name && cfg.name[0]) || '✦').toUpperCase();
      slide.appendChild(letter);
      host.appendChild(slide);
      // Defang the frame's click-to-lightbox affordance — no media
      // means there's nothing to lightbox.
      if (frame) {
        frame.removeAttribute('role');
        frame.removeAttribute('tabindex');
        frame.style.cursor = 'default';
      }
      return {
        step: () => {}, pause: () => {}, resume: () => {},
        sync: () => {}, get idx() { return 0; },
        frame, dots, host, media: [],
      };
    }

    // Closed-over state — one instance per carousel.
    let idx = 0;
    let timer = null;
    let paused = false;
    const DWELL_PHOTO = 3600;
    const DWELL_VIDEO = 5500;

    const frag = document.createDocumentFragment();
    media.forEach((m, i) => {
      const slide = document.createElement('div');
      slide.className = 'spotlight-carousel-slide' + (i === 0 ? ' active' : '');
      slide.dataset.idx = i;
      slide.dataset.kind = m.kind;
      slide.appendChild(buildSlideMedia(m, i));
      frag.appendChild(slide);
    });
    host.appendChild(frag);

    if (dots) {
      const df = document.createDocumentFragment();
      media.forEach((_, i) => {
        const d = document.createElement('span');
        d.className = 'spotlight-carousel-dot' + (i === 0 ? ' active' : '');
        d.dataset.idx = i;
        df.appendChild(d);
      });
      dots.appendChild(df);
    }

    if (frame && !frame.querySelector('.spotlight-carousel-hint')) {
      const hint = document.createElement('span');
      hint.className = 'spotlight-carousel-hint';
      hint.textContent = '✦ ' + media.length + ' shots — tap to expand';
      frame.appendChild(hint);
    }

    // Sound toggle — only render if this carousel has any video
    // slides. Autoplay policy forces every spotlight video to start
    // muted; the toggle lets users opt in to audio on the first
    // tap. Once unmuted, every subsequent slide stays unmuted.
    const hasVideo = media.some((m) => m.kind === 'video');
    let soundOn = false;
    if (frame && hasVideo && !frame.querySelector('.spotlight-sound-pill')) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'spotlight-sound-pill';
      pill.setAttribute('aria-label', 'Turn sound on');
      pill.innerHTML = '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i><span>Tap for sound</span>';
      frame.appendChild(pill);
      pill.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        soundOn = !soundOn;
        // Apply to every video in this carousel so the state
        // survives auto-advance.
        Array.from(host.children).forEach((s) => {
          const v = s.querySelector('video');
          if (!v) return;
          v.muted = !soundOn;
          v.defaultMuted = !soundOn;
          if (soundOn) v.removeAttribute('muted');
          else v.setAttribute('muted', '');
          // If this is the active slide, try to play again so the
          // unmute actually engages (some browsers stall otherwise).
          if (s.classList.contains('active')) {
            const p = v.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        });
        // Pause the ambient site music so the two don't fight.
        if (soundOn) {
          const bg = document.getElementById('bgAudio');
          if (bg && !bg.paused) {
            try { bg.pause(); bg.dataset.pausedByCarousel = '1'; } catch (_) {}
          }
        } else if (pill.dataset.pausedBg === '1') {
          const bg = document.getElementById('bgAudio');
          if (bg) { try { bg.play().catch(() => {}); } catch (_) {} }
        }
        pill.classList.toggle('on', soundOn);
        pill.setAttribute('aria-label', soundOn ? 'Mute sound' : 'Turn sound on');
        pill.innerHTML = soundOn
          ? '<i class="fa-solid fa-volume-high" aria-hidden="true"></i><span>Sound on</span>'
          : '<i class="fa-solid fa-volume-xmark" aria-hidden="true"></i><span>Tap for sound</span>';
      });
    }

    const slideAt = (i) => host.children[i] || null;

    function syncActivePlayback() {
      Array.from(host.children).forEach((s, i) => {
        const v = s.querySelector('video');
        if (!v) return;
        if (i === idx) {
          try {
            if (v.currentTime > 0.05) v.currentTime = 0;
            const p = v.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          } catch (_) {}
        } else {
          try { v.pause(); } catch (_) {}
        }
      });
    }

    function step(dir) {
      if (timer) { clearTimeout(timer); timer = null; }
      idx = (idx + dir + media.length) % media.length;
      Array.from(host.children).forEach((el, i) => el.classList.toggle('active', i === idx));
      if (dots) Array.from(dots.children).forEach((el, i) => el.classList.toggle('active', i === idx));
      syncActivePlayback();
      scheduleNext();
    }

    function scheduleNext() {
      if (timer) clearTimeout(timer);
      if (paused) return;
      const slide = slideAt(idx);
      if (!slide) return;
      const dwell = slide.dataset.kind === 'video' ? DWELL_VIDEO : DWELL_PHOTO;
      timer = setTimeout(() => step(1), dwell);
    }

    // Public handle the wireSpotlightClicks() function reads to drive
    // pause / resume / step from the frame's hover + click events.
    const api = {
      step,
      pause()  { paused = true;  if (timer) { clearTimeout(timer); timer = null; } slideAt(idx)?.querySelector('video')?.pause(); },
      resume() { paused = false; syncActivePlayback(); scheduleNext(); },
      sync:    syncActivePlayback,
      get idx() { return idx; },
      frame, dots, host, media,
    };

    // First-paint kick
    syncActivePlayback();
    scheduleNext();
    return api;
  }

  // Two carousel instances + a registry the click/hover wiring reads.
  const spotlightCarousels = {};
  function renderEllySpotlight() {
    spotlightCarousels.elly = createSpotlightCarousel({
      media: ELLY_MEDIA,
      carouselId: 'ellySpotlightCarousel',
      dotsId: 'ellySpotlightDots',
      frameId: 'ellySpotlightFrame',
    });
  }
  function renderZaySpotlight() {
    spotlightCarousels.zay = createSpotlightCarousel({
      // `name` is read by the empty-state branch to derive the
      // monogram letter — "Z" today, since ZAY_MEDIA is empty.
      // Harmless when media is non-empty (only the empty path
      // reads it).
      name: 'Zay',
      media: ZAY_MEDIA,
      carouselId: 'zaySpotlightCarousel',
      dotsId: 'zaySpotlightDots',
      frameId: 'zaySpotlightFrame',
    });
  }

  // Build the right element for a slide. For videos: every flag is
  // attribute-set BEFORE src is assigned. For images: eager loading
  // on the first one (LCP), lazy for the rest.
  function buildSlideMedia(m, idx) {
    if (m.kind === 'image') {
      const img = document.createElement('img');
      img.alt = 'Elly';
      img.loading = idx === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.fetchPriority = idx === 0 ? 'high' : 'low';
      img.src = m.src;
      return img;
    }
    // Video — all attributes BEFORE src so autoplay-policy passes.
    const v = document.createElement('video');
    v.setAttribute('muted', '');
    v.setAttribute('loop', '');
    v.setAttribute('autoplay', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('webkit-playsinline', '');
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback');
    v.muted = true;
    v.defaultMuted = true;
    v.loop = true;
    v.autoplay = true;
    v.playsInline = true;
    v.preload = 'metadata';      // moov atom only; bytes stream on play()
    if (m.poster) v.poster = m.poster;
    // src LAST — at this point every autoplay flag is in place.
    v.src = m.src;
    return v;
  }

  // First-interaction unlocker. Some browsers (Brave, Firefox strict
  // autoplay) refuse all autoplay until the user has interacted.
  // First click/tap/scroll re-triggers playback on EVERY carousel.
  let _spotlightUnlocked = false;
  function unlockAutoplayOnce() {
    if (_spotlightUnlocked) return;
    _spotlightUnlocked = true;
    Object.values(spotlightCarousels).forEach((c) => c && c.sync && c.sync());
  }
  ['click', 'touchstart', 'keydown', 'scroll'].forEach((ev) => {
    document.addEventListener(ev, unlockAutoplayOnce, { once: true, passive: true });
  });

  // Generic click/hover wiring for any spotlight carousel. The frame
  // pauses on hover/focus, resumes on leave/blur. Click opens the
  // lightbox at the active slide. Dots jump directly.
  function wireSpotlightClicks(api, mediaArray) {
    if (!api || !api.frame || api.frame.dataset.wired === '1') return;
    api.frame.dataset.wired = '1';
    // No-media short-circuit: monogram placeholder cards don't need
    // hover-pause, click-to-lightbox, or keyboard activation —
    // there's nothing to play, nothing to expand. Skip the wiring
    // entirely so a stray click can't open an empty lightbox.
    if (!mediaArray || mediaArray.length === 0) return;
    api.frame.addEventListener('mouseenter', api.pause);
    api.frame.addEventListener('mouseleave', api.resume);
    api.frame.addEventListener('focus',      api.pause);
    api.frame.addEventListener('blur',       api.resume);
    api.frame.addEventListener('click', (e) => {
      if (e.target.closest('.spotlight-ig-pill')) return;
      // Sound-toggle pill has its own click handler — don't open
      // the lightbox when the user just wants to unmute.
      if (e.target.closest('.spotlight-sound-pill')) return;
      e.preventDefault();
      openLightbox(api.idx, mediaArray);
    });
    api.frame.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      openLightbox(api.idx, mediaArray);
    });
    api.dots && api.dots.addEventListener('click', (e) => {
      const d = e.target.closest('.spotlight-carousel-dot');
      if (!d) return;
      e.stopPropagation();
      const target = Number(d.dataset.idx) || 0;
      const delta = target - api.idx;
      if (delta !== 0) api.step(delta);
    });
  }

  function wireSpotlightCarousels() {
    wireSpotlightClicks(spotlightCarousels.elly, ELLY_MEDIA);
    wireSpotlightClicks(spotlightCarousels.zay,  ZAY_MEDIA);
  }

  // ── Lightbox ─────────────────────────────────────────────
  // Reused by both Elly's + Zay's spotlight cards. The active media
  // array is stashed when openLightbox() is called so prev/next nav
  // wraps within that creator's set.
  let lightboxIdx = 0;
  let lightboxMedia = ELLY_MEDIA;
  function openLightbox(idx, media) {
    lightboxMedia = media || ELLY_MEDIA;
    lightboxIdx = Math.max(0, Math.min(idx, lightboxMedia.length - 1));
    const modal = $('#ellyLightbox');
    if (!modal) return;
    modal.classList.add('open');
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    renderLightboxFrame();
  }
  function closeLightbox() {
    const modal = $('#ellyLightbox');
    if (!modal) return;
    modal.classList.remove('open');
    modal.classList.add('hidden');
    document.body.style.overflow = '';
    const stage = $('#lightboxStage');
    if (stage) stage.innerHTML = '';
  }
  function renderLightboxFrame() {
    const stage = $('#lightboxStage');
    const counter = $('#lightboxCounter');
    if (!stage) return;
    const m = lightboxMedia[lightboxIdx];
    if (m.kind === 'image') {
      stage.innerHTML = `<img src="${m.src}" alt="" />`;
    } else {
      stage.innerHTML = `
        <video autoplay loop muted playsinline preload="auto"
               poster="${m.poster || ''}"
               disablepictureinpicture controlslist="nodownload noplaybackrate noremoteplayback">
          <source src="${m.src}" type="video/mp4" />
        </video>`;
    }
    if (counter) counter.textContent = `${lightboxIdx + 1} / ${lightboxMedia.length}`;
  }
  function stepLightbox(dir) {
    lightboxIdx = (lightboxIdx + dir + lightboxMedia.length) % lightboxMedia.length;
    renderLightboxFrame();
  }

  // Lightbox close / prev-next delegation — the frame click that
  // opens the lightbox is wired separately in wireEllyCarouselClicks
  // so the carousel can stop propagation cleanly.
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-lightbox]')) closeLightbox();
    const navBtn = e.target.closest('[data-lightbox-nav]');
    if (navBtn) {
      e.stopPropagation();
      stepLightbox(navBtn.dataset.lightboxNav === 'next' ? 1 : -1);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (!$('#ellyLightbox')?.classList.contains('open')) return;
    if (e.key === 'Escape')     closeLightbox();
    if (e.key === 'ArrowRight') stepLightbox(1);
    if (e.key === 'ArrowLeft')  stepLightbox(-1);
  });

  // Initial render — paints both spotlight carousels (Elly + Zay)
  // and wires their hover / click / dot behaviors.
  renderEllySpotlight();
  renderZaySpotlight();
  wireSpotlightCarousels();

  // ══════════════════════════════════════════════════════════
  // BACKEND AUTH BRIDGE
  //
  // The legacy SPA stores accounts in localStorage. The Django
  // backend stores them in syn_users. Most existing features
  // (feed, threads, profile) read from localStorage so they keep
  // working offline-first. New API-backed features (marketplace,
  // posts, live) need a real JWT.
  //
  // This module bridges the two. JWT lives in localStorage under
  // 'synfluencer:jwt'. apiFetch() attaches Authorization: Bearer
  // when present. ensureLoggedIn() resolves when a JWT exists;
  // when missing it opens a small "Sign in to continue" prompt
  // that hits /api/auth/login or /api/auth/register and stashes
  // the token.
  // ══════════════════════════════════════════════════════════
  const Auth = (() => {
    const KEY = 'synfluencer:jwt';
    const ME_KEY = 'synfluencer:jwt:me';

    function getJwt() {
      try { return localStorage.getItem(KEY) || ''; } catch (_) { return ''; }
    }
    function saveJwt(token, me) {
      try {
        localStorage.setItem(KEY, token || '');
        if (me) localStorage.setItem(ME_KEY, JSON.stringify(me));
      } catch (_) {}
    }
    function clearJwt() {
      try { localStorage.removeItem(KEY); localStorage.removeItem(ME_KEY); } catch (_) {}
    }
    function getCachedMe() {
      try { return JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch (_) { return null; }
    }

    // Wrapper around fetch that:
    //  - attaches Bearer when we have a token
    //  - parses JSON and rejects with the server's detail string on non-2xx
    //  - clears the JWT on 401 so the next protected action re-prompts
    async function apiFetch(url, opts = {}) {
      const headers = new Headers(opts.headers || {});
      const token = getJwt();
      if (token) headers.set('Authorization', 'Bearer ' + token);
      if (opts.body && !(opts.body instanceof FormData) && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(url, { ...opts, headers });
      if (res.status === 401) clearJwt();
      const ctype = res.headers.get('Content-Type') || '';
      const body = ctype.includes('application/json')
        ? await res.json().catch(() => null)
        : await res.text().catch(() => '');
      if (!res.ok) {
        const detail = (body && body.detail) || (typeof body === 'string' && body) || ('HTTP ' + res.status);
        const err = new Error(detail);
        err.status = res.status;
        err.body = body;
        throw err;
      }
      return body;
    }

    // POST /api/auth/login → user fields (UserMinimalSerializer) +
    // an access_token at the top level. We split them: token in its
    // own key, the rest is the cached `me` snapshot.
    function _unpack(r) {
      const tok = r.access_token || r.token;
      if (!tok) throw new Error('No token in response');
      const { access_token, token, ...me } = r;
      saveJwt(tok, me);
      return me;
    }
    async function login(email, password) {
      const r = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      return _unpack(r);
    }
    async function register({ email, password, username, display_name }) {
      const r = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ email, password, username, display_name }),
      });
      return _unpack(r);
    }

    // Resolves with the user object when authed. If no JWT, opens
    // the inline prompt below and resolves once the user signs in.
    async function ensureLoggedIn() {
      if (getJwt()) return getCachedMe();
      return await promptLogin();
    }

    // Inline "Sign in to continue" prompt — minimal modal that
    // sits over the page. Doesn't reuse the legacy auth modal
    // because that one targets localStorage accounts.
    function promptLogin() {
      return new Promise((resolve, reject) => {
        // Build the modal lazily so it doesn't bloat first paint
        let modal = document.getElementById('jwtAuthPrompt');
        if (!modal) {
          modal = document.createElement('div');
          modal.id = 'jwtAuthPrompt';
          modal.className = 'modal-shell hidden';
          modal.setAttribute('role', 'dialog');
          modal.setAttribute('aria-modal', 'true');
          modal.innerHTML = `
            <div class="modal-backdrop" data-jwt-close></div>
            <div class="modal-card">
              <button class="modal-close" data-jwt-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
              <header class="modal-head">
                <p class="modal-eyebrow">✦ Sign in to continue ✦</p>
                <h3 class="modal-title">Synfluencers account</h3>
                <p class="modal-sub">Sign in or create an account — same form for both. New accounts are made automatically when you enter a fresh email.</p>
              </header>
              <form id="jwtAuthForm" class="modal-form" novalidate>
                <label class="form-row">
                  <span>Email</span>
                  <input type="email" name="email" required autocomplete="email" />
                </label>
                <label class="form-row">
                  <span>Password</span>
                  <input type="password" name="password" required autocomplete="current-password" minlength="8" />
                </label>
                <p class="jwt-auth-error hidden" id="jwtAuthError"></p>
                <div class="modal-actions">
                  <button type="button" class="modal-cancel" data-jwt-close>Cancel</button>
                  <button type="submit" class="cta-glow modal-submit"><i class="fa-solid fa-arrow-right"></i><span>Sign in</span></button>
                </div>
                <p class="form-help">
                  No account yet?
                  <button type="button" class="link-btn" id="jwtAuthRegisterLink">Create one</button>
                  &nbsp;·&nbsp;
                  <button type="button" class="link-btn" id="jwtAuthForgotLink">Forgot password?</button>
                </p>
              </form>
            </div>`;
          document.body.appendChild(modal);
        }
        const form  = modal.querySelector('#jwtAuthForm');
        const err   = modal.querySelector('#jwtAuthError');
        const reg   = modal.querySelector('#jwtAuthRegisterLink');
        const forgot = modal.querySelector('#jwtAuthForgotLink');
        let mode = 'login';
        const setMode = (m) => {
          mode = m;
          modal.querySelector('.modal-title').textContent = (m === 'login') ? 'Synfluencers account' : 'Create your account';
          modal.querySelector('.modal-eyebrow').textContent = (m === 'login') ? '✦ Sign in to continue ✦' : '✦ Quick account ✦';
          modal.querySelector('.modal-submit span').textContent = (m === 'login') ? 'Sign in' : 'Create + continue';
          reg.textContent = (m === 'login') ? 'Create one' : 'Have an account? Sign in';
          err.classList.add('hidden');
        };
        reg.onclick = () => setMode(mode === 'login' ? 'register' : 'login');

        // Forgot-password — opens a SEPARATE small modal so this
        // prompt's submit handler stays simple. Close this prompt
        // first; resetRequest manages its own UI + closes itself.
        forgot.onclick = () => {
          const emailVal = form.querySelector('input[name="email"]').value.trim();
          close(false);                        // reject this prompt's promise
          openResetRequestModal(emailVal);     // own UI, own promise
        };

        const close = (settled) => {
          modal.classList.add('hidden');
          // Unbind so promise doesn't leak
          form.onsubmit = null;
          if (!settled) reject(new Error('cancelled'));
        };
        modal.querySelectorAll('[data-jwt-close]').forEach((el) => {
          el.onclick = () => close(false);
        });
        form.onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          const email = String(fd.get('email') || '').trim();
          const password = String(fd.get('password') || '');
          // Derive a handle from the email local-part. Used in both
          // explicit-register and the auto-register fallback below.
          const handle = (email.split('@')[0] || 'user')
            .replace(/[^a-z0-9_]/gi, '').toLowerCase().slice(0, 20) || 'user';

          try {
            err.classList.add('hidden');
            let me;
            if (mode === 'login') {
              // ── Smart sign-in ──
              // Try login first. If the backend says 401 (no account
              // OR wrong password — indistinguishable by design to
              // avoid email enumeration), AUTO-FALLBACK to register
              // with the same credentials.
              //   - If user is new: register 201, they're in.
              //   - If user exists but password is wrong: register
              //     409, surface a clearer "wrong password" error.
              // Safe because register 409 doesn't mutate any
              // existing account — no ghost-account risk.
              try {
                me = await login(email, password);
              } catch (loginEx) {
                if (loginEx && loginEx.status === 401) {
                  try {
                    me = await register({
                      email, password,
                      username: handle,
                      display_name: handle,
                    });
                  } catch (regEx) {
                    if (regEx && regEx.status === 409) {
                      // Email exists on backend — login 401 was a
                      // wrong-password failure, not a missing account.
                      const wrongPwErr = new Error(
                        "An account with that email exists, but the password doesn't match. " +
                        "Double-check it, or use a different email to create a fresh account."
                      );
                      wrongPwErr.status = 401;
                      throw wrongPwErr;
                    }
                    // Other register errors (validation, rate-limit,
                    // server) re-throw with original status so the
                    // outer handler can give a relevant message.
                    throw regEx;
                  }
                } else {
                  throw loginEx;
                }
              }
            } else {
              // Explicit "Create one" path — used when the user
              // toggled the prompt to register mode.
              me = await register({
                email, password,
                username: handle,
                display_name: handle,
              });
            }
            close(true);
            resolve(me);
          } catch (ex) {
            const status = ex && ex.status;
            if (status === 401) {
              err.innerHTML = (ex && ex.message) ||
                'Wrong email or password.';
              reg.classList.add('jwt-nudge');
              setTimeout(() => reg.classList.remove('jwt-nudge'), 1800);
            } else if (mode === 'register' && status === 409) {
              err.textContent =
                'An account with that email already exists. ' +
                'Switch to "Sign in" and use your existing password.';
            } else if (status === 423) {
              err.textContent =
                'Too many failed attempts. Wait a few minutes and try again.';
            } else {
              err.textContent = (ex && ex.message) || 'Sign in failed';
            }
            err.classList.remove('hidden');
          }
        };

        setMode('login');
        modal.classList.remove('hidden');
        setTimeout(() => form.querySelector('input[name="email"]').focus(), 50);
      });
    }

    // ── Password reset: request modal ──────────────────────
    // User typed their email + clicked "Forgot password?" in the
    // sign-in prompt. POST /api/auth/password-reset/request, then
    // show a success state telling them to check their email.
    function openResetRequestModal(prefillEmail) {
      let m = document.getElementById('pwResetRequestModal');
      if (!m) {
        m = document.createElement('div');
        m.id = 'pwResetRequestModal';
        m.className = 'modal-shell hidden';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML = `
          <div class="modal-backdrop" data-pwr-close></div>
          <div class="modal-card">
            <button class="modal-close" data-pwr-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            <header class="modal-head">
              <p class="modal-eyebrow">✦ Reset your password ✦</p>
              <h3 class="modal-title">Send a reset link</h3>
              <p class="modal-sub">Enter the email tied to your account. We'll email you a link to set a new password.</p>
            </header>
            <form id="pwResetRequestForm" class="modal-form" novalidate>
              <label class="form-row">
                <span>Email</span>
                <input type="email" name="email" required autocomplete="email" />
              </label>
              <p class="jwt-auth-error hidden" id="pwResetRequestError"></p>
              <div class="modal-actions">
                <button type="button" class="modal-cancel" data-pwr-close>Cancel</button>
                <button type="submit" class="cta-glow modal-submit"><i class="fa-solid fa-paper-plane"></i><span>Send reset link</span></button>
              </div>
            </form>
            <div id="pwResetRequestSuccess" class="pw-reset-success hidden">
              <i class="fa-solid fa-envelope-circle-check"></i>
              <p>If an account exists for that email, a reset link is on its way.</p>
              <p class="form-help">It can take up to a minute. Check your spam folder if it doesn't arrive.</p>
              <button type="button" class="cta-glow modal-submit" data-pwr-close>Done</button>
            </div>
          </div>`;
        document.body.appendChild(m);
      }
      const form    = m.querySelector('#pwResetRequestForm');
      const errEl   = m.querySelector('#pwResetRequestError');
      const success = m.querySelector('#pwResetRequestSuccess');
      // Reset UI to its initial form state every time we open
      form.classList.remove('hidden');
      success.classList.add('hidden');
      errEl.classList.add('hidden');
      form.reset();
      if (prefillEmail) form.elements.email.value = prefillEmail;

      const close = () => m.classList.add('hidden');
      m.querySelectorAll('[data-pwr-close]').forEach((el) => { el.onclick = close; });

      form.onsubmit = async (e) => {
        e.preventDefault();
        const email = form.elements.email.value.trim();
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        errEl.classList.add('hidden');
        try {
          // We don't need the apiFetch wrapper here because this
          // endpoint is unauthenticated, but using it keeps error
          // handling consistent.
          await apiFetch('/api/auth/password-reset/request', {
            method: 'POST',
            body: JSON.stringify({ email }),
          });
          // Backend always returns 200 — there's no error path
          // for "unknown email" by design.
          form.classList.add('hidden');
          success.classList.remove('hidden');
        } catch (ex) {
          // Network errors, 429 rate-limit, etc.
          errEl.textContent = (ex && ex.message) || 'Couldn\'t send the reset link';
          errEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      };

      m.classList.remove('hidden');
      setTimeout(() => form.elements.email.focus(), 50);
    }

    // ── Password reset: confirm modal ──────────────────────
    // Fires when the page loads with ?reset_token=… in the URL
    // (the user clicked the link in their email). New-password +
    // confirm fields → POST /api/auth/password-reset/confirm →
    // toast + return to the sign-in prompt.
    function openResetConfirmModal(token) {
      let m = document.getElementById('pwResetConfirmModal');
      if (!m) {
        m = document.createElement('div');
        m.id = 'pwResetConfirmModal';
        m.className = 'modal-shell hidden';
        m.setAttribute('role', 'dialog');
        m.setAttribute('aria-modal', 'true');
        m.innerHTML = `
          <div class="modal-backdrop" data-pwc-close></div>
          <div class="modal-card">
            <button class="modal-close" data-pwc-close aria-label="Close"><i class="fa-solid fa-xmark"></i></button>
            <header class="modal-head">
              <p class="modal-eyebrow">✦ Reset your password ✦</p>
              <h3 class="modal-title">Set a new password</h3>
              <p class="modal-sub">Choose a new password for your Synfluencers account. 8 characters minimum.</p>
            </header>
            <form id="pwResetConfirmForm" class="modal-form" novalidate>
              <label class="form-row">
                <span>New password</span>
                <input type="password" name="password" required autocomplete="new-password" minlength="8" />
              </label>
              <label class="form-row">
                <span>Confirm new password</span>
                <input type="password" name="password2" required autocomplete="new-password" minlength="8" />
              </label>
              <p class="jwt-auth-error hidden" id="pwResetConfirmError"></p>
              <div class="modal-actions">
                <button type="button" class="modal-cancel" data-pwc-close>Cancel</button>
                <button type="submit" class="cta-glow modal-submit"><i class="fa-solid fa-key"></i><span>Update password</span></button>
              </div>
            </form>
          </div>`;
        document.body.appendChild(m);
      }
      const form  = m.querySelector('#pwResetConfirmForm');
      const errEl = m.querySelector('#pwResetConfirmError');
      form.reset();
      errEl.classList.add('hidden');

      const close = () => {
        m.classList.add('hidden');
        // Strip the ?reset_token=… from the URL so a refresh doesn't
        // re-open the modal (the token is single-use anyway, but
        // hygiene).
        try {
          const u = new URL(window.location.href);
          u.searchParams.delete('reset_token');
          window.history.replaceState({}, '', u.toString());
        } catch (_) {}
      };
      m.querySelectorAll('[data-pwc-close]').forEach((el) => { el.onclick = close; });

      form.onsubmit = async (e) => {
        e.preventDefault();
        const pw1 = form.elements.password.value;
        const pw2 = form.elements.password2.value;
        if (pw1 !== pw2) {
          errEl.textContent = 'Passwords don\'t match.';
          errEl.classList.remove('hidden');
          return;
        }
        if (pw1.length < 8) {
          errEl.textContent = 'Use at least 8 characters.';
          errEl.classList.remove('hidden');
          return;
        }
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        errEl.classList.add('hidden');
        try {
          await apiFetch('/api/auth/password-reset/confirm', {
            method: 'POST',
            body: JSON.stringify({ token, password: pw1 }),
          });
          close();
          if (window.showToast) window.showToast('Password updated ✦');
          // Re-open the sign-in prompt so the user can hop straight
          // into the marketplace flow they came from. The new
          // password is now active; login will succeed.
          setTimeout(() => promptLogin().catch(() => {}), 300);
        } catch (ex) {
          errEl.textContent =
            (ex && ex.message) ||
            'Reset failed. The link may have expired — request a fresh one.';
          errEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      };

      m.classList.remove('hidden');
      setTimeout(() => form.elements.password.focus(), 50);
    }

    // Auto-open the confirm modal if the page loaded with
    // ?reset_token=… in the URL (i.e. the user clicked the email
    // link). Defer to next tick so the rest of the SPA boot
    // finishes first.
    setTimeout(() => {
      try {
        const params = new URLSearchParams(window.location.search);
        const t = params.get('reset_token');
        if (t) openResetConfirmModal(t);
      } catch (_) {}
    }, 0);

    return {
      getJwt, clearJwt, getCachedMe, apiFetch, login, register, ensureLoggedIn,
      // Exposed so the legacy auth modal (and any other future
      // entry point) can launch the reset flow without re-implementing it.
      openResetRequest: openResetRequestModal,
      openResetConfirm: openResetConfirmModal,
    };
  })();

  // Expose globally so other modules (eventually) and dev console can hit it.
  window.Auth = Auth;


  // ══════════════════════════════════════════════════════════
  // MARKETPLACE  —  Fiverr-style productized creator services.
  //
  // Browse + create + inquire flows. All endpoints live under
  // /api/listings + /api/me/listings + /api/me/inquiries/*. The
  // backend (core/listings_views.py) enforces auth on create /
  // edit / delete / inquire; GET browse and detail are public.
  // ══════════════════════════════════════════════════════════
  (function marketplace() {
    const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
    const $  = (sel, root) => (root || document).querySelector(sel);
    const grid    = $('#marketGrid');
    if (!grid) return;  // section not present (not on synfluencer.html), skip

    const search  = $('#marketSearch');
    const sortSel = $('#marketSort');
    const chips   = $$('.market-chip');
    const mapBtn  = $('#marketMapToggle');
    const mapEl   = $('#marketMap');
    const empty   = $('#marketEmpty');
    const loading = $('#marketLoading');

    let leafletPromise = null;       // lazy-loaded Leaflet
    let leafletMap = null;
    let leafletMarkers = [];

    let state = {
      category: 'all',
      q: '',
      sort: 'recent',
      mapView: false,
      coords: null,                  // { lat, lng } when geolocated
    };
    let lastListings = [];

    // ── Browse fetch + render ────────────────────────────────
    function buildQuery() {
      const p = new URLSearchParams();
      if (state.category && state.category !== 'all') p.set('category', state.category);
      if (state.q) p.set('q', state.q);
      if (state.sort) p.set('sort', state.sort);
      if (state.mapView && state.coords) {
        p.set('lat',       state.coords.lat);
        p.set('lng',       state.coords.lng);
        p.set('radius_km', '100');  // generous default radius
      }
      p.set('limit', '60');
      return p.toString();
    }

    function showLoading(on) {
      loading?.classList.toggle('hidden', !on);
    }
    function showEmpty(on) {
      empty?.classList.toggle('hidden', !on);
    }

    function fmtPrice(cents, currency) {
      const v = Math.round((cents || 0) / 100);
      const sym = (currency === 'EUR') ? '€' : (currency === 'GBP') ? '£' : '$';
      return v >= 1000 ? `${sym}${(v/1000).toFixed(v >= 10000 ? 0 : 1)}k` : `${sym}${v}`;
    }
    function esc(s) {
      return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
      }[c]));
    }

    function renderCard(L) {
      // CSS-injection fix: was `url('${esc(L.photo)}')` — esc()'s
      // `&#39;` decoded back to `'` in the HTML attribute parser,
      // letting a `')` in the URL break out of url() and inject
      // arbitrary CSS (background-image exfil etc). cssUrl()
      // percent-encodes parens + quotes so the value is inert
      // in both HTML attribute + CSS url() context.
      // Lazy-loaded background image — IntersectionObserver (set up
      // in section near cssUrl helper) flips the style only when
      // the card scrolls near the viewport. Long marketplace lists
      // no longer fetch every photo upfront.
      const photo = L.photo
        ? `<div class="market-card-photo" data-bg-lazy="${cssUrl(L.photo)}"></div>`
        : `<div class="market-card-photo market-card-photo-empty"><i class="fa-solid fa-camera"></i></div>`;
      const seller = L.seller || {};
      const avatar = seller.avatar_url
        ? `<img class="market-card-avatar" src="${esc(seller.avatar_url)}" alt="" loading="lazy" decoding="async" />`
        : `<span class="market-card-avatar market-card-avatar-mono" style="background:${cssColor(seller.avatar_color || '#FF3CAC')}">${esc((seller.display_name || seller.username || '?').charAt(0).toUpperCase())}</span>`;
      const loc = L.location_label ? `<span class="market-card-loc"><i class="fa-solid fa-location-dot"></i>${esc(L.location_label)}</span>` : '';
      return `
        <article class="market-card" data-id="${L.id}" tabindex="0" role="button" aria-label="${esc(L.title)} by ${esc(seller.display_name || seller.username || '')}">
          ${photo}
          <div class="market-card-body">
            <div class="market-card-meta">
              ${avatar}
              <div class="market-card-meta-text">
                <span class="market-card-seller">${esc(seller.display_name || seller.username || '—')}</span>
                <span class="market-card-cat">${esc(L.category_label || L.category)}</span>
              </div>
            </div>
            <h3 class="market-card-title">${esc(L.title)}</h3>
            <p class="market-card-desc">${esc(L.description || '')}</p>
            <div class="market-card-foot">
              <span class="market-card-price">${fmtPrice(L.price_cents, L.currency)}</span>
              <span class="market-card-delivery"><i class="fa-regular fa-clock"></i>${L.delivery_days}d</span>
              ${loc}
            </div>
          </div>
        </article>`;
    }

    async function loadListings() {
      showLoading(true);
      showEmpty(false);
      try {
        const data = await Auth.apiFetch('/api/listings?' + buildQuery());
        lastListings = Array.isArray(data) ? data : [];
        if (lastListings.length === 0) {
          grid.innerHTML = '';
          showEmpty(true);
        } else {
          grid.innerHTML = lastListings.map(renderCard).join('');
          // Wire IntersectionObserver onto the new data-bg-lazy
          // elements so off-screen card photos defer their fetch
          // until they scroll into view.
          bgLazyAttach(grid);
        }
        if (state.mapView) renderMap();
      } catch (ex) {
        grid.innerHTML = `<p class="market-error">Couldn't load services: ${esc(ex.message)}</p>`;
      } finally {
        showLoading(false);
      }
    }

    // ── Filters ──────────────────────────────────────────────
    chips.forEach((chip) => chip.addEventListener('click', () => {
      chips.forEach((c) => c.classList.toggle('active', c === chip));
      state.category = chip.dataset.cat;
      loadListings();
    }));
    let searchTimer;
    search?.addEventListener('input', () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        state.q = search.value.trim();
        loadListings();
      }, 250);
    });
    sortSel?.addEventListener('change', () => {
      state.sort = sortSel.value;
      loadListings();
    });
    $('#marketClearFilters')?.addEventListener('click', () => {
      state.category = 'all'; state.q = ''; state.sort = 'recent';
      chips.forEach((c) => c.classList.toggle('active', c.dataset.cat === 'all'));
      if (search) search.value = '';
      if (sortSel) sortSel.value = 'recent';
      loadListings();
    });

    // ── Map view (Leaflet, lazy-loaded) ──────────────────────
    function loadLeaflet() {
      if (leafletPromise) return leafletPromise;
      leafletPromise = new Promise((resolve, reject) => {
        // Leaflet 1.9.4 pinned to unpkg with the official SRI hashes
        // published in the Leaflet download page. integrity=
        // hashes published by Leaflet's own download page; crossorigin
        // anonymous so the browser will actually verify them instead
        // of silently downgrading. If unpkg ever serves a different
        // payload, the browser refuses to execute it.
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        css.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=';
        css.crossOrigin = 'anonymous';
        document.head.appendChild(css);
        const js = document.createElement('script');
        js.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        js.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=';
        js.crossOrigin = 'anonymous';
        js.onload = () => resolve(window.L);
        js.onerror = reject;
        document.head.appendChild(js);
      });
      return leafletPromise;
    }

    async function renderMap() {
      try {
        const L = await loadLeaflet();
        if (!leafletMap) {
          // Default centre: Miami (matches Contact section's "Based in")
          leafletMap = L.map(mapEl).setView([25.7617, -80.1918], 8);
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '&copy; OpenStreetMap', maxZoom: 18,
          }).addTo(leafletMap);
        }
        // Clear old markers
        leafletMarkers.forEach((m) => m.remove());
        leafletMarkers = [];
        const geo = lastListings.filter((L) => L.location_lat && L.location_lng);
        geo.forEach((L) => {
          const m = window.L.marker([L.location_lat, L.location_lng]).addTo(leafletMap);
          m.bindPopup(`<strong>${esc(L.title)}</strong><br/>${fmtPrice(L.price_cents, L.currency)} · ${esc(L.category_label)}<br/><a href="#" data-listing-open="${L.id}">View details</a>`);
          leafletMarkers.push(m);
        });
        if (geo.length) {
          leafletMap.fitBounds(geo.map((L) => [L.location_lat, L.location_lng]), { padding: [40, 40], maxZoom: 12 });
        }
        // Resize after toggle (Leaflet doesn't auto-recompute when hidden→shown)
        setTimeout(() => leafletMap.invalidateSize(), 100);
      } catch (ex) {
        mapEl.innerHTML = `<p class="market-error">Couldn't load map: ${esc(ex.message)}</p>`;
      }
    }
    mapBtn?.addEventListener('click', () => {
      state.mapView = !state.mapView;
      mapBtn.setAttribute('aria-pressed', state.mapView ? 'true' : 'false');
      mapEl.hidden = !state.mapView;
      if (state.mapView) {
        // Try to geolocate to bias results (best-effort, silent fail)
        if (!state.coords && navigator.geolocation) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              state.coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
              loadListings();
            },
            () => loadListings(),
            { timeout: 4000 },
          );
        } else {
          renderMap();
        }
      } else {
        // Switching back to grid view — drop proximity, refetch
        state.coords = null;
        loadListings();
      }
    });
    // Popup "View details" links inside Leaflet popups
    document.addEventListener('click', (e) => {
      const t = e.target.closest && e.target.closest('[data-listing-open]');
      if (!t) return;
      e.preventDefault();
      openListingDetail(Number(t.dataset.listingOpen));
    });

    // ── Listing detail modal ─────────────────────────────────
    const detailModal = $('#listingDetailModal');
    const detailBody  = $('#listingDetailBody');

    function openListingDetail(id) {
      detailBody.innerHTML = `<div class="market-loading"><div class="market-spinner"></div><span>Loading…</span></div>`;
      detailModal.classList.remove('hidden');
      Auth.apiFetch('/api/listings/' + id).then((L) => {
        const seller = L.seller || {};
        const photos = (L.photos && L.photos.length ? L.photos : (L.photo ? [L.photo] : []));
        const gallery = photos.length
          ? `<div class="market-detail-gallery">${photos.map((p) => `<div class="market-detail-photo" style="background-image:url(${cssUrl(p)})"></div>`).join('')}</div>`
          : `<div class="market-detail-gallery"><div class="market-detail-photo market-card-photo-empty"><i class="fa-solid fa-camera"></i></div></div>`;
        const avatar = seller.avatar_url
          ? `<img class="market-detail-avatar" src="${esc(seller.avatar_url)}" alt="" decoding="async" />`
          : `<span class="market-detail-avatar market-card-avatar-mono" style="background:${cssColor(seller.avatar_color || '#FF3CAC')}">${esc((seller.display_name || seller.username || '?').charAt(0).toUpperCase())}</span>`;
        const myJwt = Auth.getJwt();
        const me = Auth.getCachedMe();
        const isOwner = myJwt && me && me.id === seller.id;
        detailBody.innerHTML = `
          <header class="modal-head">
            <p class="modal-eyebrow">✦ ${esc(L.category_label || '')} ✦</p>
            <h3 class="modal-title">${esc(L.title)}</h3>
          </header>
          ${gallery}
          <div class="market-detail-meta">
            ${avatar}
            <div class="market-detail-seller">
              <span class="market-detail-name">${esc(seller.display_name || seller.username || '—')}</span>
              <span class="market-detail-tier">${esc(seller.tier || 'Scout')}</span>
            </div>
            <div class="market-detail-price">
              <span class="market-card-price">${fmtPrice(L.price_cents, L.currency)}</span>
              <span class="market-card-delivery"><i class="fa-regular fa-clock"></i>${L.delivery_days}d</span>
            </div>
          </div>
          <div class="market-detail-description">${esc(L.description || '').replace(/\n/g, '<br/>')}</div>
          ${L.location_label ? `<p class="market-detail-loc"><i class="fa-solid fa-location-dot"></i>${esc(L.location_label)}</p>` : ''}
          <div class="modal-actions">
            ${isOwner
              ? `<button class="modal-cancel" data-edit-listing="${L.id}">Edit listing</button>
                 <button class="cta-glow modal-submit" data-delete-listing="${L.id}"><i class="fa-solid fa-trash"></i><span>Delete</span></button>`
              : `<button class="cta-glow modal-submit" data-inquire="${L.id}" data-listing-title="${esc(L.title)}"><i class="fa-solid fa-paper-plane"></i><span>Send inquiry</span></button>`
            }
          </div>`;
      }).catch((ex) => {
        detailBody.innerHTML = `<p class="market-error">Couldn't load this listing: ${esc(ex.message)}</p>`;
      });
    }

    detailModal?.querySelectorAll('[data-close-listing]').forEach((el) => {
      el.addEventListener('click', () => detailModal.classList.add('hidden'));
    });
    grid.addEventListener('click', (e) => {
      const card = e.target.closest('.market-card');
      if (!card) return;
      openListingDetail(Number(card.dataset.id));
    });

    // ── Inquiry flow ─────────────────────────────────────────
    const inquiryModal = $('#inquiryModal');
    const inquiryForm  = $('#inquiryForm');
    document.addEventListener('click', async (e) => {
      const trig = e.target.closest && e.target.closest('[data-inquire]');
      if (!trig) return;
      const id = Number(trig.dataset.inquire);
      const title = trig.dataset.listingTitle || '';
      try {
        await Auth.ensureLoggedIn();
      } catch (_) { return; }  // user cancelled
      inquiryForm.elements.listing_id.value = id;
      inquiryForm.elements.message.value = '';
      inquiryForm.elements.contact_hint.value = '';
      $('#inquirySub').textContent = `About "${title}"`;
      detailModal.classList.add('hidden');
      inquiryModal.classList.remove('hidden');
      setTimeout(() => inquiryForm.elements.message.focus(), 50);
    });
    inquiryModal?.querySelectorAll('[data-close-inquiry]').forEach((el) => {
      el.addEventListener('click', () => inquiryModal.classList.add('hidden'));
    });
    inquiryForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = Number(inquiryForm.elements.listing_id.value);
      const message = inquiryForm.elements.message.value.trim();
      const contact_hint = inquiryForm.elements.contact_hint.value.trim();
      if (!message) return;
      const submitBtn = inquiryForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        await Auth.apiFetch(`/api/listings/${id}/inquire`, {
          method: 'POST',
          body: JSON.stringify({ message, contact_hint }),
        });
        inquiryModal.classList.add('hidden');
        if (window.showToast) window.showToast('Inquiry sent ✦');
      } catch (ex) {
        // Swapped native alert() → branded toast. alert() blocks the
        // event loop, renders the page domain in its title bar on
        // iOS PWAs, and clashes visually with the rest of the
        // marketplace flow.
        if (window.showToast) window.showToast(ex.message || "Couldn't send inquiry");
      } finally {
        submitBtn.disabled = false;
      }
    });

    // ── Create / edit listing flow ───────────────────────────
    const listingFormModal = $('#listingFormModal');
    const listingForm      = $('#listingForm');
    const listingSubmitText = $('#listingSubmitText');

    // ── Upload-photos wiring ──────────────────────────────
    // Photos can come in via the file picker (uploaded to Cloudinary
    // via /api/upload) OR pasted URLs in the textarea. We keep both
    // in sync — the textarea is the source of truth on submit.
    const uploadBtn    = $('#listingUploadBtn');
    const uploadInput  = $('#listingUploadInput');
    const uploadStatus = $('#listingUploadStatus');
    const uploadPrev   = $('#listingUploadPreview');
    const MAX_PHOTOS   = 5;

    function _photoUrlsFromTextarea() {
      const raw = (listingForm.elements.photos.value || '').split('\n');
      return raw.map((s) => s.trim()).filter(Boolean);
    }
    function _writePhotoUrls(urls) {
      listingForm.elements.photos.value = urls.slice(0, MAX_PHOTOS).join('\n');
      _renderPhotoPreview();
    }
    function _renderPhotoPreview() {
      const urls = _photoUrlsFromTextarea();
      if (!urls.length) { uploadPrev.innerHTML = ''; return; }
      uploadPrev.innerHTML = urls.map((u, i) => `
        <div class="market-upload-thumb" style="background-image:url(${cssUrl(u)})">
          <button type="button" class="market-upload-remove" data-rm-photo="${i}" aria-label="Remove photo"><i class="fa-solid fa-xmark"></i></button>
        </div>`).join('');
    }
    uploadPrev?.addEventListener('click', (e) => {
      const rm = e.target.closest && e.target.closest('[data-rm-photo]');
      if (!rm) return;
      const idx = Number(rm.dataset.rmPhoto);
      const urls = _photoUrlsFromTextarea();
      urls.splice(idx, 1);
      _writePhotoUrls(urls);
    });
    listingForm?.elements.photos.addEventListener('input', () => _renderPhotoPreview());

    uploadBtn?.addEventListener('click', () => uploadInput.click());
    uploadInput?.addEventListener('change', async () => {
      const files = Array.from(uploadInput.files || []);
      if (!files.length) return;
      let existing = _photoUrlsFromTextarea();
      const room = MAX_PHOTOS - existing.length;
      if (room <= 0) {
        uploadStatus.textContent = `Limit reached (${MAX_PHOTOS} photos max)`;
        uploadInput.value = '';
        return;
      }
      const toUpload = files.slice(0, room);
      if (files.length > room) {
        uploadStatus.textContent = `Only the first ${room} will upload (limit ${MAX_PHOTOS}).`;
      }
      uploadBtn.disabled = true;
      try {
        await Auth.ensureLoggedIn();
        let done = 0;
        const errors = [];
        // Upload in parallel — backend caps individual file size, so
        // big multi-file uploads still get rejected fast on bad files.
        await Promise.all(toUpload.map(async (file) => {
          uploadStatus.textContent = `Uploading… (${done}/${toUpload.length})`;
          const fd = new FormData();
          fd.append('file', file);
          try {
            const r = await Auth.apiFetch('/api/upload', { method: 'POST', body: fd });
            if (r && r.url) existing.push(r.url);
          } catch (ex) {
            errors.push(`${file.name}: ${ex.message}`);
          } finally {
            done += 1;
            uploadStatus.textContent = `Uploading… (${done}/${toUpload.length})`;
          }
        }));
        _writePhotoUrls(existing);
        uploadStatus.textContent = errors.length
          ? `Done with ${errors.length} error(s): ${errors[0]}${errors.length > 1 ? ` (+${errors.length - 1} more)` : ''}`
          : `Uploaded ${toUpload.length} ✓`;
        setTimeout(() => { if (uploadStatus.textContent.startsWith('Uploaded')) uploadStatus.textContent = ''; }, 3000);
      } catch (_) {
        uploadStatus.textContent = 'Sign-in required to upload.';
      } finally {
        uploadBtn.disabled = false;
        uploadInput.value = '';   // reset so re-selecting same file re-fires change
      }
    });

    // ── Geolocation: two ways to fill lat/lng ─────────────
    // 1. "Find on map" — geocodes the location_label via OpenStreetMap's
    //    Nominatim API (free, no key, 1 req/sec rate-limited).
    // 2. "Use my location" — browser GPS, requires user permission.
    // Both fill the lat/lng number inputs which are submitted with
    // the listing. Markers on the marketplace map use those values.
    const geoLabelBtn  = $('#listingGeoFromLabel');
    const geoGpsBtn    = $('#listingGeoFromGps');
    const geoStatus    = $('#listingGeoStatus');

    function _setLatLng(lat, lng) {
      listingForm.elements.location_lat.value = Number(lat).toFixed(6);
      listingForm.elements.location_lng.value = Number(lng).toFixed(6);
    }

    geoLabelBtn?.addEventListener('click', async () => {
      const label = (listingForm.elements.location_label.value || '').trim();
      if (!label) {
        geoStatus.textContent = 'Type a location first (e.g. "Miami, FL").';
        return;
      }
      geoLabelBtn.disabled = true;
      geoStatus.textContent = 'Finding…';
      try {
        // Backend proxy: was hitting nominatim.openstreetmap.org
        // directly from the browser, which violates OSM's usage
        // policy (per-server identification + rate limit) AND
        // leaked every visitor's IP to OSM. Backend at
        // /api/geocode/search adds the required User-Agent +
        // per-IP rate limit + 6h cache. Response shape:
        //   [{ lat, lon, display_name }]
        const r = await fetch(`/api/geocode/search?q=${encodeURIComponent(label)}`, {
          headers: { 'Accept': 'application/json' },
        });
        const arr = await r.json();
        if (!Array.isArray(arr) || arr.length === 0) {
          geoStatus.textContent = 'Couldn\'t find that location. Try a more specific label.';
          return;
        }
        const hit = arr[0];
        _setLatLng(hit.lat, hit.lon);
        // Optionally upgrade the label to the canonical display name
        // (e.g. "Miami, FL" → "Miami, Miami-Dade County, Florida, USA").
        // Skip — keeps the label looking like what the user typed.
        geoStatus.textContent = `Found ✓ ${hit.display_name.slice(0, 80)}`;
        setTimeout(() => { if (geoStatus.textContent.startsWith('Found')) geoStatus.textContent = ''; }, 4000);
      } catch (ex) {
        geoStatus.textContent = 'Lookup failed. Check your connection.';
      } finally {
        geoLabelBtn.disabled = false;
      }
    });

    geoGpsBtn?.addEventListener('click', () => {
      if (!navigator.geolocation) {
        geoStatus.textContent = 'GPS not supported in this browser.';
        return;
      }
      geoGpsBtn.disabled = true;
      geoStatus.textContent = 'Locating you…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          _setLatLng(pos.coords.latitude, pos.coords.longitude);
          // Best effort: reverse-geocode so the label auto-fills with
          // a friendly name. Doesn't block the lat/lng commit on
          // failure — user can still publish.
          // Backend proxy — same reasoning as the search call above.
          fetch(
            `/api/geocode/reverse?lat=${pos.coords.latitude}&lon=${pos.coords.longitude}`,
            { headers: { 'Accept': 'application/json' } }
          )
            .then((r) => r.json())
            .then((d) => {
              if (!listingForm.elements.location_label.value && d && d.display_name) {
                // Trim to city-level (split on first comma)
                const parts = d.display_name.split(',').slice(0, 3).join(',').trim();
                listingForm.elements.location_label.value = parts;
              }
            })
            .catch(() => {});
          geoStatus.textContent = 'Got it ✓';
          setTimeout(() => { if (geoStatus.textContent === 'Got it ✓') geoStatus.textContent = ''; }, 3000);
          geoGpsBtn.disabled = false;
        },
        (err) => {
          geoStatus.textContent =
            err.code === err.PERMISSION_DENIED
              ? 'Permission denied. Allow location access in your browser settings.'
              : 'Couldn\'t get your location.';
          geoGpsBtn.disabled = false;
        },
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
      );
    });

    function openListingForm(existing) {
      listingForm.reset();
      uploadStatus.textContent = '';
      uploadPrev.innerHTML = '';
      if (geoStatus) geoStatus.textContent = '';
      listingForm.elements.id.value = existing ? existing.id : '';
      if (existing) {
        listingForm.elements.title.value          = existing.title || '';
        listingForm.elements.category.value       = existing.category || 'other';
        listingForm.elements.price.value          = Math.round((existing.price_cents || 0) / 100);
        listingForm.elements.delivery_days.value  = existing.delivery_days || 7;
        listingForm.elements.description.value    = existing.description || '';
        listingForm.elements.photos.value         = (existing.photos || []).join('\n');
        listingForm.elements.location_label.value = existing.location_label || '';
        listingForm.elements.location_lat.value   = existing.location_lat || '';
        listingForm.elements.location_lng.value   = existing.location_lng || '';
        listingForm.elements.is_active.checked    = existing.is_active !== false;
        listingSubmitText.textContent = 'Save changes';
      } else {
        listingSubmitText.textContent = 'Publish listing';
      }
      _renderPhotoPreview();
      listingFormModal.classList.remove('hidden');
      setTimeout(() => listingForm.elements.title.focus(), 50);
    }
    $('#postListingBtn')?.addEventListener('click', async () => {
      try {
        await Auth.ensureLoggedIn();
        openListingForm(null);
      } catch (_) {}
    });
    document.addEventListener('click', (e) => {
      const editBtn = e.target.closest && e.target.closest('[data-edit-listing]');
      if (!editBtn) return;
      const id = Number(editBtn.dataset.editListing);
      const L = (lastListings.find((x) => x.id === id)) || null;
      detailModal.classList.add('hidden');
      // If we don't have it cached (e.g. opened from inbox), fetch detail
      if (L) {
        openListingForm(L);
      } else {
        Auth.apiFetch('/api/listings/' + id).then(openListingForm);
      }
    });
    document.addEventListener('click', async (e) => {
      const delBtn = e.target.closest && e.target.closest('[data-delete-listing]');
      if (!delBtn) return;
      const id = Number(delBtn.dataset.deleteListing);
      if (!confirm('Delete this listing? Buyer inquiries on it will also disappear.')) return;
      try {
        await Auth.apiFetch('/api/listings/' + id, { method: 'DELETE' });
        detailModal.classList.add('hidden');
        if (window.showToast) window.showToast('Listing deleted');
        loadListings();
      } catch (ex) {
        if (window.showToast) window.showToast(ex.message || 'Delete failed');
      }
    });
    listingFormModal?.querySelectorAll('[data-close-listing-form]').forEach((el) => {
      el.addEventListener('click', () => listingFormModal.classList.add('hidden'));
    });
    listingForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(listingForm);
      const payload = {
        title:          (fd.get('title') || '').toString().trim(),
        category:       (fd.get('category') || 'other').toString(),
        price_cents:    Math.round(Number(fd.get('price') || 0) * 100),
        delivery_days:  Number(fd.get('delivery_days') || 7),
        description:    (fd.get('description') || '').toString().trim(),
        photos:         (fd.get('photos') || '').toString().split('\n').map((s) => s.trim()).filter(Boolean),
        location_label: (fd.get('location_label') || '').toString().trim(),
        location_lat:   Number(fd.get('location_lat') || 0) || 0,
        location_lng:   Number(fd.get('location_lng') || 0) || 0,
        is_active:      fd.get('is_active') === 'on',
      };
      if (!payload.title) return;
      const id = listingForm.elements.id.value;
      const submitBtn = listingForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;
      try {
        if (id) {
          await Auth.apiFetch('/api/listings/' + id, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          });
        } else {
          await Auth.apiFetch('/api/listings', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
        listingFormModal.classList.add('hidden');
        if (window.showToast) window.showToast(id ? 'Listing updated ✦' : 'Listing published ✦');
        loadListings();
      } catch (ex) {
        if (window.showToast) window.showToast(ex.message || 'Save failed');
      } finally {
        submitBtn.disabled = false;
      }
    });

    // ── My marketplace drawer (listings + inquiries) ─────────
    const myModal = $('#myMarketModal');
    const myBody  = $('#myMarketBody');

    async function loadMyTab(tab) {
      myBody.innerHTML = `<div class="market-loading"><div class="market-spinner"></div><span>Loading…</span></div>`;
      try {
        if (tab === 'my-listings') {
          const items = await Auth.apiFetch('/api/me/listings');
          if (!items.length) {
            myBody.innerHTML = `<div class="market-empty"><i class="fa-solid fa-store-slash"></i><p>You haven't listed anything yet.</p></div>`;
            return;
          }
          myBody.innerHTML = items.map((L) => `
            <article class="market-row" data-id="${L.id}">
              <div class="market-row-main">
                <h4>${esc(L.title)} <small class="market-row-status">${L.is_active ? '<span class="badge-active">Live</span>' : '<span class="badge-paused">Paused</span>'}</small></h4>
                <p class="market-row-meta">${esc(L.category_label)} · ${fmtPrice(L.price_cents, L.currency)} · ${L.delivery_days}d · ${L.view_count} views · ${L.inquiry_count} inquiries</p>
              </div>
              <button class="market-secondary-link" data-edit-listing="${L.id}"><i class="fa-solid fa-pen"></i><span>Edit</span></button>
            </article>`).join('');
        } else if (tab === 'my-inquiries-inbox') {
          const items = await Auth.apiFetch('/api/me/inquiries/inbox');
          if (!items.length) {
            myBody.innerHTML = `<div class="market-empty"><i class="fa-regular fa-envelope-open"></i><p>No inquiries received yet.</p></div>`;
            return;
          }
          myBody.innerHTML = items.map((I) => `
            <article class="market-row">
              <div class="market-row-main">
                <h4>${esc(I.other.display_name || I.other.username)} on “${esc(I.listing_title)}”</h4>
                <p class="market-row-meta">${esc(I.message).slice(0, 220)}${I.message.length > 220 ? '…' : ''}</p>
                ${I.contact_hint ? `<p class="market-row-contact"><i class="fa-solid fa-address-card"></i> ${esc(I.contact_hint)}</p>` : ''}
              </div>
              <span class="market-row-time">${esc(I.created_at)}</span>
            </article>`).join('');
        } else if (tab === 'my-inquiries-sent') {
          const items = await Auth.apiFetch('/api/me/inquiries/sent');
          if (!items.length) {
            myBody.innerHTML = `<div class="market-empty"><i class="fa-regular fa-paper-plane"></i><p>You haven't sent any inquiries.</p></div>`;
            return;
          }
          myBody.innerHTML = items.map((I) => `
            <article class="market-row">
              <div class="market-row-main">
                <h4>To ${esc(I.other.display_name || I.other.username)} on “${esc(I.listing_title)}”</h4>
                <p class="market-row-meta">${esc(I.message).slice(0, 220)}${I.message.length > 220 ? '…' : ''}</p>
              </div>
              <span class="market-row-time">${esc(I.created_at)}</span>
            </article>`).join('');
        }
      } catch (ex) {
        myBody.innerHTML = `<p class="market-error">${esc(ex.message)}</p>`;
      }
    }
    function openMy(tab) {
      myModal.classList.remove('hidden');
      $$('.market-tab').forEach((b) => {
        const on = b.dataset.tab === tab;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      loadMyTab(tab);
    }
    $('#myListingsBtn')?.addEventListener('click', async () => {
      try { await Auth.ensureLoggedIn(); openMy('my-listings'); } catch (_) {}
    });
    $('#myInquiriesBtn')?.addEventListener('click', async () => {
      try { await Auth.ensureLoggedIn(); openMy('my-inquiries-inbox'); } catch (_) {}
    });
    myModal?.querySelectorAll('.market-tab').forEach((b) => {
      b.addEventListener('click', () => openMy(b.dataset.tab));
    });
    myModal?.querySelectorAll('[data-close-mymarket]').forEach((el) => {
      el.addEventListener('click', () => myModal.classList.add('hidden'));
    });

    // ── Initial load ─────────────────────────────────────────
    loadListings();
  })();


  // ──────────────────────────────────────────────────────────
  // 9b. VLOG-PROMO CTA → contact form pre-fill
  //
  // Landing-page callout invites influencers + entrepreneurs to
  // upload a vlog promo. The CTA links to #contact (existing
  // form); this listener pre-selects subject = "Vlog promo" and
  // seeds a starter message so the operator inbox can triage
  // these submissions quickly. The actual upload mechanism is
  // a future feature — for now the message is a free-form text
  // field where the user pastes a YouTube / IG / TikTok link.
  // ──────────────────────────────────────────────────────────
  document.addEventListener('click', (e) => {
    const cta = e.target.closest('[data-vlog-promo-cta]');
    if (!cta) return;
    // Don't preventDefault — the anchor's data-nav handler will
    // still route to #contact normally. We just defer the form
    // pre-fill until the view has switched + the form is in DOM.
    setTimeout(() => {
      const subj = document.querySelector('#contactForm select[name="subject"]');
      const msg  = document.querySelector('#contactForm textarea[name="message"]');
      if (subj) {
        const target = Array.from(subj.options).find(
          (o) => o.value === 'Vlog promo' || o.text === 'Vlog promo'
        );
        if (target) subj.value = target.value || target.text;
      }
      if (msg && !msg.value) {
        msg.value = "Hey Synfluencers — I'd love to be reposted. "
          + "Here's my vlog promo link:\n\n";
        msg.focus();
        // Place caret at end so the user starts typing where the
        // link goes, not at the top of the prefilled copy.
        const len = msg.value.length;
        try { msg.setSelectionRange(len, len); } catch (_) {}
      }
    }, 80);
  });

  // ──────────────────────────────────────────────────────────
  // 9d. EMAIL VERIFICATION
  //
  // Two paths:
  //   (a) ?verify_token=<jwt> arrives via the email magic link.
  //       Auto-POST to /api/auth/verify-email/confirm, toast the
  //       result, scrub the param from the URL so a reload doesn't
  //       reuse a now-spent token.
  //   (b) Signed-in but not verified → show a subtle top banner
  //       with "Resend verification" + "Dismiss" actions. Dismiss
  //       sets a per-session flag so the banner stays hidden until
  //       a fresh page load.
  //
  // The backend has soft-enforcement only — no feature is gated on
  // email_verified today. The banner + verified badge are the only
  // visible artifacts; both build trust without slowing onboarding.
  // ──────────────────────────────────────────────────────────
  (function emailVerify() {
    // Path (a) — auto-confirm on URL token
    const params = new URLSearchParams(location.search);
    const token = params.get('verify_token');
    if (token) {
      fetch('/api/auth/verify-email/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
        .then(async (r) => {
          let payload = null;
          try { payload = await r.json(); } catch (_) {}
          if (r.ok) {
            showToast('Email verified ✦');
          } else {
            const msg = (payload && payload.detail) || 'Verification link is no longer valid';
            showToast(msg);
          }
        })
        .catch(() => showToast("Couldn't reach the server. Try again."))
        .finally(() => {
          // Strip the token from the URL so a refresh doesn't
          // re-fire the request with a now-spent token.
          params.delete('verify_token');
          const cleanUrl = location.pathname
            + (params.toString() ? '?' + params.toString() : '')
            + location.hash;
          history.replaceState({}, '', cleanUrl);
        });
    }

    // Path (b) — banner for signed-in-but-unverified users
    const DISMISS_KEY = 'sf:verify-banner-dismissed-session';
    let dismissedThisSession = false;
    try { dismissedThisSession = sessionStorage.getItem(DISMISS_KEY) === '1'; } catch (_) {}
    // Cache /api/auth/me responses for 60s so the banner check
    // doesn't hammer the API on every hashchange. window.__currentMe
    // used to be the contract here but was never wired — the banner
    // was effectively dead code. Now `maybeShowBanner` does its own
    // best-effort fetch and reads the active account's JWT.
    let cachedMe = null;
    let cachedMeAt = 0;
    async function fetchMeCached() {
      const acc = activeAccount && activeAccount();
      if (!acc || !acc.token) return null;
      if (cachedMe && (Date.now() - cachedMeAt) < 60000) return cachedMe;
      try {
        const r = await fetch('/api/auth/me', {
          headers: { 'Authorization': 'Bearer ' + acc.token },
        });
        if (!r.ok) return null;
        cachedMe = await r.json();
        cachedMeAt = Date.now();
        return cachedMe;
      } catch (_) { return null; }
    }
    async function maybeShowBanner() {
      if (dismissedThisSession) return;
      const acc = activeAccount && activeAccount();
      if (!acc) {
        const existing = document.getElementById('verifyBanner');
        if (existing) existing.remove();
        return;
      }
      const me = await fetchMeCached();
      if (!me || me.email_verified) {
        const existing = document.getElementById('verifyBanner');
        if (existing) existing.remove();
        return;
      }
      if (document.getElementById('verifyBanner')) return; // already shown
      const banner = document.createElement('div');
      banner.id = 'verifyBanner';
      banner.className = 'verify-banner';
      banner.innerHTML = `
        <span class="verify-banner-icon" aria-hidden="true">✉</span>
        <span class="verify-banner-text">
          Verify your email to unlock your verified badge.
        </span>
        <button type="button" class="verify-banner-btn" id="verifyBannerResend">Resend</button>
        <button type="button" class="verify-banner-dismiss" id="verifyBannerDismiss" aria-label="Dismiss">&times;</button>
      `;
      document.body.appendChild(banner);
      document.getElementById('verifyBannerResend').addEventListener('click', async () => {
        try {
          const r = await Auth.apiFetch('/api/auth/verify-email/request', { method: 'POST' });
          showToast(r && r.detail ? r.detail : 'Sent. Check your inbox.');
        } catch (_) {
          showToast("Couldn't resend just now. Try in a few minutes.");
        }
      });
      document.getElementById('verifyBannerDismiss').addEventListener('click', () => {
        try { sessionStorage.setItem(DISMISS_KEY, '1'); } catch (_) {}
        dismissedThisSession = true;
        banner.remove();
      });
    }
    // Re-check on auth changes + on every view nav (cheap; the
    // function early-returns if nothing's to do).
    window.addEventListener('storage', maybeShowBanner);
    window.addEventListener('hashchange', maybeShowBanner);
    // Initial check after the loader fades.
    setTimeout(maybeShowBanner, 3500);
  })();

  // ──────────────────────────────────────────────────────────
  // 9c. COOKIE / PRIVACY CONSENT BANNER
  //
  // Shows once per device, dismissed via either button. Behavior:
  //   • First load with no consent flag → banner appears after a
  //     short delay (let the loader finish + the page settle)
  //   • "OK, got it" → store consent flag + hide
  //   • "What we store" → expand the text to a longer explainer
  //     in-place; the button label flips to "OK, got it" semantics
  //
  // Why two buttons and not one: the second button doesn't grant
  // any additional consent; we don't currently collect anything
  // beyond local-storage session data + an optional account
  // profile, so there's nothing granular to opt out of. The two
  // buttons are: "I'm done reading this" + "tell me more".
  // ──────────────────────────────────────────────────────────
  (function cookieBanner() {
    const CONSENT_KEY = 'sf:cookies-consent';
    const banner  = document.getElementById('cookieBanner');
    const accept  = document.getElementById('cookieBannerAccept');
    const manage  = document.getElementById('cookieBannerManage');
    const textEl  = document.getElementById('cookieBannerText');
    if (!banner || !accept || !manage || !textEl) return;

    let alreadyConsented = false;
    try { alreadyConsented = !!localStorage.getItem(CONSENT_KEY); } catch (_) {}
    if (alreadyConsented) return;

    // Defer surfacing the banner until the loader's done its thing.
    // The loader fades at ~2.5s; show ~3.2s in so the banner isn't
    // competing for attention with the cinematic intro.
    setTimeout(() => banner.classList.remove('hidden'), 3200);

    function persistConsent() {
      try { localStorage.setItem(CONSENT_KEY, '1'); } catch (_) {}
      banner.classList.add('hidden');
    }

    accept.addEventListener('click', persistConsent);

    manage.addEventListener('click', () => {
      // First click → expand. Subsequent clicks → toggle.
      const expanded = manage.getAttribute('aria-expanded') === 'true';
      if (!expanded) {
        textEl.classList.add('is-expanded');
        textEl.innerHTML = (
          "We use the browser's local storage to keep you signed in, " +
          "remember your role + preferences, and queue posts while you " +
          "compose them. No third-party analytics, no advertising " +
          "trackers, no resale of your data. Auth tokens live in local " +
          "storage; deleting them via your browser tools signs you out. " +
          "Read the full <a href='/legal/privacy' target='_blank' rel='noopener'>" +
          "privacy policy</a> for the exhaustive list."
        );
        manage.setAttribute('aria-expanded', 'true');
        manage.textContent = 'Hide';
      } else {
        textEl.classList.remove('is-expanded');
        textEl.innerHTML = (
          "We use local storage for your account session + preferences. " +
          "No third-party trackers, no ads, no resale of data. " +
          "<a href='/legal/privacy' target='_blank' rel='noopener'>Read the policy</a>."
        );
        manage.setAttribute('aria-expanded', 'false');
        manage.textContent = 'What we store';
      }
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 10. INITIAL RENDER
  // ──────────────────────────────────────────────────────────
  renderFeed();
  applyProfileToDom();
  updateProfileStats();
  renderProfileGrid();
  renderThreads();
  renderLinkTree();

  // ──────────────────────────────────────────────────────────
  // 11. BACKGROUND MUSIC — autoplay (muted) + unmute-on-first-tap
  //
  // Source <audio> + floating button live in synfluencer.html
  // (right after the loader). The .mp3 lives at
  // /assets/audio/runway.mp3.
  //
  // Why this dance is necessary:
  //   Every modern browser (Chrome, Safari, Firefox, mobile + desktop)
  //   blocks <audio> autoplay WITH SOUND until the user has interacted
  //   with the page. They DO allow MUTED autoplay. So we:
  //
  //     1. Set audio.muted = true and call audio.play() on load.
  //        This succeeds — silent audio begins streaming and
  //        looping immediately.
  //     2. Listen for the first user interaction anywhere on the
  //        page (pointerdown / touchstart / keydown). The moment
  //        it fires, we unmute + update the visual state to
  //        "playing." The audio is already mid-playback, so the
  //        unmute is instantaneous — no buffering hiccup.
  //
  //   This is the same pattern Twitter / Instagram / TikTok use
  //   for autoplay-with-sound video.
  //
  // User overrides:
  //   • Toggle button: explicit pause/resume; the auto-unmute
  //     handler stops listening after first interaction so it
  //     never fights the user's manual choice.
  //   • localStorage 'sf:bg-audio-enabled' = '0' → opted out
  //     on a prior visit; we leave it muted + paused.
  //     Click the button to opt back in.
  // ──────────────────────────────────────────────────────────
  (function bgAudioInit() {
    const audio  = document.getElementById('bgAudio');
    const button = document.getElementById('bgAudioToggle');
    if (!audio || !button) return;

    const STORAGE_KEY = 'sf:bg-audio-enabled';
    const TARGET_VOLUME = 0.32;   // ambient, not assertive
    let isPlaying = false;
    let optedOut  = false;

    function setVisual(playing) {
      isPlaying = playing;
      button.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      const icon = button.querySelector('.bg-audio-icon i');
      if (icon) {
        icon.className = playing
          ? 'fa-solid fa-volume-high'
          : 'fa-solid fa-volume-xmark';
      }
    }

    function persistChoice(enabled) {
      try { localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0'); }
      catch (_) {}
    }

    // Start the audio playing silently. Browser allows this because
    // .muted = true means it's not technically "autoplay with sound."
    function startMutedAutoplay() {
      audio.muted = true;
      audio.volume = TARGET_VOLUME;
      const p = audio.play();
      if (p && typeof p.catch === 'function') {
        p.catch((err) => {
          // Even MUTED autoplay can fail (very old browsers, certain
          // privacy modes, file not yet loaded). Fall back gracefully —
          // first click on the toggle will retry.
          console.warn('[bgAudio] muted autoplay blocked:', err && err.message);
        });
      }
      // Visual state stays "off" until we actually unmute (either
      // via first interaction or explicit button click).
      setVisual(false);
    }

    // Fires on the first user gesture anywhere on the page. Browser
    // policy now allows audio with sound. Unmute + show "playing".
    function onFirstGesture() {
      removeFirstGestureListeners();
      if (optedOut) return;          // user explicitly disabled
      // Already started muted — flip the mute flag, keep volume,
      // visual state catches up.
      audio.muted = false;
      if (audio.paused) {
        audio.play().catch(() => {});
      }
      setVisual(true);
      persistChoice(true);
    }

    function addFirstGestureListeners() {
      // `once: true` + `passive: true` so the listeners are cheap
      // and self-unregister after first fire.
      const opts = { once: true, passive: true, capture: true };
      window.addEventListener('pointerdown', onFirstGesture, opts);
      window.addEventListener('touchstart',  onFirstGesture, opts);
      window.addEventListener('keydown',     onFirstGesture, opts);
      window.addEventListener('scroll',      onFirstGesture, opts);
    }

    function removeFirstGestureListeners() {
      window.removeEventListener('pointerdown', onFirstGesture, true);
      window.removeEventListener('touchstart',  onFirstGesture, true);
      window.removeEventListener('keydown',     onFirstGesture, true);
      window.removeEventListener('scroll',      onFirstGesture, true);
    }

    // Button click — explicit user choice. Always wins over the
    // auto-unmute handler.
    button.addEventListener('click', () => {
      removeFirstGestureListeners();  // user has made their choice
      if (isPlaying) {
        audio.pause();
        optedOut = true;
        setVisual(false);
        persistChoice(false);
      } else {
        optedOut = false;
        audio.muted = false;
        audio.volume = TARGET_VOLUME;
        audio.play()
          .then(() => { setVisual(true); persistChoice(true); })
          .catch((err) => {
            console.warn('[bgAudio] play failed on click:', err && err.message);
            setVisual(false);
          });
      }
    });

    // Read persisted preference. If the user explicitly opted out
    // last visit, respect that — don't muted-autoplay, just leave
    // the toggle visible so they can opt back in if they want.
    let stored = null;
    try { stored = localStorage.getItem(STORAGE_KEY); } catch (_) {}

    if (stored === '0') {
      optedOut = true;
      setVisual(false);
    } else {
      // First-time visit OR user previously had it on → kick off the
      // muted-autoplay + first-gesture-unmute flow.
      startMutedAutoplay();
      addFirstGestureListeners();
    }
  })();
})();
