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

  // ──────────────────────────────────────────────────────────
  // 0. CINEMATIC LOADER  (≈2.5s, then fades)
  // ──────────────────────────────────────────────────────────
  (function loaderFlow() {
    const loader = $('#loader');
    const ring   = $('#loaderRing');
    const fill   = $('#loaderFill');
    if (!loader) return;
    const DURATION_MS = 2500;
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
  const VIEWS = ['home', 'services', 'feed', 'profile', 'messages', 'contact'];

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

  function showView(name) {
    if (!VIEWS.includes(name)) name = 'home';
    $$('.view').forEach((v) => v.classList.remove('active'));
    const target = $(`#view-${name}`);
    if (target) {
      target.classList.add('active');
      // Re-trigger the entrance animation
      target.style.animation = 'none';
      // eslint-disable-next-line no-unused-expressions
      target.offsetHeight;
      target.style.animation = '';
    }
    $$('.nav-link').forEach((l) => l.classList.toggle('active', l.dataset.nav === name));
    $$('[data-nav]').forEach((el) => el.classList.toggle('active', el.dataset.nav === name));
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
  }

  function routeFromHash() {
    const raw = (location.hash || '#home').replace(/^#/, '').split('?')[0].toLowerCase();
    showView(raw);
  }
  window.addEventListener('hashchange', routeFromHash);
  // First paint
  if (!location.hash) location.replace('#home');
  routeFromHash();

  // Smoothly route from any [data-nav] click (sidebar items in feed etc.)
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-nav]');
    if (!link) return;
    const target = link.dataset.nav;
    if (!target) return;
    e.preventDefault();
    if (location.hash.replace(/^#/, '') !== target) {
      location.hash = '#' + target;
    } else {
      // Already on it — still scroll up
      window.scrollTo({ top: 0 });
    }
  });

  // ──────────────────────────────────────────────────────────
  // 2. WAITLIST MODAL
  // ──────────────────────────────────────────────────────────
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
    $$('[data-open-modal]').forEach((b) => b.addEventListener('click', open));
    backdrop?.addEventListener('click', close);
    closeBtn?.addEventListener('click', close);
    closeSucc?.addEventListener('click', close);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });

    // Role pills — only one active
    const rolePills = $$('[data-role]');
    rolePills.forEach((p) => p.addEventListener('click', () => {
      rolePills.forEach((q) => q.classList.remove('role-active'));
      p.classList.add('role-active');
    }));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = $('#wlSubmit');
      const email  = $('#wlEmail').value.trim();
      const name   = $('#wlName').value.trim();
      const handle = $('#wlHandle').value.trim().replace(/^@+/, '');
      const role   = $$('[data-role].role-active')[0]?.dataset.role || 'creator';
      if (!email || !email.includes('@')) return showToast("That doesn't look like a valid email");

      const orig = submitBtn?.innerHTML;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Sending';
      }
      const ok = await submitWaitlist({ email, name, handle, interests: [role], source: 'modal' });
      if (submitBtn) { submitBtn.disabled = false; submitBtn.innerHTML = orig; }
      if (!ok) return showToast("Couldn't send — try again in a beat");
      formView.classList.add('hidden');
      successView.classList.remove('hidden');
      showToast("You're on the list ✦");
    });
  })();

  async function submitWaitlist(payload) {
    try {
      const r = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!r.ok) {
        if (r.status === 429) showToast('Slow down — too many tries');
        return false;
      }
      return true;
    } catch (_) { return false; }
  }

  // ──────────────────────────────────────────────────────────
  // 3. FEED  (sample posts + interactions)
  // ──────────────────────────────────────────────────────────
  const TINTS = [
    'linear-gradient(135deg, #ff0033 0%, #5a0014 100%)',
    'linear-gradient(160deg, #1a1a1a 0%, #ff0033 100%)',
    'linear-gradient(220deg, #ff1744 0%, #050505 70%)',
    'linear-gradient(135deg, #7a0019 0%, #050505 100%)',
    'linear-gradient(135deg, #ff0033 0%, #c2001f 50%, #050505 100%)',
    'linear-gradient(135deg, #050505 0%, #7a0019 100%)',
  ];

  const STORIES = [
    { name: 'aria',     letter: 'A' }, { name: 'jaden',    letter: 'J' },
    { name: 'luna',     letter: 'L' }, { name: 'kayo',     letter: 'K' },
    { name: 'reyna',    letter: 'R' }, { name: 'theo',     letter: 'T' },
    { name: 'sade',     letter: 'S' }, { name: 'kai',      letter: 'K' },
  ];

  // Sample posts — realistic content, no fake brand-deal claims or inflated stats
  const SAMPLE_POSTS = [
    { id: 'p1', name: 'aria.rose',   handle: '@aria.rose',   time: '14m', tintIdx: 0,
      label: 'Mood board · this week',
      likes: 124, comments: 8,
      caption: 'tested every red lipstick i own. the right one changes everything.',
      seedComments: [
        { name: 'kayo.fits', text: 'need the shade names' },
        { name: 'jaden',     text: 'this color combo is unreal' },
      ] },
    { id: 'p2', name: 'jaden.codes', handle: '@jaden.codes', time: '32m', tintIdx: 1,
      label: 'going full-time · what I wish I knew',
      likes: 56, comments: 4,
      caption: 'three things I would do differently. thread in the comments.',
      seedComments: [
        { name: 'luna', text: 'saving for later' },
      ] },
    { id: 'p3', name: 'luna.dnb',    handle: '@luna.dnb',    time: '1h',  tintIdx: 2,
      label: 'studio session — track preview',
      likes: 287, comments: 21,
      caption: 'late nights are paying off. preview in stories.',
      seedComments: [
        { name: 'theo',  text: 'this slaps' },
        { name: 'reyna', text: 'when does it drop' },
      ] },
    { id: 'p4', name: 'kayo.fits',   handle: '@kayo.fits',   time: '2h',  tintIdx: 3,
      label: 'Outfit dump · week 3',
      likes: 92, comments: 6,
      caption: '#3 was a steal — full sources in bio.',
      seedComments: [] },
    { id: 'p5', name: 'reyna',       handle: '@reyna',       time: '3h',  tintIdx: 4,
      label: 'Sketchbook page #214',
      likes: 41, comments: 3,
      caption: 'experimenting with red ink and patience.',
      seedComments: [] },
    { id: 'p6', name: 'theo',        handle: '@theo',        time: '5h',  tintIdx: 5,
      label: 'Quiet morning routine',
      likes: 33, comments: 2,
      caption: 'simpler than you think. promise.',
      seedComments: [] },
  ];

  const SUGGESTED = [
    { name: 'sade',    handle: '@sade',     letter: 'S' },
    { name: 'kai',     handle: '@kai',      letter: 'K' },
    { name: 'imani',   handle: '@imani.s',  letter: 'I' },
    { name: 'noah',    handle: '@noah.r',   letter: 'N' },
  ];
  const TRENDING = [
    { tag: '#brandmatch',    stat: '482 posts today' },
    { tag: '#talentagency',  stat: '361 posts today' },
    { tag: '#viralrooms',    stat: '289 posts today' },
    { tag: '#instantpayouts',stat: '174 posts today' },
  ];

  // ── Feed render ───────────────────────────────────────────
  function fmtCount(n) {
    if (n < 1000) return String(n);
    if (n < 10000) return (n / 1000).toFixed(1) + 'k';
    if (n < 1_000_000) return Math.round(n / 1000) + 'k';
    return (n / 1_000_000).toFixed(1) + 'M';
  }

  function renderStories() {
    const host = $('#feedStories');
    if (!host) return;
    STORIES.forEach((s) => {
      const a = document.createElement('a');
      a.href = '#feed';
      a.className = 'story';
      a.innerHTML = `
        <span class="story-ring">
          <span class="story-bubble" style="background: linear-gradient(135deg, rgba(255,0,51,0.6), rgba(5,5,5,0.85))">${s.letter}</span>
        </span>
        <span class="story-name">${s.name}</span>`;
      host.appendChild(a);
    });
  }

  // Each post owns a mutable state (liked, saved, comments) in this map
  const postState = {};
  SAMPLE_POSTS.forEach((p) => {
    postState[p.id] = {
      liked: false, saved: false,
      likes: p.likes, commentsOpen: false,
      comments: [...(p.seedComments || [])],
    };
  });

  function renderPost(p) {
    const tpl = $('#postTpl');
    if (!tpl) return null;
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.postId = p.id;
    const tint = TINTS[p.tintIdx % TINTS.length];

    const av = node.querySelector('.post-avatar');
    av.textContent = (p.name || '?').charAt(0).toUpperCase();
    av.style.background = tint;

    node.querySelector('.post-name').textContent = p.name;
    node.querySelector('.post-handle').textContent = p.handle;
    node.querySelector('.post-time').textContent = p.time;

    const media = node.querySelector('.post-media');
    media.style.background = tint;
    node.querySelector('.post-media-label').textContent = p.label;

    const st = postState[p.id];
    const nums = node.querySelectorAll('.num');
    nums[0].textContent = fmtCount(st.likes);
    nums[1].textContent = fmtCount(st.comments.length);

    node.querySelector('.post-caption-name').textContent = p.name;
    node.querySelector('.post-caption-text').textContent = ' ' + p.caption;

    // Pre-fill comments
    const list = node.querySelector('.comment-list');
    list.innerHTML = '';
    st.comments.forEach((c) => list.appendChild(makeCommentLi(c)));
    return node;
  }

  function makeCommentLi(c) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(c.name)}</strong>${escapeHtml(c.text)}`;
    return li;
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[m]));
  }

  function renderFeed() {
    const host = $('#feedList');
    if (!host) return;
    SAMPLE_POSTS.forEach((p) => {
      const node = renderPost(p);
      if (node) host.appendChild(node);
    });
  }

  function renderSuggested() {
    const host = $('#suggestList');
    if (!host) return;
    SUGGESTED.forEach((u, i) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="s-avatar" style="background: ${TINTS[(i + 1) % TINTS.length]}">${u.letter}</span>
        <span class="s-meta">
          <span class="s-name">${u.name}</span>
          <span class="s-handle">${u.handle}</span>
        </span>
        <button class="s-cta">Follow</button>`;
      host.appendChild(li);
      li.querySelector('.s-cta').addEventListener('click', (e) => {
        const b = e.currentTarget;
        const following = b.classList.toggle('following');
        b.textContent = following ? 'Following' : 'Follow';
      });
    });
  }
  function renderTrending() {
    const host = $('#trendList');
    if (!host) return;
    TRENDING.forEach((t) => {
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="s-avatar" style="background: linear-gradient(135deg, rgba(255,0,51,0.25), rgba(122,0,25,0.1)); color:#ff0033; font-family: 'JetBrains Mono', monospace; font-size: 14px;">#</span>
        <span class="s-meta">
          <span class="s-name">${t.tag}</span>
          <span class="s-stat">${t.stat}</span>
        </span>`;
      host.appendChild(li);
    });
  }

  // ── Feed interactions: like / save / comment / double-tap ─
  (function feedInteractions() {
    const list = $('#feedList');
    if (!list) return;

    list.addEventListener('click', (e) => {
      const article = e.target.closest('.post');
      if (!article) return;
      const id = article.dataset.postId;
      const st = postState[id];
      if (!st) return;

      const likeBtn = e.target.closest('.post-action.like');
      if (likeBtn) {
        st.liked = !st.liked;
        st.likes += st.liked ? 1 : -1;
        likeBtn.classList.toggle('liked', st.liked);
        likeBtn.querySelector('i').className = st.liked ? 'fa-solid fa-heart' : 'fa-regular fa-heart';
        likeBtn.querySelector('.num').textContent = fmtCount(st.likes);
        return;
      }
      const saveBtn = e.target.closest('.post-action.save');
      if (saveBtn) {
        st.saved = !st.saved;
        saveBtn.classList.toggle('saved', st.saved);
        saveBtn.querySelector('i').className = st.saved ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';
        return;
      }
      const commentBtn = e.target.closest('.post-action.comment');
      if (commentBtn) {
        const panel = article.querySelector('.post-comments');
        const opening = panel.classList.toggle('hidden') === false;
        if (opening) {
          panel.querySelector('.comment-input')?.focus();
        }
        return;
      }
      const shareBtn = e.target.closest('.post-action.share');
      if (shareBtn) {
        // Lightweight share: copy a fake URL to clipboard if supported
        const url = location.origin + '/feed/' + id;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).then(() => showToast('Link copied'));
        } else {
          showToast('Share link: ' + url);
        }
      }
    });

    // Double-tap to like (works on touch + desktop dblclick)
    list.addEventListener('dblclick', (e) => {
      const media = e.target.closest('.post-media');
      if (!media) return;
      const article = media.closest('.post');
      const id = article.dataset.postId;
      const st = postState[id];
      const likeBtn = article.querySelector('.post-action.like');
      if (!st.liked && likeBtn) likeBtn.click();
      const h = document.createElement('i');
      h.className = 'fa-solid fa-heart';
      h.style.cssText = 'position:absolute;inset:0;margin:auto;width:100px;height:100px;display:flex;align-items:center;justify-content:center;color:#ff0033;font-size:100px;opacity:0;filter:drop-shadow(0 0 32px rgba(255,0,51,0.8));animation:dblHeart 0.9s ease both;';
      media.appendChild(h);
      setTimeout(() => h.remove(), 900);
    });

    // Comment submission
    list.addEventListener('submit', (e) => {
      const form = e.target.closest('.comment-form');
      if (!form) return;
      e.preventDefault();
      const article = form.closest('.post');
      const id = article.dataset.postId;
      const st = postState[id];
      const input = form.querySelector('.comment-input');
      const text = input.value.trim();
      if (!text) return;
      const c = { name: 'you', text };
      st.comments.push(c);
      form.parentElement.querySelector('.comment-list').appendChild(makeCommentLi(c));
      article.querySelector('.post-action.comment .num').textContent = fmtCount(st.comments.length);
      input.value = '';
    });

    // Feed tabs (mock — visual only)
    $$('.feed-tab, .feed-nav-item').forEach((btn) => btn.addEventListener('click', (e) => {
      const group = btn.classList.contains('feed-tab') ? '.feed-tab' : '.feed-nav-item';
      $$(group).forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
    }));
  })();

  // double-tap heart keyframe (injected once, lives in synfluencer.css too)
  (function injectHeartKeyframe() {
    if (document.querySelector('#dblHeartStyle')) return;
    const s = document.createElement('style');
    s.id = 'dblHeartStyle';
    s.textContent = `@keyframes dblHeart{0%{transform:scale(0.4);opacity:0;}20%{transform:scale(1.2);opacity:1;}60%{transform:scale(1);opacity:1;}100%{transform:scale(1.4);opacity:0;}}`;
    document.head.appendChild(s);
  })();

  // ── Create-post modal ────────────────────────────────────
  (function createPostModal() {
    const modal = $('#postModal');
    if (!modal) return;
    const form  = $('#createPostForm');
    const text  = $('#postText');
    const file  = $('#postImage');
    const prev  = $('#postPreview');
    const prevImg = $('#postPreviewImg');
    const prevClr = $('#postPreviewClear');
    function open() {
      modal.classList.add('open');
      modal.classList.remove('hidden');
      document.body.style.overflow = 'hidden';
      setTimeout(() => text?.focus(), 80);
    }
    function close() {
      modal.classList.remove('open');
      modal.classList.add('hidden');
      document.body.style.overflow = '';
      form.reset();
      prev.classList.add('hidden');
      prevImg.src = '';
    }
    $('#openCreatePost')?.addEventListener('click', open);
    $('#openCreatePost2')?.addEventListener('click', open);
    $('#fabCreatePost')?.addEventListener('click', open);
    $$('[data-close-post-modal]').forEach((b) => b.addEventListener('click', close));

    file?.addEventListener('change', (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        prevImg.src = String(reader.result);
        prev.classList.remove('hidden');
      };
      reader.readAsDataURL(f);
    });
    prevClr?.addEventListener('click', () => {
      file.value = '';
      prev.classList.add('hidden');
      prevImg.src = '';
    });
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = text.value.trim();
      if (!txt) return;
      const newId = 'pNew' + Date.now();
      const tintIdx = Math.floor(Math.random() * TINTS.length);
      const post = {
        id: newId, name: 'you', handle: '@you', time: 'now',
        tintIdx, label: txt.slice(0, 80),
        likes: 0, comments: 0,
        caption: txt, seedComments: [],
      };
      postState[newId] = { liked: false, saved: false, likes: 0, comments: [], commentsOpen: false };
      // Override the media background with the uploaded image if present
      const node = renderPost(post);
      if (prevImg.src) {
        const m = node.querySelector('.post-media');
        m.style.background = '#050505';
        const img = document.createElement('img');
        img.src = prevImg.src;
        img.alt = '';
        m.insertBefore(img, m.firstChild);
        node.querySelector('.post-media-label').style.display = 'none';
      }
      $('#feedList').prepend(node);
      close();
      showToast('Posted ✦');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('open')) close();
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 4. PROFILE  (sample tiles + tabs + edit modal)
  // ──────────────────────────────────────────────────────────
  (function profile() {
    const grid = $('#profileGrid');
    const mediaGrid = $('#profileMediaGrid');
    if (grid) {
      for (let i = 0; i < 9; i++) {
        const t = document.createElement('div');
        t.className = 'profile-tile';
        t.style.background = TINTS[i % TINTS.length];
        grid.appendChild(t);
      }
    }
    if (mediaGrid) {
      for (let i = 0; i < 6; i++) {
        const t = document.createElement('div');
        t.className = 'profile-tile';
        t.style.background = TINTS[(i + 2) % TINTS.length];
        mediaGrid.appendChild(t);
      }
    }
    // Tabs
    $$('.profile-tab').forEach((tab) => tab.addEventListener('click', () => {
      const which = tab.dataset.profileTab;
      $$('.profile-tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      $$('.profile-pane').forEach((p) => p.classList.remove('active'));
      const id = ({
        posts:   'profilePosts',
        replies: 'profileReplies',
        media:   'profileMedia',
        liked:   'profileLiked',
      })[which];
      if (id) $('#' + id).classList.add('active');
    }));

    // Edit modal
    const editModal = $('#editModal');
    const editForm  = $('#editProfileForm');
    const editName  = $('#editName');
    const editHandle= $('#editHandle');
    const editBio   = $('#editBio');
    function openEdit() {
      editName.value   = $('#profileName').textContent.trim();
      editHandle.value = $('#profileHandle').textContent.trim().replace(/^@/, '');
      editBio.value    = $('#profileBio').textContent.trim();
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
      const name = editName.value.trim();
      const handle = editHandle.value.trim().replace(/^@/, '');
      const bio  = editBio.value.trim();
      if (!name || !handle) return;
      $('#profileName').textContent = name;
      $('#profileHandle').textContent = '@' + handle;
      $('#profileBio').textContent = bio;
      $('#profileLetter').textContent = name.charAt(0).toUpperCase();
      closeEdit();
      showToast('Profile updated ✦');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && editModal?.classList.contains('open')) closeEdit();
    });
  })();

  // ──────────────────────────────────────────────────────────
  // 5. MESSAGES  (sample threads + in-memory send)
  // ──────────────────────────────────────────────────────────
  const THREADS = [
    { id: 't1', name: 'aria.rose',   letter: 'A', tintIdx: 0, time: '12m', unread: 2,
      preview: 'are you in for the drop friday?',
      msgs: [
        { from: 'them', text: 'hey! you free this friday?', day: 'today' },
        { from: 'them', text: "we're doing a coordinated drop in a viral room" },
        { from: 'them', text: 'are you in for the drop friday?' },
      ] },
    { id: 't2', name: 'jaden.codes', letter: 'J', tintIdx: 1, time: '1h',  unread: 0,
      preview: 'sent the contract for review',
      msgs: [
        { from: 'them', text: 'sent the contract for review' },
        { from: 'me',   text: 'thanks — looking at it tonight' },
      ] },
    { id: 't3', name: 'luna.dnb',    letter: 'L', tintIdx: 2, time: '3h',  unread: 1,
      preview: 'the track is finished, want a listen?',
      msgs: [
        { from: 'them', text: 'the track is finished, want a listen?' },
      ] },
    { id: 't4', name: 'kayo.fits',   letter: 'K', tintIdx: 3, time: 'yesterday', unread: 0,
      preview: 'pulled the analytics — up 24%',
      msgs: [
        { from: 'them', text: 'pulled the analytics — up 24%' },
        { from: 'me',   text: 'big' },
      ] },
    { id: 't5', name: 'reyna',       letter: 'R', tintIdx: 4, time: '2d',  unread: 0,
      preview: 'see you at the meetup',
      msgs: [
        { from: 'them', text: 'see you at the meetup' },
      ] },
  ];

  let activeThread = null;

  function renderThreadList() {
    const host = $('#msgListItems');
    if (!host) return;
    host.innerHTML = '';
    THREADS.forEach((t) => {
      const li = document.createElement('li');
      li.className = 'msg-item';
      li.dataset.threadId = t.id;
      li.innerHTML = `
        <span class="msg-item-avatar" style="background: ${TINTS[t.tintIdx]}">${t.letter}</span>
        <div class="msg-item-meta">
          <div class="msg-item-name">${t.name}</div>
          <div class="msg-item-preview">${escapeHtml(t.preview)}</div>
        </div>
        <div class="msg-item-side">
          <span class="msg-item-time">${t.time}</span>
          ${t.unread ? `<span class="msg-item-badge">${t.unread}</span>` : ''}
        </div>`;
      li.addEventListener('click', () => selectThread(t.id));
      host.appendChild(li);
    });
  }

  function selectThread(id) {
    const t = THREADS.find((x) => x.id === id);
    if (!t) return;
    activeThread = t;
    $$('.msg-item').forEach((el) => el.classList.toggle('active', el.dataset.threadId === id));
    // Clear unread badge on select
    t.unread = 0;
    renderThreadList();
    $$('.msg-item').forEach((el) => el.classList.toggle('active', el.dataset.threadId === id));
    // Update header
    const head = $('#msgThreadHead');
    head.innerHTML = `
      <span class="msg-thread-avatar" style="background: ${TINTS[t.tintIdx]}">${t.letter}</span>
      <div class="msg-thread-meta">
        <span class="msg-thread-name">${t.name}</span>
        <span class="msg-thread-status">active recently</span>
      </div>`;
    // Render messages
    const body = $('#msgThreadBody');
    body.innerHTML = '';
    let lastDay = null;
    t.msgs.forEach((m) => {
      if (m.day && m.day !== lastDay) {
        lastDay = m.day;
        const div = document.createElement('div');
        div.className = 'msg-day-divider';
        div.textContent = m.day;
        body.appendChild(div);
      }
      const b = document.createElement('div');
      b.className = 'msg-bubble ' + (m.from === 'me' ? 'from-me' : 'from-them');
      b.textContent = m.text;
      body.appendChild(b);
    });
    // Scroll to bottom
    body.scrollTop = body.scrollHeight;
    setTimeout(() => $('#msgSendInput')?.focus(), 80);
  }

  (function messages() {
    const form  = $('#msgSendForm');
    const input = $('#msgSendInput');
    if (!form) return;
    renderThreadList();
    selectThread('t1');
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text || !activeThread) return;
      activeThread.msgs.push({ from: 'me', text });
      activeThread.preview = text;
      activeThread.time = 'now';
      const body = $('#msgThreadBody');
      const b = document.createElement('div');
      b.className = 'msg-bubble from-me';
      b.textContent = text;
      body.appendChild(b);
      body.scrollTop = body.scrollHeight;
      input.value = '';
      // Lightweight auto-reply ~1s later
      setTimeout(() => {
        const reply = pickReply();
        activeThread.msgs.push({ from: 'them', text: reply });
        activeThread.preview = reply;
        const r = document.createElement('div');
        r.className = 'msg-bubble from-them';
        r.textContent = reply;
        body.appendChild(r);
        body.scrollTop = body.scrollHeight;
        renderThreadList();
        $$('.msg-item').forEach((el) => el.classList.toggle('active', el.dataset.threadId === activeThread.id));
      }, 900 + Math.random() * 700);
    });
  })();

  function pickReply() {
    const replies = [
      'on it ✦',
      'noted — let me think',
      'love that',
      'send me a time',
      'going to call you in a sec',
      'sounds good',
    ];
    return replies[Math.floor(Math.random() * replies.length)];
  }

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
      if (!email.includes('@')) {
        errBox.textContent = 'That email looks off.';
        errBox.hidden = false;
        return;
      }
      const orig = submit.innerHTML;
      submit.disabled = true;
      submit.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i><span> Sending</span>';
      // Simulate network — show the success state. (Wire to /api/contact later.)
      setTimeout(() => {
        submit.disabled = false;
        submit.innerHTML = orig;
        // Hide the form fields, show success
        $$('.contact-form > .auth-field, .contact-form > #contactSubmit, .contact-form > #contactError').forEach((el) => el.classList.add('hidden'));
        success.classList.remove('hidden');
      }, 700);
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
  // ──────────────────────────────────────────────────────────
  (function appBanner() {
    const banner = $('#appBanner');
    if (!banner) return;
    try { if (localStorage.getItem('app-banner-dismissed') === '1') return; } catch (_) {}
    const ua = navigator.userAgent || '';
    const isAndroid = /android/i.test(ua);
    const isIOS = /iphone|ipad|ipod/i.test(ua) ||
                  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const cta = $('#appBannerCta');
    if (cta) {
      const i = cta.querySelector('i');
      if (isAndroid) {
        cta.href = 'https://play.google.com/store/apps/details?id=app.synfluencers';
        if (i) i.className = 'fa-brands fa-google-play';
      } else if (isIOS) {
        cta.href = 'https://apps.apple.com/app/synfluencers/id000000000';
        if (i) i.className = 'fa-brands fa-apple';
      }
    }
    setTimeout(() => banner.classList.add('show'), 1500);
    $('#appBannerClose')?.addEventListener('click', () => {
      banner.classList.remove('show');
      try { localStorage.setItem('app-banner-dismissed', '1'); } catch (_) {}
    });
  })();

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

  // ──────────────────────────────────────────────────────────
  // 10. INITIAL DATA RENDER
  // ──────────────────────────────────────────────────────────
  renderStories();
  renderFeed();
  renderSuggested();
  renderTrending();
})();
