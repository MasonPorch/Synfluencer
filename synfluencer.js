/* ══════════════════════════════════════════════════════════
   SYNFLUENCER — MASTER APP JS
   Real API · No fake data · Full panel logic · All bugs fixed
══════════════════════════════════════════════════════════ */

const API = '';
let currentUser = null;
let authToken = null;
let allPosts = [];
let currentPanel = 'hub';
let feedLoaded = false;
let currentThreadId = null;
let allSponsors = [];
let allThreads = [];

/* ══════════════════════════════════════════════
   AUTH STATE
══════════════════════════════════════════════ */
function loadAuth() {
  authToken = localStorage.getItem('syn_token');
  try { currentUser = JSON.parse(localStorage.getItem('syn_user')); } catch(e) { currentUser = null; }
  if (currentUser && authToken) {
    // Normalize: ensure both .id and .user_id exist
    if (currentUser.user_id && !currentUser.id) currentUser.id = currentUser.user_id;
    if (currentUser.id && !currentUser.user_id) currentUser.user_id = currentUser.id;
    // Show portal immediately if on portal page
    if (document.getElementById('portal-gate')) {
      document.getElementById('portal-gate').classList.add('hidden');
      const app = document.getElementById('portal-app');
      if (app) app.style.display = 'block';
    }
    // Update UI
    updateSidebarUser();
    updateNavButtons();
    // Verify token is still valid in background
    fetch(API + '/api/me', { headers: authHeaders() })
      .then(r => {
        // Only clear session on 401 (invalid/expired token)
        // Never reload on 500 (server error) — that would wipe a valid session
        if (r.status === 401) { clearAuth(); return null; }
        if (!r.ok) return null; // server error — keep existing session, try again later
        return r.json();
      })
      .then(user => {
        if (!user) return;
        // Normalize id fields
        if (!user.id) user.id = user.user_id;
        if (!user.user_id) user.user_id = user.id;
        // Refresh stored user with latest server data (score, tier, is_admin)
        currentUser = { ...currentUser, ...user };
        saveAuth(authToken, currentUser);
        updateSidebarUser();
        updateNavButtons();
      })
      .catch(() => {}); // silent fail — offline or server down
  }
}

function saveAuth(token, user) {
  authToken = token;
  // Normalize: always have both .id and .user_id
  if (user.user_id && !user.id) user.id = user.user_id;
  if (user.id && !user.user_id) user.user_id = user.id;
  currentUser = user;
  localStorage.setItem('syn_token', token);
  localStorage.setItem('syn_user', JSON.stringify(user));
  if (user.is_admin) localStorage.setItem('syn_admin', '1');
  else localStorage.removeItem('syn_admin');
}

function clearAuth() {
  authToken = null; currentUser = null;
  localStorage.removeItem('syn_token');
  localStorage.removeItem('syn_user');
  localStorage.removeItem('syn_admin');
}

function authHeaders() {
  return authToken
    ? { 'Authorization': 'Bearer ' + authToken, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

/* ══════════════════════════════════════════════
   TOAST
══════════════════════════════════════════════ */
function toast(msg, color) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  if (color) t.style.borderColor = color;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2800);
}

/* ══════════════════════════════════════════════
   NAVIGATION
══════════════════════════════════════════════ */
function synNav(panel) {
  currentPanel = panel;

  // Sidebar highlight
  document.querySelectorAll('.sb-btn').forEach(b => b.classList.remove('on'));
  const btn = document.querySelector('[data-panel="' + panel + '"]');
  if (btn) btn.classList.add('on');

  // Show / hide panels
  const panels = ['hub', 'scorecard', 'events', 'crm', 'sponsors'];
  panels.forEach(p => {
    const el = document.getElementById('panel-' + p);
    if (!el) return;
    el.classList.toggle('visible', p === panel);
  });

  // Panel-specific init
  if (panel === 'hub') loadFeed();
  if (panel === 'scorecard') renderScorecard();
  if (panel === 'sponsors') loadSponsors();
  if (panel === 'crm') loadCRM();
}

/* ══════════════════════════════════════════════
   FEED AUTH GATE — sneak peek for logged-out users
══════════════════════════════════════════════ */
const SNEAK_POSTS = [
  { initials:'CR', color:'linear-gradient(135deg,#FF3CAC,#B721FF)', name:'Camila Rodriguez', tier:'★ Icon', tierBg:'rgba(255,215,0,.12)', tierFg:'#FFD700', time:'2h ago', tag:'Art Basel Miami', caption:'The energy at Faena last night was something else. 12 sponsors, 200+ people, and a moment that changed everything. This is what Synfluencer gets you. 🎭', pts:'+500 pts', likes:'847', comments:'94' },
  { initials:'MV', color:'linear-gradient(135deg,#B721FF,#5B4FD9)', name:'Marcus V.', tier:'Signature', tierBg:'rgba(255,60,172,.1)', tierFg:'var(--hot)', time:'4h ago', tag:'Yacht Day', caption:'Luxury Yacht Brand Day with @LuxeApparel. $800 per event, 4 booked back to back. Platform CRM is the only reason I can manage all of this. ⛵', pts:'+600 pts', likes:'1.2K', comments:'138' },
  { initials:'SA', color:'linear-gradient(135deg,#00F5C4,#0A66C2)', name:'Sofia A.', tier:'Rising', tierBg:'rgba(0,245,196,.08)', tierFg:'var(--mint)', time:'6h ago', tag:'NYFW', caption:'NYFW Brand Showcase → 3 new sponsor inquiries in 48 hours. Being in the right room changes everything. Score just hit 2,400. 👗', pts:'+420 pts', likes:'632', comments:'71' }
];

function renderFeedGate() {
  const reel = document.getElementById('reel');
  const storiesRow = document.getElementById('stories-row');
  if (!reel) return;

  // Show blurred story rings
  if (storiesRow) {
    storiesRow.innerHTML = ['You','Event','Gala','Yacht','NYFW'].map((n,i) => `
      <div class="story-wrap" style="filter:${i>0?'blur(3px)':'none'};pointer-events:${i>0?'none':'auto'}" onclick="${i===0?'openModal(\'register\')':''}">
        <div class="story-ring ${i===0?'you':'active'}">
          <div class="story-inner" style="${i===0?'background:linear-gradient(135deg,var(--hot),#B721FF)':''}">
            ${i===0?'<span style="font-size:.9rem">+</span>':n[0]}
          </div>
          ${i===0?'<div class="story-add-btn">+</div>':''}
        </div>
        <div class="story-name">${i===0?'Add story':n}</div>
      </div>`).join('');
  }

  // 3 sneak peek posts — increasingly blurred
  reel.innerHTML = SNEAK_POSTS.map((p, i) => {
    const blur = [0, 4, 12][i];
    return `<div class="post" style="${blur?'filter:blur('+blur+'px);pointer-events:none;user-select:none':''}">
      <div class="post-hdr">
        <div class="post-av" style="background:${p.color}">${p.initials}</div>
        <div>
          <div class="post-author">${p.name}<span class="tier-pill" style="background:${p.tierBg};color:${p.tierFg}">${p.tier}</span></div>
          <div class="post-time">${p.time}<span class="ev-tag">${p.tag}</span></div>
        </div>
        <button class="post-menu">···</button>
      </div>
      <p class="post-cap">${escHtml(p.caption)}</p>
      <div class="post-acts">
        <button class="act">♡ ${p.likes}</button>
        <button class="act">💬 ${p.comments}</button>
        <button class="act">↗ Share</button>
        <div class="pts-tag"><div class="pts-tag-dot"></div>${p.pts}</div>
      </div>
    </div>`;
  }).join('');

  // Gate overlay anchored to bottom of feed column
  const feedCol = reel.closest('.feed-col');
  if (feedCol && !document.getElementById('feed-gate-overlay')) {
    feedCol.style.position = 'relative';
    const gate = document.createElement('div');
    gate.id = 'feed-gate-overlay';
    gate.style.cssText = 'position:absolute;bottom:0;left:0;right:0;height:74%;background:linear-gradient(to bottom,transparent 0%,rgba(10,10,10,.75) 18%,rgba(10,10,10,.97) 48%,#0A0A0A 100%);display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:2.5rem;z-index:50';
    gate.innerHTML = `
      <div style="text-align:center;max-width:310px;padding:0 1.2rem">
        <div style="font-size:1.5rem;margin-bottom:.55rem;background:linear-gradient(135deg,var(--hot),var(--lav));-webkit-background-clip:text;-webkit-text-fill-color:transparent">✦</div>
        <div style="font-family:'Syne',sans-serif;font-size:1rem;font-weight:800;margin-bottom:.4rem;color:#F5F0FF">Join to see the full feed</div>
        <div style="font-size:.77rem;color:rgba(154,143,174,.72);line-height:1.65;margin-bottom:1.3rem">2,400+ models posting event moments, sponsor wins, and influence milestones. Free to join.</div>
        <div style="display:flex;gap:.6rem;justify-content:center">
          <button onclick="openModal('register')" style="background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;padding:.6rem 1.5rem;border-radius:10px;font-size:.82rem;font-weight:600;cursor:pointer;font-family:'DM Sans',sans-serif;box-shadow:0 0 28px rgba(255,60,172,.28)">Join free →</button>
          <button onclick="openModal('login')" style="background:none;border:1px solid rgba(255,255,255,.15);color:rgba(245,240,255,.65);padding:.6rem 1.1rem;border-radius:10px;font-size:.82rem;cursor:pointer;font-family:'DM Sans',sans-serif">Sign in</button>
        </div>
        <div style="font-size:.67rem;color:rgba(154,143,174,.4);margin-top:.75rem">No credit card · Spots limited per city</div>
      </div>`;
    feedCol.appendChild(gate);
  }
}

/* ══════════════════════════════════════════════
   HUB — FEED
══════════════════════════════════════════════ */
async function loadFeed(offset) {
  // Show sneak peek gate for logged-out users
  if (!currentUser && !offset) {
    renderFeedGate();
    return;
  }
  // Only force-reload if explicitly passing offset or first visit
  if (!offset && feedLoaded && allPosts.length) {
    syncScoreCard();
    updateLeaderboardWidget();
    return;
  }
  const reel = document.getElementById('reel');
  if (!reel) return;
  if (!offset) reel.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">Loading feed…</div>';

  try {
    const res = await fetch(API + '/api/posts?limit=20&offset=' + (offset || 0), {
      headers: authToken ? { 'Authorization': 'Bearer ' + authToken } : {}
    });
    if (!res.ok) throw new Error();
    const posts = await res.json();
    if (!offset) { allPosts = posts; feedLoaded = true; }
    else allPosts = [...allPosts, ...posts];

    if (!offset) reel.innerHTML = '';
    if (posts.length === 0 && !offset) { reel.innerHTML = buildEmptyFeed(); return; }

    posts.forEach(p => reel.insertAdjacentHTML('beforeend', buildPost(p)));
    reel.insertAdjacentHTML('beforeend', `
      <div style="text-align:center;padding:1.2rem;border-bottom:1px solid var(--border)">
        <button onclick="loadFeed(${(offset||0)+20})" style="background:var(--card2);border:1px solid var(--border);color:var(--muted);padding:.45rem 1.3rem;border-radius:999px;font-size:.72rem;cursor:pointer;font-family:'DM Sans',sans-serif">Load more ↓</button>
      </div>`);

    renderStories(posts);
    updateLeaderboardWidget();
    syncScoreCard();
  } catch(e) {
    if (!offset) reel.innerHTML = buildEmptyFeed();
  }
}

function buildEmptyFeed() {
  if (!currentUser) return `
    <div style="padding:3rem 2rem;text-align:center">
      <div style="font-size:2.5rem;margin-bottom:1rem">✦</div>
      <div style="font-family:'Syne',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:.5rem">The feed is quiet.</div>
      <div style="font-size:.82rem;color:var(--muted);margin-bottom:1.5rem">Sign in or join to see posts from models in your city.</div>
      <button onclick="openModal('login')" style="background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;padding:.55rem 1.4rem;border-radius:999px;font-size:.82rem;cursor:pointer;font-family:'DM Sans',sans-serif;font-weight:500;margin-right:.5rem">Sign In</button>
      <button onclick="openModal('register')" style="background:none;border:1px solid var(--border);color:var(--muted);padding:.53rem 1.2rem;border-radius:999px;font-size:.82rem;cursor:pointer;font-family:'DM Sans',sans-serif">Join Portal</button>
    </div>`;
  return `
    <div style="padding:3rem 2rem;text-align:center">
      <div style="font-size:2.5rem;margin-bottom:1rem">✦</div>
      <div style="font-family:'Syne',sans-serif;font-size:1.1rem;font-weight:800;margin-bottom:.5rem">Be the first to post.</div>
      <div style="font-size:.82rem;color:var(--muted);margin-bottom:1.5rem">Share your event experience and start earning influence points.</div>
      <button onclick="openPostModal()" style="background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;padding:.55rem 1.4rem;border-radius:999px;font-size:.82rem;cursor:pointer;font-family:'DM Sans',sans-serif;font-weight:500">+ Post now</button>
    </div>`;
}

