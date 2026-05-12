/* ==========================================================================
   Synfluencer — cinematic loader → waitlist landing
   1. Loader: drives SVG progress ring + thin progress bar + counter for
      DURATION_MS, with an ease-out curve so the last 20% feels deliberate.
   2. Transition: when the loader hits 100% it gets a brief "settle" beat,
      then JS adds .done to fade it out and .reveal to fade the hero in.
   3. Modal: open/close, role pills, submit → /api/waitlist, success state.
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ─────────────────────────────────────────────────────────
     1.  LOADER  →  PAGE
  ──────────────────────────────────────────────────────── */
  (function loaderFlow() {
    const loader = $('#loader');
    const page   = $('#page');
    const ring   = $('#loaderRing');
    const fill   = $('#loaderFill');
    const pct    = $('#loaderPct');

    // If anything's missing, just reveal the page straight away — never
    // strand the user on a half-built screen.
    if (!loader || !page) {
      page && page.classList.add('reveal');
      return;
    }

    const DURATION_MS  = 4000;            // total loader run-time
    const SETTLE_MS    = 280;             // beat after hitting 100%
    const FADE_OUT_MS  = 1100;            // matches .loader transition
    // SVG ring circumference = 2π × r,  r = 165  →  ≈ 1036.726
    const RING_LEN     = 1036.726;

    let started = performance.now();
    let rafId   = 0;

    function update() {
      const now = performance.now();
      const t   = Math.min(1, (now - started) / DURATION_MS);
      // Cubic ease-out: snappy at the start, drifts in at the end
      const eased = 1 - Math.pow(1 - t, 3);
      const percent = Math.round(eased * 100);

      if (fill) fill.style.width = percent + '%';
      if (pct)  pct.textContent  = percent + '%';
      if (ring) ring.style.strokeDashoffset = String(RING_LEN * (1 - eased));

      if (t < 1) {
        rafId = requestAnimationFrame(update);
      } else {
        finish();
      }
    }

    function finish() {
      cancelAnimationFrame(rafId);
      // Lock the bar at exactly 100% so the visible state matches the label
      if (fill) fill.style.width = '100%';
      if (pct)  pct.textContent  = '100%';
      if (ring) ring.style.strokeDashoffset = '0';

      // Brief "settle" before the cross-fade — feels deliberate, not abrupt
      setTimeout(() => {
        loader.classList.add('done');
        page.classList.add('reveal');
        // After the fade transition completes, fully unmount the loader so
        // it stops painting / consuming compositor frames.
        setTimeout(() => { loader.remove(); }, FADE_OUT_MS);
      }, SETTLE_MS);
    }

    // Honour reduced-motion: skip the animation entirely.
    if (window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
    } else {
      rafId = requestAnimationFrame(update);
    }

    // Failsafe: if for any reason the rAF loop dies (tab background, etc.),
    // make sure the page still reveals within ~6 s.
    setTimeout(() => {
      if (!page.classList.contains('reveal')) finish();
    }, DURATION_MS + SETTLE_MS + 1500);
  })();

  /* ─────────────────────────────────────────────────────────
     -1. STICKY TOP NAV
         Adds .scrolled to #topnav once the user has scrolled away
         from the very top, so the nav can tighten + show its red
         hairline divider. rAF-throttled.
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
     0.  MOBILE APP-INSTALL BANNER
         Show on small viewports unless the user has dismissed it
         before. Auto-targets the right store based on UA. We don't
         have live store listings yet, so the CTA points at #waitlist
         (opens the waitlist modal) for now — swap the URLs once the
         app actually ships.
  ──────────────────────────────────────────────────────── */
  (function appBanner() {
    const banner = $('#appBanner');
    if (!banner) return;
    const closeBtn = $('#appBannerClose');
    const cta      = $('#appBannerCta');

    // Has the user already dismissed this? Don't nag.
    try {
      if (localStorage.getItem('app-banner-dismissed') === '1') return;
    } catch (_) { /* private mode, sessionStorage absent — show anyway */ }

    // Detect platform — sets the cta href + icon
    const ua = navigator.userAgent || '';
    const isAndroid = /android/i.test(ua);
    const isIOS     = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

    if (cta) {
      const icon = cta.querySelector('i');
      if (isAndroid) {
        cta.href = 'https://play.google.com/store/apps/details?id=app.synfluencers';
        if (icon) icon.className = 'fa-brands fa-google-play';
      } else if (isIOS) {
        cta.href = 'https://apps.apple.com/app/synfluencers/id000000000';
        if (icon) icon.className = 'fa-brands fa-apple';
      } else {
        // Desktop reaches here but won't actually see the banner
        // (media-query hides it). Still set a sensible default.
        cta.href = '#waitlist';
        cta.addEventListener('click', (e) => {
          e.preventDefault();
          $('#ctaBtn')?.click();
        });
      }
    }

    // Slide in once everything else has settled (≈hero reveal end)
    setTimeout(() => banner.classList.add('show'), 1800);

    closeBtn?.addEventListener('click', () => {
      banner.classList.remove('show');
      try { localStorage.setItem('app-banner-dismissed', '1'); } catch (_) {}
    });
  })();

  /* ─────────────────────────────────────────────────────────
     1a. AURORA PARALLAX  (the cool premium thing)
         Tracks cursor → writes --px / --py CSS vars on <html>.
         CSS uses them to offset the aurora orbs' anchor points,
         producing a subtle "depth" tilt as the user moves the
         mouse. eased via rAF so it never feels jittery.
  ──────────────────────────────────────────────────────── */
  (function auroraParallax() {
    // Touch / pointer-coarse devices don't get parallax — looks weird
    // when scroll-controlled, and saves a rAF loop on phones.
    if (matchMedia('(pointer: coarse)').matches) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const root = document.documentElement;
    let tx = 0, ty = 0;     // target (live mouse pos in -0.5 .. 0.5)
    let cx = 0, cy = 0;     // current (eased toward target)
    let pending = false;

    function onMove(e) {
      tx = (e.clientX / window.innerWidth)  - 0.5;
      ty = (e.clientY / window.innerHeight) - 0.5;
      if (!pending) { pending = true; requestAnimationFrame(tick); }
    }
    function tick() {
      // critically-damped-ish ease, ~0.06 of remaining per frame
      cx += (tx - cx) * 0.06;
      cy += (ty - cy) * 0.06;
      root.style.setProperty('--px', cx.toFixed(3));
      root.style.setProperty('--py', cy.toFixed(3));
      // keep running while there's appreciable distance
      if (Math.abs(tx - cx) > 0.001 || Math.abs(ty - cy) > 0.001) {
        requestAnimationFrame(tick);
      } else {
        pending = false;
      }
    }
    window.addEventListener('mousemove', onMove, { passive: true });
  })();

  /* ─────────────────────────────────────────────────────────
     1b. SCROLL-REVEAL  (sections below the fold)
         Anything with .scroll-reveal fades + rises into view the
         moment it enters the viewport. One-shot — unobserve after.
  ──────────────────────────────────────────────────────── */
  (function scrollReveal() {
    const targets = $$('.scroll-reveal');
    if (!targets.length) return;
    if (typeof IntersectionObserver === 'undefined') {
      // Old browsers: just show everything
      targets.forEach((el) => el.classList.add('in-view'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.15, rootMargin: '0px 0px -10% 0px' });
    targets.forEach((el) => io.observe(el));
  })();

  /* ─────────────────────────────────────────────────────────
     2.  WAITLIST MODAL
  ──────────────────────────────────────────────────────── */
  (function modal() {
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
      // Reset to form view in case user already submitted earlier
      formView.classList.remove('hidden');
      successView.classList.add('hidden');
      setTimeout(() => $('#wlEmail')?.focus(), 80);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
    }

    $$('[data-open-modal]').forEach((b) => b.addEventListener('click', open));
    backdrop?.addEventListener('click', close);
    closeBtn?.addEventListener('click', close);
    closeSucc?.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    // Role selector — exactly one of {creator, influencer, brand, fan} stays active
    const rolePills = $$('[data-role]');
    rolePills.forEach((p) =>
      p.addEventListener('click', () => {
        rolePills.forEach((q) => q.classList.remove('role-active'));
        p.classList.add('role-active');
      })
    );

    // Submit
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = $('#wlSubmit');
      const email  = $('#wlEmail').value.trim();
      const name   = $('#wlName').value.trim();
      const handle = $('#wlHandle').value.trim().replace(/^@+/, '');
      const role   = $$('[data-role].role-active')[0]?.dataset.role || 'creator';

      if (!email || !email.includes('@')) {
        showToast("That doesn't look like a valid email");
        return;
      }

      const originalHTML = submitBtn?.innerHTML;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch animate-spin"></i> Sending';
      }

      const ok = await submitWaitlist({
        email, name, handle,
        interests: [role],
        source: 'modal',
      });

      if (submitBtn && originalHTML) {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalHTML;
      }

      if (!ok) {
        showToast("Couldn't send — try again in a beat");
        return;
      }
      // Swap to success state
      formView.classList.add('hidden');
      successView.classList.remove('hidden');
      showToast("You're on the list ✦");
    });
  })();

  /* ─────────────────────────────────────────────────────────
     3.  WAITLIST API CLIENT
  ──────────────────────────────────────────────────────── */
  async function submitWaitlist(payload) {
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        try {
          const data = await res.json();
          if (res.status === 429) showToast('Slow down — too many tries');
          console.warn('waitlist error', data);
        } catch (_) {}
        return false;
      }
      const data = await res.json().catch(() => ({}));
      if (data.already_on_list) {
        // still treat as success — user gets the same "You're in" feedback
        return true;
      }
      return true;
    } catch (err) {
      console.warn('waitlist fetch failed', err);
      return false;
    }
  }

  /* ─────────────────────────────────────────────────────────
     4.  TOAST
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
