/* ==========================================================================
   Sinfluencer — vanilla JS for the landing page
   - red ember particle canvas
   - scroll-reveal via IntersectionObserver
   - sticky nav state on scroll
   - early-access modal (open / close / submit)
   - animated counters (count-up on first scroll into view)
   - testimonials carousel with arrow controls + influencer copy
   - smooth in-page anchor scrolling
   - custom cursor follower (desktop only)
   - toast notifications
   - footer year stamp
   ========================================================================== */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ─────────────────────────────────────────────────────────
     1.  RED EMBER PARTICLE CANVAS
  ──────────────────────────────────────────────────────── */
  (function particles() {
    const canvas = $('#particles');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let embers = [], sparks = [], rafId = 0, running = true;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width  = Math.floor(window.innerWidth  * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width  = window.innerWidth  + 'px';
      canvas.style.height = window.innerHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
    }

    function seed() {
      embers = [];
      sparks = [];
      const w = window.innerWidth, h = window.innerHeight;
      // Tuned down ~50% — visually identical, halves draw cost.
      // Phones get a third of that.
      const isMobile = matchMedia('(max-width: 768px)').matches;
      const divEmber = isMobile ? 90000 : 50000;
      const divSpark = isMobile ? 40000 : 22000;
      const eN = Math.floor((w * h) / divEmber);
      const sN = Math.floor((w * h) / divSpark);
      for (let i = 0; i < eN; i++) embers.push(makeEmber(w, h, Math.random() * h));
      for (let i = 0; i < sN; i++) sparks.push(makeSpark(w, h, Math.random() * h));
    }

    function makeEmber(w, h, y) {
      return {
        x: Math.random() * w,
        y: y == null ? h + 50 : y,
        r: Math.random() * 2 + 1.2,
        s: 0.15 + Math.random() * 0.4,
        a: 0.3 + Math.random() * 0.5,
        sw: Math.random() * 0.6 + 0.2,
        sa: Math.random() * 30 + 20,
        seed: Math.random() * Math.PI * 2,
      };
    }
    function makeSpark(w, h, y) {
      return {
        x: Math.random() * w,
        y: y == null ? h + 20 : y,
        r: Math.random() * 1 + 0.4,
        s: 0.25 + Math.random() * 0.6,
        a: 0.25 + Math.random() * 0.5,
      };
    }

    let t0 = 0;
    function frame(t) {
      if (!running) return;
      const dt = Math.min(50, t - (t0 || t));
      t0 = t;
      const w = window.innerWidth, h = window.innerHeight;
      ctx.clearRect(0, 0, w, h);

      const grad = ctx.createRadialGradient(w * 0.85, h * 0.1, 50, w * 0.85, h * 0.1, Math.max(w, h));
      grad.addColorStop(0, 'rgba(255, 0, 51, 0.04)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (const s of sparks) {
        s.y -= s.s * dt * 0.06;
        if (s.y < -10) { s.x = Math.random() * w; s.y = h + 10; }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,80,110,${s.a * 0.6})`;
        ctx.fill();
      }
      for (const e of embers) {
        e.seed += 0.012;
        const sway = Math.sin(e.seed * e.sw) * e.sa * 0.02;
        e.y -= e.s * dt * 0.04;
        e.x += sway * 0.06;
        if (e.y < -20) { e.x = Math.random() * w; e.y = h + 20; }
        const g2 = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, e.r * 6);
        g2.addColorStop(0, `rgba(255,40,80,${e.a})`);
        g2.addColorStop(0.4, `rgba(255,0,51,${e.a * 0.4})`);
        g2.addColorStop(1, 'rgba(255,0,51,0)');
        ctx.fillStyle = g2;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,90,120,${Math.min(1, e.a + 0.2)})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(frame);
    }

    if (reduce) {
      canvas.style.display = 'none';
    } else {
      resize();
      // Debounce resize to avoid re-seeding particles every pixel during drag.
      let resizeT;
      window.addEventListener('resize', () => {
        clearTimeout(resizeT);
        resizeT = setTimeout(resize, 200);
      }, { passive: true });
      document.addEventListener('visibilitychange', () => {
        running = !document.hidden && _onScreen;
        if (running) rafId = requestAnimationFrame(frame);
        else cancelAnimationFrame(rafId);
      });
      // Pause when the canvas is fully out of viewport (e.g. user scrolled
      // far down the page). The hero is the only place embers really show
      // through, and once the user has scrolled past it the cost is wasted.
      let _onScreen = true;
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries) => {
          entries.forEach((e) => {
            _onScreen = e.isIntersecting;
            const shouldRun = !document.hidden && _onScreen;
            if (shouldRun && !running) { running = true; rafId = requestAnimationFrame(frame); }
            if (!shouldRun && running) { running = false; cancelAnimationFrame(rafId); }
          });
        }, { rootMargin: '20% 0px' }).observe(canvas);
      }
      rafId = requestAnimationFrame(frame);
    }
  })();

  /* ─────────────────────────────────────────────────────────
     2.  SCROLL-REVEAL
  ──────────────────────────────────────────────────────── */
  function observeReveal(els) {
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('in');
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' }
    );
    els.forEach((el) => io.observe(el));
  }
  observeReveal($$('.reveal'));

  /* ─────────────────────────────────────────────────────────
     3.  STICKY NAV STATE
  ──────────────────────────────────────────────────────── */
  (function nav() {
    const nav = $('#nav');
    if (!nav) return;
    const onScroll = () => nav.classList.toggle('scrolled', window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  })();

  /* ─────────────────────────────────────────────────────────
     4.  SMOOTH SCROLL FOR IN-PAGE ANCHORS
  ──────────────────────────────────────────────────────── */
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a) return;
    const id = a.getAttribute('href');
    if (id.length < 2) return;
    const target = document.querySelector(id);
    if (!target) return;
    e.preventDefault();
    window.scrollTo({ top: target.getBoundingClientRect().top + window.scrollY - 60, behavior: 'smooth' });
  });

  /* ─────────────────────────────────────────────────────────
     5.  ANIMATED COUNTERS
     Each `.counter` has data-target="<number>" plus optional
     data-decimals, data-prefix, data-suffix.
  ──────────────────────────────────────────────────────── */
  (function counters() {
    const all = $$('.counter');
    if (!all.length) return;
    const animate = (el) => {
      const target   = parseFloat(el.dataset.target || '0');
      const decimals = parseInt(el.dataset.decimals || '0', 10);
      const prefix   = el.dataset.prefix || '';
      const suffix   = el.dataset.suffix || '';
      const duration = 1800;
      const start    = performance.now();
      const easeOut  = (t) => 1 - Math.pow(1 - t, 3);
      const tick = (now) => {
        const t = Math.min(1, (now - start) / duration);
        const value = target * easeOut(t);
        el.textContent = prefix + (decimals
          ? value.toFixed(decimals)
          : Math.round(value).toLocaleString()) + suffix;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };

    if (!('IntersectionObserver' in window)) {
      all.forEach(animate);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (e.isIntersecting) {
          animate(e.target);
          io.unobserve(e.target);
        }
      }),
      { threshold: 0.6 }
    );
    all.forEach((el) => io.observe(el));
  })();

  /* ─────────────────────────────────────────────────────────
     6.  MODAL (early-access)
  ──────────────────────────────────────────────────────── */
  (function modal() {
    const modal       = $('#modal');
    const backdrop    = $('#modalBackdrop');
    const closeBtn    = $('#modalClose');
    const form        = $('#modalForm');
    const successMsg  = $('#modalSuccess');
    if (!modal) return;

    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => $('#modalEmail')?.focus(), 80);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
      successMsg?.classList.add('hidden');
      form?.classList.remove('hidden');
    }

    $$('[data-open-modal]').forEach((b) => b.addEventListener('click', open));
    backdrop?.addEventListener('click', close);
    closeBtn?.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    $$('[data-tag]').forEach((t) =>
      t.addEventListener('click', () => t.classList.toggle('on'))
    );

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = form.querySelector('button[type="submit"]');
      const email = $('#modalEmail').value.trim();
      const name  = $('#modalName')?.value.trim() || '';
      const handle = $('#modalHandle')?.value.trim() || '';
      if (!email) return;
      const interests = $$('[data-tag].on').map(el => el.textContent.trim());

      // visual lock during the request
      const originalHtml = submitBtn?.innerHTML;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch animate-spin"></i> Sending';
      }

      const ok = await submitWaitlist({ email, name, handle, interests, source: 'modal' });
      if (submitBtn && originalHtml) { submitBtn.disabled = false; submitBtn.innerHTML = originalHtml; }
      if (!ok) {
        showToast("Couldn't send — try again in a beat");
        return;
      }
      form.classList.add('hidden');
      successMsg.classList.remove('hidden');
      showToast("You're in. Check your inbox ✦");
      setTimeout(close, 2000);
    });
  })();

  /* ─────────────────────────────────────────────────────────
     7.  FINAL-CTA email submit
  ──────────────────────────────────────────────────────── */
  (function finalCta() {
    const form = $('#finalCta');
    if (!form) return;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = $('#finalEmail');
      const v = input.value.trim();
      if (!v) return;
      const submitBtn = form.querySelector('button[type="submit"]');
      const originalHtml = submitBtn?.innerHTML;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch animate-spin"></i> Sending';
      }
      const ok = await submitWaitlist({ email: v, source: 'final' });
      if (submitBtn && originalHtml) { submitBtn.disabled = false; submitBtn.innerHTML = originalHtml; }
      if (!ok) {
        showToast("Couldn't send — try again in a beat");
        return;
      }
      input.value = '';
      showToast("You're on the list ✦");
    });
  })();

  /* ─────────────────────────────────────────────────────────
     7b.  WAITLIST API client — single-flight, error-tolerant
  ──────────────────────────────────────────────────────── */
  async function submitWaitlist(payload) {
    try {
      const res = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        // 409/422/500 — read the error message if the server gave us one
        try {
          const data = await res.json();
          console.warn('waitlist error', data);
        } catch (_) {}
        return false;
      }
      const data = await res.json().catch(() => ({}));
      // returning the server response gives us "already on list" awareness
      if (data.already_on_list) showToast("You're already on the list ✦");
      return true;
    } catch (err) {
      console.warn('waitlist fetch failed', err);
      return false;
    }
  }

  /* ─────────────────────────────────────────────────────────
     8.  TESTIMONIALS — inject + carousel
  ──────────────────────────────────────────────────────── */
  (function testimonials() {
    const track = $('#testiTrack');
    if (!track) return;

    const VOICES = [
      {
        quote: "I closed $32k in brand deals my first month on Sinfluencers. The match AI did in 4 hours what I used to spend a year hustling for.",
        name: 'Camila Vega',
        role: '@camila.v · 1.2M · LA',
        avatar: 'https://randomuser.me/api/portraits/women/12.jpg',
      },
      {
        quote: 'The viral rooms are a cheat code. I went live with three friends, the algorithm caught it in 9 minutes, and we trended in Tokyo.',
        name: 'Theo Nakamura',
        role: '@theo_n · 880K · Tokyo',
        avatar: 'https://randomuser.me/api/portraits/men/77.jpg',
      },
      {
        quote: "Pulse analytics finally told me the truth: my Tuesday 9pm posts hit 2.3× harder than my Friday 8pm posts. I changed my schedule. Reach jumped 40%.",
        name: 'Aria Sato',
        role: '@aria.codes · 412K · NYC',
        avatar: 'https://randomuser.me/api/portraits/women/65.jpg',
      },
      {
        quote: "Sinfluencers doesn't feel like another social app. It feels like the dashboard my agency was supposed to give me five years ago.",
        name: 'Kai Romano',
        role: '@kairomano · 2.4M · LA',
        avatar: 'https://randomuser.me/api/portraits/men/85.jpg',
      },
      {
        quote: 'Real-time sync across IG, TikTok, and YouTube — without losing the native vibe of each. That alone saves me eight hours a week.',
        name: 'Iris Bloom',
        role: '@iris · 740K · London',
        avatar: 'https://randomuser.me/api/portraits/women/22.jpg',
      },
      {
        quote: "I co-created a drop with two creators I'd never met IRL. Audiences merged, the launch sold out in 48 hours. That's the new model.",
        name: 'Jack Hadley',
        role: '@jackh · 320K · Austin',
        avatar: 'https://randomuser.me/api/portraits/men/42.jpg',
      },
    ];

    track.innerHTML = VOICES.map(
      (v) => `
        <article class="testi-card reveal">
          <span class="quote-mark">"</span>
          <div class="flex text-blood mb-4">
            <i class="fa-solid fa-star"></i><i class="fa-solid fa-star"></i><i class="fa-solid fa-star"></i><i class="fa-solid fa-star"></i><i class="fa-solid fa-star"></i>
          </div>
          <p class="font-display text-xl font-bold leading-snug italic md:text-2xl">${v.quote}</p>
          <div class="mt-6 flex items-center gap-3">
            <img src="${v.avatar}" alt="" class="h-11 w-11 rounded-full object-cover ring-1 ring-blood/30" />
            <div class="leading-tight">
              <div class="text-sm font-semibold">${v.name}</div>
              <div class="text-xs text-bone/45">${v.role}</div>
            </div>
          </div>
        </article>
      `
    ).join('');

    observeReveal($$('.testi-card.reveal'));

    function step(dir) {
      const cards = $$('.testi-card', track);
      if (!cards.length) return;
      const card = cards[0];
      const gap = parseFloat(getComputedStyle(track).gap) || 20;
      track.scrollBy({ left: (card.offsetWidth + gap) * dir, behavior: 'smooth' });
    }
    $('#testiPrev')?.addEventListener('click', () => step(-1));
    $('#testiNext')?.addEventListener('click', () => step(1));
  })();

  /* ─────────────────────────────────────────────────────────
     9.  CUSTOM CURSOR (desktop only)
  ──────────────────────────────────────────────────────── */
  (function cursor() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const dot = $('#cursorDot');
    const ring = $('#cursorRing');
    if (!dot || !ring) return;

    let x = innerWidth / 2, y = innerHeight / 2;
    let rx = x, ry = y;

    document.addEventListener('mousemove', (e) => {
      x = e.clientX; y = e.clientY;
      dot.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
    });
    function tick() {
      rx += (x - rx) * 0.18;
      ry += (y - ry) * 0.18;
      ring.style.transform = `translate(${rx}px, ${ry}px) translate(-50%, -50%)`;
      requestAnimationFrame(tick);
    }
    tick();

    $$('a, button, input, [data-open-modal], .feature-card, .testi-card, .phone-frame').forEach((el) => {
      el.addEventListener('mouseenter', () => ring.classList.add('hover'));
      el.addEventListener('mouseleave', () => ring.classList.remove('hover'));
    });
  })();

  /* ─────────────────────────────────────────────────────────
     10.  TOAST helper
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
    }, 2200);
  }
  window.showToast = showToast;

  /* ─────────────────────────────────────────────────────────
     11.  FOOTER — current year
  ──────────────────────────────────────────────────────── */
  (function year() {
    const y = $('#year');
    if (y) y.textContent = String(new Date().getFullYear());
  })();

  /* ─────────────────────────────────────────────────────────
     12.  MAGNETIC CTAs — buttons subtly drift toward the cursor
          when hovered. ~18% of cursor offset, springs back smoothly.
          Pointer events are coalesced into one rAF tick so we paint
          at most once per frame instead of once per move.
  ──────────────────────────────────────────────────────── */
  (function magneticCTAs() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const STRENGTH = 0.18;
    $$('[data-magnetic]').forEach((el) => {
      let frame = 0;
      let lastE = null;
      const apply = () => {
        frame = 0;
        if (!lastE) return;
        const r = el.getBoundingClientRect();
        const dx = (lastE.clientX - (r.left + r.width / 2)) * STRENGTH;
        const dy = (lastE.clientY - (r.top  + r.height / 2)) * STRENGTH;
        el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
      };
      el.addEventListener('pointermove', (e) => {
        lastE = e;
        if (!frame) frame = requestAnimationFrame(apply);
      }, { passive: true });
      el.addEventListener('pointerleave', () => {
        lastE = null;
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        el.style.transform = '';
      });
    });
  })();

  /* ─────────────────────────────────────────────────────────
     13.  3D TILT — phone mockups rotate based on cursor position.
          Capped at 6° and rAF-throttled. Skipped on mobile.
  ──────────────────────────────────────────────────────── */
  (function tiltPhones() {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const MAX = 6;
    $$('[data-tilt]').forEach((el) => {
      const initial = el.style.transform;
      let frame = 0;
      let lastE = null;
      const apply = () => {
        frame = 0;
        if (!lastE) return;
        const r = el.getBoundingClientRect();
        const px = (lastE.clientX - r.left) / r.width  - 0.5;
        const py = (lastE.clientY - r.top)  / r.height - 0.5;
        el.style.transform = `${initial} perspective(1200px) rotateX(${(-py * MAX).toFixed(2)}deg) rotateY(${(px * MAX).toFixed(2)}deg)`;
      };
      el.addEventListener('pointermove', (e) => {
        lastE = e;
        if (!frame) frame = requestAnimationFrame(apply);
      }, { passive: true });
      el.addEventListener('pointerleave', () => {
        lastE = null;
        if (frame) { cancelAnimationFrame(frame); frame = 0; }
        el.style.transform = initial;
      });
    });
  })();

  /* ─────────────────────────────────────────────────────────
     14.  LIVE SIGNUP TICKER — small toast bottom-left that cycles
          fake-but-realistic "@xyz just joined" messages every ~6.5s.
          Pulled from a curated pool so the same name doesn't repeat
          back-to-back. Pauses while the tab is hidden.
  ──────────────────────────────────────────────────────── */
  (function liveSignup() {
    const node = $('#liveSignup');
    if (!node) return;
    const whoEl  = node.querySelector('[data-live="who"]');
    const metaEl = node.querySelector('[data-live="meta"]');
    if (!whoEl || !metaEl) return;

    const POOL = [
      ['@aria.codes',     'New York · 412K followers'],
      ['@kairomano',      'LA · 2.4M followers'],
      ['@theo_n',         'Tokyo · 880K followers'],
      ['@iris',           'London · 740K followers'],
      ['@camila.v',       'Miami · 1.2M followers'],
      ['@jackh',          'Austin · 320K followers'],
      ['@zara',           'Toronto · 540K followers'],
      ['@sofia.r',        'Lisbon · 218K followers'],
      ['@maya.t',         'Berlin · 670K followers'],
      ['@noahkit',        'Brooklyn · 195K followers'],
      ['@lila.frame',     'Paris · 1.1M followers'],
      ['@dan.exe',        'San Francisco · 88K followers'],
      ['@kira.m',         'Seoul · 1.6M followers'],
      ['@ines.p',         'Madrid · 312K followers'],
      ['@ren.studio',     'Copenhagen · 425K followers'],
    ];

    let lastIdx = -1;
    let visible = false;
    let timer   = 0;

    const show = (who, meta) => {
      whoEl.textContent  = who;
      metaEl.textContent = meta;
      requestAnimationFrame(() => node.classList.add('show'));
      visible = true;
    };
    const hide = () => {
      node.classList.remove('show');
      visible = false;
    };
    const cycle = () => {
      // pick a different one than the last
      let idx;
      do { idx = Math.floor(Math.random() * POOL.length); } while (idx === lastIdx);
      lastIdx = idx;
      const [who, meta] = POOL[idx];
      show(who, meta);
      timer = setTimeout(() => {
        hide();
        timer = setTimeout(cycle, 1600);
      }, 4500);
    };

    // first one shows after ~6s — just long enough that the page has settled
    timer = setTimeout(cycle, 6000);

    // pause when the tab is backgrounded (don't waste the user's attention)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        clearTimeout(timer);
        if (visible) hide();
      } else {
        timer = setTimeout(cycle, 1500);
      }
    });
  })();
})();