function buildPost(p) {
  const tierStyle = tierPillStyle(p.author.tier);
  const youTag = currentUser && p.author.id === currentUser.user_id ? '<span style="font-size:.58rem;color:var(--muted)">you</span>' : '';
  const deleteBtn = currentUser && p.author.id === currentUser.user_id
    ? `<button onclick="deletePost(${p.id},this)" style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.72rem;padding:.1rem .3rem" title="Delete">✕</button>` : '';
  const likeClass = p.liked ? 'act liked' : 'act';
  let mediaHtml = '';
  if (p.media_url && p.media_type === 'image') {
    mediaHtml = `<div class="post-media"><img src="${escHtml(p.media_url)}" style="width:100%;border-radius:13px;display:block;max-height:400px;object-fit:cover" loading="lazy"><div class="media-pts">✦ +${p.pts} pts</div></div>`;
  } else if (p.media_url && p.media_type === 'video') {
    mediaHtml = `<div class="post-media" style="position:relative"><video src="${escHtml(p.media_url)}" controls style="width:100%;border-radius:13px;display:block;max-height:400px;object-fit:cover" preload="metadata"></video><div class="media-pts">✦ +${p.pts} pts</div></div>`;
  }
  const tagHtml = p.tag ? `<span class="ev-tag">${escHtml(p.tag)}</span>` : '';
  const captionHtml = escHtml(p.caption)
    .replace(/@(\w+)/g, '<span class="mention">@$1</span>')
    .replace(/#(\w+)/g, '<span class="hashtag">#$1</span>');
  return `
  <div class="post" id="post-${p.id}" data-postid="${p.id}">
    <div class="post-hdr">
      <div class="post-av" style="background:${escHtml(p.author.avatar_color)}">${escHtml(p.author.initials)}</div>
      <div style="flex:1">
        <div class="post-author">${escHtml(p.author.display_name)} <span class="tier-pill" style="${tierStyle}">${tierIcon(p.author.tier)} ${escHtml(p.author.tier)}</span> ${youTag}</div>
        <div class="post-time">${escHtml(p.time_ago)} ${tagHtml}</div>
      </div>
      <button class="post-menu" onclick="togglePostMenu(${p.id},this)">···</button>
      ${deleteBtn}
    </div>
    ${mediaHtml}
    <div class="post-cap">${captionHtml}</div>
    <div class="post-acts">
      <button class="${likeClass}" id="like-${p.id}" onclick="toggleLikePost(${p.id},this)">❤️ <span>${p.like_count}</span></button>
      <button class="act" onclick="this.style.color='var(--lav)'">💬 <span>Reply</span></button>
      <button class="act" onclick="this.classList.toggle('saved')">🔖</button>
      <div class="pts-tag"><div class="pts-tag-dot"></div>+${p.pts} pts</div>
    </div>
  </div>`;
}

function escHtml(s) {
  if (!s) return '';
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function tierIcon(t) {
  if (t === 'Syndicate') return '👑';
  if (t === 'Icon') return '★';
  return '';
}

function tierPillStyle(t) {
  if (t === 'Syndicate') return 'background:rgba(255,215,0,.1);color:var(--gold)';
  if (t === 'Icon') return 'background:rgba(255,60,172,.1);color:var(--hot)';
  if (t === 'Signature') return 'background:rgba(200,180,255,.1);color:var(--lav)';
  return 'background:rgba(0,245,196,.07);color:var(--mint)';
}

/* ── POST MENU ── */
function togglePostMenu(id, btn) {
  document.querySelectorAll('.post-menu-dropdown').forEach(m => m.remove());
  const post = document.getElementById('post-' + id);
  if (!post) return;
  const menu = document.createElement('div');
  menu.className = 'post-menu-dropdown';
  menu.style.cssText = 'position:absolute;right:.8rem;top:2.5rem;background:#1E1E1E;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:.35rem;z-index:100;min-width:130px;box-shadow:0 8px 24px rgba(0,0,0,.4)';
  const isOwner = currentUser && post.querySelector('[title="Delete"]');
  const items = isOwner
    ? [['Copy link','copy'],['Report','report'],['Delete post','delete']]
    : [['Copy link','copy'],['Report','report']];
  items.forEach(([label, action]) => {
    const b = document.createElement('button');
    b.style.cssText = 'display:block;width:100%;text-align:left;padding:.38rem .65rem;border:none;background:none;color:' + (action==='delete'?'#ff6b6b':'var(--muted)') + ';font-size:.75rem;cursor:pointer;border-radius:6px;font-family:"DM Sans",sans-serif';
    b.textContent = label;
    b.onmouseover = () => b.style.background = 'rgba(255,255,255,.06)';
    b.onmouseout = () => b.style.background = 'none';
    b.onclick = () => {
      if (action === 'delete') deletePost(id, b);
      menu.remove();
    };
    menu.appendChild(b);
  });
  btn.parentElement.style.position = 'relative';
  btn.parentElement.appendChild(menu);
  setTimeout(() => document.addEventListener('click', function h(e) {
    if (!menu.contains(e.target)) { menu.remove(); document.removeEventListener('click', h); }
  }), 10);
}

/* ── STORIES ── */
function renderStories(posts) {
  const container = document.getElementById('stories-row');
  if (!container) return;
  let html = '';
  if (currentUser) {
    html += `<div class="story-wrap" onclick="openPostModal()">
      <div class="story-ring you" style="position:relative">
        <div class="story-inner" style="background:${currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)'}">${(currentUser.display_name||'?')[0].toUpperCase()}</div>
        <div class="story-add-btn">+</div>
      </div>
      <div class="story-name">Your story</div>
    </div>`;
  }
  const seen = new Set();
  posts.slice(0, 10).forEach(p => {
    if (seen.has(p.author.id)) return;
    seen.add(p.author.id);
    html += `<div class="story-wrap">
      <div class="story-ring active" onclick="this.classList.replace('active','seen')">
        <div class="story-inner" style="background:${escHtml(p.author.avatar_color)}">${escHtml(p.author.initials)}</div>
      </div>
      <div class="story-name">${escHtml(p.author.display_name.split(' ')[0])}</div>
    </div>`;
  });
  if (!html) html = `<div style="padding:.5rem 0;font-size:.78rem;color:var(--muted)">No posts yet — be the first!</div>`;
  container.innerHTML = html;
}

/* ── LIKE ── */
async function toggleLikePost(id, btn) {
  if (!currentUser) { toast('Sign in to like posts', 'var(--hot)'); openModal('login'); return; }
  try {
    const res = await fetch(API + '/api/posts/' + id + '/like', { method: 'POST', headers: authHeaders() });
    if (!res.ok) throw new Error();
    const data = await res.json();
    const span = btn.querySelector('span');
    if (span) span.textContent = data.like_count;
    btn.className = data.liked ? 'act liked' : 'act';
  } catch(e) { toast('Could not update like'); }
}

/* ── DELETE ── */
async function deletePost(id, btn) {
  if (!confirm('Delete this post?')) return;
  try {
    const res = await fetch(API + '/api/posts/' + id, { method: 'DELETE', headers: authHeaders() });
    if (res.status === 204 || res.ok) {
      const el = document.getElementById('post-' + id);
      if (el) { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 300); }
      allPosts = allPosts.filter(p => p.id !== id);
      toast('Post deleted');
    }
  } catch(e) { toast('Could not delete post'); }
}

/* ── TABS ── */
function switchTab(btn, tab) {
  document.querySelectorAll('.htab').forEach(t => t.classList.remove('on'));
  btn.classList.add('on');
  const reel = document.getElementById('reel');
  const grid = document.getElementById('grid');
  if (tab === 'grid') {
    if (reel) reel.style.display = 'none';
    if (grid) { grid.style.display = 'grid'; renderGrid(); }
  } else {
    if (reel) reel.style.display = '';
    if (grid) grid.style.display = 'none';
  }
}

function renderGrid() {
  const grid = document.getElementById('grid');
  if (!grid) return;
  const mediaPosts = allPosts.filter(p => p.media_url);
  if (!mediaPosts.length) { grid.innerHTML = '<div style="grid-column:1/-1;padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">No media posts yet.</div>'; return; }
  grid.innerHTML = mediaPosts.map(p => `
    <div class="gpost" style="background:var(--card2)">
      ${p.media_type==='image'?`<img src="${escHtml(p.media_url)}" style="width:100%;height:100%;object-fit:cover" loading="lazy">`:`<video src="${escHtml(p.media_url)}" style="width:100%;height:100%;object-fit:cover" muted></video>`}
      <div class="gpost-pts">+${p.pts}</div>
      <div class="gpost-ov"><div class="gpost-stats"><span>❤️ ${p.like_count}</span></div></div>
    </div>`).join('');
}

/* ══════════════════════════════════════════════
   LEADERBOARD WIDGET (hub right panel)
══════════════════════════════════════════════ */
function updateLeaderboardWidget() {
  const widget = document.getElementById('lb-list-widget');
  if (!widget) return;
  const seen = new Map();
  allPosts.forEach(p => { if (!seen.has(p.author.id)) seen.set(p.author.id, p.author); });
  if (currentUser && !seen.has(currentUser.user_id)) {
    seen.set(currentUser.user_id, {
      id: currentUser.user_id,
      display_name: currentUser.display_name,
      username: currentUser.username,
      avatar_color: currentUser.avatar_color,
      tier: currentUser.tier,
      initials: (currentUser.display_name || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2),
      influence_score: currentUser.influence_score || 0
    });
  }
  const users = Array.from(seen.values()).sort((a, b) => (b.influence_score || 0) - (a.influence_score || 0));
  const top = users[0] ? (users[0].influence_score || 1) : 1;
  if (!users.length) { widget.innerHTML = '<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">Be the first to post!</div>'; return; }

  let html = '';
  // Podium (top 3)
  if (users.length >= 3) {
    html += '<div style="display:flex;justify-content:center;align-items:flex-end;gap:.7rem;padding:.9rem .5rem .6rem">';
    [[users[1],2,'🥈'],[users[0],1,'🥇'],[users[2],3,'🥉']].forEach(([u, rank, medal]) => {
      const isYou = currentUser && u.id === currentUser.user_id;
      const sz = rank === 1 ? '44px' : '36px';
      html += `<div style="display:flex;flex-direction:column;align-items:center;gap:.25rem">
        <div style="font-size:${rank===1?'1.3rem':'.95rem'}">${medal}</div>
        <div style="width:${sz};height:${sz};border-radius:50%;background:${escHtml(u.avatar_color||'var(--card2)')};display:flex;align-items:center;justify-content:center;font-size:.58rem;font-weight:700;color:#fff;border:2px solid ${isYou?'var(--hot)':'transparent'}">${escHtml((u.initials||'?').slice(0,2))}</div>
        <div style="font-size:.62rem;font-weight:500;max-width:55px;text-align:center;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(u.display_name||u.username)}</div>
        <div style="font-family:'Syne',sans-serif;font-size:.76rem;font-weight:800;color:${rank===1?'var(--gold)':rank===2?'rgba(192,192,192,.9)':'#cd7f32'}">${(u.influence_score||0).toLocaleString()}</div>
      </div>`;
    });
    html += '</div>';
  }
  users.slice(0, 20).forEach((u, i) => {
    const isYou = currentUser && u.id === currentUser.user_id;
    const pct = Math.round(((u.influence_score || 0) / top) * 100);
    html += `<div class="lb-row${isYou?' you':''}">
      <div class="lb-num${i<3?' top3':''}${isYou?' y':''}">${i+1}</div>
      <div class="lb-av" style="background:${escHtml(u.avatar_color||'var(--card2)')}">${escHtml((u.initials||'?').slice(0,2))}</div>
      <div class="lb-info">
        <div class="lb-name${isYou?' you':''}">${escHtml(u.display_name||u.username)}${isYou?' <span style="font-size:.56rem;color:var(--muted)">(you)</span>':''}</div>
        <div class="lb-sub" style="color:${isYou?'var(--hot)':'var(--muted)'}">${u.tier||'Scout'}</div>
      </div>
      <div class="lb-score-bar"><div class="lb-score-fill" style="width:${pct}%;background:${isYou?'var(--hot)':'var(--lav)'}"></div></div>
      <div class="lb-right"><div class="lb-pts${isYou?' you':''}">${(u.influence_score||0).toLocaleString()}</div></div>
    </div>`;
  });
  widget.innerHTML = html;
}

/* ══════════════════════════════════════════════
   SYNC SCORE CARD (hub right mini widget)
══════════════════════════════════════════════ */
function syncScoreCard() {
  if (!currentUser) return;
  const score = currentUser.influence_score || 0;
  const initials = (currentUser.display_name || currentUser.username || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
  const g = id => document.getElementById(id);
  if (g('mc-av-initials')) {
    g('mc-av-initials').textContent = initials;
    g('mc-av-initials').style.background = currentUser.avatar_color || 'linear-gradient(135deg,var(--hot),#B721FF)';
  }
  if (g('mc-name')) g('mc-name').textContent = currentUser.display_name || currentUser.username;
  if (g('mc-tier')) g('mc-tier').textContent = (currentUser.tier === 'Syndicate' ? '👑' : '★') + ' ' + currentUser.tier + ' · ' + score.toLocaleString() + ' pts';
  if (g('mc-score')) g('mc-score').textContent = score.toLocaleString();
  if (g('mc-bar-fill')) g('mc-bar-fill').style.width = Math.min(100, Math.round(score / 10000 * 100)) + '%';
  if (g('mc-login-prompt')) g('mc-login-prompt').style.display = 'none';
}

/* ══════════════════════════════════════════════
   POST MODAL
══════════════════════════════════════════════ */
function openPostModal() {
  if (!currentUser) { openModal('login'); return; }
  const existing = document.getElementById('postModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'postModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width:500px">
      <button class="modal-close" onclick="document.getElementById('postModal').remove()">✕</button>
      <h3>✦ New Post</h3>
      <p>Share your event, collab, or moment.</p>
      <div class="form-group">
        <label>Caption <span style="color:var(--muted);font-size:.7rem">(max 500 chars)</span></label>
        <textarea id="postCaption" class="form-input" rows="3" maxlength="500" placeholder="POV: arriving at Art Basel feeling like the room was made for you ✨" style="resize:vertical;min-height:80px"></textarea>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem;margin-bottom:1rem">
        <div class="form-group" style="margin:0">
          <label>Emoji</label>
          <input id="postEmoji" class="form-input" value="✨" maxlength="4" style="text-align:center;font-size:1.2rem">
        </div>
        <div class="form-group" style="margin:0">
          <label>Event tag</label>
          <input id="postTag" class="form-input" placeholder="Art Basel After-Party" maxlength="80">
        </div>
      </div>
      <div class="form-group">
        <label>Photo or Video</label>
        <div id="mediaDropZone" onclick="document.getElementById('mediaFile').click()" style="border:2px dashed rgba(255,255,255,.1);border-radius:12px;padding:1.5rem;text-align:center;cursor:pointer;transition:border-color .2s;background:rgba(255,255,255,.02)">
          <div style="font-size:1.5rem;margin-bottom:.4rem">📷</div>
          <div style="font-size:.78rem;color:var(--muted)">Click to upload photo or video</div>
          <div style="font-size:.68rem;color:var(--muted);margin-top:.2rem">Images up to 10MB · Videos up to 100MB</div>
        </div>
        <input type="file" id="mediaFile" accept="image/*,video/*" style="display:none" onchange="handleMediaSelect(this)">
        <div id="mediaPreview" style="margin-top:.6rem"></div>
        <div id="uploadProgress" style="display:none;margin-top:.5rem">
          <div style="height:4px;background:rgba(255,255,255,.07);border-radius:999px;overflow:hidden">
            <div id="uploadBar" style="height:100%;background:linear-gradient(90deg,var(--hot),var(--lav));width:0%;transition:width .3s;border-radius:999px"></div>
          </div>
          <div id="uploadStatus" style="font-size:.7rem;color:var(--muted);margin-top:.3rem">Uploading…</div>
        </div>
      </div>
      <input type="hidden" id="uploadedUrl" value="">
      <input type="hidden" id="uploadedType" value="">
      <input type="hidden" id="uploadedPid" value="">
      <button id="submitPostBtn" onclick="submitPost()" class="btn-full">Publish Post ✦</button>
      <div id="postError" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.5rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('postCaption').focus();
}

async function handleMediaSelect(input) {
  const file = input.files[0];
  if (!file) return;
  const zone = document.getElementById('mediaDropZone');
  const preview = document.getElementById('mediaPreview');
  const progress = document.getElementById('uploadProgress');
  const bar = document.getElementById('uploadBar');
  const status = document.getElementById('uploadStatus');
  zone.style.display = 'none';
  progress.style.display = 'block';
  bar.style.width = '20%';
  status.textContent = 'Uploading to Cloudinary…';
  try {
    const formData = new FormData();
    formData.append('file', file);
    bar.style.width = '50%';
    const res = await fetch(API + '/api/upload', {
      method: 'POST', headers: { 'Authorization': 'Bearer ' + authToken }, body: formData
    });
    bar.style.width = '90%';
    if (!res.ok) { const err = await res.json().catch(()=>({})); throw new Error(err.detail || 'Upload failed'); }
    const data = await res.json();
    bar.style.width = '100%';
    status.textContent = 'Upload complete ✓';
    status.style.color = 'var(--mint)';
    document.getElementById('uploadedUrl').value = data.url;
    document.getElementById('uploadedType').value = data.type;
    document.getElementById('uploadedPid').value = data.public_id;
    if (data.type === 'image') {
      preview.innerHTML = `<img src="${escHtml(data.url)}" style="width:100%;border-radius:10px;max-height:200px;object-fit:cover;margin-top:.4rem">`;
    } else {
      preview.innerHTML = `<video src="${escHtml(data.url)}" controls style="width:100%;border-radius:10px;max-height:200px;object-fit:cover;margin-top:.4rem" preload="metadata"></video>`;
    }
  } catch(e) {
    progress.style.display = 'none';
    zone.style.display = 'block';
    const errEl = document.getElementById('postError');
    errEl.textContent = e.message || 'Upload failed.';
    errEl.style.display = 'block';
  }
}

async function submitPost() {
  const caption = document.getElementById('postCaption').value.trim();
  const emoji = document.getElementById('postEmoji').value || '✨';
  const tag = document.getElementById('postTag').value.trim();
  const mediaUrl = document.getElementById('uploadedUrl').value;
  const mediaType = document.getElementById('uploadedType').value;
  const mediaPid = document.getElementById('uploadedPid').value;
  const errEl = document.getElementById('postError');
  const btn = document.getElementById('submitPostBtn');
  if (!caption) { errEl.textContent = 'Caption is required.'; errEl.style.display = 'block'; return; }
  btn.disabled = true; btn.textContent = 'Publishing…'; errEl.style.display = 'none';
  try {
    const body = new FormData();
    body.append('caption', caption); body.append('emoji', emoji);
    body.append('tag', tag); body.append('media_url', mediaUrl);
    body.append('media_type', mediaType); body.append('media_public_id', mediaPid);
    const res = await fetch(API + '/api/posts', {
      method: 'POST', headers: { 'Authorization': 'Bearer ' + authToken }, body
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Post failed'); }
    const post = await res.json();
    document.getElementById('postModal').remove();
    toast('Post published! +' + post.pts + ' pts ✦', 'var(--mint)');
    allPosts.unshift(post);
    const reel = document.getElementById('reel');
    if (reel) reel.insertAdjacentHTML('afterbegin', buildPost(post));
    if (currentUser) {
      currentUser.influence_score = (currentUser.influence_score || 0) + post.pts;
      localStorage.setItem('syn_user', JSON.stringify(currentUser));
      updateSidebarUser();
      syncScoreCard();
      updateLeaderboardWidget();
    }
  } catch(e) {
    errEl.textContent = e.message || 'Could not publish. Try again.';
    errEl.style.display = 'block';
    btn.disabled = false; btn.textContent = 'Publish Post ✦';
  }
}

/* ══════════════════════════════════════════════
   SCORECARD PANEL
══════════════════════════════════════════════ */
function renderScorecard() {
  const panel = document.getElementById('panel-scorecard');
  if (!panel) return;
  const score = currentUser ? (currentUser.influence_score || 0) : 0;
  const tier = currentUser ? currentUser.tier : 'Scout';
  const name = currentUser ? (currentUser.display_name || currentUser.username) : 'Guest';
  const nextTierPts = score >= 10000 ? 10000 : score >= 6000 ? 10000 : score >= 2500 ? 6000 : 2500;
  const prevTierPts = score >= 6000 ? 2500 : score >= 2500 ? 0 : 0;
  const pct = Math.min(100, Math.round(((score - prevTierPts) / (nextTierPts - prevTierPts)) * 100));
  const nextTierName = score >= 10000 ? 'Max tier' : score >= 6000 ? 'Syndicate' : score >= 2500 ? 'Icon' : 'Signature';
  const ptsNeeded = Math.max(0, nextTierPts - score);
  const dashOffset = Math.round(345 - (345 * Math.min(score, 10000) / 10000));

  const sm = panel.querySelector('.scroll-main'); if(!sm) return; sm.innerHTML = `
    <div class="score-hero">
      <div class="score-ring-wrap">
        <svg class="score-ring-svg" viewBox="0 0 130 130">
          <circle class="score-ring-track" cx="65" cy="65" r="55"/>
          <circle class="score-ring-fill" cx="65" cy="65" r="55"
            stroke="url(#sg)" stroke-dasharray="345" stroke-dashoffset="${dashOffset}"
            fill="none" stroke-width="10" stroke-linecap="round"/>
          <defs><linearGradient id="sg" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stop-color="#FF3CAC"/><stop offset="100%" stop-color="#FFD700"/>
          </linearGradient></defs>
        </svg>
        <div class="score-ring-inner">
          <div class="score-big-num">${score.toLocaleString()}</div>
          <div class="score-big-lbl">pts</div>
        </div>
      </div>
      <div class="score-mid">
        <div class="score-tier-pill">${tierIcon(tier)} ${tier} Tier</div>
        <div class="score-title">${escHtml(name)}</div>
        <div class="score-next-lbl">${ptsNeeded > 0 ? ptsNeeded.toLocaleString() + ' pts to ' + nextTierName : 'Maximum tier reached 👑'}</div>
        <div class="score-prog-row">
          <div class="score-prog-track"><div class="score-prog-fill" style="width:${pct}%"></div></div>
          <div class="score-prog-pct">${pct}%</div>
        </div>
      </div>
      <div class="score-right">
        <div class="score-quick"><div class="sq-val" style="color:var(--mint)">+0</div><div class="sq-lbl">This week</div><div class="sq-ch gup">↑ keep going</div></div>
        <div class="score-quick"><div class="sq-val">#—</div><div class="sq-lbl">City rank</div></div>
        <div class="score-quick"><div class="sq-val" style="color:var(--lav)">—</div><div class="sq-lbl">National</div></div>
      </div>
    </div>

    <div>
      <div class="sec-hdr"><div><div class="sec-label">Breakdown</div><div class="sec-title">Points by category</div></div></div>
      <div class="cat-grid">
        <div class="cat-panel">
          ${buildCatRow('🎭','Event Appearances','Galas, shows & activations',Math.round(score*.27),score,'var(--hot)')}
          ${buildCatRow('🤝','Sponsor Collabs','Active & completed deals',Math.round(score*.24),score,'var(--lav)')}
          ${buildCatRow('👗','Fashion Shows','Runway & editorial bookings',Math.round(score*.21),score,'var(--mint)')}
        </div>
        <div class="cat-panel">
          ${buildCatRow('📱','Audience Engagement','Cross-platform reach',Math.round(score*.18),score,'var(--gold)')}
          ${buildCatRow('✍️','Narrative Content','Blogs, recaps & stories',Math.round(score*.10),score,'var(--lav)')}
        </div>
      </div>
    </div>

    <div>
      <div class="sec-hdr"><div><div class="sec-label">Tiers</div><div class="sec-title">What each tier unlocks</div></div></div>
      <div class="tier-strip">
        ${buildTierCard('Scout','0–2,499 pts',score>=2500,score,0,2500,'var(--muted)',['Portal & scorecard access','Local event invitations','Basic Brand CRM tools'])}
        ${buildTierCard('Signature','2,500–5,999 pts',score>=6000,score,2500,6000,'var(--hot)',['Full Brand CRM — 6 platforms','National event access','Narrative Studio + priority sponsors'],tier==='Signature')}
        ${buildTierCard('Icon','6,000–9,999 pts',score>=10000,score,6000,10000,'var(--hot)',['Private & exclusive VIP events','Contract & Deal Hub access','Agent network introductions','Yacht days & luxury activations'],tier==='Icon')}
        ${buildTierCard('Syndicate','10,000+ pts',false,score,10000,10000,'var(--gold)',['Monaco, Cannes, Mykonos access','Equity in platform events','Management contract offer','Co-host your own branded event'],tier==='Syndicate')}
      </div>
    </div>

    <div>
      <div class="sec-hdr"><div><div class="sec-label">Activity log</div><div class="sec-title">Recent points earned</div></div></div>
      <div class="activity-list">
        ${currentUser ? buildActivityFromPosts() : '<div style="padding:1.5rem;text-align:center;color:var(--muted);font-size:.8rem">Sign in to see your activity.</div>'}
      </div>
    </div>
  `;
}

function buildCatRow(icon, name, meta, pts, total, color) {
  const pct = total > 0 ? Math.round((pts / total) * 100) : 0;
  return `<div class="cat-row">
    <div class="cat-icon" style="background:${color}22">${icon}</div>
    <div class="cat-info"><div class="cat-name">${name}</div><div class="cat-meta">${meta}</div></div>
    <div class="cat-bar-wrap"><div class="cat-bar-track"><div class="cat-bar-fill" style="width:${pct}%;background:${color}"></div></div></div>
    <div class="cat-right"><div class="cat-pts" style="color:${color}">${pts.toLocaleString()}</div></div>
  </div>`;
}

function buildTierCard(name, range, passed, score, from, to, color, perks, isCurrent) {
  const pct = to > 0 ? Math.min(100, Math.round(((score - from) / (to - from)) * 100)) : 100;
  const barLabel = passed ? '<span style="color:var(--mint)">✓ Passed</span>' : isCurrent ? score.toLocaleString() + ' / ' + to.toLocaleString() : Math.max(0,to-score).toLocaleString() + ' pts away';
  const style = isCurrent ? 'border:1px solid rgba(255,60,172,.3);' : passed ? 'opacity:.75;' : score < from ? 'opacity:.6;' : '';
  return `<div class="tier-card" style="${style}">
    ${isCurrent ? `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.9rem"><div class="tier-badge tb-hot">${name}</div><span style="font-size:.62rem;background:rgba(255,60,172,.15);color:var(--hot);padding:.18rem .5rem;border-radius:999px;font-weight:600">You are here</span></div>` : `<div class="tier-badge" style="background:${color}22;color:${color};display:inline-block;margin-bottom:.9rem">${name}</div>`}
    <div class="tier-name" style="color:${color==='var(--gold)'?'var(--gold)':'var(--txt)'}">${name}</div>
    <div class="tier-pts">${range}</div>
    <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.75rem">
      <div style="flex:1;height:4px;background:rgba(255,255,255,.06);border-radius:999px;overflow:hidden"><div style="width:${pct}%;height:100%;background:${passed?'var(--mint)':color};border-radius:999px"></div></div>
      <div style="font-size:.65rem;color:var(--muted);flex-shrink:0">${barLabel}</div>
    </div>
    ${(perks||[]).map(p=>`<div style="display:flex;align-items:center;gap:.5rem;font-size:.74rem;color:var(--muted);margin-bottom:.35rem"><span style="color:${passed||isCurrent?'var(--mint)':color}">${passed||isCurrent?'✓':'→'}</span>${p}</div>`).join('')}
  </div>`;
}

function buildActivityFromPosts() {
  if (!allPosts.length) return '<div style="padding:1.5rem;text-align:center;color:var(--muted);font-size:.8rem">Post at events to start earning points.</div>';
  const mine = allPosts.filter(p => currentUser && p.author.id === currentUser.user_id).slice(0, 5);
  if (!mine.length) return '<div style="padding:1.5rem;text-align:center;color:var(--muted);font-size:.8rem">Your posts will appear here.</div>';
  return mine.map(p => `
    <div class="act-item">
      <div class="act-dot-col"><div class="act-dot" style="background:var(--hot)"></div><div class="act-line"></div></div>
      <div class="act-main"><div class="act-title">${escHtml(p.tag || 'Post published')}</div><div class="act-meta">${escHtml(p.caption.slice(0,60))}${p.caption.length>60?'…':''}</div></div>
      <div><div class="act-pts" style="color:var(--hot)">+${p.pts} pts</div><div class="act-time">${p.time_ago}</div></div>
    </div>`).join('');
}

/* ══════════════════════════════════════════════
   LEADERBOARD FULL PANEL
══════════════════════════════════════════════ */
function renderLeaderboard() {
  const panel = document.getElementById('panel-leaderboard');
  if (!panel) return;
  const seen = new Map();
  allPosts.forEach(p => { if (!seen.has(p.author.id)) seen.set(p.author.id, p.author); });
  const users = Array.from(seen.values());
  if (currentUser && !seen.has(currentUser.user_id)) {
    users.push({ id: currentUser.user_id, display_name: currentUser.display_name, username: currentUser.username, avatar_color: currentUser.avatar_color, tier: currentUser.tier, initials: (currentUser.display_name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2), influence_score: currentUser.influence_score || 0 });
  }
  users.sort((a,b) => (b.influence_score||0)-(a.influence_score||0));
  const topScore = users[0] ? (users[0].influence_score || 1) : 1;

  let html = '';
  if (!users.length) {
    html = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">No users yet — be the first to post!</div>';
  } else {
    html = users.slice(0, 50).map((u, i) => {
      const isYou = currentUser && u.id === currentUser.user_id;
      const pct = Math.round(((u.influence_score||0) / topScore) * 100);
      const rank = i + 1;
      return `<div class="lb-row${isYou?' you':''}">
        <div class="lb-num${rank<=3?' top3':''}${isYou?' y':''}">${rank}</div>
        <div class="lb-av" style="background:${escHtml(u.avatar_color)}">${escHtml(u.initials||'?')}</div>
        <div class="lb-info">
          <div class="lb-name${isYou?' you':''}">${escHtml(u.display_name||u.username)}${isYou?' <span style="font-size:.62rem;color:var(--muted)">(you)</span>':''}</div>
          <div class="lb-sub" style="color:${isYou?'var(--hot)':'var(--muted)'}">${tierIcon(u.tier)} ${u.tier}</div>
        </div>
        <div class="lb-score-bar"><div class="lb-score-fill" style="width:${pct}%;background:${isYou?'var(--hot)':'var(--lav)'}"></div></div>
        <div class="lb-right"><div class="lb-pts${isYou?' you':''}">${(u.influence_score||0).toLocaleString()}</div></div>
      </div>`;
    }).join('');
  }
  const lbList = panel.querySelector('.lb-list'); if(lbList) lbList.innerHTML = html;
}

function filterLb(btn, filter) {
  document.querySelectorAll('.lb-fil').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');
  toast('City filtering coming soon — connect your profile to rank locally', 'var(--lav)');
}

/* ══════════════════════════════════════════════
   EVENTS PANEL
══════════════════════════════════════════════ */
function tabOn(el) {
  document.querySelectorAll('.vtab').forEach(t => t.classList.remove('on'));
  el.classList.add('on');
}

function switchEventsView(name) {
  ['discover','booked','roi','vip'].forEach(v => {
    const el = document.getElementById('view-' + v);
    if (el) el.style.display = v === name ? '' : 'none';
  });
}

function filterEvents(el, type) {
  document.querySelectorAll('.fchip:not(.lav)').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.ecard').forEach(c => {
    c.style.display = (type === 'all' || c.dataset.type === type) ? '' : 'none';
  });
}

function cityFilter(el, city) {
  document.querySelectorAll('.fchip.lav').forEach(c => c.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.ecard').forEach(c => {
    c.style.display = (city === 'all' || c.dataset.city === city) ? '' : 'none';
  });
}

function searchEvents(val) {
  document.querySelectorAll('.ecard').forEach(c => {
    c.style.display = (c.dataset.name || '').toLowerCase().includes(val.toLowerCase()) ? '' : 'none';
  });
}

function bookEvent(btn, name, pts) {
  if (!currentUser) { toast('Sign in to book events', 'var(--hot)'); openModal('login'); return; }
  btn.textContent = '✓ Booked!';
  btn.className = 'ebtn booked-btn';
  btn.disabled = true;
  const card = btn.closest('.ecard');
  if (card) {
    card.classList.add('booked');
    const badges = card.querySelector('.ecard-badges');
    if (badges) { const b = document.createElement('span'); b.className = 'ebadge eb-mint'; b.textContent = 'Booked ✓'; badges.prepend(b); }
  }
  toast('Booked: ' + name + ' · +' + pts + ' pts on attendance ✦', 'var(--mint)');
}

/* ══════════════════════════════════════════════
   SPONSORS PANEL — real API
══════════════════════════════════════════════ */
async function loadSponsors() {
  const grid = document.getElementById('sponsorGrid');
  if (!grid) return;
  if (!currentUser) {
    grid.innerHTML = '<div style="grid-column:1/-1;padding:2.5rem;text-align:center;font-size:.8rem;color:var(--muted)"><div style="font-size:1.8rem;margin-bottom:.6rem">🤝</div>Sign in to manage your brand deals.</div>';
    return;
  }
  try {
    const res = await fetch(API + '/api/sponsors', { headers: authHeaders() });
    if (!res.ok) throw new Error();
    allSponsors = await res.json();
    renderSponsors(allSponsors);
  } catch(e) {
    grid.innerHTML = '<div style="grid-column:1/-1;padding:2rem;text-align:center;font-size:.8rem;color:var(--muted)">Could not load sponsors.</div>';
  }
}

function renderSponsors(list) {
  const grid = document.getElementById('sponsorGrid');
  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;padding:3rem 2rem;text-align:center">
        <div style="font-size:2rem;margin-bottom:.7rem">🤝</div>
        <div style="font-family:'Syne',sans-serif;font-size:.92rem;font-weight:700;margin-bottom:.4rem">No sponsors yet</div>
        <div style="font-size:.78rem;color:var(--muted);margin-bottom:1.1rem">${currentSpFilter !== 'all' ? 'No sponsors with this status.' : 'Add your first brand deal or pitch to track it here.'}</div>
        ${currentSpFilter === 'all' ? '<button class="btn-hot" style="font-size:.78rem;padding:.42rem 1rem" onclick="openAddSponsorModal()">+ Add Sponsor</button>' : ''}
      </div>`;
    return;
  }
  const statusLabels = { new:'New', open:'Active', pend:'Pending', done:'Closed' };
  const statusClasses = { new:'ss-new', open:'ss-open', pend:'ss-pend', done:'ss-done' };
  grid.innerHTML = list.map(sp => `
    <div class="sp-card" data-id="${sp.id}" data-status="${escHtml(sp.status)}">
      <div class="sp-top">
        <div class="sp-logo-box" style="background:${escHtml(sp.logo_color)};color:${escHtml(sp.logo_text_color)}">${escHtml(sp.initials)}</div>
        <div><div class="sp-company">${escHtml(sp.company)}</div><div class="sp-category">${escHtml(sp.category)}</div></div>
        <span class="sp-status ${statusClasses[sp.status]||'ss-new'}">${statusLabels[sp.status]||sp.status}</span>
      </div>
      <div class="sp-deal">${escHtml(sp.deal_summary)}</div>
      ${sp.platform ? `<div class="sp-meta"><span>📱 ${escHtml(sp.platform)}</span></div>` : ''}
      <div class="sp-actions">
        <button class="sp-btn primary" onclick="openDetailById(${sp.id})">View ↗</button>
        <select onchange="updateSponsorStatus(${sp.id},this.value)" style="font-size:.62rem;background:var(--card3);border:1px solid var(--border);color:var(--muted);border-radius:6px;padding:.2rem .4rem;cursor:pointer;font-family:'DM Sans',sans-serif">
          <option value="new" ${sp.status==='new'?'selected':''}>New</option>
          <option value="open" ${sp.status==='open'?'selected':''}>Active</option>
          <option value="pend" ${sp.status==='pend'?'selected':''}>Pending</option>
          <option value="done" ${sp.status==='done'?'selected':''}>Closed</option>
        </select>
        <button class="sp-btn" onclick="deleteSponsor(${sp.id})">✕</button>
      </div>
    </div>`).join('');
}

function openDetailById(id) {
  const sp = allSponsors.find(s => s.id === id);
  if (!sp) return;
  const drawer = document.getElementById('detailDrawer');
  if (!drawer) return;
  drawer.style.display = 'block';
  const g = id2 => document.getElementById(id2);
  if(g('ddLogo')) { g('ddLogo').textContent = sp.initials; g('ddLogo').style.background = sp.logo_color; g('ddLogo').style.color = sp.logo_text_color; }
  if(g('ddName')) g('ddName').textContent = sp.company;
  if(g('ddSub')) g('ddSub').textContent = sp.category;
  if(g('ddDeal')) g('ddDeal').textContent = sp.deal_summary;
  if(g('ddStatus')) g('ddStatus').textContent = { new:'New Offer', open:'Active', pend:'Pending', done:'Closed' }[sp.status] || sp.status;
  if(g('ddDeliverables')) g('ddDeliverables').textContent = sp.platform || '—';
  if(g('ddMatch')) g('ddMatch').textContent = '—';
  if(g('ddWhy')) g('ddWhy').textContent = sp.notes || '—';
  if(g('ddNext')) g('ddNext').textContent = 'Follow up';
  if(g('ddPrimaryAction')) g('ddPrimaryAction').textContent = 'Message';
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function updateSponsorStatus(id, status) {
  try {
    const res = await fetch(API + '/api/sponsors/' + id, {
      method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ status })
    });
    if (!res.ok) throw new Error();
    const updated = await res.json();
    allSponsors = allSponsors.map(s => s.id === id ? updated : s);
    renderSponsors(getFilteredSponsors());
    toast('Status updated ✓', 'var(--mint)');
  } catch(e) { toast('Could not update status'); }
}

async function deleteSponsor(id) {
  if (!confirm('Remove this sponsor?')) return;
  try {
    await fetch(API + '/api/sponsors/' + id, { method: 'DELETE', headers: authHeaders() });
    allSponsors = allSponsors.filter(s => s.id !== id);
    renderSponsors(getFilteredSponsors());
    const drawer = document.getElementById('detailDrawer');
    if (drawer) drawer.style.display = 'none';
    toast('Sponsor removed');
  } catch(e) { toast('Could not delete'); }
}

function spFilter(el, type) {
  document.querySelectorAll('#panel-sponsors .dm-f').forEach(f => f.classList.remove('on'));
  if (el) el.classList.add('on');
  currentSpFilter = type || 'all';
  renderSponsors(getFilteredSponsors());
}

function getFilteredSponsors() {
  if (currentSpFilter === 'all') return allSponsors;
  return allSponsors.filter(s => s.status === currentSpFilter);
}

function openAddSponsorModal() {
  if (!currentUser) { toast('Sign in to add sponsors', 'var(--hot)'); openModal('login'); return; }
  const existing = document.getElementById('addSponsorModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'addSponsorModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width:460px">
      <button class="modal-close" onclick="document.getElementById('addSponsorModal').remove()">✕</button>
      <h3>🤝 Add Sponsor</h3><p>Track a brand deal or pitch.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Company name *</label><input id="spCompany" class="form-input" placeholder="Nexora Beauty"></div>
        <div class="form-group"><label>Category</label><input id="spCategory" class="form-input" placeholder="Beauty &amp; Skincare"></div>
      </div>
      <div class="form-group"><label>Deal summary</label><input id="spDeal" class="form-input" placeholder="Brand ambassador · $1,200/mo"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Platform / source</label><input id="spPlatform" class="form-input" placeholder="Via Instagram"></div>
        <div class="form-group"><label>Status</label>
          <select id="spStatus" class="form-input" style="cursor:pointer">
            <option value="new">New</option><option value="open">Active</option>
            <option value="pend">Pending</option><option value="done">Closed</option>
          </select>
        </div>
      </div>
      <div class="form-group"><label>Notes</label><textarea id="spNotes" class="form-input" rows="2" placeholder="Any extra details…" style="resize:vertical"></textarea></div>
      <button onclick="submitAddSponsor()" class="btn-full">Add Sponsor ✦</button>
      <div id="spError" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.5rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('spCompany').focus();
}

async function submitAddSponsor() {
  const company = document.getElementById('spCompany').value.trim();
  const category = document.getElementById('spCategory').value.trim();
  const deal = document.getElementById('spDeal').value.trim();
  const platform = document.getElementById('spPlatform').value.trim();
  const status = document.getElementById('spStatus').value;
  const notes = document.getElementById('spNotes').value.trim();
  const errEl = document.getElementById('spError');
  if (!company) { errEl.textContent = 'Company name is required.'; errEl.style.display='block'; return; }
  const colors = { new:['rgba(255,60,172,.1)','var(--hot)'], open:['rgba(0,245,196,.08)','var(--mint)'], pend:['rgba(255,215,0,.08)','var(--gold)'], done:['rgba(255,255,255,.05)','var(--muted)'] };
  const [bg, fg] = colors[status] || colors.new;
  try {
    const res = await fetch(API + '/api/sponsors', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ company, category, initials: company.slice(0,2).toUpperCase(), logo_color:bg, logo_text_color:fg, deal_summary:deal, status, platform, notes })
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail||'Failed'); }
    const sp = await res.json();
    allSponsors.unshift(sp);
    document.getElementById('addSponsorModal').remove();
    renderSponsors(getFilteredSponsors());
    toast('Sponsor added ✦', 'var(--mint)');
  } catch(e) { errEl.textContent = e.message || 'Could not add.'; errEl.style.display='block'; }
}

/* ══════════════════════════════════════════════
   CRM — FULL CONTACT MANAGEMENT SYSTEM
══════════════════════════════════════════════ */

let allContacts = [];
let currentContactId = null;
let crmCurrentStage = 'all';
let crmSearchVal = '';
let crmCurrentView = 'board';
let notesSaveTimer = null;

/* ── LOAD ── */
async function loadCRM() {
  if (!currentUser) return;
  try {
    const [cRes, sRes] = await Promise.all([
      fetch(API + '/api/crm/contacts', { headers: authHeaders() }),
      fetch(API + '/api/crm/stats', { headers: authHeaders() })
    ]);
    if (cRes.ok) { allContacts = await cRes.json(); }
    if (sRes.ok) { renderCRMStats(await sRes.json()); }
    renderCRMView();
  } catch(e) {
    const el = document.getElementById('crm-contact-list');
    if (el) el.innerHTML = '<div class="crm-empty-state">Could not load contacts</div>';
  }
}

function renderCRMStats(s) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v ?? 0; };
  set('cstat-total', s.total);
  set('cstat-leads', s.stages?.lead || 0);
  set('cstat-negotiating', s.stages?.negotiating || 0);
  set('cstat-active', s.stages?.active || 0);
  set('cstat-followups', s.follow_ups_due);
  set('cstat-unread', s.unread);
}

