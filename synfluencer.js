/* ==========================================================================
   Synfluencer — auth page (login / register) + topnav + app banner + toast.

   On a successful sign-in or sign-up, the JWT is stashed in localStorage
   under "synfluencer:access_token" and the browser is sent to /portal.
   On failure, an inline error appears below the submit button.
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  const TOKEN_KEY = 'synfluencer:access_token';
  const ME_KEY    = 'synfluencer:me';

  // If you're already signed in, skip the login screen entirely
  try {
    if (localStorage.getItem(TOKEN_KEY)) {
      // Tiny defer so the redirect feels intentional, not jarring
      setTimeout(() => { window.location.replace('/portal'); }, 50);
    }
  } catch (_) {}

  /* ─────────────────────────────────────────────────────────
     STICKY TOP NAV
     Adds .scrolled to #topnav once the user has scrolled away
     from the very top. rAF-throttled.
  ──────────────────────────────────────────────────────── */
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

  /* ─────────────────────────────────────────────────────────
     AURORA PARALLAX  (subtle cursor-driven tilt on the bg glow)
  ──────────────────────────────────────────────────────── */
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
      if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) {
        requestAnimationFrame(tick);
      } else { pending = false; }
    }
    window.addEventListener('mousemove', onMove, { passive: true });
  })();

  /* ─────────────────────────────────────────────────────────
     AUTH TABS + FORM HANDLERS
     POST /api/login   { email, password }
       200 → store token, redirect to /portal
       401 → "Invalid email or password"
       429 → "Too many tries — wait a few minutes"
     POST /api/register { email, username, password, display_name }
       201 → store token, redirect to /portal
       409 → "Email/username already taken"
       400 → server-supplied detail
       429 → "Slow down — too many signups"
  ──────────────────────────────────────────────────────── */
  (function authForms() {
    const tabs        = $('.auth-tabs');
    const tabBtns     = $$('.auth-tab');
    const loginForm   = $('#loginForm');
    const registerForm= $('#registerForm');
    if (!tabs || !loginForm || !registerForm) return;

    // Tab switching — animates the .auth-tab-indicator via data-active
    function showTab(which) {
      tabs.dataset.active = which;
      tabBtns.forEach((b) => {
        const on = b.dataset.tab === which;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      loginForm.classList.toggle('hidden', which !== 'login');
      registerForm.classList.toggle('hidden', which !== 'register');
      // Focus the first input of the now-active form
      setTimeout(() => {
        const active = which === 'login' ? loginForm : registerForm;
        active.querySelector('input')?.focus();
      }, 60);
    }
    tabBtns.forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    showTab('login');

    // Allow /?signup or /?register or /#register to land directly on the register tab
    const hashOrQuery = (location.hash + location.search).toLowerCase();
    if (/signup|register/.test(hashOrQuery)) showTab('register');

    // Helper — set the submit button into loading state
    function setLoading(btn, on, originalLabel) {
      if (!btn) return;
      if (on) {
        btn.disabled = true;
        btn.dataset.label = btn.querySelector('span').textContent;
        btn.querySelector('span').textContent = 'One sec';
        btn.querySelector('i').className = 'fa-solid fa-circle-notch fa-spin';
      } else {
        btn.disabled = false;
        btn.querySelector('span').textContent = originalLabel || btn.dataset.label || 'Submit';
        btn.querySelector('i').className = 'fa-solid fa-arrow-right transition-transform duration-300';
      }
    }
    function showError(box, msg) {
      if (!box) return;
      box.textContent = msg;
      box.hidden = false;
    }
    function clearError(box) { if (box) box.hidden = true; }

    function persistAndRedirect(data) {
      try {
        if (data && data.access_token) {
          localStorage.setItem(TOKEN_KEY, data.access_token);
          // Stash the user blob so /portal can render immediately without /api/me
          const me = {
            id: data.user_id || data.id,
            username: data.username, display_name: data.display_name,
            avatar_color: data.avatar_color, tier: data.tier,
            influence_score: data.influence_score, is_admin: !!data.is_admin,
          };
          localStorage.setItem(ME_KEY, JSON.stringify(me));
        }
      } catch (_) {}
      window.location.assign('/portal');
    }

    // ── LOGIN ────────────────────────────────────────────
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('#loginError');
      const btn    = $('#loginBtn');
      const fd     = new FormData(loginForm);
      const email  = String(fd.get('email') || '').trim().toLowerCase();
      const pw     = String(fd.get('password') || '');
      clearError(errBox);
      if (!email || !email.includes('@')) {
        return showError(errBox, "That doesn't look like a valid email.");
      }
      if (!pw) return showError(errBox, 'Enter your password to sign in.');

      setLoading(btn, true);
      try {
        const r = await fetch('/api/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ email, password: pw }),
        });
        if (r.ok) {
          const data = await r.json();
          return persistAndRedirect(data);
        }
        if (r.status === 429) {
          showError(errBox, 'Too many tries. Wait a few minutes, then try again.');
        } else if (r.status === 401) {
          showError(errBox, 'Invalid email or password.');
        } else {
          const data = await r.json().catch(() => ({}));
          showError(errBox, data.detail || 'Something went wrong. Try again.');
        }
      } catch (err) {
        showError(errBox, "Network hiccup. Check your connection and retry.");
      } finally {
        setLoading(btn, false, 'Sign in');
      }
    });

    // ── REGISTER ─────────────────────────────────────────
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('#registerError');
      const btn    = $('#registerBtn');
      const fd     = new FormData(registerForm);
      const email  = String(fd.get('email') || '').trim().toLowerCase();
      const pw     = String(fd.get('password') || '');
      const name   = String(fd.get('display_name') || '').trim().slice(0, 120);
      clearError(errBox);
      if (!email || !email.includes('@')) {
        return showError(errBox, 'Enter a valid email address.');
      }
      if (pw.length < 8 || !/\d/.test(pw)) {
        return showError(errBox, 'Password needs at least 8 characters and a number.');
      }
      // Derive a username from the email's local-part. The backend
      // sanitises this server-side too, so it's safe to just send the raw.
      const username = (email.split('@')[0] || 'user')
        .replace(/[^a-zA-Z0-9_.]/g, '')
        .slice(0, 24)
        || 'user';

      setLoading(btn, true);
      try {
        const r = await fetch('/api/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            email, password: pw, username,
            display_name: name || username,
          }),
        });
        if (r.ok) {
          const data = await r.json();
          return persistAndRedirect(data);
        }
        const data = await r.json().catch(() => ({}));
        if (r.status === 409) {
          showError(errBox, data.detail || 'That email or username is already taken.');
        } else if (r.status === 429) {
          showError(errBox, 'Slow down — too many signups from this network.');
        } else if (r.status === 400 || r.status === 422) {
          showError(errBox, data.detail || 'Check your details and try again.');
        } else {
          showError(errBox, data.detail || 'Something went wrong. Try again.');
        }
      } catch (err) {
        showError(errBox, "Network hiccup. Check your connection and retry.");
      } finally {
        setLoading(btn, false, 'Create account');
      }
    });
  })();

  /* ─────────────────────────────────────────────────────────
     MOBILE APP-INSTALL BANNER  (sticky bottom, < 768 px only)
  ──────────────────────────────────────────────────────── */
  (function appBanner() {
    const banner = $('#appBanner');
    if (!banner) return;
    const closeBtn = $('#appBannerClose');
    const cta      = $('#appBannerCta');

    try {
      if (localStorage.getItem('app-banner-dismissed') === '1') return;
    } catch (_) {}

    const ua = navigator.userAgent || '';
    const isAndroid = /android/i.test(ua);
    const isIOS     = /iphone|ipad|ipod/i.test(ua) ||
                      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (cta) {
      const icon = cta.querySelector('i');
      if (isAndroid) {
        cta.href = 'https://play.google.com/store/apps/details?id=app.synfluencers';
        if (icon) icon.className = 'fa-brands fa-google-play';
      } else if (isIOS) {
        cta.href = 'https://apps.apple.com/app/synfluencers/id000000000';
        if (icon) icon.className = 'fa-brands fa-apple';
      }
    }
    setTimeout(() => banner.classList.add('show'), 1200);
    closeBtn?.addEventListener('click', () => {
      banner.classList.remove('show');
      try { localStorage.setItem('app-banner-dismissed', '1'); } catch (_) {}
    });
  })();

  /* ─────────────────────────────────────────────────────────
     TOAST  (utility, kept for downstream callers)
  ──────────────────────────────────────────────────────── */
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
})();
