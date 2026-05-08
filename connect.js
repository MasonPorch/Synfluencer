/* ==========================================================================
   Connect — vanilla JS
   - mock data (users, posts, trending, communities, notifications)
   - SPA-style page routing via [data-page] buttons
   - tab strips with sliding gradient underline
   - post rendering + interactions (reply, repost, like, bookmark, share)
   - double-click heart-burst
   - infinite scroll (IntersectionObserver)
   - compose modal with character-count progress ring
   - toast notifications
   ========================================================================== */
(function () {
  'use strict';

  /* ───────── Mock data ───────── */
  const me = {
    name: 'Mason Porch',
    handle: 'masonp',
    avatar: 'https://i.pravatar.cc/200?img=33',
  };

  const PEOPLE = [
    { name: 'Saigon Iverson', handle: 'saigon',     avatar: 'https://randomuser.me/api/portraits/women/44.jpg', verified: true  },
    { name: 'Mikey Chen',     handle: 'mikeyc',     avatar: 'https://randomuser.me/api/portraits/men/32.jpg',   verified: true  },
    { name: 'Aria Sato',      handle: 'aria.codes', avatar: 'https://randomuser.me/api/portraits/women/65.jpg', verified: false },
    { name: 'Kai Romano',     handle: 'kairomano',  avatar: 'https://randomuser.me/api/portraits/men/85.jpg',   verified: true  },
    { name: 'Camila Vega',    handle: 'camilav',    avatar: 'https://randomuser.me/api/portraits/women/12.jpg', verified: false },
    { name: 'Theo Nakamura',  handle: 'theo_n',     avatar: 'https://randomuser.me/api/portraits/men/77.jpg',   verified: true  },
    { name: 'Iris Bloom',     handle: 'iris',       avatar: 'https://randomuser.me/api/portraits/women/22.jpg', verified: false },
    { name: 'Jack Hadley',    handle: 'jackh',      avatar: 'https://randomuser.me/api/portraits/men/42.jpg',   verified: false },
    { name: 'Zara Patel',     handle: 'zara',       avatar: 'https://randomuser.me/api/portraits/women/68.jpg', verified: true  },
  ];

  const POSTS_SEED = [
    { user: 0, time: '2m',  text: "shipped a thing tonight. 12 hour focus block, no notifications, just signal. the difference between hard work and obsessive work is whether you stop when the timer goes off.", likes: 1284, replies: 84,  reposts: 156,  images: ['https://picsum.photos/seed/connect1/1200/700'] },
    { user: 1, time: '7m',  text: "unpopular take: the best UI in 2025 is no UI. lower the surface area until what remains feels inevitable.", likes: 922,  replies: 142, reposts: 88 },
    { user: 2, time: '14m', text: "morning rituals are just procrastination dressed in linen. ship before you stretch.", likes: 437,  replies: 28,  reposts: 41 },
    { user: 3, time: '23m', text: "three years on this thread, one quiet message away from the most important opportunity of my career. networks compound.", likes: 2390, replies: 312, reposts: 410 },
    { user: 4, time: '38m', text: "just dropped the new mixtape. recorded in a hotel room in tokyo at 3am with a single ribbon mic and the city humming through the windows.", likes: 6820, replies: 504, reposts: 1100, images: ['https://picsum.photos/seed/connect2/1200/700','https://picsum.photos/seed/connect3/1200/700','https://picsum.photos/seed/connect4/1200/700'] },
    { user: 5, time: '1h',  text: "building in public update — Connect crossed 100K daily actives this morning. thank you for trusting us with your attention. we will not waste it.", likes: 12400, replies: 891, reposts: 2103 },
    { user: 6, time: '2h',  text: "design tip: shadows tell stories. flat = clinical. lifted = inviting. floating = magical. respect the elevation hierarchy.", likes: 561,  replies: 47,  reposts: 92 },
    { user: 7, time: '3h',  text: "someone bring back the long-form internet. tiny essays. hand-curated links. weird side projects you only tell strangers about.", likes: 1980, replies: 244, reposts: 489 },
    { user: 8, time: '4h',  text: "pov: it is 6am, the kettle is on, the kids are still asleep, and your todo list has only one thing on it: read.", likes: 740, replies: 56, reposts: 73, images: ['https://picsum.photos/seed/connect5/1200/700'] },
    { user: 1, time: '5h',  text: "hot take from a former growth lead: the metric that actually correlates with retention is \"time spent thinking about your product when not using it\". chase that.", likes: 1840, replies: 211, reposts: 388 },
    { user: 3, time: '6h',  text: "video preview: studio diaries ep. 04 — building the magnetic levitation cube prototype.", likes: 4290, replies: 401, reposts: 762, video: 'https://picsum.photos/seed/connect-vid/1200/700' },
    { user: 0, time: '8h',  text: "remember when websites felt like rooms? when each page had a temperature? we have to bring that back.", likes: 3120, replies: 387, reposts: 614 },
  ];

  const TRENDING = [
    { tag: '#cinematicweb',    posts: '128K',  cat: 'Tech',     accent: 'from-electric to-violet'      },
    { tag: 'GPT-Studio',       posts: '92.4K', cat: 'AI',       accent: 'from-violet to-fuchsia'       },
    { tag: 'tokyo-after-dark', posts: '54.8K', cat: 'Music',    accent: 'from-fuchsia to-electric'     },
    { tag: '#deepfocus',       posts: '38.2K', cat: 'Wellness', accent: 'from-electric/80 to-violet/80'},
    { tag: 'Synfluencer',      posts: '21.3K', cat: 'Creator',  accent: 'from-violet to-electric'      },
    { tag: '#100daysofship',   posts: '14.7K', cat: 'Build',    accent: 'from-fuchsia to-violet'       },
  ];

  const COMMUNITIES = [
    { name: 'Cinematic UI',     members: '24.8K', color: 'from-electric to-violet'   },
    { name: 'Studio Notes',     members: '12.1K', color: 'from-violet to-fuchsia'    },
    { name: 'Builders & Coffee',members: '38.4K', color: 'from-fuchsia to-electric'  },
    { name: 'Long-form Web',    members: '8.7K',  color: 'from-electric to-fuchsia'  },
  ];

  const NOTIFICATIONS = [
    { type: 'like',    user: 0, text: 'liked your post about cinematic UI',                                                  time: '3m',  mentioned: false },
    { type: 'follow',  user: 4, text: 'started following you',                                                                time: '14m', mentioned: false },
    { type: 'repost',  user: 2, text: 'reposted your thought',                                                                time: '32m', mentioned: false },
    { type: 'mention', user: 5, text: 'mentioned you: "absolutely cooked. @masonp built the tone system end to end."',        time: '1h',  mentioned: true  },
    { type: 'like',    user: 7, text: 'and 3 others liked your reply',                                                        time: '2h',  mentioned: false },
    { type: 'reply',   user: 1, text: 'replied: "this hits"',                                                                 time: '4h',  mentioned: false },
    { type: 'mention', user: 3, text: 'mentioned you in a thread',                                                            time: '6h',  mentioned: true  },
    { type: 'like',    user: 8, text: 'liked your photo',                                                                     time: '11h', mentioned: false },
  ];

  /* ───────── State ───────── */
  const state = {
    page: 'home',
    feed: 'for-you',
    notif: 'all',
    prof: 'posts',
    posts: POSTS_SEED.map(function (p, i) {
      return Object.assign({ id: i, liked: false, reposted: false, bookmarked: false }, p);
    }),
  };

  /* ───────── DOM helpers ───────── */
  const $  = function (sel, root) { return (root || document).querySelector(sel); };
  const $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function fmt(n) { return n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'K' : String(n); }
  function el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

  function showToast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.style.opacity = '1';
    t.style.transform = 'translate(-50%, 0)';
    clearTimeout(t._t);
    t._t = setTimeout(function () {
      t.style.opacity = '0';
      t.style.transform = 'translate(-50%, 12px)';
    }, 1800);
  }

  /* ───────── My avatars ───────── */
  ['#meAvatar', '#composerAvatar', '#modalAvatar', '#profileAvatar'].forEach(function (sel) {
    const n = $(sel);
    if (n) n.src = me.avatar;
  });

  /* ───────── Routing ───────── */
  function setPage(name) {
    state.page = name;
    $$('.page').forEach(function (p) {
      p.classList.toggle('active', p.id === 'page-' + name);
    });
    $$('[data-page]').forEach(function (b) {
      const isActive = b.dataset.page === name;
      if (b.classList.contains('nav-link')) b.classList.toggle('active', isActive);
      if (b.classList.contains('bottom-nav-btn')) {
        b.classList.toggle('text-electric', isActive);
        b.classList.toggle('text-zinc-500', !isActive);
      }
    });
    const titles = {
      home: 'Home', explore: 'Explore', notifications: 'Notifications',
      messages: 'Messages', bookmarks: 'Bookmarks',
      communities: 'Communities', profile: 'Profile',
    };
    const pt = $('#pageTitle');
    if (pt) pt.textContent = titles[name] || 'Connect';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  $$('[data-page]').forEach(function (b) {
    b.addEventListener('click', function () { setPage(b.dataset.page); });
  });

  /* ───────── Tab strips ───────── */
  function moveIndicator(tabsSel, indicatorSel, activeBtn) {
    const indicator = $(indicatorSel);
    const tabs = $$(tabsSel);
    const idx = tabs.indexOf(activeBtn);
    if (idx === -1 || !indicator) return;
    const w = 100 / tabs.length;
    indicator.style.left  = (idx * w) + '%';
    indicator.style.width = w + '%';
  }
  function bindTabs(tabsSel, indicatorSel, dataKey, onChange) {
    const tabs = $$(tabsSel);
    tabs.forEach(function (b) {
      b.addEventListener('click', function () {
        tabs.forEach(function (t) {
          t.classList.toggle('active', t === b);
          t.classList.toggle('text-zinc-500', t !== b);
          t.classList.toggle('text-white', t === b);
        });
        moveIndicator(tabsSel, indicatorSel, b);
        if (onChange) onChange(b.dataset[dataKey]);
      });
    });
    const init = tabs.find(function (t) { return t.classList.contains('active'); }) || tabs[0];
    if (init) moveIndicator(tabsSel, indicatorSel, init);
  }
  bindTabs('.feed-tab',    '#feedTabIndicator',    'feed', function (v) { state.feed  = v; renderPosts(); });
  bindTabs('.notif-tab',   '#notifTabIndicator',   'notif', function (v) { state.notif = v; renderNotifications(); });
  bindTabs('.profile-tab', '#profileTabIndicator', 'prof', function (v) { state.prof  = v; renderProfile(); });

  /* ───────── Render: posts ───────── */
  function postCard(p) {
    const u = PEOPLE[p.user];
    let media = '';
    if (p.images && p.images.length > 1) {
      media = '<div class="mt-3 -mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto pb-1 px-1">' +
        p.images.map(function (src) {
          return '<img src="' + src + '" alt="" class="snap-center h-72 w-[85%] flex-shrink-0 rounded-2xl object-cover ring-1 ring-white/5" />';
        }).join('') +
      '</div>';
    } else if (p.images && p.images[0]) {
      media = '<img src="' + p.images[0] + '" alt="" class="mt-3 h-auto max-h-[34rem] w-full rounded-2xl object-cover ring-1 ring-white/5" />';
    } else if (p.video) {
      media = '<div class="relative mt-3 overflow-hidden rounded-2xl ring-1 ring-white/5">' +
        '<img src="' + p.video + '" alt="" class="h-auto max-h-[34rem] w-full object-cover" />' +
        '<button class="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md transition hover:scale-110">' +
          '<i class="fa-solid fa-play text-xl"></i>' +
        '</button>' +
        '<span class="absolute bottom-3 right-3 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold">3:42</span>' +
      '</div>';
    }

    const verified = u.verified ? '<i class="fa-solid fa-circle-check text-[12px] text-electric"></i>' : '';

    return el(
      '<article class="post-card relative px-5 py-4 transition hover:bg-white/[0.02]" data-id="' + p.id + '">' +
        '<div class="flex gap-3">' +
          '<img src="' + u.avatar + '" alt="" class="h-12 w-12 rounded-full object-cover ring-2 ring-white/5" />' +
          '<div class="min-w-0 flex-1">' +
            '<div class="flex items-center gap-1.5 text-sm">' +
              '<span class="font-semibold">' + u.name + '</span>' +
              verified +
              '<span class="text-zinc-500">@' + u.handle + '</span>' +
              '<span class="text-zinc-600">·</span>' +
              '<span class="text-zinc-500">' + p.time + '</span>' +
              '<button class="ml-auto h-7 w-7 rounded-full text-zinc-500 transition hover:bg-white/5 hover:text-white"><i class="fa-solid fa-ellipsis"></i></button>' +
            '</div>' +
            '<p class="mt-1 whitespace-pre-wrap text-[15px] leading-snug text-zinc-100">' + p.text + '</p>' +
            media +
            '<div class="mt-3 flex max-w-md items-center justify-between text-zinc-500">' +
              '<button class="action-btn group flex items-center gap-2 rounded-full px-2 py-1 transition hover:bg-electric/10 hover:text-electric" data-act="reply">' +
                '<i class="fa-regular fa-comment"></i><span class="text-xs">' + fmt(p.replies) + '</span>' +
              '</button>' +
              '<button class="action-btn group flex items-center gap-2 rounded-full px-2 py-1 transition hover:bg-emerald-500/10 hover:text-emerald-400 ' + (p.reposted ? 'text-emerald-400' : '') + '" data-act="repost">' +
                '<i class="fa-solid fa-retweet"></i><span class="text-xs">' + fmt(p.reposts) + '</span>' +
              '</button>' +
              '<button class="action-btn like-btn group flex items-center gap-2 rounded-full px-2 py-1 transition hover:bg-pink-500/10 hover:text-pink-400 ' + (p.liked ? 'like-active' : '') + '" data-act="like">' +
                '<i class="' + (p.liked ? 'fa-solid' : 'fa-regular') + ' fa-heart"></i><span class="text-xs">' + fmt(p.likes) + '</span>' +
              '</button>' +
              '<button class="action-btn group flex items-center gap-2 rounded-full px-2 py-1 transition hover:bg-violet-500/10 hover:text-violet-400" data-act="bookmark">' +
                '<i class="' + (p.bookmarked ? 'fa-solid' : 'fa-regular') + ' fa-bookmark"></i>' +
              '</button>' +
              '<button class="action-btn group flex items-center gap-2 rounded-full px-2 py-1 transition hover:bg-white/5 hover:text-white" data-act="share">' +
                '<i class="fa-solid fa-arrow-up-from-bracket"></i>' +
              '</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<span class="heart-burst" aria-hidden="true">❤</span>' +
      '</article>'
    );
  }

  function renderPosts() {
    const list = state.feed === 'for-you' ? state.posts : state.posts.slice(0, 6);
    const c = $('#postsContainer');
    if (!c) return;
    c.innerHTML = '';
    list.forEach(function (p) { c.appendChild(postCard(p)); });
    bindPostInteractions();
  }

  function bindPostInteractions() {
    $$('.post-card').forEach(function (card) {
      const id = +card.dataset.id;
      const post = state.posts.find(function (p) { return p.id === id; });
      if (!post) return;
      card.addEventListener('dblclick', function () {
        if (!post.liked) toggleLike(card, post);
        burstHeart(card);
      });
      $$('.action-btn', card).forEach(function (btn) {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          const act = btn.dataset.act;
          if (act === 'like')        toggleLike(card, post, btn);
          else if (act === 'repost') toggleRepost(post, btn);
          else if (act === 'bookmark') toggleBookmark(post, btn);
          else if (act === 'reply')  showToast('Replies coming soon');
          else if (act === 'share') {
            try { navigator.clipboard.writeText('https://connect.app/' + PEOPLE[post.user].handle + '/' + post.id); } catch (_) {}
            showToast('Link copied');
          }
        });
      });
    });
  }

  function toggleLike(card, post, btn) {
    post.liked = !post.liked;
    post.likes += post.liked ? 1 : -1;
    const b  = btn || card.querySelector('[data-act="like"]');
    const ic = b.querySelector('i');
    const ct = b.querySelector('span');
    ic.classList.toggle('fa-solid', post.liked);
    ic.classList.toggle('fa-regular', !post.liked);
    b.classList.toggle('like-active', post.liked);
    if (ct) ct.textContent = fmt(post.likes);
  }

  function toggleRepost(post, btn) {
    post.reposted = !post.reposted;
    post.reposts += post.reposted ? 1 : -1;
    btn.classList.toggle('text-emerald-400', post.reposted);
    btn.querySelector('span').textContent = fmt(post.reposts);
    showToast(post.reposted ? 'Reposted' : 'Removed repost');
  }

  function toggleBookmark(post, btn) {
    post.bookmarked = !post.bookmarked;
    const ic = btn.querySelector('i');
    ic.classList.toggle('fa-solid', post.bookmarked);
    ic.classList.toggle('fa-regular', !post.bookmarked);
    btn.classList.toggle('text-violet-400', post.bookmarked);
    showToast(post.bookmarked ? 'Saved to bookmarks' : 'Removed from bookmarks');
  }

  function burstHeart(card) {
    const burst = card.querySelector('.heart-burst');
    if (!burst) return;
    burst.classList.remove('on');
    void burst.offsetWidth; // restart animation
    burst.classList.add('on');
    setTimeout(function () { burst.classList.remove('on'); }, 800);
  }

  /* ───────── Infinite scroll (simulated) ───────── */
  const sentinel = $('#loadMoreSentinel');
  if (sentinel && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && state.page === 'home') {
          const startId = state.posts.length;
          const more = POSTS_SEED.slice(0, 6).map(function (p, i) {
            return Object.assign({}, p, {
              id: startId + i,
              liked: false,
              reposted: false,
              bookmarked: false,
              time: parseInt(p.time, 10) + 'd',
            });
          });
          state.posts.push.apply(state.posts, more);
          const c = $('#postsContainer');
          more.forEach(function (p) { c.appendChild(postCard(p)); });
          bindPostInteractions();
        }
      });
    }, { rootMargin: '600px' });
    io.observe(sentinel);
  }

  /* ───────── Render: trending / right rail ───────── */
  function renderRightRail() {
    const mini = $('#trendingMini');
    if (mini) {
      mini.innerHTML = TRENDING.slice(0, 4).map(function (t, i) {
        return '<button class="block w-full px-5 py-3 text-left transition hover:bg-white/5">' +
          '<div class="text-[11px] text-zinc-500">' + (i + 1) + ' · Trending in ' + t.cat + '</div>' +
          '<div class="text-sm font-bold">' + t.tag + '</div>' +
          '<div class="text-[11px] text-zinc-500">' + t.posts + ' posts</div>' +
        '</button>';
      }).join('');
    }
    const wto = $('#whoToFollow');
    if (wto) {
      wto.innerHTML = PEOPLE.slice(0, 4).map(function (p) {
        const v = p.verified ? '<i class="fa-solid fa-circle-check text-[11px] text-electric"></i>' : '';
        return '<div class="flex items-center gap-3 px-5 py-3">' +
          '<img src="' + p.avatar + '" class="h-11 w-11 rounded-full object-cover" />' +
          '<div class="min-w-0 flex-1 leading-tight">' +
            '<div class="flex items-center gap-1 text-sm font-semibold truncate">' + p.name + ' ' + v + '</div>' +
            '<div class="text-xs text-zinc-500 truncate">@' + p.handle + '</div>' +
          '</div>' +
          '<button class="rounded-full bg-white px-3 py-1 text-xs font-semibold text-black transition hover:bg-zinc-200">Follow</button>' +
        '</div>';
      }).join('');
    }
  }

  function renderTrendingGrid() {
    const grid = $('#trendingGrid');
    if (!grid) return;
    grid.innerHTML = TRENDING.map(function (t) {
      return '<button class="group relative overflow-hidden rounded-3xl p-5 text-left ring-1 ring-white/5 transition hover:scale-[1.01]">' +
        '<div class="absolute inset-0 bg-gradient-to-br ' + t.accent + ' opacity-90"></div>' +
        '<div class="absolute inset-0 bg-gradient-to-tr from-black/60 via-black/20 to-transparent"></div>' +
        '<div class="relative">' +
          '<div class="text-[11px] uppercase tracking-widest text-white/80">' + t.cat + '</div>' +
          '<div class="mt-2 text-2xl font-bold">' + t.tag + '</div>' +
          '<div class="mt-1 text-sm text-white/85">' + t.posts + ' posts</div>' +
        '</div>' +
        '<i class="fa-solid fa-arrow-right absolute right-5 top-5 text-white/80 transition group-hover:translate-x-0.5"></i>' +
      '</button>';
    }).join('');
  }

  function renderExploreUsers() {
    const grid = $('#exploreUsers');
    if (!grid) return;
    grid.innerHTML = PEOPLE.slice(0, 6).map(function (p) {
      const v = p.verified ? '<i class="fa-solid fa-circle-check text-[11px] text-electric"></i>' : '';
      return '<div class="flex items-center gap-3 rounded-3xl bg-card p-4 ring-1 ring-white/5">' +
        '<img src="' + p.avatar + '" class="h-12 w-12 rounded-full object-cover" />' +
        '<div class="min-w-0 flex-1">' +
          '<div class="flex items-center gap-1 text-sm font-semibold truncate">' + p.name + ' ' + v + '</div>' +
          '<div class="text-xs text-zinc-500 truncate">@' + p.handle + '</div>' +
        '</div>' +
        '<button class="rounded-full bg-gradient-to-r from-electric to-violet px-3 py-1 text-xs font-semibold transition hover:scale-105">Follow</button>' +
      '</div>';
    }).join('');
  }

  function renderCommunities() {
    const html = COMMUNITIES.map(function (c) {
      return '<div class="overflow-hidden rounded-3xl ring-1 ring-white/5">' +
        '<div class="h-20 bg-gradient-to-br ' + c.color + '"></div>' +
        '<div class="bg-card p-4">' +
          '<div class="font-semibold">' + c.name + '</div>' +
          '<div class="text-xs text-zinc-500">' + c.members + ' members</div>' +
          '<button class="mt-3 rounded-full bg-white/5 px-3 py-1 text-xs font-semibold ring-1 ring-white/10 transition hover:bg-white/10">Join</button>' +
        '</div>' +
      '</div>';
    }).join('');
    const a = $('#exploreCommunities'); if (a) a.innerHTML = html;
    const b = $('#myCommunities');      if (b) b.innerHTML = html;
  }

  /* ───────── Render: notifications ───────── */
  function notifIcon(type) {
    switch (type) {
      case 'like':    return '<i class="fa-solid fa-heart text-pink-500"></i>';
      case 'follow':  return '<i class="fa-solid fa-user-plus text-electric"></i>';
      case 'repost':  return '<i class="fa-solid fa-retweet text-emerald-400"></i>';
      case 'reply':   return '<i class="fa-solid fa-comment text-violet"></i>';
      case 'mention': return '<i class="fa-solid fa-at text-fuchsia"></i>';
    }
    return '';
  }
  function renderNotifications() {
    const list = state.notif === 'mentions'
      ? NOTIFICATIONS.filter(function (n) { return n.mentioned; })
      : NOTIFICATIONS;
    const c = $('#notificationsContainer');
    if (!c) return;
    if (!list.length) {
      c.innerHTML = '<div class="px-5 py-10 text-center text-zinc-500">No mentions yet.</div>';
      return;
    }
    c.innerHTML = list.map(function (n) {
      const u = PEOPLE[n.user];
      return '<div class="flex gap-4 px-5 py-4 transition hover:bg-white/[0.02]">' +
        '<div class="mt-1 w-7 text-center text-lg">' + notifIcon(n.type) + '</div>' +
        '<div class="flex-1">' +
          '<img src="' + u.avatar + '" class="mb-2 h-10 w-10 rounded-full object-cover" />' +
          '<div class="text-sm leading-snug"><b>' + u.name + '</b> <span class="text-zinc-400">' + n.text + '</span></div>' +
          '<div class="mt-0.5 text-xs text-zinc-500">' + n.time + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  /* ───────── Render: profile ───────── */
  function renderProfile() {
    const grid = $('#profileGrid');
    if (!grid) return;
    if (state.prof === 'media') {
      grid.className = 'grid grid-cols-3 gap-1 p-1 sm:gap-2 sm:p-2';
      const mediaPosts = state.posts.filter(function (p) { return p.images || p.video; }).slice(0, 9);
      grid.innerHTML = mediaPosts.map(function (p) {
        const src = (p.images && p.images[0]) || p.video;
        return '<div class="group relative aspect-square overflow-hidden rounded-2xl ring-1 ring-white/5">' +
          '<img src="' + src + '" alt="" class="h-full w-full object-cover transition duration-300 group-hover:scale-105" />' +
          '<div class="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 transition group-hover:opacity-100"></div>' +
          '<div class="absolute bottom-2 left-2 flex items-center gap-3 text-xs text-white opacity-0 transition group-hover:opacity-100">' +
            '<span><i class="fa-solid fa-heart"></i> ' + fmt(p.likes) + '</span>' +
            '<span><i class="fa-solid fa-comment"></i> ' + fmt(p.replies) + '</span>' +
          '</div>' +
        '</div>';
      }).join('');
    } else {
      grid.className = 'divide-y divide-hairline';
      const subset = state.prof === 'likes'   ? state.posts.filter(function (p) { return p.liked; }).slice(0, 6)
                   : state.prof === 'replies' ? state.posts.slice(2, 8)
                   : state.posts.slice(0, 8);
      grid.innerHTML = '';
      subset.forEach(function (p) { grid.appendChild(postCard(p)); });
      bindPostInteractions();
    }
  }

  /* ───────── Compose modal ───────── */
  const modal       = $('#composeModal');
  const compose     = $('#composeText');
  const progressFg  = $('#progressRingFg');
  const compCount   = $('#composeCount');
  const postBtn     = $('#postBtn');
  const RING_CIRC   = 81.68; // 2πr where r = 13

  function openCompose() {
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    setTimeout(function () { if (compose) compose.focus(); }, 50);
  }
  function closeCompose() {
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    if (compose) compose.value = '';
    updateComposerProgress();
  }
  function updateComposerProgress() {
    if (!compose || !progressFg || !compCount || !postBtn) return;
    const v = compose.value.length;
    const max = 280;
    const pct = Math.min(v / max, 1);
    progressFg.setAttribute('stroke-dashoffset', String(RING_CIRC * (1 - pct)));
    progressFg.setAttribute('stroke', pct > 0.95 ? '#ef4444' : pct > 0.85 ? '#f59e0b' : '#00b4ff');
    compCount.textContent = v + '/' + max;
    postBtn.disabled = v === 0 || v > max;
  }
  ['#openCompose', '#mobileComposeBtn', '#quickComposeBtn'].forEach(function (s) {
    const btn = $(s); if (btn) btn.addEventListener('click', openCompose);
  });
  ['#closeCompose', '#composeBackdrop'].forEach(function (s) {
    const btn = $(s); if (btn) btn.addEventListener('click', closeCompose);
  });
  if (compose) compose.addEventListener('input', updateComposerProgress);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) closeCompose();
  });
  if (postBtn) {
    postBtn.addEventListener('click', function () {
      const text = (compose && compose.value || '').trim();
      if (!text) return;
      const newPost = {
        id: Date.now(),
        user: 0,
        time: 'now',
        text: text,
        likes: 0, replies: 0, reposts: 0,
        liked: false, reposted: false, bookmarked: false,
      };
      state.posts.unshift(newPost);
      const card = postCard(newPost);
      // override author display to "me"
      const img = card.querySelector('img');
      if (img) img.src = me.avatar;
      const nameEl = card.querySelector('.font-semibold');
      if (nameEl) nameEl.textContent = me.name;
      const handleEl = card.querySelectorAll('.text-zinc-500')[0];
      if (handleEl) handleEl.textContent = '@' + me.handle;
      const c = $('#postsContainer');
      if (c) c.prepend(card);
      bindPostInteractions();
      showToast('Posted');
      closeCompose();
      if (state.page !== 'home') setPage('home');
    });
  }

  /* ───────── Refresh ───────── */
  const refreshBtn = $('#refreshBtn');
  if (refreshBtn) {
    refreshBtn.addEventListener('click', function () {
      const ic = refreshBtn.querySelector('i');
      ic.classList.add('animate-spin');
      setTimeout(function () {
        ic.classList.remove('animate-spin');
        showToast('Feed up to date');
      }, 700);
    });
  }

  /* ───────── Mobile menu toggle ───────── */
  const mmb = $('#mobileMenuBtn');
  if (mmb) {
    mmb.addEventListener('click', function () {
      const s = $('#leftSidebar');
      if (!s) return;
      ['hidden', 'flex', 'fixed', 'inset-y-0', 'left-0', 'bg-ink'].forEach(function (cls) {
        s.classList.toggle(cls);
      });
    });
  }

  /* ───────── Init ───────── */
  renderPosts();
  renderRightRail();
  renderTrendingGrid();
  renderExploreUsers();
  renderCommunities();
  renderNotifications();
  renderProfile();
})();