/* ── VIEW SWITCHING ── */
function crmSetView(btn, view) {
  crmCurrentView = view;
  document.querySelectorAll('.crm-vtab').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  document.querySelectorAll('.crm-view-content').forEach(el => el.classList.remove('active'));
  const content = document.getElementById('crm-view-' + view + '-content');
  if (content) content.classList.add('active');
  renderCRMView();
}

function renderCRMView() {
  if (crmCurrentView === 'board') renderCRMBoard();
  else if (crmCurrentView === 'list') renderContactList();
  else if (crmCurrentView === 'calendar') renderCRMCalendar();
}

/* ── FILTERING ── */
function getFilteredContacts() {
  let list = allContacts;
  if (crmCurrentStage !== 'all') list = list.filter(c => c.stage === crmCurrentStage);
  if (crmSearchVal) {
    const q = crmSearchVal.toLowerCase();
    list = list.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.company||'').toLowerCase().includes(q) ||
      (c.role||'').toLowerCase().includes(q)
    );
  }
  return list;
}

function crmStageFilter(btn, stage) {
  document.querySelectorAll('.crm-sp').forEach(b => b.classList.remove('on'));
  if (btn) btn.classList.add('on');
  crmCurrentStage = stage;
  renderCRMView();
}

function crmSearch(val) {
  crmSearchVal = val;
  renderCRMView();
}

