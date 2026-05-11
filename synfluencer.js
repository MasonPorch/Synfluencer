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
     1.  VIDEO  →  POST-ROLL CTA  (video stays as ambient backdrop)
  ──────────────────────────────────────────────────────── */
  (function videoFlow() {
    const video    = $('#introVideo');
    const postRoll = $('#postRoll');
    const scrim    = $('#scrim');
    if (!postRoll) return;

    let revealed = false;
    const reveal = () => {
      if (revealed) return;
      revealed = true;
      // Fade in the scrim + the wordmark/button on top of the video.
      // The video keeps playing — looping softly so the page feels alive
      // instead of frozen on a dead final frame.
      scrim?.classList.add('show');
      postRoll.classList.add('show');
      if (video) {
        try {
          video.loop = true;
          // If the video sat paused on the last frame, kick it back into
          // motion from the top. catch() handles the rare case where the
          // browser already paused it and won't auto-resume.
          if (video.paused || video.ended) {
            video.currentTime = 0;
            const p = video.play();
            if (p && typeof p.catch === 'function') p.catch(() => {});
          }
        } catch (_) {}
      }
    };

    if (!video) { reveal(); return; }

    // Primary trigger — the video finished playing once
    video.addEventListener('ended', reveal);

    // Belt-and-suspenders safety net: if autoplay was blocked OR the video
    // file fails to load, the user still sees the CTA after a beat.
    const safetyTimeout = setTimeout(reveal, 12000);

    // Try to start playing — autoplay is allowed when muted+playsinline.
    // If the browser still blocks (some mobile Safari variants), we'll
    // fall through to the safety timeout above.
    const playP = video.play && video.play();
    if (playP && typeof playP.catch === 'function') {
      playP.catch(() => {
        // autoplay blocked — show the CTA right away so the page isn't dead
        clearTimeout(safetyTimeout);
        reveal();
      });
    }
    video.addEventListener('error', () => {
      clearTimeout(safetyTimeout);
      reveal();
    });
    video.addEventListener('ended', () => clearTimeout(safetyTimeout));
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

    // Role selector — exactly one of {creator, brand, fan} stays active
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
