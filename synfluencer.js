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
    const target = document.getElementById('view-' + name);
    if (target) target.classList.add('active');
    // Highlight the matching nav link (top nav + any sidebar)
    $$('.nav-link').forEach((l) => {
      l.classList.toggle('active', l.dataset.nav === name);
    });
    // Always scroll to top — feels like a real page transition
    window.scrollTo(0, 0);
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
  document.addEventListener('click', (e) => {
    const link = e.target.closest('[data-nav]');
    if (!link) return;
    const target = link.dataset.nav;
    if (!target || !VIEWS.includes(target)) return;
    e.preventDefault();
    if (location.hash.replace(/^#/, '') === target) {
      // Already on this view — re-show + scroll up
      showView(target);
    } else {
      location.hash = '#' + target;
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
  const PROFILE_KEY = 'synfluencer:profile';

  const DEFAULT_PROFILE = {
    name:   '',                 // shown above posts; falls back to 'You'
    handle: '',                 // shown as @handle; falls back to '@you'
    bio:    '',                 // shown on profile view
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
      return Array.isArray(arr) ? arr : [];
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
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (m) => ({
      '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
    }[m]));
  }

  function makeCommentLi(c) {
    const li = document.createElement('li');
    li.innerHTML = `<strong>${escapeHtml(c.author || profileName())}</strong>${escapeHtml(' ' + c.text)}`;
    return li;
  }

  // Build a single post card from a post object
  function renderPost(p, idx) {
    const tpl = $('#postTpl');
    if (!tpl) return null;
    const node = tpl.content.firstElementChild.cloneNode(true);
    node.dataset.postId = p.id;
    const tint = TINTS[idx % TINTS.length];

    const av = node.querySelector('.post-avatar');
    av.textContent = profileLetter();
    av.style.background = tint;

    node.querySelector('.post-name').textContent   = profileName();
    node.querySelector('.post-handle').textContent = profileHandle();
    node.querySelector('.post-time').textContent   = relTime(p.createdAt || Date.now());

    const media = node.querySelector('.post-media');
    if (p.image) {
      media.style.background = '#050505';
      const img = document.createElement('img');
      img.src = p.image;
      img.alt = '';
      media.insertBefore(img, media.firstChild);
      // Hide the gradient label when there's a real image
      node.querySelector('.post-media-label').style.display = 'none';
    } else {
      media.style.background = tint;
      node.querySelector('.post-media-label').textContent = p.text || '';
    }

    const nums = node.querySelectorAll('.num');
    nums[0].textContent = fmtCount(p.likes || 0);
    nums[1].textContent = fmtCount((p.comments || []).length);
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

    node.querySelector('.post-caption-name').textContent = profileName();
    node.querySelector('.post-caption-text').textContent = ' ' + (p.text || '');

    const list = node.querySelector('.comment-list');
    list.innerHTML = '';
    (p.comments || []).forEach((c) => list.appendChild(makeCommentLi(c)));
    return node;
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

  // ── Feed interactions: like / save / comment / share / double-tap
  (function feedInteractions() {
    const list = $('#feedList');
    if (!list) return;

    list.addEventListener('click', (e) => {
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
        return;
      }
      const saveBtn = e.target.closest('.post-action.save');
      if (saveBtn) {
        p.saved = !p.saved;
        saveBtn.classList.toggle('saved', p.saved);
        saveBtn.querySelector('i').className = p.saved ? 'fa-solid fa-bookmark' : 'fa-regular fa-bookmark';
        savePosts(posts);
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
        // Lightweight options: delete your own post
        if (confirm('Delete this post?')) {
          posts = posts.filter((x) => x.id !== id);
          savePosts(posts);
          renderFeed();
          updateProfileStats();
          showToast('Post deleted');
        }
        return;
      }
    });

    // Double-tap to like
    list.addEventListener('dblclick', (e) => {
      const media = e.target.closest('.post-media');
      if (!media) return;
      const article = media.closest('.post');
      const p = findPost(article.dataset.postId);
      const likeBtn = article.querySelector('.post-action.like');
      if (p && !p.liked && likeBtn) likeBtn.click();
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

    // Feed tabs (visual only — only home has content today)
    $$('.feed-tab, .feed-nav-item').forEach((btn) => btn.addEventListener('click', () => {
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

  // ── Create-post modal (writes to localStorage) ──────────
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
    $('#postPreview')?.classList.add('hidden');
    const img = $('#postPreviewImg');
    if (img) img.src = '';
  }

  (function createPostModal() {
    const modal = $('#postModal');
    if (!modal) return;
    const form  = $('#createPostForm');
    const text  = $('#postText');
    const file  = $('#postImage');
    const prev  = $('#postPreview');
    const prevImg = $('#postPreviewImg');
    const prevClr = $('#postPreviewClear');

    $('#openCreatePost')?.addEventListener('click', openCreatePost);
    $('#fabCreatePost')?.addEventListener('click', openCreatePost);
    $$('[data-close-post-modal]').forEach((b) => b.addEventListener('click', closeCreatePost));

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
      if (!txt && !prevImg.src) {
        showToast('Add a thought or a photo first');
        return;
      }
      const newPost = {
        id: 'p_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        text: txt,
        image: prevImg.src || null,
        createdAt: Date.now(),
        liked: false, saved: false,
        likes: 0,
        comments: [],
      };
      posts.unshift(newPost);
      savePosts(posts);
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
  }
  function updateProfileStats() {
    $('#statPosts')     && ($('#statPosts').textContent     = String(posts.length));
    $('#statFollowers') && ($('#statFollowers').textContent = '0');
    $('#statFollowing') && ($('#statFollowing').textContent = '0');
  }

  function renderProfileGrid() {
    const grid      = $('#profileGrid');
    const mediaGrid = $('#profileMediaGrid');
    if (grid) {
      grid.innerHTML = '';
      const owned = posts.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (!owned.length) {
        grid.outerHTML = `<div class="profile-empty profile-empty-cta">
          <p>You haven't posted yet.</p>
          <button class="cta-glow" data-action="create-post" style="margin-top:10px;display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border-radius:999px;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:white;">
            <i class="fa-solid fa-plus"></i><span>Create a post</span>
          </button>
        </div>`;
      } else {
        owned.forEach((p, i) => {
          const t = document.createElement('div');
          t.className = 'profile-tile';
          if (p.image) {
            t.style.background = '#050505';
            const img = document.createElement('img');
            img.src = p.image;
            img.alt = '';
            img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
            t.appendChild(img);
          } else {
            t.style.background = TINTS[i % TINTS.length];
            const label = document.createElement('span');
            label.style.cssText = 'position:absolute;inset:auto 10px 10px;padding:6px 10px;border-radius:8px;background:rgba(5,5,5,0.6);color:#f5f5f5;font-size:11px;line-height:1.3;font-weight:600;';
            label.textContent = (p.text || '').slice(0, 60);
            t.style.position = 'relative';
            t.appendChild(label);
          }
          grid.appendChild(t);
        });
      }
    }
    if (mediaGrid) {
      mediaGrid.innerHTML = '';
      const onlyMedia = posts.filter((p) => p.image).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      if (!onlyMedia.length) {
        const empty = document.createElement('div');
        empty.className = 'profile-empty';
        empty.textContent = 'No photos yet.';
        mediaGrid.parentElement.insertBefore(empty, mediaGrid);
        mediaGrid.remove();
      } else {
        onlyMedia.forEach((p) => {
          const t = document.createElement('div');
          t.className = 'profile-tile';
          t.style.background = '#050505';
          const img = document.createElement('img');
          img.src = p.image;
          img.alt = '';
          img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
          t.appendChild(img);
          mediaGrid.appendChild(t);
        });
      }
    }
  }

  (function profile() {
    applyProfileToDom();
    updateProfileStats();
    renderProfileGrid();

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

    // Edit modal — wired to profile object + localStorage
    const editModal = $('#editModal');
    const editForm  = $('#editProfileForm');
    const editName  = $('#editName');
    const editHandle= $('#editHandle');
    const editBio   = $('#editBio');
    function openEdit() {
      editName.value   = profile.name   || '';
      editHandle.value = profile.handle || '';
      editBio.value    = profile.bio    || '';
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
      const name   = editName.value.trim();
      const handle = editHandle.value.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9_.]/g, '');
      const bio    = editBio.value.trim();
      profile = { name, handle, bio };
      saveProfile(profile);
      applyProfileToDom();
      // Avatar in feed posts also reflects the new name → re-render
      renderFeed();
      renderProfileGrid();
      closeEdit();
      showToast('Profile saved ✦');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && editModal?.classList.contains('open')) closeEdit();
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
  // 10. INITIAL RENDER  (no sample data — read from localStorage)
  // ──────────────────────────────────────────────────────────
  renderFeed();
  applyProfileToDom();
  updateProfileStats();
  renderProfileGrid();
})();