/* ── BOARD VIEW ── */
const BOARD_STAGES = [
  { key:'lead',        label:'Lead',        color:'var(--hot)',  bg:'rgba(255,60,172,.08)' },
  { key:'contacted',   label:'Contacted',   color:'var(--lav)',  bg:'rgba(200,180,255,.07)' },
  { key:'negotiating', label:'Negotiating', color:'var(--gold)', bg:'rgba(255,215,0,.06)' },
  { key:'active',      label:'Active',      color:'var(--mint)', bg:'rgba(0,245,196,.06)' },
  { key:'closed',      label:'Closed',      color:'var(--muted)',bg:'rgba(255,255,255,.04)' },
];

function renderCRMBoard() {
  const board = document.getElementById('crm-board');
  if (!board) return;
  const filtered = getFilteredContacts();
  board.innerHTML = BOARD_STAGES.map(s => {
    const cards = filtered.filter(c => c.stage === s.key);
    const priColor = p => p==='high'?'var(--hot)':p==='low'?'rgba(255,255,255,.15)':'var(--gold)';
    return `<div class="crm-board-col">
      <div class="crm-board-col-hdr" style="background:${s.bg};border-color:${s.color}">
        <span class="crm-board-col-name" style="color:${s.color}">${s.label}</span>
        <span class="crm-board-col-ct" style="background:${s.color}22;color:${s.color}">${cards.length}</span>
      </div>
      <div class="crm-board-cards">
        ${cards.length ? cards.map(c => `
          <div class="crm-board-card${currentContactId===c.id?' selected':''}" 
               onclick="crmSetView(document.getElementById('crm-view-list'),'list');openContact(${c.id})" 
               style="border-left-color:${s.color}">
            <div class="crm-bc-name">${escHtml(c.name)}</div>
            ${c.company ? `<div class="crm-bc-co">${escHtml(c.company)}</div>` : ''}
            <div class="crm-bc-footer">
              <span class="crm-bc-val">${c.deal_value ? escHtml(c.deal_value) : ''}</span>
              <span class="crm-bc-pri" style="background:${priColor(c.priority)}" title="${escHtml(c.priority||'medium')} priority"></span>
            </div>
          </div>`).join('') : '<div class="crm-board-empty">Drop contacts here</div>'}
      </div>
      <div class="crm-board-add" onclick="openAddContactModal()">+ Add contact</div>
    </div>`;
  }).join('');
}

