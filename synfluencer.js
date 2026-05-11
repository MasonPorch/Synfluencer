/* ==========================================================================
   Synfluencer — minimal landing page (video → button → modal)
   - autoplay intro video
   - on 'ended' (or autoplay-blocked safety net), reveal the post-roll CTA
   - modal: open / close (Esc + backdrop click), role pills, form submit
   - waitlist API client with single-flight + spinner
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ─────────────────────────────────────────────────────────
     1.  VIDEO  →  PROGRESS BAR  →  MORPHED CTA BUTTON
  ──────────────────────────────────────────────────────── */
  (function videoFlow() {
    const video    = $('#introVideo');
    const morph    = $('#morphCTA');
    const fill     = $('#progressFill');
    const vignette = $('#ctaVignette');
    const topbar   = $('#topbar');

    // Fade the top bar in just after the page is interactive so the
    // brand reads while the video gets going.
    topbar && requestAnimationFrame(() => topbar.classList.add('ready'));

    if (!morph) return;

    let completed = false;
    const complete = () => {
      if (completed) return;
      completed = true;
      // 1) snap progress to 100% before the shape morph kicks in — feels
      //    like the bar "filled up" rather than "moved while half empty"
      if (fill) fill.style.width = '100%';
      // 2) a tiny beat, then trigger the morph
      setTimeout(() => {
        morph.classList.add('complete');
        morph.setAttribute('aria-label', 'Join the Waitlist');
        morph.setAttribute('tabindex', '0');
        vignette && vignette.classList.add('show');
      }, 260);
    };

    if (!video) { complete(); return; }

    // No looping — the video plays once and the browser leaves the last
    // frame on screen (default <video> behaviour with loop=false).
    video.loop = false;

    // Smooth progress bar — rAF beats `timeupdate` (which only fires
    // ~4× per second). We tick every frame for buttery fill.
    let rafId = 0;
    const tick = () => {
      if (completed) return;
      const d = video.duration;
      if (d && isFinite(d) && d > 0) {
        const pct = Math.min(100, (video.currentTime / d) * 100);
        if (fill) fill.style.width = pct + '%';
      }
      rafId = requestAnimationFrame(tick);
    };
    video.addEventListener('play',  () => { cancelAnimationFrame(rafId); rafId = requestAnimationFrame(tick); });
    video.addEventListener('pause', () => cancelAnimationFrame(rafId));

    // Primary trigger — video finished playing through
    video.addEventListener('ended', complete);

    // Belt-and-suspenders safety net. Keyed off video duration when we
    // have it (gives us the exact playtime + a small buffer), otherwise
    // falls back to a sane upper bound. So autoplay-blocked / decode-error
    // sessions still see the CTA.
    let safetyTimeout;
    const armSafety = (ms) => {
      clearTimeout(safetyTimeout);
      safetyTimeout = setTimeout(complete, ms);
    };
    armSafety(15000);
    video.addEventListener('loadedmetadata', () => {
      if (video.duration && isFinite(video.duration)) {
        armSafety((video.duration + 2) * 1000);
      }
    });
    video.addEventListener('error', () => { clearTimeout(safetyTimeout); complete(); });
    video.addEventListener('ended', () => clearTimeout(safetyTimeout));

    // Kick off autoplay. If blocked, gracefully fall through to the CTA.
    const playP = video.play && video.play();
    if (playP && typeof playP.catch === 'function') {
      playP.catch(() => { clearTimeout(safetyTimeout); complete(); });
    }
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