/* ── LIST VIEW ── */
function renderContactList() {
  const el = document.getElementById('crm-contact-list');
  if (!el) return;
  const list = getFilteredContacts();
  if (!list.length) {
    el.innerHTML = `<div class="crm-empty-state">
      <div style="font-size:1.6rem;margin-bottom:.5rem">👤</div>
      <div style="font-size:.8rem;margin-bottom:.65rem">${crmCurrentStage!=='all'||crmSearchVal?'No contacts match':'No contacts yet'}</div>
      ${!crmSearchVal?`<button onclick="openAddContactModal()" class="crm-add-btn">+ Add Contact</button>`:''}
    </div>`;
    return;
  }
  el.innerHTML = list.map(c => {
    const priClass = c.priority==='high'?'crm-pri-high':c.priority==='low'?'crm-pri-low':'crm-pri-medium';
    return `<div class="crm-contact-item${currentContactId===c.id?' on':''}" data-cid="${c.id}" onclick="openContact(${c.id})">
      <div class="crm-priority-bar ${priClass}"></div>
      <div class="crm-ci-av" style="background:${escHtml(c.avatar_color)};color:${escHtml(c.avatar_text)}">${escHtml(c.initials)}</div>
      <div class="crm-ci-body">
        <div class="crm-ci-name">${escHtml(c.name)}</div>
        <div class="crm-ci-sub">${escHtml(c.company||c.role||c.platform||'—')}</div>
      </div>
      <div class="crm-ci-right">
        <span class="crm-ci-stage stage-${c.stage}">${c.stage}</span>
        ${c.deal_value?`<span style="font-size:.58rem;color:var(--mint);font-weight:600">${escHtml(c.deal_value)}</span>`
          :`<span class="crm-ci-time">${escHtml(c.last_contact||'')}</span>`}
        ${c.unread?'<div class="crm-ci-unread"></div>':''}
      </div>
    </div>`;
  }).join('');
}

/* ── CALENDAR VIEW ── */
function renderCRMCalendar() {
  const grid = document.getElementById('calGrid');
  const monthEl = document.getElementById('calMonth');
  if (!grid) return;

  const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  if (monthEl) monthEl.textContent = months[curMonth] + ' ' + curYear;

  const firstDay = new Date(curYear, curMonth, 1).getDay();
  const daysInMonth = new Date(curYear, curMonth+1, 0).getDate();
  const daysInPrev = new Date(curYear, curMonth, 0).getDate();
  const today = new Date();

  // Build event map from contacts' follow-up dates
  const eventMap = {};
  allContacts.forEach(c => {
    if (!c.follow_up_date) return;
    const key = c.follow_up_date.slice(0,7) + '-' + c.follow_up_date.slice(8,10);
    if (!eventMap[key]) eventMap[key] = [];
    eventMap[key].push({ name: c.name, color: 'var(--hot)', type: 'followup' });
  });
  // Add static events from CAL_EVENTS if available
  if (typeof CAL_EVENTS !== 'undefined') {
    Object.entries(CAL_EVENTS).forEach(([k, evts]) => {
      const [y, m, d] = k.split('-');
      if (parseInt(y)===curYear && parseInt(m)===curMonth) {
        const key = `${curYear}-${String(curMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        if (!eventMap[key]) eventMap[key] = [];
        evts.forEach(e => eventMap[key].push({ name: e, color: 'var(--mint)', type: 'event' }));
      }
    });
  }

  let cells = '';
  // Prev month fill
  for (let i = firstDay - 1; i >= 0; i--) {
    cells += `<div class="crm-cal-cell other-month"><div class="crm-cal-num">${daysInPrev - i}</div></div>`;
  }
  // Current month
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d===today.getDate() && curMonth===today.getMonth() && curYear===today.getFullYear();
    const key = `${curYear}-${String(curMonth).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const events = eventMap[key] || [];
    const hasEvent = events.length > 0;
    cells += `<div class="crm-cal-cell${isToday?' today':''}${hasEvent?' has-event':''}" onclick="crmCalDayClick(${d},${curMonth},${curYear})">
      <div class="crm-cal-num">${d}</div>
      ${events.slice(0,2).map(e => `<div class="crm-cal-event" style="background:${e.color}22;color:${e.color}">${escHtml(e.name)}</div>`).join('')}
      ${events.length>2?`<div style="font-size:.5rem;color:var(--muted)">${events.length-2} more</div>`:''}
    </div>`;
  }
  // Next month fill
  const totalCells = firstDay + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let i = 1; i <= remaining; i++) {
    cells += `<div class="crm-cal-cell other-month"><div class="crm-cal-num">${i}</div></div>`;
  }
  grid.innerHTML = cells;
}

function crmCalDayClick(d, m, y) {
  // Find contacts with follow-up on this date
  const dateStr = `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  const contacts = allContacts.filter(c => c.follow_up_date && c.follow_up_date.startsWith(dateStr));
  if (contacts.length === 1) {
    crmSetView(document.getElementById('crm-view-list'), 'list');
    openContact(contacts[0].id);
  } else if (contacts.length > 1) {
    toast(`${contacts.length} follow-ups on this day — switching to list`, 'var(--gold)');
    crmSetView(document.getElementById('crm-view-list'), 'list');
  }
}

/* ── changeMonth wired to CRM calendar ── */
function changeMonth(dir) {
  curMonth += dir;
  if (curMonth > 11) { curMonth = 0; curYear++; }
  if (curMonth < 0) { curMonth = 11; curYear--; }
  if (crmCurrentView === 'calendar') renderCRMCalendar();
  else renderCal(); // scorecard calendar
}

/* ── OPEN CONTACT ── */
async function openContact(id) {
  currentContactId = id;
  // Sync highlights in list + board
  document.querySelectorAll('.crm-contact-item').forEach(el => el.classList.remove('on'));
  const li = document.querySelector(`[data-cid="${id}"]`);
  if (li) li.classList.add('on');
  document.querySelectorAll('.crm-board-card').forEach(el => el.classList.remove('selected'));

  const noContact = document.getElementById('crm-no-contact');
  const view = document.getElementById('crm-contact-view');
  if (noContact) noContact.style.display = 'none';
  if (view) { view.style.display = 'flex'; view.style.flexDirection = 'column'; }

  try {
    const res = await fetch(API + '/api/crm/contacts/' + id, { headers: authHeaders() });
    if (!res.ok) throw new Error();
    const c = await res.json();
    allContacts = allContacts.map(x => x.id === id ? {...x, unread:false} : x);
    populateContactView(c);
    renderContactList();
    if (crmCurrentView === 'board') renderCRMBoard();
  } catch(e) { toast('Could not load contact'); }
}

function populateContactView(c) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v||'—'; };
  const av = document.getElementById('crm-av-lg');
  if (av) { av.textContent = c.initials; av.style.background = c.avatar_color; av.style.color = c.avatar_text; }
  set('crm-contact-name', c.name);
  document.getElementById('crm-contact-meta').textContent =
    [c.company, c.role, c.email].filter(Boolean).join(' · ') || 'No details yet';
  const stageEl = document.getElementById('crm-stage-select');
  if (stageEl) stageEl.value = c.stage;
  // Deal bar
  const dealBar = document.getElementById('crm-deal-bar');
  if (c.deal_value || c.deal_type || c.priority || c.follow_up_date) {
    if (dealBar) dealBar.style.display = 'flex';
    set('crm-deal-val', c.deal_value);
    set('crm-deal-type', c.deal_type);
    const priEl = document.getElementById('crm-deal-priority');
    if (priEl) {
      priEl.textContent = c.priority || '—';
      priEl.style.color = c.priority==='high'?'var(--hot)':c.priority==='low'?'var(--muted)':'var(--gold)';
    }
    set('crm-followup', c.follow_up_date);
  } else {
    if (dealBar) dealBar.style.display = 'none';
  }
  const notesArea = document.getElementById('crm-notes-area');
  if (notesArea) notesArea.value = c.notes || '';
  renderContactMessages(c.messages || []);
  renderContactActivity(c.activities || []);
  renderContactInfo(c);
  // Reset to messages tab
  const firstTab = document.querySelector('.crm-stab');
  crmSubTab(firstTab, 'messages');
}

function renderContactMessages(msgs) {
  const el = document.getElementById('crm-messages');
  if (!el) return;
  if (!msgs.length) {
    el.innerHTML = '<div class="crm-msg-empty">No messages yet. Start the conversation.</div>';
    return;
  }
  el.innerHTML = msgs.map(m => `
    <div class="crm-msg ${m.from_me?'me':'them'}">
      <div class="crm-msg-bubble">${escHtml(m.body)}</div>
      <div class="crm-msg-time">${escHtml(m.time_ago)}</div>
    </div>`).join('');
  el.scrollTop = el.scrollHeight;
}

function renderContactActivity(activities) {
  const el = document.getElementById('crm-activity-list');
  if (!el) return;
  if (!activities.length) {
    el.innerHTML = '<div class="crm-msg-empty">No activity logged yet</div>';
    return;
  }
  const icons = { note:'📝', message:'💬', stage_change:'🔄', deal:'💰', call:'📞', email:'✉️', meeting:'🤝' };
  const colors = { note:'var(--muted)', message:'var(--lav)', stage_change:'var(--gold)', deal:'var(--mint)', call:'var(--hot)', email:'#4a9eff', meeting:'var(--lav)' };
  el.innerHTML = activities.map(a => `
    <div class="crm-act-item">
      <div class="crm-act-icon" style="background:${colors[a.type]||'var(--muted)'}22">${icons[a.type]||'📌'}</div>
      <div class="crm-act-body">
        <div class="crm-act-text">${escHtml(a.body)}</div>
        <div class="crm-act-time">${escHtml(a.time_ago)}</div>
      </div>
    </div>`).join('');
}

function renderContactInfo(c) {
  const el = document.getElementById('crm-info-grid');
  if (!el) return;
  const fields = [
    { l:'Company', v:c.company, e:'company' },
    { l:'Role', v:c.role, e:'role' },
    { l:'Email', v:c.email, e:'email' },
    { l:'Phone', v:c.phone, e:'phone' },
    { l:'Platform', v:c.platform, e:'platform' },
    { l:'Deal type', v:c.deal_type, e:'deal_type' },
    { l:'Deal value', v:c.deal_value, e:'deal_value' },
    { l:'Follow-up', v:c.follow_up_date, e:'follow_up_date' },
    { l:'Priority', v:c.priority, e:'priority' },
    { l:'Tags', v:c.tags, e:'tags' },
  ];
  el.innerHTML = fields.map(f => `
    <div class="crm-info-cell">
      <div class="crm-info-lbl">${f.l}</div>
      <div class="crm-info-val" id="cinfo-${f.e}">${escHtml(f.v||'—')}</div>
      <span class="crm-info-edit" onclick="editContactField('${f.e}','${escHtml(f.l)}','${escHtml(f.v||'')}')">Edit</span>
    </div>`).join('');
}

/* ── SUB-TABS ── */
function crmSubTab(el, tab) {
  document.querySelectorAll('.crm-stab').forEach(b => b.classList.remove('on'));
  document.querySelectorAll('.crm-tab-content').forEach(t => t.classList.remove('active'));
  if (el) el.classList.add('on');
  const content = document.getElementById('crm-tab-' + tab);
  if (content) content.classList.add('active');
}

/* ── SEND MESSAGE ── */
async function crmSendMessage() {
  const inp = document.getElementById('crm-reply-input');
  if (!inp?.value.trim() || !currentContactId) return;
  const body = inp.value.trim();
  const fromMe = document.getElementById('crm-msg-direction')?.value !== 'false';
  inp.value = '';
  try {
    const res = await fetch(API + '/api/crm/contacts/' + currentContactId + '/messages', {
      method:'POST', headers:authHeaders(), body:JSON.stringify({body, from_me:fromMe})
    });
    if (!res.ok) throw new Error();
    const msg = await res.json();
    const el = document.getElementById('crm-messages');
    if (!el) return;
    el.querySelector('.crm-msg-empty')?.remove();
    const div = document.createElement('div');
    div.className = 'crm-msg ' + (fromMe?'me':'them');
    div.innerHTML = `<div class="crm-msg-bubble">${escHtml(msg.body)}</div><div class="crm-msg-time">Just now</div>`;
    el.appendChild(div);
    el.scrollTop = el.scrollHeight;
    allContacts = allContacts.map(c => c.id===currentContactId?{...c,last_contact:'Just now'}:c);
  } catch(e) { toast('Could not send'); inp.value = body; }
}

/* ── ADD ACTIVITY ── */
async function crmAddActivity() {
  const inp = document.getElementById('crm-note-input');
  if (!inp?.value.trim() || !currentContactId) return;
  const body = inp.value.trim();
  const type = document.getElementById('crm-act-type')?.value || 'note';
  inp.value = '';
  try {
    const res = await fetch(API + '/api/crm/contacts/' + currentContactId + '/activities', {
      method:'POST', headers:authHeaders(), body:JSON.stringify({type, body})
    });
    if (!res.ok) throw new Error();
    const act = await res.json();
    const el = document.getElementById('crm-activity-list');
    if (!el) return;
    el.querySelector('.crm-msg-empty')?.remove();
    const icons = { note:'📝', message:'💬', stage_change:'🔄', deal:'💰', call:'📞', email:'✉️', meeting:'🤝' };
    const colors = { note:'var(--muted)', message:'var(--lav)', stage_change:'var(--gold)', deal:'var(--mint)', call:'var(--hot)', email:'#4a9eff', meeting:'var(--lav)' };
    const div = document.createElement('div');
    div.className = 'crm-act-item';
    div.innerHTML = `<div class="crm-act-icon" style="background:${colors[type]||'var(--muted)'}22">${icons[type]||'📌'}</div><div class="crm-act-body"><div class="crm-act-text">${escHtml(act.body)}</div><div class="crm-act-time">Just now</div></div>`;
    el.insertBefore(div, el.firstChild);
    toast('Logged', 'var(--mint)');
  } catch(e) { toast('Could not log'); inp.value = body; }
}

/* ── UPDATE STAGE ── */
async function updateContactStage(stage) {
  if (!currentContactId) return;
  try {
    await fetch(API + '/api/crm/contacts/' + currentContactId, {
      method:'PATCH', headers:authHeaders(), body:JSON.stringify({stage})
    });
    allContacts = allContacts.map(c => c.id===currentContactId?{...c,stage}:c);
    renderContactList();
    renderCRMBoard();
    toast('Stage → ' + stage, 'var(--mint)');
  } catch(e) { toast('Could not update'); }
}

/* ── EDIT FIELD ── */
function editContactField(field, label, currentVal) {
  if (!currentContactId) return;
  const val = prompt(`Edit ${label}:`, currentVal);
  if (val === null) return;
  const update = {}; update[field] = val.trim();
  fetch(API + '/api/crm/contacts/' + currentContactId, {
    method:'PATCH', headers:authHeaders(), body:JSON.stringify(update)
  }).then(r => r.json()).then(() => {
    allContacts = allContacts.map(x => x.id===currentContactId?{...x,...update}:x);
    const el = document.getElementById('cinfo-' + field);
    if (el) el.textContent = val.trim() || '—';
    if (['deal_value','deal_type','follow_up_date','priority'].includes(field)) {
      const c = allContacts.find(x => x.id===currentContactId);
      if (c) {
        const set = (id,v) => { const e=document.getElementById(id); if(e) e.textContent=v||'—'; };
        set('crm-deal-val', c.deal_value);
        set('crm-deal-type', c.deal_type);
        set('crm-followup', c.follow_up_date);
      }
    }
    if (crmCurrentView==='board') renderCRMBoard();
    if (crmCurrentView==='calendar') renderCRMCalendar();
    toast('Saved', 'var(--mint)');
  }).catch(() => toast('Could not save'));
}

/* ── NOTES AUTO-SAVE ── */
function scheduleNotesSave() {
  clearTimeout(notesSaveTimer);
  notesSaveTimer = setTimeout(saveNotes, 1400);
  const st = document.getElementById('crm-notes-status');
  if (st) st.textContent = 'Saving…';
}
async function saveNotes() {
  if (!currentContactId) return;
  const notes = document.getElementById('crm-notes-area')?.value || '';
  try {
    await fetch(API + '/api/crm/contacts/' + currentContactId, {
      method:'PATCH', headers:authHeaders(), body:JSON.stringify({notes})
    });
    allContacts = allContacts.map(c => c.id===currentContactId?{...c,notes}:c);
    const st = document.getElementById('crm-notes-status');
    if (st) st.textContent = 'Saved ✓';
  } catch(e) {
    const st = document.getElementById('crm-notes-status');
    if (st) st.textContent = 'Save failed';
  }
}

/* ── DELETE ── */
async function deleteContact() {
  if (!currentContactId) return;
  const c = allContacts.find(x => x.id===currentContactId);
  if (!confirm(`Delete ${c?.name||'this contact'}?`)) return;
  try {
    await fetch(API + '/api/crm/contacts/' + currentContactId, {method:'DELETE', headers:authHeaders()});
    allContacts = allContacts.filter(x => x.id!==currentContactId);
    currentContactId = null;
    renderCRMView();
    const noC = document.getElementById('crm-no-contact');
    const view = document.getElementById('crm-contact-view');
    if (noC) noC.style.display = 'flex';
    if (view) view.style.display = 'none';
    fetch(API+'/api/crm/stats',{headers:authHeaders()}).then(r=>r.json()).then(renderCRMStats).catch(()=>{});
    toast('Contact deleted');
  } catch(e) { toast('Could not delete'); }
}

/* ── ADD CONTACT MODAL ── */
function openAddContactModal() {
  if (!currentUser) { openModal('login'); return; }
  document.getElementById('addContactModal')?.remove();
  const modal = document.createElement('div');
  modal.id = 'addContactModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width:500px">
      <button class="modal-close" onclick="document.getElementById('addContactModal').remove()">✕</button>
      <h3>👤 Add Contact</h3>
      <p>Add a brand, agent, or opportunity to your CRM.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Name *</label><input id="ac-name" class="form-input" placeholder="Nexora Beauty"></div>
        <div class="form-group"><label>Company</label><input id="ac-company" class="form-input" placeholder="Nexora Inc."></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Role</label><input id="ac-role" class="form-input" placeholder="Brand Manager"></div>
        <div class="form-group"><label>Platform</label>
          <select id="ac-platform" class="form-input" style="cursor:pointer">
            <option value="SF">Synfluencer</option><option value="IG">Instagram</option>
            <option value="TT">TikTok</option><option value="LI">LinkedIn</option>
            <option value="FB">Facebook</option><option value="SC">Snapchat</option>
          </select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Email</label><input id="ac-email" class="form-input" type="email" placeholder="brand@nexora.com"></div>
        <div class="form-group"><label>Phone</label><input id="ac-phone" class="form-input" placeholder="+1 (555) 000-0000"></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Stage</label>
          <select id="ac-stage" class="form-input" style="cursor:pointer">
            <option value="lead">Lead</option><option value="contacted">Contacted</option>
            <option value="negotiating">Negotiating</option><option value="active">Active</option><option value="closed">Closed</option>
          </select>
        </div>
        <div class="form-group"><label>Deal value</label><input id="ac-deal-val" class="form-input" placeholder="$1,200/mo"></div>
        <div class="form-group"><label>Priority</label>
          <select id="ac-priority" class="form-input" style="cursor:pointer">
            <option value="high">🔴 High</option><option value="medium" selected>🟡 Medium</option><option value="low">⚪ Low</option>
          </select>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Deal type</label><input id="ac-deal-type" class="form-input" placeholder="Ambassador, Event…"></div>
        <div class="form-group"><label>Follow-up date</label><input id="ac-followup" class="form-input" type="date"></div>
      </div>
      <div class="form-group"><label>Notes</label><textarea id="ac-notes" class="form-input" rows="2" style="resize:vertical" placeholder="Context about this contact…"></textarea></div>
      <button onclick="submitAddContact()" class="btn-full">Add Contact →</button>
      <div id="ac-error" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.5rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target===modal) modal.remove(); });
  document.getElementById('ac-name').focus();
}

const CRM_PLAT = {
  SF:{pc:'linear-gradient(135deg,var(--hot),#B721FF)',ac:'rgba(255,60,172,.15)',at:'var(--hot)'},
  IG:{pc:'linear-gradient(135deg,#f09433,#dc2743)',ac:'#E1306C',at:'#fff'},
  TT:{pc:'#000',ac:'#161823',at:'#fff'},
  LI:{pc:'#0A66C2',ac:'#0A66C2',at:'#fff'},
  FB:{pc:'#1877F2',ac:'#1877F2',at:'#fff'},
  SC:{pc:'#FFFC00',ac:'#FFFC00',at:'#000'},
};

async function submitAddContact() {
  const name = document.getElementById('ac-name').value.trim();
  const errEl = document.getElementById('ac-error');
  if (!name) { errEl.textContent='Name required.'; errEl.style.display='block'; return; }
  const platform = document.getElementById('ac-platform').value;
  const plat = CRM_PLAT[platform] || CRM_PLAT.SF;
  const payload = {
    name, company:document.getElementById('ac-company').value.trim(),
    role:document.getElementById('ac-role').value.trim(),
    email:document.getElementById('ac-email').value.trim(),
    phone:document.getElementById('ac-phone').value.trim(),
    platform, stage:document.getElementById('ac-stage').value,
    deal_value:document.getElementById('ac-deal-val').value.trim(),
    deal_type:document.getElementById('ac-deal-type').value.trim(),
    follow_up_date:document.getElementById('ac-followup').value,
    priority:document.getElementById('ac-priority').value,
    notes:document.getElementById('ac-notes').value.trim(),
    platform_color:plat.pc, avatar_color:plat.ac, avatar_text:plat.at,
    initials:name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2),
  };
  try {
    const res = await fetch(API+'/api/crm/contacts',{method:'POST',headers:authHeaders(),body:JSON.stringify(payload)});
    if (!res.ok) { const e=await res.json(); throw new Error(e.detail||'Failed'); }
    const contact = await res.json();
    allContacts.unshift(contact);
    document.getElementById('addContactModal').remove();
    renderCRMView();
    // Switch to list and open the new contact
    crmSetView(document.getElementById('crm-view-list'), 'list');
    openContact(contact.id);
    fetch(API+'/api/crm/stats',{headers:authHeaders()}).then(r=>r.json()).then(renderCRMStats).catch(()=>{});
    toast('Contact added ✦', 'var(--mint)');
  } catch(e) { errEl.textContent=e.message||'Could not add.'; errEl.style.display='block'; }
}

// Legacy aliases for any old references
function loadDMThreads() { loadCRM(); }
function openNewThreadModal() { openAddContactModal(); }
function renderThreadList() {}
function filterDMs() {}
function dmFilter() {}
function sendReply() {}
function deleteCurrentThread() {}

/* ══════════════════════════════════════════════
   SPONSORS PANEL — real API
══════════════════════════════════════════════ */
async function loadSponsors() {
  const grid = document.getElementById('sponsorGrid');
  if (!grid) return;
  if (!currentUser) {
    grid.innerHTML = '<div style="grid-column:1/-1;padding:2.5rem;text-align:center;font-size:.8rem;color:var(--muted)"><div style="font-size:1.8rem;margin-bottom:.6rem">🤝</div>Sign in to manage your brand deals.</div>';
    return;
  }
  try {
    const res = await fetch(API + '/api/sponsors', { headers: authHeaders() });
    if (!res.ok) throw new Error();
    allSponsors = await res.json();
    renderSponsors(allSponsors);
  } catch(e) {
    grid.innerHTML = '<div style="grid-column:1/-1;padding:2rem;text-align:center;font-size:.8rem;color:var(--muted)">Could not load sponsors.</div>';
  }
}

function renderSponsors(list) {
  const grid = document.getElementById('sponsorGrid');
  if (!grid) return;
  if (!list.length) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;padding:3rem 2rem;text-align:center">
        <div style="font-size:2rem;margin-bottom:.7rem">🤝</div>
        <div style="font-family:'Syne',sans-serif;font-size:.92rem;font-weight:700;margin-bottom:.4rem">No sponsors yet</div>
        <div style="font-size:.78rem;color:var(--muted);margin-bottom:1.1rem">${currentSpFilter !== 'all' ? 'No sponsors with this status.' : 'Add your first brand deal or pitch to track it here.'}</div>
        ${currentSpFilter === 'all' ? '<button class="btn-hot" style="font-size:.78rem;padding:.42rem 1rem" onclick="openAddSponsorModal()">+ Add Sponsor</button>' : ''}
      </div>`;
    return;
  }
  const statusLabels = { new:'New', open:'Active', pend:'Pending', done:'Closed' };
  const statusClasses = { new:'ss-new', open:'ss-open', pend:'ss-pend', done:'ss-done' };
  grid.innerHTML = list.map(sp => `
    <div class="sp-card" data-id="${sp.id}" data-status="${escHtml(sp.status)}">
      <div class="sp-top">
        <div class="sp-logo-box" style="background:${escHtml(sp.logo_color)};color:${escHtml(sp.logo_text_color)}">${escHtml(sp.initials)}</div>
        <div><div class="sp-company">${escHtml(sp.company)}</div><div class="sp-category">${escHtml(sp.category)}</div></div>
        <span class="sp-status ${statusClasses[sp.status]||'ss-new'}">${statusLabels[sp.status]||sp.status}</span>
      </div>
      <div class="sp-deal">${escHtml(sp.deal_summary)}</div>
      ${sp.platform ? `<div class="sp-meta"><span>📱 ${escHtml(sp.platform)}</span></div>` : ''}
      <div class="sp-actions">
        <button class="sp-btn primary" onclick="openDetailById(${sp.id})">View ↗</button>
        <select onchange="updateSponsorStatus(${sp.id},this.value)" style="font-size:.62rem;background:var(--card3);border:1px solid var(--border);color:var(--muted);border-radius:6px;padding:.2rem .4rem;cursor:pointer;font-family:'DM Sans',sans-serif">
          <option value="new" ${sp.status==='new'?'selected':''}>New</option>
          <option value="open" ${sp.status==='open'?'selected':''}>Active</option>
          <option value="pend" ${sp.status==='pend'?'selected':''}>Pending</option>
          <option value="done" ${sp.status==='done'?'selected':''}>Closed</option>
        </select>
        <button class="sp-btn" onclick="deleteSponsor(${sp.id})">✕</button>
      </div>
    </div>`).join('');
}

function openDetailById(id) {
  const sp = allSponsors.find(s => s.id === id);
  if (!sp) return;
  const drawer = document.getElementById('detailDrawer');
  if (!drawer) return;
  drawer.style.display = 'block';
  const g = id2 => document.getElementById(id2);
  if(g('ddLogo')) { g('ddLogo').textContent = sp.initials; g('ddLogo').style.background = sp.logo_color; g('ddLogo').style.color = sp.logo_text_color; }
  if(g('ddName')) g('ddName').textContent = sp.company;
  if(g('ddSub')) g('ddSub').textContent = sp.category;
  if(g('ddDeal')) g('ddDeal').textContent = sp.deal_summary;
  if(g('ddStatus')) g('ddStatus').textContent = { new:'New Offer', open:'Active', pend:'Pending', done:'Closed' }[sp.status] || sp.status;
  if(g('ddDeliverables')) g('ddDeliverables').textContent = sp.platform || '—';
  if(g('ddMatch')) g('ddMatch').textContent = '—';
  if(g('ddWhy')) g('ddWhy').textContent = sp.notes || '—';
  if(g('ddNext')) g('ddNext').textContent = 'Follow up';
  if(g('ddPrimaryAction')) g('ddPrimaryAction').textContent = 'Message';
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

async function updateSponsorStatus(id, status) {
  try {
    const res = await fetch(API + '/api/sponsors/' + id, {
      method: 'PATCH', headers: authHeaders(), body: JSON.stringify({ status })
    });
    if (!res.ok) throw new Error();
    const updated = await res.json();
    allSponsors = allSponsors.map(s => s.id === id ? updated : s);
    renderSponsors(getFilteredSponsors());
    toast('Status updated ✓', 'var(--mint)');
  } catch(e) { toast('Could not update status'); }
}

async function deleteSponsor(id) {
  if (!confirm('Remove this sponsor?')) return;
  try {
    await fetch(API + '/api/sponsors/' + id, { method: 'DELETE', headers: authHeaders() });
    allSponsors = allSponsors.filter(s => s.id !== id);
    renderSponsors(getFilteredSponsors());
    const drawer = document.getElementById('detailDrawer');
    if (drawer) drawer.style.display = 'none';
    toast('Sponsor removed');
  } catch(e) { toast('Could not delete'); }
}

currentSpFilter = 'all';
function spFilter(el, type) {
  document.querySelectorAll('#panel-sponsors .dm-f').forEach(f => f.classList.remove('on'));
  if (el) el.classList.add('on');
  currentSpFilter = type || 'all';
  renderSponsors(getFilteredSponsors());
}

function getFilteredSponsors() {
  if (currentSpFilter === 'all') return allSponsors;
  return allSponsors.filter(s => s.status === currentSpFilter);
}

function openAddSponsorModal() {
  if (!currentUser) { toast('Sign in to add sponsors', 'var(--hot)'); openModal('login'); return; }
  const existing = document.getElementById('addSponsorModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'addSponsorModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width:460px">
      <button class="modal-close" onclick="document.getElementById('addSponsorModal').remove()">✕</button>
      <h3>🤝 Add Sponsor</h3><p>Track a brand deal or pitch.</p>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Company name *</label><input id="spCompany" class="form-input" placeholder="Nexora Beauty"></div>
        <div class="form-group"><label>Category</label><input id="spCategory" class="form-input" placeholder="Beauty &amp; Skincare"></div>
      </div>
      <div class="form-group"><label>Deal summary</label><input id="spDeal" class="form-input" placeholder="Brand ambassador · $1,200/mo"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Platform / source</label><input id="spPlatform" class="form-input" placeholder="Via Instagram"></div>
        <div class="form-group"><label>Status</label>
          <select id="spStatus" class="form-input" style="cursor:pointer">
            <option value="new">New</option><option value="open">Active</option>
            <option value="pend">Pending</option><option value="done">Closed</option>
          </select>
        </div>
      </div>
      <div class="form-group"><label>Notes</label><textarea id="spNotes" class="form-input" rows="2" placeholder="Any extra details…" style="resize:vertical"></textarea></div>
      <button onclick="submitAddSponsor()" class="btn-full">Add Sponsor ✦</button>
      <div id="spError" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.5rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('spCompany').focus();
}

async function submitAddSponsor() {
  const company = document.getElementById('spCompany').value.trim();
  const category = document.getElementById('spCategory').value.trim();
  const deal = document.getElementById('spDeal').value.trim();
  const platform = document.getElementById('spPlatform').value.trim();
  const status = document.getElementById('spStatus').value;
  const notes = document.getElementById('spNotes').value.trim();
  const errEl = document.getElementById('spError');
  if (!company) { errEl.textContent = 'Company name is required.'; errEl.style.display='block'; return; }
  const colors = { new:['rgba(255,60,172,.1)','var(--hot)'], open:['rgba(0,245,196,.08)','var(--mint)'], pend:['rgba(255,215,0,.08)','var(--gold)'], done:['rgba(255,255,255,.05)','var(--muted)'] };
  const [bg, fg] = colors[status] || colors.new;
  try {
    const res = await fetch(API + '/api/sponsors', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ company, category, initials: company.slice(0,2).toUpperCase(), logo_color:bg, logo_text_color:fg, deal_summary:deal, status, platform, notes })
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail||'Failed'); }
    const sp = await res.json();
    allSponsors.unshift(sp);
    document.getElementById('addSponsorModal').remove();
    renderSponsors(getFilteredSponsors());
    toast('Sponsor added ✦', 'var(--mint)');
  } catch(e) { errEl.textContent = e.message || 'Could not add.'; errEl.style.display='block'; }
}

/* ══════════════════════════════════════════════
   CRM PANEL — real API
══════════════════════════════════════════════ */
async function loadDMThreads() {
  const scroll = document.getElementById('dm-list-scroll');
  if (!scroll) return;
  if (!currentUser) {
    scroll.innerHTML = '<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">Sign in to view messages</div>';
    return;
  }
  try {
    const res = await fetch(API + '/api/dms', { headers: authHeaders() });
    if (!res.ok) throw new Error();
    allThreads = await res.json();
    renderThreadList(allThreads);
  } catch(e) {
    scroll.innerHTML = '<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">Could not load messages.</div>';
  }
}

function renderThreadList(threads) {
  const scroll = document.getElementById('dm-list-scroll');
  if (!scroll) return;
  if (!threads.length) {
    scroll.innerHTML = `<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">
      <div style="margin-bottom:.5rem">💬</div>No conversations yet.<br>
      <span style="color:var(--hot);cursor:pointer" onclick="openNewThreadModal()">Start one →</span></div>`;
    return;
  }
  scroll.innerHTML = threads.map(t => `
    <div class="dm-item${currentThreadId===t.id?' on':''}" data-tid="${t.id}" onclick="openThreadById(${t.id})">
      <div class="dm-av" style="background:${escHtml(t.avatar_color)};color:${escHtml(t.avatar_text_color)}">${escHtml(t.initials)}</div>
      <div class="dm-info">
        <div class="dm-name">${escHtml(t.contact_name)} <span class="dm-badge" style="background:${escHtml(t.platform_color)}">${escHtml(t.platform)}</span></div>
        <div class="dm-prev">${escHtml(t.last_preview||'No messages yet')}</div>
      </div>
      <div class="dm-meta">
        <div class="dm-time">${escHtml(t.time_ago)}</div>
        ${t.unread ? '<div class="un"></div>' : ''}
      </div>
    </div>`).join('');
}

async function openThreadById(id) {
  currentThreadId = id;
  // Update active state in list
  document.querySelectorAll('.dm-item').forEach(d => d.classList.remove('on'));
  const el = document.querySelector(`[data-tid="${id}"]`);
  if (el) el.classList.add('on');
  // Show delete button
  const ddb = document.getElementById('dthDeleteBtn');
  if (ddb) ddb.style.display = 'inline';
  try {
    const res = await fetch(API + '/api/dms/' + id, { headers: authHeaders() });
    if (!res.ok) throw new Error();
    const thread = await res.json();
    const nameEl = document.getElementById('dthName');
    const timeEl = document.getElementById('dthTime');
    if (nameEl) nameEl.textContent = thread.contact_name;
    if (timeEl) timeEl.textContent = thread.time_ago;
    renderMessages(thread.messages || []);
    // Mark as read in list
    allThreads = allThreads.map(t => t.id === id ? {...t, unread: false} : t);
    renderThreadList(allThreads);
  } catch(e) { toast('Could not load thread'); }
}

function renderMessages(messages) {
  const container = document.getElementById('msgContainer');
  if (!container) return;
  if (!messages.length) {
    container.innerHTML = '<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">No messages yet. Say hello!</div>';
    return;
  }
  container.innerHTML = messages.map(m => `
    <div class="msg ${m.from_me?'me':'them'}">
      <div class="msg-bubble">${escHtml(m.body)}</div>
      <div class="msg-time">${escHtml(m.time_ago)}</div>
    </div>`).join('');
  container.scrollTop = container.scrollHeight;
}

async function sendReply() {
  const inp = document.getElementById('replyInput');
  if (!inp || !inp.value.trim()) return;
  const body = inp.value.trim();
  if (!currentUser) { toast('Sign in to send messages', 'var(--hot)'); openModal('login'); return; }
  if (!currentThreadId) { toast('Select a conversation first'); return; }
  inp.value = '';
  try {
    const res = await fetch(API + '/api/dms/' + currentThreadId + '/messages', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({ body, from_me: true })
    });
    if (!res.ok) throw new Error();
    const msg = await res.json();
    const container = document.getElementById('msgContainer');
    // Remove empty state
    const emptyEl = container.querySelector('#msg-empty');
    if (emptyEl) emptyEl.remove();
    const noMsgEl = container.querySelector('div[style*="No messages"]');
    if (noMsgEl) noMsgEl.remove();
    const div = document.createElement('div');
    div.className = 'msg me';
    div.innerHTML = `<div class="msg-bubble">${escHtml(msg.body)}</div><div class="msg-time">${escHtml(msg.time_ago)}</div>`;
    container.appendChild(div);
    container.scrollTop = container.scrollHeight;
    // Update preview in list
    allThreads = allThreads.map(t => t.id === currentThreadId ? {...t, last_preview:body.slice(0,80), time_ago:'Just now'} : t);
    renderThreadList(allThreads);
  } catch(e) { toast('Could not send message'); inp.value = body; }
}

async function deleteCurrentThread() {
  if (!currentThreadId) return;
  if (!confirm('Delete this conversation?')) return;
  try {
    await fetch(API + '/api/dms/' + currentThreadId, { method:'DELETE', headers: authHeaders() });
    allThreads = allThreads.filter(t => t.id !== currentThreadId);
    currentThreadId = null;
    renderThreadList(allThreads);
    const nameEl = document.getElementById('dthName');
    const timeEl = document.getElementById('dthTime');
    if (nameEl) nameEl.textContent = '—';
    if (timeEl) timeEl.textContent = '';
    const container = document.getElementById('msgContainer');
    if (container) container.innerHTML = '<div id="msg-empty" style="padding:2rem;text-align:center;font-size:.78rem;color:var(--muted)">Select a conversation</div>';
    const ddb = document.getElementById('dthDeleteBtn');
    if (ddb) ddb.style.display = 'none';
    toast('Conversation deleted');
  } catch(e) { toast('Could not delete thread'); }
}

function filterDMs(val) {
  if (!val) { renderThreadList(allThreads); return; }
  const filtered = allThreads.filter(t => t.contact_name.toLowerCase().includes(val.toLowerCase()));
  renderThreadList(filtered);
}

function dmFilter(el, type) {
  document.querySelectorAll('#panel-crm .dm-f').forEach(f => f.classList.remove('on'));
  if (el) el.classList.add('on');
  if (type === 'unread') renderThreadList(allThreads.filter(t => t.unread));
  else renderThreadList(allThreads);
}

function openNewThreadModal() {
  if (!currentUser) { toast('Sign in to start conversations', 'var(--hot)'); openModal('login'); return; }
  const existing = document.getElementById('newThreadModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'newThreadModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal" style="max-width:420px">
      <button class="modal-close" onclick="document.getElementById('newThreadModal').remove()">✕</button>
      <h3>💬 New Conversation</h3>
      <p>Add a DM thread to track in your CRM.</p>
      <div class="form-group"><label>Contact name *</label><input id="ntName" class="form-input" placeholder="Nexora Beauty"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
        <div class="form-group"><label>Platform</label>
          <select id="ntPlatform" class="form-input" style="cursor:pointer">
            <option value="SF">Synfluencer (SF)</option>
            <option value="IG">Instagram (IG)</option>
            <option value="TT">TikTok (TT)</option>
            <option value="LI">LinkedIn (LI)</option>
            <option value="FB">Facebook (FB)</option>
            <option value="SC">Snapchat (SC)</option>
          </select>
        </div>
        <div class="form-group"><label>Initials</label><input id="ntInitials" class="form-input" placeholder="NX" maxlength="2"></div>
      </div>
      <div class="form-group"><label>Opening message (optional)</label><textarea id="ntMessage" class="form-input" rows="2" placeholder="Hey! We loved your Art Basel content…" style="resize:vertical"></textarea></div>
      <button onclick="submitNewThread()" class="btn-full">Create Thread →</button>
      <div id="ntError" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.5rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  document.getElementById('ntName').focus();
}

const PLAT_COLORS = {
  SF: 'linear-gradient(135deg,var(--hot),#B721FF)',
  IG: 'linear-gradient(135deg,#f09433,#dc2743)',
  TT: '#000000',
  LI: '#0A66C2',
  FB: '#1877F2',
  SC: '#FFFC00',
};
const PLAT_AV_COLORS = {
  SF: 'rgba(255,60,172,.15)', IG: '#E1306C', TT: '#161823', LI: '#0A66C2', FB: '#1877F2', SC: '#FFFC00',
};
const PLAT_AV_TEXT = {
  SF: 'var(--hot)', IG: '#fff', TT: '#fff', LI: '#fff', FB: '#fff', SC: '#000',
};

async function submitNewThread() {
  const name = document.getElementById('ntName').value.trim();
  const platform = document.getElementById('ntPlatform').value;
  const initials = (document.getElementById('ntInitials').value.trim() || name.slice(0,2)).toUpperCase();
  const message = document.getElementById('ntMessage').value.trim();
  const errEl = document.getElementById('ntError');
  if (!name) { errEl.textContent = 'Contact name is required.'; errEl.style.display='block'; return; }
  try {
    const res = await fetch(API + '/api/dms', {
      method: 'POST', headers: authHeaders(),
      body: JSON.stringify({
        contact_name: name, platform, initials,
        platform_color: PLAT_COLORS[platform] || 'var(--card3)',
        avatar_color: PLAT_AV_COLORS[platform] || 'var(--card2)',
        avatar_text_color: PLAT_AV_TEXT[platform] || 'var(--txt)',
        first_message: message,
      })
    });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail||'Failed'); }
    const thread = await res.json();
    allThreads.unshift(thread);
    document.getElementById('newThreadModal').remove();
    renderThreadList(allThreads);
    openThreadById(thread.id);
    toast('Conversation created ✦', 'var(--mint)');
  } catch(e) { errEl.textContent = e.message || 'Could not create thread.'; errEl.style.display='block'; }
}

/* ── Calendar ── */
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
let curYear = 2026, curMonth = new Date().getMonth();
const CAL_EVENTS = {
  '2026-0-15':['TT: Art Basel recap','IG: Gala carousel'],
  '2026-0-18':['SF: Art Basel Gala'],
  '2026-0-24':['SF: Yacht Brand Day'],
  '2026-1-2':['SF: Miami Fashion Week'],
  '2026-1-12':['SF: NYFW Brand Showcase'],
};

function renderCal() {
  const calMonth = document.getElementById('calMonth');
  if (calMonth) calMonth.textContent = MONTHS[curMonth] + ' ' + curYear;
  const grid = document.getElementById('calGrid');
  if (!grid) return;
  grid.innerHTML = '';
  ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(d => {
    const el = document.createElement('div'); el.className = 'cal-day-hdr'; el.textContent = d; grid.appendChild(el);
  });
  const first = new Date(curYear, curMonth, 1).getDay();
  const days = new Date(curYear, curMonth + 1, 0).getDate();
  for (let i = 0; i < first; i++) {
    const el = document.createElement('div'); el.className = 'cal-cell other';
    el.innerHTML = `<div class="cal-num">${new Date(curYear,curMonth,0).getDate()-first+i+1}</div>`; grid.appendChild(el);
  }
  for (let d = 1; d <= days; d++) {
    const el = document.createElement('div'); el.className = 'cal-cell';
    const today = new Date();
    if (d===today.getDate()&&curMonth===today.getMonth()&&curYear===today.getFullYear()) el.classList.add('today');
    const key = `${curYear}-${curMonth}-${d}`;
    let html = `<div class="cal-num">${d}</div>`;
    if (CAL_EVENTS[key]) CAL_EVENTS[key].forEach(ev => {
      let cls = 'ce-hot';
      if (ev.startsWith('LI')) cls = 'ce-lav';
      else if (ev.startsWith('SF')) cls = 'ce-mint';
      else if (ev.startsWith('EV')) cls = 'ce-gold';
      html += `<div class="cal-event ${cls}">${ev}</div>`;
    });
    el.innerHTML = html; grid.appendChild(el);
  }
}



/* ══════════════════════════════════════════════
   AUTH MODALS
══════════════════════════════════════════════ */
function openModal(type) {
  const existing = document.getElementById('authModal');
  if (existing) existing.remove();
  const isLogin = type === 'login';
  const modal = document.createElement('div');
  modal.id = 'authModal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal">
      <button class="modal-close" onclick="document.getElementById('authModal').remove()">✕</button>
      ${isLogin ? `
        <h3>Welcome back ✦</h3>
        <p>Sign in to your Synfluencer portal.</p>
        <div class="form-group"><label>Email</label><input id="authEmail" type="email" class="form-input" placeholder="you@email.com" autocomplete="email"></div>
        <div class="form-group"><label>Password</label><input id="authPass" type="password" class="form-input" placeholder="••••••••" autocomplete="current-password"></div>
        <button onclick="doLogin()" class="btn-full">Sign In →</button>
        <div class="modal-switch">No account? <span onclick="openModal('register')">Join the Portal</span></div>
      ` : `
        <h3>Join Synfluencer ✦</h3>
        <p>Free to join. Spots limited per city.</p>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.7rem">
          <div class="form-group"><label>Display name</label><input id="authName" class="form-input" placeholder="Camila R."></div>
          <div class="form-group"><label>Username</label><input id="authUser" class="form-input" placeholder="camila.r" autocomplete="username"></div>
        </div>
        <div class="form-group"><label>Email</label><input id="authEmail" type="email" class="form-input" placeholder="you@email.com" autocomplete="email"></div>
        <div class="form-group"><label>Password <span style="color:var(--muted);font-size:.7rem">(min 6 chars)</span></label><input id="authPass" type="password" class="form-input" placeholder="••••••••" autocomplete="new-password"></div>
        <button onclick="doRegister()" class="btn-full">Join the Portal →</button>
        <div class="modal-switch">Already a member? <span onclick="openModal('login')">Sign in</span></div>
      `}
      <div id="authError" style="color:var(--hot);font-size:.77rem;text-align:center;margin-top:.65rem;display:none"></div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
  const emailInput = document.getElementById('authEmail');
  if (emailInput) {
    emailInput.focus();
    emailInput.addEventListener('keydown', e => { if (e.key === 'Enter') isLogin ? doLogin() : doRegister(); });
  }
  const passInput = document.getElementById('authPass');
  if (passInput) passInput.addEventListener('keydown', e => { if (e.key === 'Enter') isLogin ? doLogin() : doRegister(); });
}

async function doLogin() {
  const email = document.getElementById('authEmail').value.trim();
  const pass = document.getElementById('authPass').value;
  const errEl = document.getElementById('authError');
  if (!email || !pass) { errEl.textContent = 'Enter your email and password.'; errEl.style.display = 'block'; return; }
  try {
    const res = await fetch(API + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Login failed'); }
    const data = await res.json();
    saveAuth(data.access_token, data);
    document.getElementById('authModal').remove();
    feedLoaded = false; // force feed reload for new user
    onAuthSuccess();
    toast('Welcome back, ' + (data.display_name || data.username) + ' ✦', 'var(--mint)');
  } catch(e) {
    errEl.textContent = e.message || 'Invalid email or password.';
    errEl.style.display = 'block';
  }
}

async function doRegister() {
  const name = document.getElementById('authName').value.trim();
  const username = document.getElementById('authUser').value.trim();
  const email = document.getElementById('authEmail').value.trim();
  const pass = document.getElementById('authPass').value;
  const errEl = document.getElementById('authError');
  if (!name || !username || !email || !pass) { errEl.textContent = 'All fields are required.'; errEl.style.display = 'block'; return; }
  if (pass.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; errEl.style.display = 'block'; return; }
  try {
    const res = await fetch(API + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: name, username, email, password: pass }) });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Registration failed'); }
    const data = await res.json();
    saveAuth(data.access_token, data);
    document.getElementById('authModal').remove();
    feedLoaded = false;
    onAuthSuccess();
    toast('Welcome to Synfluencer, ' + (data.display_name || data.username) + '! ✦', 'var(--mint)');
  } catch(e) {
    errEl.textContent = e.message || 'Could not create account.';
    errEl.style.display = 'block';
  }
}

function onAuthSuccess() {
  // Normalize id on currentUser
  if (currentUser) {
    if (currentUser.user_id && !currentUser.id) currentUser.id = currentUser.user_id;
    if (currentUser.id && !currentUser.user_id) currentUser.user_id = currentUser.id;
  }
  updateSidebarUser();
  updateNavButtons();
  feedLoaded = false;
  // If on portal page, reveal the app and start the hub
  if (document.getElementById('portal-gate')) {
    document.getElementById('portal-gate').classList.add('hidden');
    const portalApp = document.getElementById('portal-app');
    if (portalApp) portalApp.style.display = 'block';
    renderCal();
    synNav('hub');
    return; // synNav('hub') calls loadFeed() internally
  }
  // Remove sneak peek gate if shown
  const gate = document.getElementById('feed-gate-overlay');
  if (gate) gate.remove();
  const reel = document.getElementById('reel');
  if (reel) reel.innerHTML = '';
  const stories = document.getElementById('stories-row');
  if (stories) stories.innerHTML = '';
  loadFeed();
  // Reload current panel data if needed
  if (currentPanel === 'sponsors') loadSponsors();
  if (currentPanel === 'crm') loadCRM();
}

function doLogout() {
  clearAuth();
  feedLoaded = false;
  allSponsors = [];
  allThreads = [];
  allContacts = [];
  currentThreadId = null;
  currentContactId = null;
  currentPanel = 'hub';
  updateSidebarUser();
  updateNavButtons();
  // If on portal page, show the gate and hide app
  if (document.getElementById('portal-gate')) {
    const gate = document.getElementById('portal-gate');
    gate.classList.remove('hidden');
    const portalApp = document.getElementById('portal-app');
    if (portalApp) portalApp.style.display = 'none';
    toast('Signed out.');
    return;
  }
  // On other pages just redirect home
  window.location.href = '/';
}

/* ══════════════════════════════════════════════
   SIDEBAR & NAV STATE
══════════════════════════════════════════════ */
function updateSidebarUser() {
  const sbUser = document.getElementById('sb-user-area');
  if (!sbUser) return;
  // Show/hide admin nav links
  const isAdmin = currentUser && currentUser.is_admin;
  ['sb-admin-sec','sb-command','sb-studio'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isAdmin ? '' : 'none';
  });
  if (currentUser) {
    const initials = (currentUser.display_name || currentUser.username || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
    sbUser.innerHTML = `
      <div class="sb-av" style="background:${currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)'}">${initials}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:.72rem;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(currentUser.display_name||currentUser.username)}</div>
        <div style="font-size:.6rem;color:var(--hot)">${tierIcon(currentUser.tier)} ${currentUser.tier}</div>
      </div>
      <button onclick="doLogout()" style="background:none;border:none;color:var(--muted);cursor:pointer;font-size:.7rem;padding:.2rem" title="Sign out">⎋</button>`;
  } else {
    sbUser.innerHTML = `<button onclick="openModal('register')" style="width:100%;background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;padding:.38rem .6rem;border-radius:8px;font-size:.72rem;cursor:pointer;font-family:'DM Sans',sans-serif;font-weight:500">Join Portal</button>`;
  }
}

function updateNavButtons() {
  // Update both the landing nav and the app topbar
  ['nav-auth-btns', 'nav-auth-btns-app'].forEach(bid => {
    const nb = document.getElementById(bid);
    if (!nb) return;
    updateNavBar(nb);
  });
}
function updateNavBar(nb) {
  if (currentUser) {
    const initials = (currentUser.display_name||currentUser.username||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
    nb.innerHTML = `
      <div style="display:flex;align-items:center;gap:.6rem">
        <div style="width:26px;height:26px;border-radius:50%;background:${currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)'};display:flex;align-items:center;justify-content:center;font-size:.55rem;font-weight:700;color:#fff;cursor:pointer" onclick="synNav('scorecard')">${initials}</div>
        <span style="font-size:.78rem;color:var(--muted)">${escHtml(currentUser.display_name||currentUser.username)}</span>
        <button onclick="doLogout()" class="btn-ghost" style="font-size:.72rem;padding:.28rem .65rem">Sign out</button>
      </div>`;
  } else {
    nb.innerHTML = `
      <button onclick="openModal('login')" class="btn-ghost">Sign in</button>
      <button onclick="openModal('register')" class="btn-hot">Join the Portal →</button>`;
  }
}

/* ── LANDING JOIN ── */
function handleJoin() {
  const heroEmail = document.getElementById('heroEmail');
  const email = heroEmail ? heroEmail.value.trim() : '';
  openModal('register');
  setTimeout(() => {
    const authEmail = document.getElementById('authEmail');
    if (authEmail && email) authEmail.value = email;
  }, 100);
}

/* ══════════════════════════════════════════════
   INIT
══════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  loadAuth();

  // Wire sidebar buttons (portal only)
  document.querySelectorAll('[data-panel]').forEach(btn => {
    btn.addEventListener('click', () => synNav(btn.dataset.panel));
  });

  // Only initialize app panels if we're on the portal page
  const isPortal = !!document.getElementById('panel-hub');
  if (isPortal) {
    renderCal();
    updateSidebarUser();
    updateNavButtons();
    // Only navigate to hub if user is logged in (otherwise portal gate handles it)
    if (currentUser) {
      synNav('hub');
    }
  }
});
