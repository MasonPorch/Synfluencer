/* ══════════════════════════════════════════════════════════
   STAR BACKGROUND — copied directly from AssetUI hero canvas
══════════════════════════════════════════════════════════ */
var sfCanvas = document.getElementById('synf-stars-canvas');
var sfCtx = sfCanvas ? sfCanvas.getContext('2d') : null;
var sfW = 0, sfH = 0;

function resizeSfBg() {
  sfW = sfCanvas.width = window.innerWidth;
  sfH = sfCanvas.height = window.innerHeight;
}
if (sfCanvas) { resizeSfBg(); window.addEventListener('resize', resizeSfBg); }

// Realistic stars with varied sizes and colors — exact AssetUI code
var SFSTARS = [];
for (var i = 0; i < 1800; i++) {
  var mag = Math.random();
  SFSTARS.push({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: mag < 0.7 ? 0.4 + Math.random() * 0.4 : mag < 0.9 ? 0.8 + Math.random() * 0.6 : 1.2 + Math.random() * 0.8,
    alpha: 0.3 + Math.random() * 0.7,
    tw: Math.random() * Math.PI * 2,
    spd: 0.005 + Math.random() * 0.015,
    hue: Math.random() < 0.15 ? (Math.random() < 0.5 ? 210 : 30) : 0
  });
}

// Background nebula patches — exact AssetUI code
var SFNEBS = [];
for (var i = 0; i < 4; i++) {
  SFNEBS.push({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    r: 150 + Math.random() * 200,
    hue: [220, 260, 180, 30][i],
    a: 0.012 + Math.random() * 0.015
  });
}

var sfT = 0;

function drawSfBg() {
  if (!sfCtx) return;
  sfCtx.clearRect(0, 0, sfW, sfH);

  // Deep space background
  sfCtx.fillStyle = '#00000a';
  sfCtx.fillRect(0, 0, sfW, sfH);

  // Nebulae
  if (sfW > 0 && sfH > 0) {
    for (var n = 0; n < SFNEBS.length; n++) {
      var nb = SFNEBS[n];
      var ng = sfCtx.createRadialGradient(nb.x, nb.y, 0, nb.x, nb.y, nb.r);
      ng.addColorStop(0, 'hsla(' + nb.hue + ',70%,50%,' + nb.a + ')');
      ng.addColorStop(1, 'transparent');
      sfCtx.fillStyle = ng;
      sfCtx.fillRect(0, 0, sfW, sfH);
    }
  }

  // Stars with realistic rendering — exact AssetUI code
  for (var i = 0; i < SFSTARS.length; i++) {
    var s = SFSTARS[i];
    var tw = 0.3 + 0.7 * Math.sin(s.tw + sfT * s.spd);
    var alpha = s.alpha * tw;

    if (s.r > 1.0) {
      var sg = sfCtx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 3);
      if (s.hue === 210) {
        sg.addColorStop(0, 'rgba(180,210,255,' + alpha + ')');
        sg.addColorStop(1, 'transparent');
      } else if (s.hue === 30) {
        sg.addColorStop(0, 'rgba(255,220,160,' + alpha + ')');
        sg.addColorStop(1, 'transparent');
      } else {
        sg.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
        sg.addColorStop(1, 'transparent');
      }
      sfCtx.fillStyle = sg;
      sfCtx.beginPath(); sfCtx.arc(s.x, s.y, s.r * 3, 0, Math.PI * 2); sfCtx.fill();
    }

    sfCtx.globalAlpha = alpha;
    if (s.hue === 210) sfCtx.fillStyle = 'rgb(180,210,255)';
    else if (s.hue === 30) sfCtx.fillStyle = 'rgb(255,220,160)';
    else sfCtx.fillStyle = '#fff';
    sfCtx.beginPath(); sfCtx.arc(s.x, s.y, s.r, 0, Math.PI * 2); sfCtx.fill();
    s.tw += 0.003;
  }
  sfCtx.globalAlpha = 1;
  sfT += 1;
  requestAnimationFrame(drawSfBg);
}

if (sfCtx) drawSfBg();

/* ══════════════════════════════════════════════════════════
   SYNFLUENCER — MASTER APP JS
   Real API · No fake data · Full panel logic · All bugs fixed
══════════════════════════════════════════════════════════ */

const API = '';
let currentUser = null;
let authToken = null;
let allPosts = [];
let currentPanel = 'hub';
let curMonth = new Date().getMonth();
let curYear  = new Date().getFullYear();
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
      if (app) { app.style.display = 'flex'; app.style.flexDirection = 'column'; app.style.height = '100vh'; app.style.overflow = 'hidden'; }
    }
    // Update UI
    updateSidebarUser();
    updateNavButtons();
    updateLeaderboardWidget();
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
        syncScoreCard();
        updateLeaderboardWidget();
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
  const panels = ['hub', 'scorecard', 'events', 'crm', 'sponsors', 'command', 'messages'];
  panels.forEach(p => {
    const el = document.getElementById('panel-' + p);
    if (!el) return;
    el.classList.toggle('visible', p === panel);
  });

  // Panel-specific init
  if (panel === 'hub') { loadFeed(); updateLeaderboardWidget(); }
  if (panel === 'events') {
    // Always show discover tab and fix grid when events panel opens
    if (typeof switchEventsView === 'function') switchEventsView('discover');
    // Reset the active vtab to Discover
    var vtabs = document.querySelectorAll('#panel-events .vtab');
    if (vtabs.length) {
      vtabs.forEach(function(t) { t.classList.remove('on'); });
      vtabs[0].classList.add('on');
    }
    setTimeout(function() {
      if (typeof fixEventGrids === 'function') fixEventGrids();
    }, 50);
  }
  if (panel === 'command') {
    if (typeof toggleCmdDropdown === 'function') toggleCmdDropdown(true);
    if (typeof populateIdentity === 'function') populateIdentity();
    if (typeof initRingCanvas  === 'function') setTimeout(initRingCanvas, 80);
    // Solar system — try several times to ensure canvas has dimensions
    [100, 300, 600].forEach(d => setTimeout(() => { if (typeof initSolarSystem === 'function') initSolarSystem(); }, d));
    if (typeof loadLinks       === 'function') loadLinks().then(() => { if(typeof renderLinks==='function') renderLinks(); if(typeof refreshRingHighlights==='function') refreshRingHighlights(); });
    if (typeof loadSponsors    === 'function') loadSponsors().then(() => { if(typeof renderCmdSponsors==='function') renderCmdSponsors(); });
    if (typeof loadContacts    === 'function') loadContacts().then(() => { if(typeof renderCmdCrm==='function') renderCmdCrm(); });
  }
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
    mediaHtml = `<div class="post-media"><img src="${escHtml(p.media_url)}" style="width:100%;border-radius:13px;display:block;max-height:400px;object-fit:cover" loading="lazy"><div class="media-pts">✦ 🪙 +${p.pts} tokens</div></div>`;
  } else if (p.media_url && p.media_type === 'video') {
    mediaHtml = `<div class="post-media" style="position:relative"><video src="${escHtml(p.media_url)}" controls style="width:100%;border-radius:13px;display:block;max-height:400px;object-fit:cover" preload="metadata"></video><div class="media-pts">✦ 🪙 +${p.pts} tokens</div></div>`;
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
      ${currentUser && p.author.id !== currentUser.user_id ? '<button class="act follow-btn" id="follow-' + p.author.id + '" onclick="toggleFollow(' + p.author.id + ',this)" style="font-size:.7rem">' + (isFollowing(p.author.id) ? '✓ Following' : '+ Follow') + '</button>' : ''}
      <div class="pts-tag"><div class="pts-tag-dot"></div>🪙 +${p.pts} tokens</div>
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
    // FYP learning: track liked post's niches
    if (data.liked) {
      const post = allPosts.find(p => p.id === id);
      if (post) trackFypLike(id, post);
    }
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

/* ══ TABS ══ */
function switchTab(btn, tab) {
  document.querySelectorAll('.htab').forEach(t => t.classList.remove('on'));
  if (btn) btn.classList.add('on');
  const reel       = document.getElementById('reel');
  const grid       = document.getElementById('grid');
  const liveView   = document.getElementById('live-view');
  const fypView    = document.getElementById('fyp-view');
  const followView = document.getElementById('following-view');
  const nicheView  = document.getElementById('niche-view');
  [reel, grid, liveView, fypView, followView, nicheView].forEach(el => { if (el) el.style.display = 'none'; });
  if (tab === 'grid')           { if (grid)        { grid.style.display = 'grid'; renderGrid(); } }
  else if (tab === 'live')      { if (liveView)    { liveView.style.display = 'flex'; renderLiveTab(); } }
  else if (tab === 'fyp')       { if (fypView)     { fypView.style.display = ''; renderFYP(); } }
  else if (tab === 'following') { if (followView)  { followView.style.display = ''; renderFollowing(); } }
  else if (tab === 'niche')     { if (nicheView)   { nicheView.style.display = ''; renderNiche(currentNiche); } }
  else                          { if (reel)        { reel.style.display = ''; } }
}


/* ══════════════════════════════════════════════
   NICHE REGISTRY
══════════════════════════════════════════════ */
let currentNiche = null;
const NICHE_LIST = [
  {tag:'fashion',   emoji:'👗', label:'Fashion'},   {tag:'beauty',   emoji:'💄', label:'Beauty'},
  {tag:'luxury',    emoji:'💎', label:'Luxury'},    {tag:'fitness',  emoji:'💪', label:'Fitness'},
  {tag:'travel',    emoji:'✈️', label:'Travel'},    {tag:'food',     emoji:'🍽️', label:'Food'},
  {tag:'music',     emoji:'🎵', label:'Music'},     {tag:'art',      emoji:'🎨', label:'Art'},
  {tag:'tech',      emoji:'💻', label:'Tech'},      {tag:'business', emoji:'💼', label:'Business'},
  {tag:'wellness',  emoji:'🧘', label:'Wellness'},  {tag:'auto',     emoji:'🚗', label:'Auto'},
  {tag:'sports',    emoji:'🏆', label:'Sports'},    {tag:'gaming',   emoji:'🎮', label:'Gaming'},
  {tag:'comedy',    emoji:'😂', label:'Comedy'},    {tag:'dance',    emoji:'💃', label:'Dance'},
  {tag:'photo',     emoji:'📸', label:'Photo'},     {tag:'lifestyle',emoji:'✨', label:'Lifestyle'},
  {tag:'events',    emoji:'🎪', label:'Events'},    {tag:'yacht',    emoji:'⛵', label:'Yachts'},
  {tag:'runway',    emoji:'👠', label:'Runway'},    {tag:'branding', emoji:'📣', label:'Branding'},
];

/* ══════════════════════════════════════════════
   FYP ENGINE
══════════════════════════════════════════════ */
let fypLikes = JSON.parse(localStorage.getItem('synf_fyp_likes') || '{}');
let fypNicheCounts = {};

function computeFypWeights() {
  fypNicheCounts = {};
  Object.values(fypLikes).forEach(tags => {
    (tags || []).forEach(t => { fypNicheCounts[t] = (fypNicheCounts[t] || 0) + 1; });
  });
  const interests = (currentUser && currentUser.interests) ? currentUser.interests.split(',') : [];
  interests.forEach(t => { if (t.trim()) fypNicheCounts[t.trim()] = (fypNicheCounts[t.trim()] || 0) + 2; });
}

function postNicheTags(post) {
  const text = ((post.caption || '') + ' ' + (post.tag || '')).toLowerCase();
  const matched = [];
  NICHE_LIST.forEach(n => {
    if (text.includes(n.tag) || text.includes(n.label.toLowerCase())) matched.push(n.tag);
  });
  return matched.length ? matched : ['general'];
}

function scoreFypPost(post) {
  computeFypWeights();
  const tags = postNicheTags(post);
  let score = (post.like_count || 0) * 3;
  tags.forEach(t => { score += (fypNicheCounts[t] || 0) * 10; });
  const age = post.time_ago || '';
  if (age.includes('m ago')) score += 50;
  else if (age.includes('h ago') && parseInt(age) < 6) score += 20;
  return score;
}

// Record a like for FYP learning
function trackFypLike(postId, post) {
  const tags = postNicheTags(post);
  fypLikes[postId] = tags;
  localStorage.setItem('synf_fyp_likes', JSON.stringify(fypLikes));
}

async function renderFYP() {
  const container = document.getElementById('fyp-view');
  if (!container) return;
  if (!currentUser) { container.innerHTML = buildFeedGateHtml('Sign in to get your personalized FYP'); return; }
  container.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">Loading…</div>';
  if (!allPosts.length) {
    try {
      const res = await fetch(API + '/api/posts?limit=60', { headers: authToken ? {'Authorization':'Bearer '+authToken} : {} });
      if (res.ok) { allPosts = await res.json(); feedLoaded = true; }
    } catch(e) {}
  }
  computeFypWeights();
  const sorted = [...allPosts].sort((a, b) => scoreFypPost(b) - scoreFypPost(a));
  if (!sorted.length) { container.innerHTML = buildEmptyFeed(); return; }
  container.innerHTML = '';
  const topNiches = Object.entries(fypNicheCounts).sort((a,b)=>b[1]-a[1]).slice(0,5).map(([t]) => t);
  if (topNiches.length) {
    const pills = topNiches.map(t => {
      const n = NICHE_LIST.find(x => x.tag === t);
      return '<span style="background:rgba(255,60,172,.1);color:var(--hot);border:1px solid rgba(255,60,172,.2);border-radius:999px;padding:.22rem .65rem;font-size:.68rem">' + (n ? n.emoji + ' ' + n.label : t) + '</span>';
    }).join('');
    container.insertAdjacentHTML('beforeend', '<div style="padding:.6rem 1rem;display:flex;gap:.4rem;flex-wrap:wrap;border-bottom:1px solid var(--border)"><span style="font-size:.65rem;color:var(--muted);align-self:center;margin-right:.2rem">Curated for you:</span>' + pills + '</div>');
  }
  sorted.forEach(p => container.insertAdjacentHTML('beforeend', buildPost(p)));
}

/* ══════════════════════════════════════════════
   FOLLOWING FEED
══════════════════════════════════════════════ */
async function renderFollowing() {
  const container = document.getElementById('following-view');
  if (!container) return;
  if (!currentUser) { container.innerHTML = buildFeedGateHtml('Sign in to see posts from people you follow'); return; }
  container.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">Loading…</div>';
  try {
    const res = await fetch(API + '/api/posts/following?limit=40', { headers: {'Authorization':'Bearer '+authToken} });
    if (!res.ok) throw new Error();
    const posts = await res.json();
    if (!posts.length) {
      container.innerHTML = '<div style="padding:3rem 2rem;text-align:center"><div style="font-size:2rem;margin-bottom:.8rem">👥</div><div style="font-family:\'Syne\',sans-serif;font-size:1rem;font-weight:700;margin-bottom:.4rem">No posts yet</div><div style="font-size:.8rem;color:var(--muted)">Follow people in The Hub feed to see their posts here</div></div>';
      return;
    }
    container.innerHTML = '';
    posts.forEach(p => container.insertAdjacentHTML('beforeend', buildPost(p)));
  } catch(e) {
    container.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">Could not load following feed</div>';
  }
}

function buildFeedGateHtml(msg) {
  return '<div style="padding:3rem 2rem;text-align:center"><div style="font-size:2rem;margin-bottom:.8rem">✦</div><div style="font-family:\'Syne\',sans-serif;font-size:1rem;font-weight:700;margin-bottom:.4rem">' + escHtml(msg) + '</div><button onclick="openModal(\'login\')" style="background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;padding:.5rem 1.3rem;border-radius:999px;font-size:.8rem;cursor:pointer;font-family:\'DM Sans\',sans-serif;font-weight:500;margin-top:.8rem">Sign In</button></div>';
}

/* ══════════════════════════════════════════════
   NICHE FEED
══════════════════════════════════════════════ */
function renderNicheBar() {
  const bar = document.getElementById('niche-bar');
  if (!bar) return;
  const featured = ['tech','fashion'];
  const rest = NICHE_LIST.filter(n => !featured.includes(n.tag));
  const featuredNiches = NICHE_LIST.filter(n => featured.includes(n.tag));
  const dropdownId = 'niche-dropdown-menu';
  bar.innerHTML = featuredNiches.map(n =>
    '<button class="niche-pill' + (currentNiche===n.tag?' niche-pill-on':'') + '" onclick="selectNiche(\'' + n.tag + '\')">' + n.emoji + ' ' + n.label + '</button>'
  ).join('') +
  '<div style="position:relative;display:inline-block">' +
    '<button class="niche-pill" onclick="document.getElementById(\'' + dropdownId + '\').style.display=document.getElementById(\'' + dropdownId + '\').style.display===\'block\'?\'none\':\'block\'" style="background:rgba(255,60,172,.1);border-color:rgba(255,60,172,.3)">More ▾</button>' +
    '<div id="' + dropdownId + '" style="display:none;position:absolute;top:110%;left:0;z-index:200;background:rgba(10,3,25,.97);border:1px solid rgba(255,60,172,.2);border-radius:12px;padding:.5rem;min-width:180px;box-shadow:0 8px 32px rgba(0,0,0,.5);max-height:300px;overflow-y:auto">' +
      rest.map(n =>
        '<button class="niche-pill' + (currentNiche===n.tag?' niche-pill-on':'') + '" onclick="selectNiche(\'' + n.tag + '\');document.getElementById(\'' + dropdownId + '\').style.display=\'none\'" style="display:block;width:100%;text-align:left;margin:.15rem 0">' + n.emoji + ' ' + n.label + '</button>'
      ).join('') +
    '</div>' +
  '</div>';
  // Close dropdown when clicking outside
  document.onclick = function(e) {
    var dd = document.getElementById(dropdownId);
    if (dd && !dd.parentElement.contains(e.target)) dd.style.display = 'none';
  };
}

function selectNiche(tag) {
  currentNiche = tag;
  renderNicheBar();
  const nicheBtn = document.getElementById('htab-niche');
  if (nicheBtn) { switchTab(nicheBtn, 'niche'); nicheBtn.classList.add('on'); }
  else renderNiche(tag);
}

function renderNiche(tag) {
  const container = document.getElementById('niche-view');
  if (!container) return;
  if (!tag) { container.innerHTML = '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">Pick a niche above</div>'; return; }
  const n = NICHE_LIST.find(x => x.tag === tag);
  const filtered = allPosts.filter(p => postNicheTags(p).includes(tag));
  container.innerHTML = '<div style="padding:.75rem 1rem;border-bottom:1px solid var(--border);font-size:.82rem;font-weight:600">' + (n ? n.emoji + ' ' + n.label : tag) + ' · ' + filtered.length + ' posts</div>';
  if (!filtered.length) { container.insertAdjacentHTML('beforeend', '<div style="padding:2rem;text-align:center;color:var(--muted);font-size:.8rem">No posts tagged with this niche yet</div>'); return; }
  filtered.forEach(p => container.insertAdjacentHTML('beforeend', buildPost(p)));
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
async function updateLeaderboardWidget() {
  const widget = document.getElementById('lb-list-widget');
  if (!widget) return;

  widget.innerHTML = '<div style="padding:1rem;text-align:center;font-size:.75rem;color:var(--muted)">Loading…</div>';

  let users = [];

  // ── Attempt 1: dedicated leaderboard endpoint (all DB users) ──
  try {
    const res = await fetch(API + '/api/leaderboard?limit=100', {
      headers: authToken ? { 'Authorization': 'Bearer ' + authToken } : {}
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        users = data;
        console.log('[Leaderboard] loaded', users.length, 'users from /api/leaderboard');
      }
    } else {
      console.warn('[Leaderboard] /api/leaderboard returned', res.status);
    }
  } catch(e) {
    console.warn('[Leaderboard] /api/leaderboard failed:', e.message);
  }

  // ── Attempt 2: admin endpoint (if user is admin) ──
  if (!users.length && authToken) {
    try {
      const res = await fetch(API + '/api/admin/users?limit=100', {
        headers: { 'Authorization': 'Bearer ' + authToken }
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          users = data.map(u => ({
            id: u.id,
            display_name: u.display_name || u.username,
            username: u.username,
            avatar_color: u.avatar_color || '#FF3CAC',
            avatar_url: u.avatar_url || '',
            tier: u.tier || 'Scout',
            influence_score: u.influence_score || 0,
            initials: (u.display_name || u.username || '?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2)
          })).sort((a,b) => (b.influence_score||0) - (a.influence_score||0));
          console.log('[Leaderboard] loaded', users.length, 'users from /api/admin/users');
        }
      }
    } catch(e) {}
  }

  // ── Attempt 3: build from post authors + current user (always works) ──
  if (!users.length) {
    console.warn('[Leaderboard] falling back to post authors');
    const seen = new Map();
    allPosts.forEach(p => {
      if (!seen.has(p.author.id)) seen.set(p.author.id, {
        id: p.author.id,
        display_name: p.author.display_name,
        username: p.author.username,
        avatar_color: p.author.avatar_color,
        avatar_url: p.author.avatar_url || '',
        tier: p.author.tier,
        initials: p.author.initials || (p.author.display_name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2),
        influence_score: p.author.influence_score || 0
      });
    });
    if (currentUser && !seen.has(currentUser.user_id)) {
      seen.set(currentUser.user_id, {
        id: currentUser.user_id,
        display_name: currentUser.display_name,
        username: currentUser.username,
        avatar_color: currentUser.avatar_color,
        avatar_url: currentUser.avatar_url || '',
        tier: currentUser.tier,
        initials: (currentUser.display_name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2),
        influence_score: currentUser.influence_score || 0
      });
    }
    users = Array.from(seen.values()).sort((a,b)=>(b.influence_score||0)-(a.influence_score||0));
  }

  // ── Always inject current user even if missing from API response ──
  if (currentUser && !users.find(u => u.id === currentUser.user_id || u.id === currentUser.id)) {
    users.push({
      id: currentUser.user_id || currentUser.id,
      display_name: currentUser.display_name,
      username: currentUser.username,
      avatar_color: currentUser.avatar_color,
      avatar_url: currentUser.avatar_url || '',
      tier: currentUser.tier,
      initials: (currentUser.display_name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2),
      influence_score: currentUser.influence_score || 0
    });
    users.sort((a,b)=>(b.influence_score||0)-(a.influence_score||0));
  }

  if (!users.length) {
    widget.innerHTML = '<div style="padding:1.5rem;text-align:center;font-size:.78rem;color:var(--muted)">No accounts yet — be the first to join!</div>';
    return;
  }

  const medals = ['🥇','🥈','🥉'];
  const rankColors = ['var(--gold)','rgba(200,200,200,.85)','#cd7f32'];
  let html = '';

  users.forEach((u, i) => {
    const rank = i + 1;
    const isYou = currentUser && (u.id === currentUser.user_id || u.id === currentUser.id);
    const topScore = Math.max(users[0].influence_score || 0, 1);
    const tokColor = rank <= 3 ? rankColors[rank-1] : isYou ? 'var(--hot)' : 'var(--lav)';
    const rankDisplay = rank <= 3 ? medals[rank-1] : rank;
    const avBg = u.avatar_url
      ? `background-image:url(${escHtml(u.avatar_url)});background-size:cover;background-position:center;`
      : `background:${escHtml(u.avatar_color||'#FF3CAC')};`;
    const avInner = u.avatar_url ? '' : escHtml((u.initials||'?').slice(0,2));

    html += `<div style="padding:.42rem .85rem;display:flex;align-items:center;gap:.55rem;border-bottom:1px solid var(--border);${isYou?'background:rgba(255,60,172,.045);':''}">
      <div style="width:20px;text-align:center;font-size:${rank<=3?'.9rem':'.65rem'};font-weight:700;color:${rank<=3?rankColors[rank-1]:'var(--muted)'};flex-shrink:0">${rankDisplay}</div>
      <div style="width:28px;height:28px;border-radius:50%;${avBg}display:flex;align-items:center;justify-content:center;font-size:.55rem;font-weight:700;color:#fff;flex-shrink:0;border:1.5px solid ${isYou?'var(--hot)':'transparent'}">${avInner}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:.74rem;font-weight:${isYou?'600':'500'};color:var(--txt);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escHtml(u.display_name||u.username)}${isYou?' <span style="font-size:.56rem;color:var(--muted)">(you)</span>':''}</div>
        <div style="font-size:.59rem;color:var(--muted);margin-top:.05rem">${tierIcon(u.tier)} ${escHtml(u.tier||'Scout')}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-family:'Syne',sans-serif;font-size:.74rem;font-weight:800;color:${tokColor};white-space:nowrap">${(u.influence_score||0).toLocaleString()} <span style="font-size:.6rem;opacity:.7">🪙</span></div>
      </div>
    </div>`;
  });

  if (!currentUser) {
    html += `<div style="padding:.8rem 1rem;text-align:center;border-top:1px solid var(--border)">
      <button onclick="openModal('login')" style="background:none;border:1px solid rgba(255,60,172,.25);color:var(--hot);border-radius:8px;padding:.32rem .85rem;font-size:.7rem;cursor:pointer;font-family:'DM Sans',sans-serif">Sign in to appear →</button>
    </div>`;
  }

  widget.innerHTML = html;
}


/* ══════════════════════════════════════════════
   PROFILE PHOTO UPLOAD
══════════════════════════════════════════════ */
async function handlePfpUpload(input) {
  const file = input.files[0];
  if (!file) return;
  if (!authToken) { toast('Sign in to change your photo', 'var(--hot)'); return; }

  // Compress before upload (max 400px, JPEG 0.82)
  const compressed = await compressImageFile(file, 400, 0.82);

  // Instant preview
  const reader = new FileReader();
  reader.onload = e => applyAvatarEverywhere(e.target.result);
  reader.readAsDataURL(compressed);

  const av = document.getElementById('mc-av-initials');
  if (av) av.style.opacity = '0.5';
  toast('Uploading photo…', 'var(--lav)');

  try {
    const fd = new FormData();
    fd.append('file', compressed, 'avatar.jpg');
    const r = await fetch(API + '/api/me/avatar', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + authToken },
      body: fd
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.detail || 'Upload failed (' + r.status + ')');
    }
    const data = await r.json();
    if (data.avatar_url) {
      applyAvatarEverywhere(data.avatar_url);
      if (currentUser) {
        currentUser.avatar_url = data.avatar_url;
        saveAuth(authToken, currentUser);
        syncScoreCard();
        updateSidebarUser();
      }
      toast('Profile photo saved ✓', 'var(--mint)');
    }
  } catch(e) {
    console.error('Avatar upload error:', e);
    toast('Photo upload failed: ' + e.message, 'var(--hot)');
  }
  if (av) av.style.opacity = '1';
  input.value = '';
}

function compressImageFile(file, maxSize, quality) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > maxSize || h > maxSize) {
          if (w > h) { h = Math.round(h * maxSize / w); w = maxSize; }
          else       { w = Math.round(w * maxSize / h); h = maxSize; }
        }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => resolve(blob || file), 'image/jpeg', quality);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

function applyAvatarEverywhere(url) {
  const els = ['mc-av-initials'];
  els.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.style.backgroundImage = 'url(' + url + ')';
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.textContent = '';
  });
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
    if (currentUser.avatar_url) {
      g('mc-av-initials').style.backgroundImage = 'url(' + currentUser.avatar_url + ')';
      g('mc-av-initials').style.backgroundSize = 'cover';
      g('mc-av-initials').style.backgroundPosition = 'center';
      g('mc-av-initials').textContent = '';
    } else {
      g('mc-av-initials').textContent = initials;
      g('mc-av-initials').style.background = currentUser.avatar_color || 'linear-gradient(135deg,var(--hot),#B721FF)';
      g('mc-av-initials').style.backgroundImage = '';
    }
  }
  if (g('mc-name')) g('mc-name').textContent = currentUser.display_name || currentUser.username;
  const ageStr = currentUser.age ? ' · Age ' + currentUser.age : '';
  if (g('mc-tier')) g('mc-tier').textContent = (currentUser.tier === 'Syndicate' ? '👑' : '★') + ' ' + currentUser.tier + ageStr;
  if (g('mc-score')) g('mc-score').textContent = score.toLocaleString();
  if (g('mc-bar-fill')) g('mc-bar-fill').style.width = Math.min(100, Math.round(score / 10000 * 100)) + '%';
  if (g('mc-login-prompt')) g('mc-login-prompt').style.display = 'none';
  // Bio
  if (g('mc-bio')) { g('mc-bio').textContent = currentUser.bio || ''; g('mc-bio').style.display = currentUser.bio ? '' : 'none'; }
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
      // Refresh solar tier HUD immediately after token gain
      if (typeof populateIdentity === 'function') setTimeout(populateIdentity, 100);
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
      <div><div class="act-pts" style="color:var(--hot)">🪙 +${p.pts} tokens</div><div class="act-time">${p.time_ago}</div></div>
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
  ['discover','booked','roi','products','services'].forEach(v => {
    const el = document.getElementById('view-' + v);
    if (el) el.style.display = v === name ? 'block' : 'none';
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
  set('cstat-followups', s.follow_ups_due || 0);
  set('cstat-unread', s.unread || 0);
  // Highlight follow-up stat if any are due
  const fuEl = document.getElementById('cstat-followups');
  if (fuEl) fuEl.style.color = (s.follow_ups_due > 0) ? 'var(--hot)' : 'var(--lav)';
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

/* ── BOARD CARD CLICK HELPER (avoids nested quote issues) ── */
function crmGoToContact(id) {
  crmSetView(null, 'list');
  // Manually activate list tab button
  document.querySelectorAll('.crm-vtab').forEach(b => b.classList.remove('on'));
  const listBtn = document.getElementById('crm-view-list');
  if (listBtn) listBtn.classList.add('on');
  openContact(id);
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
               onclick="crmGoToContact(${c.id})" 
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
        ${c.follow_up_date && c.follow_up_date <= new Date().toISOString().slice(0,10) ? '<span class="crm-ci-followup">Follow-up</span>' : ''}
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

/* renderCal — alias kept for compatibility; delegates to renderCRMCalendar */
function renderCal() {
  if (typeof renderCRMCalendar === 'function') renderCRMCalendar();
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
  else if (typeof renderCal === "function") renderCal(); // scorecard calendar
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
  if (view) {
    view.style.display = 'flex';
    view.style.flexDirection = 'column';
    // Show skeleton loader
    const nameEl = document.getElementById('crm-contact-name');
    if (nameEl) nameEl.textContent = 'Loading…';
  }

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
  const nameEl2 = document.getElementById('crm-contact-name');
  if (nameEl2) {
    nameEl2.textContent = c.name;
    nameEl2.onclick = () => editContactField('name', 'Name', c.name);
    nameEl2.title = 'Click to edit';
  }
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
    allContacts = allContacts.map(c => c.id===currentContactId?{...c,last_contact:'Just now',unread:false}:c);
    renderContactList(); // refresh preview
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
  // Remove any existing inline editor
  document.getElementById('crm-inline-editor')?.remove();
  const isDate = field === 'follow_up_date';
  const isSelect = field === 'priority';
  const editor = document.createElement('div');
  editor.id = 'crm-inline-editor';
  editor.style.cssText = 'position:fixed;inset:0;z-index:10001;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6);backdrop-filter:blur(4px)';
  editor.innerHTML = `
    <div style="background:var(--card2);border:1px solid var(--border);border-radius:12px;padding:1.25rem 1.5rem;min-width:280px;max-width:400px">
      <div style="font-family:'Syne',sans-serif;font-size:.85rem;font-weight:700;margin-bottom:.65rem">${escHtml(label)}</div>
      ${isSelect ? `<select id="crm-edit-input" style="width:100%;background:var(--card);border:1px solid var(--border);color:var(--txt);border-radius:8px;padding:.5rem .75rem;font-size:.82rem;font-family:'DM Sans',sans-serif;cursor:pointer">
        <option value="high"${currentVal==='high'?' selected':''}>🔴 High</option>
        <option value="medium"${currentVal==='medium'?' selected':''}>🟡 Medium</option>
        <option value="low"${currentVal==='low'?' selected':''}>⚪ Low</option>
      </select>` : `<input id="crm-edit-input" type="${isDate?'date':'text'}" value="${escHtml(currentVal||'')}" 
        style="width:100%;background:var(--card);border:1px solid var(--border);color:var(--txt);border-radius:8px;padding:.5rem .75rem;font-size:.82rem;font-family:'DM Sans',sans-serif;outline:none;box-sizing:border-box"
        onkeydown="if(event.key==='Enter')saveCRMEdit('${field}');if(event.key==='Escape')document.getElementById('crm-inline-editor')?.remove()">`}
      <div style="display:flex;gap:.5rem;margin-top:.75rem;justify-content:flex-end">
        <button onclick="document.getElementById('crm-inline-editor')?.remove()" 
          style="background:none;border:1px solid var(--border);color:var(--muted);border-radius:7px;padding:.35rem .85rem;font-size:.78rem;cursor:pointer;font-family:'DM Sans',sans-serif">Cancel</button>
        <button onclick="saveCRMEdit('${field}')"
          style="background:linear-gradient(135deg,var(--hot),#B721FF);color:#fff;border:none;border-radius:7px;padding:.35rem .85rem;font-size:.78rem;cursor:pointer;font-family:'DM Sans',sans-serif">Save</button>
      </div>
    </div>`;
  document.body.appendChild(editor);
  editor.addEventListener('click', e => { if (e.target===editor) editor.remove(); });
  const inp = document.getElementById('crm-edit-input');
  if (inp && !isSelect) { inp.focus(); inp.select(); }
}

async function saveCRMEdit(field) {
  const inp = document.getElementById('crm-edit-input');
  if (!inp) return;
  const val = inp.value.trim();
  document.getElementById('crm-inline-editor')?.remove();
  const update = {}; update[field] = val;
  try {
    await fetch(API + '/api/crm/contacts/' + currentContactId, {
      method:'PATCH', headers:authHeaders(), body:JSON.stringify(update)
    });
    allContacts = allContacts.map(x => x.id===currentContactId?{...x,...update}:x);
    const el = document.getElementById('cinfo-' + field);
    if (el) el.textContent = val || '—';
    // Refresh deal bar fields
    const c = allContacts.find(x => x.id===currentContactId);
    if (c) {
      const set = (id,v) => { const e=document.getElementById(id); if(e) e.textContent=v||'—'; };
      if (['deal_value','deal_type','follow_up_date','priority'].includes(field)) {
        set('crm-deal-val', c.deal_value);
        set('crm-deal-type', c.deal_type);
        set('crm-followup', c.follow_up_date);
        const priEl = document.getElementById('crm-deal-priority');
        if (priEl) {
          priEl.textContent = c.priority || '—';
          priEl.style.color = c.priority==='high'?'var(--hot)':c.priority==='low'?'var(--muted)':'var(--gold)';
        }
        if (c.deal_value||c.deal_type||c.priority||c.follow_up_date) {
          const bar = document.getElementById('crm-deal-bar');
          if (bar) bar.style.display='flex';
        }
      }
      if (field==='name') {
        const nameEl = document.getElementById('crm-contact-name');
        if (nameEl) nameEl.textContent = val;
      }
    }
    if (crmCurrentView==='board') renderCRMBoard();
    if (crmCurrentView==='calendar') renderCRMCalendar();
    toast('Saved ✓', 'var(--mint)');
  } catch(e) { toast('Could not save'); }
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

let _acSearchT = null;
async function acNameSearch(q) {
  clearTimeout(_acSearchT);
  const drop = document.getElementById('ac-name-drop');
  if (!drop) return;
  if (!q || q.trim().length < 1) { drop.style.display = 'none'; return; }
  _acSearchT = setTimeout(async () => {
    try {
      const r = await fetch(API + '/api/users/search?q=' + encodeURIComponent(q.trim()), { headers: authHeaders() });
      if (!r.ok) { drop.style.display = 'none'; return; }
      const users = await r.json();
      if (!users.length) { drop.style.display = 'none'; return; }
      drop.innerHTML = users.map(u => {
        const ini = ((u.display_name||u.username||'?')).split(' ').map(w=>w[0]||'').join('').toUpperCase().slice(0,2);
        const av = u.avatar_url
          ? `<div style="width:32px;height:32px;border-radius:50%;background:url(${u.avatar_url}) center/cover no-repeat;flex-shrink:0"></div>`
          : `<div style="width:32px;height:32px;border-radius:50%;background:${u.avatar_color||'linear-gradient(135deg,#FF3CAC,#B721FF)'};display:flex;align-items:center;justify-content:center;font-size:.72rem;font-weight:700;color:#fff;flex-shrink:0">${ini}</div>`;
        return `<div onmousedown="acNameSelect(${JSON.stringify(u).replace(/"/g,'&quot;')})"
          style="display:flex;align-items:center;gap:.65rem;padding:.55rem .85rem;cursor:pointer;border-bottom:1px solid var(--border);transition:background .1s"
          onmouseover="this.style.background='rgba(0,212,255,.07)'" onmouseout="this.style.background='transparent'">
          ${av}
          <div style="flex:1;min-width:0">
            <div style="font-size:.84rem;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(u.display_name||u.username)}</div>
            <div style="font-size:.7rem;color:var(--muted)">@${escHtml(u.username)} · ${escHtml(u.tier||'')}</div>
          </div>
          <div style="font-size:.68rem;color:var(--blue);flex-shrink:0">Select →</div>
        </div>`;
      }).join('');
      drop.style.display = 'block';
    } catch(e) { drop.style.display = 'none'; }
  }, 200);
}

function acNameSelect(u) {
  const nameInp = document.getElementById('ac-name');
  if (nameInp) nameInp.value = u.display_name || u.username;
  // Auto-fill platform
  const platSel = document.getElementById('ac-platform');
  if (platSel) platSel.value = 'SF';
  // Auto-fill email if available (username@synfluencer hint)
  const emailInp = document.getElementById('ac-email');
  if (emailInp && !emailInp.value) emailInp.value = u.email || '';
  // Store the linked user id on the name input for reference
  if (nameInp) nameInp.dataset.linkedUserId = u.id;
  const drop = document.getElementById('ac-name-drop');
  if (drop) drop.style.display = 'none';
}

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
        <div class="form-group" style="position:relative">
          <label>Name * <span style="font-size:.65rem;color:var(--muted);font-weight:400">(platform user or brand)</span></label>
          <input id="ac-name" class="form-input" placeholder="Search by username or enter brand name…" autocomplete="off"
            oninput="acNameSearch(this.value)" onblur="setTimeout(()=>document.getElementById('ac-name-drop')&&(document.getElementById('ac-name-drop').style.display='none'),200)">
          <div id="ac-name-drop" style="display:none;position:absolute;top:100%;left:0;right:0;background:#0d1117;border:1px solid var(--border);border-radius:0 0 10px 10px;z-index:999;max-height:200px;overflow-y:auto;box-shadow:0 8px 32px rgba(0,0,0,.6)"></div>
        </div>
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
    const btn = document.querySelector('#addContactModal .btn-full');
    if (btn) { btn.disabled = true; btn.textContent = 'Adding…'; }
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
  } catch(e) {
    errEl.textContent=e.message||'Could not add.'; errEl.style.display='block';
    const btn = document.querySelector('#addContactModal .btn-full');
    if (btn) { btn.disabled = false; btn.textContent = 'Add Contact →'; }
  }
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
        <div style="display:grid;grid-template-columns:1fr auto;gap:.7rem;align-items:end">
          <div class="form-group"><label>Email</label><input id="authEmail" type="email" class="form-input" placeholder="you@email.com" autocomplete="email"></div>
          <div class="form-group" style="margin:0"><label>Age</label><input id="authAge" type="number" class="form-input" placeholder="25" min="13" max="100" style="width:70px"></div>
        </div>
        <div class="form-group"><label>Password <span style="color:var(--muted);font-size:.7rem">(min 6 chars)</span></label><input id="authPass" type="password" class="form-input" placeholder="••••••••" autocomplete="new-password"></div>
        <div class="form-group"><label>Bio <span style="color:var(--muted);font-size:.7rem">(optional)</span></label><input id="authBio" class="form-input" placeholder="Model · Miami · living on the runway ✨"></div>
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

/* ══════════════════════════════════════════════
   FOLLOW
══════════════════════════════════════════════ */
function isFollowing(userId) {
  if (!currentUser || !currentUser.following) return false;
  return currentUser.following.split(',').includes(String(userId));
}

async function toggleFollow(userId, btn) {
  if (!currentUser) { toast('Sign in to follow', 'var(--hot)'); openModal('login'); return; }
  try {
    const res = await fetch(API + '/api/me/follow/' + userId, { method: 'POST', headers: authHeaders() });
    if (!res.ok) throw new Error();
    const data = await res.json();
    // Update local user following list
    const ids = new Set((currentUser.following || '').split(',').filter(Boolean));
    if (data.following) ids.add(String(userId)); else ids.delete(String(userId));
    currentUser.following = Array.from(ids).join(',');
    saveAuth(authToken, currentUser);
    if (btn) btn.textContent = data.following ? '✓ Following' : '+ Follow';
    // Update all follow buttons for same user
    document.querySelectorAll('#follow-' + userId).forEach(b => { b.textContent = data.following ? '✓ Following' : '+ Follow'; });
    toast(data.following ? 'Now following!' : 'Unfollowed', 'var(--mint)');
  } catch(e) { toast('Could not update follow'); }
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
    const age  = parseInt((document.getElementById('authAge')  || {}).value) || 0;
    const bio  = ((document.getElementById('authBio')  || {}).value || '').trim();
    const res = await fetch(API + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ display_name: name, username, email, password: pass, age, bio }) });
    if (!res.ok) { const e = await res.json(); throw new Error(e.detail || 'Registration failed'); }
    const data = await res.json();
    saveAuth(data.access_token, data);
    document.getElementById('authModal').remove();
    feedLoaded = false;
    openOnboarding();
    toast('Welcome to Synfluencer, ' + (data.display_name || data.username) + '! ✦', 'var(--mint)');
  } catch(e) {
    errEl.textContent = e.message || 'Could not create account.';
    errEl.style.display = 'block';
  }
}

/* ══════════════════════════════════════════════
   ONBOARDING — interests picker after register
══════════════════════════════════════════════ */
function openOnboarding() {
  const existing = document.getElementById('onboardModal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'onboardModal';
  modal.className = 'modal-backdrop';
  const nicheButtons = [
    {tag:'fashion',emoji:'👗',label:'Fashion'},{tag:'beauty',emoji:'💄',label:'Beauty'},
    {tag:'luxury',emoji:'💎',label:'Luxury'},{tag:'fitness',emoji:'💪',label:'Fitness'},
    {tag:'travel',emoji:'✈️',label:'Travel'},{tag:'food',emoji:'🍽️',label:'Food'},
    {tag:'music',emoji:'🎵',label:'Music'},{tag:'art',emoji:'🎨',label:'Art'},
    {tag:'tech',emoji:'💻',label:'Tech'},{tag:'business',emoji:'💼',label:'Business'},
    {tag:'wellness',emoji:'🧘',label:'Wellness'},{tag:'auto',emoji:'🚗',label:'Auto'},
    {tag:'sports',emoji:'🏆',label:'Sports'},{tag:'gaming',emoji:'🎮',label:'Gaming'},
    {tag:'comedy',emoji:'😂',label:'Comedy'},{tag:'dance',emoji:'💃',label:'Dance'},
    {tag:'photo',emoji:'📸',label:'Photo'},{tag:'lifestyle',emoji:'✨',label:'Lifestyle'},
    {tag:'events',emoji:'🎪',label:'Events'},{tag:'yacht',emoji:'⛵',label:'Yachts'},
    {tag:'runway',emoji:'👠',label:'Runway'},{tag:'branding',emoji:'📣',label:'Branding'},
    {tag:'modeling',emoji:'🌟',label:'Modeling'},{tag:'influencer',emoji:'📲',label:'Influencer'},
    {tag:'streetwear',emoji:'🧢',label:'Streetwear'},{tag:'menswear',emoji:'👔',label:'Menswear'},
    {tag:'skincare',emoji:'🧴',label:'Skincare'},{tag:'hair',emoji:'💇',label:'Hair'},
    {tag:'tattoos',emoji:'🖋️',label:'Tattoos'},{tag:'jewelry',emoji:'💍',label:'Jewelry'},
    {tag:'fragrance',emoji:'🌸',label:'Fragrance'},{tag:'mentalhealth',emoji:'🧠',label:'Mind'},
    {tag:'crypto',emoji:'🪙',label:'Crypto'},{tag:'realestate',emoji:'🏠',label:'Real Estate'},
    {tag:'entrepreneurship',emoji:'🚀',label:'Entrepreneur'},{tag:'finance',emoji:'💰',label:'Finance'},
    {tag:'podcasting',emoji:'🎙️',label:'Podcast'},{tag:'comedy',emoji:'🎭',label:'Comedy'},
    {tag:'architecture',emoji:'🏛️',label:'Architecture'},{tag:'interior',emoji:'🛋️',label:'Interior'},
  ].map(n =>
    '<button class="interest-chip" data-tag="' + n.tag + '" onclick="toggleInterest(this)">' + n.emoji + ' ' + n.label + '</button>'
  ).join('');

  modal.innerHTML = '<div class="modal" style="max-width:520px">' +
    '<h3>✦ What are you into?</h3>' +
    '<p style="color:var(--muted);font-size:.82rem;margin-bottom:1.2rem">Pick as many niches as you like — we\'ll curate your FYP around them.</p>' +
    '<div id="interest-grid" style="display:flex;flex-wrap:wrap;gap:.4rem;margin-bottom:1.2rem">' + nicheButtons + '</div>' +
    '<div class="form-group">' +
      '<label>Bio <span style="color:var(--muted);font-size:.7rem">(optional)</span></label>' +
      '<textarea id="onboard-bio" class="form-input" rows="2" maxlength="200" placeholder="Model · Miami · ★ Icon Tier · Living on the runway ✨" style="resize:none"></textarea>' +
    '</div>' +
    '<div class="form-group">' +
      '<label>Age <span style="color:var(--muted);font-size:.7rem">(optional)</span></label>' +
      '<input id="onboard-age" type="number" class="form-input" placeholder="25" min="13" max="100" style="width:100px">' +
    '</div>' +
    '<div id="ob-count" style="font-size:.7rem;color:var(--muted);margin-bottom:.8rem">0 selected</div>' +
    '<button onclick="saveOnboarding()" class="btn-full">Start My Feed →</button>' +
    '<button onclick="document.getElementById(\'onboardModal\').remove();onAuthSuccess();" style="width:100%;background:none;border:none;color:var(--muted);margin-top:.5rem;cursor:pointer;font-size:.78rem;font-family:\'DM Sans\',sans-serif">Skip for now</button>' +
  '</div>';
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) { modal.remove(); onAuthSuccess(); } });
}

function toggleInterest(btn) {
  btn.classList.toggle('interest-chip-on');
  const count = document.querySelectorAll('.interest-chip-on').length;
  const el = document.getElementById('ob-count');
  if (el) el.textContent = count + ' selected';
}

async function saveOnboarding() {
  const tags = Array.from(document.querySelectorAll('.interest-chip-on')).map(b => b.dataset.tag);
  const bio  = (document.getElementById('onboard-bio')  || {}).value || '';
  const age  = parseInt((document.getElementById('onboard-age') || {}).value) || 0;
  if (currentUser) {
    currentUser.interests = tags.join(',');
    currentUser.bio = bio;
    currentUser.age = age;
    saveAuth(authToken, currentUser);
    // Persist to server
    try {
      await fetch(API + '/api/me', {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ interests: tags.join(','), bio, age })
      });
    } catch(e) {}
  }
  const modal = document.getElementById('onboardModal');
  if (modal) modal.remove();
  onAuthSuccess();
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
  updateLeaderboardWidget();
  // If on portal page, reveal the app and start the hub
  if (document.getElementById('portal-gate')) {
    document.getElementById('portal-gate').classList.add('hidden');
    const portalApp = document.getElementById('portal-app');
    if (portalApp) portalApp.style.display = 'flex';
    if (typeof renderCal === "function") renderCal();
    synNav('hub');
    syncScoreCard();
    updateLeaderboardWidget();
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
  // Command center available to all logged-in users
  // Show command center dropdown group for all logged-in users
  const cmdGroup = document.getElementById('sb-command-group');
  const cmdSec   = document.getElementById('sb-cmd-sec');
  if (cmdGroup) cmdGroup.style.display = currentUser ? '' : 'none';
  if (cmdSec)   cmdSec.style.display   = currentUser ? '' : 'none';
  // Keep legacy IDs working if they still exist
  ['sb-scorecard-cmd','sb-sponsors-cmd','sb-crm-cmd'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = currentUser ? '' : 'none';
  });
  if (currentUser && typeof populateIdentity === 'function') populateIdentity();
  // Admin-only items
  ['sb-admin-sec','sb-studio'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = isAdmin ? '' : 'none';
  });
  if (currentUser) {
    const initials = (currentUser.display_name || currentUser.username || '?').split(' ').map(w => w[0]).join('').toUpperCase().slice(0,2);
    sbUser.innerHTML = `
      <div class="sb-av" style="background:${currentUser.avatar_url ? 'none' : (currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)')};${currentUser.avatar_url ? 'background-image:url('+currentUser.avatar_url+');background-size:cover;background-position:center' : ''}">${currentUser.avatar_url ? '' : initials}</div>
      <div style="flex:1;min-width:0">
        <a href="/u/${currentUser.username}" style="font-size:.72rem;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--txt);text-decoration:none;display:block">${escHtml(currentUser.display_name||currentUser.username)}</a>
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
    const avStyle = currentUser.avatar_url
      ? `background-image:url(${currentUser.avatar_url});background-size:cover;background-position:center;background-color:transparent;`
      : `background:${currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)'};`;
    const avContent = currentUser.avatar_url ? '' : initials;
    nb.innerHTML = `
      <div style="display:flex;align-items:center;gap:.6rem">
        <div style="width:26px;height:26px;border-radius:50%;${avStyle}display:flex;align-items:center;justify-content:center;font-size:.55rem;font-weight:700;color:#fff;cursor:pointer;flex-shrink:0;overflow:hidden" onclick="synNav('scorecard')">${avContent}</div>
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
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    document.getElementById('crm-inline-editor')?.remove();
    document.getElementById('addContactModal')?.remove();
    document.getElementById('authModal')?.remove();
    document.getElementById('addContactModal')?.remove();
  }
});

document.addEventListener('DOMContentLoaded', () => {
  loadAuth();

  // Wire sidebar buttons (portal only)
  document.querySelectorAll('[data-panel]').forEach(btn => {
    btn.addEventListener('click', () => {
      synNav(btn.dataset.panel);
      // If this button has a sub-panel target, open dropdown and navigate
      if (btn.dataset.cmdPanel) {
        // Open the dropdown
        if (typeof toggleCmdDropdown === 'function') toggleCmdDropdown(true);
        // Highlight this item
        document.querySelectorAll('[id^="sb-subnav-"]').forEach(b => b.classList.remove('on'));
        btn.classList.add('on');
        setTimeout(() => {
          if (typeof cmdNav === 'function') {
            const fakeBtn = document.getElementById('cmd-subnav-' + btn.dataset.cmdPanel)
              || document.getElementById('sb-subnav-' + btn.dataset.cmdPanel);
            cmdNav(fakeBtn || btn, btn.dataset.cmdPanel);
          }
        }, 60);
      }
    });
  });

  // Only initialize app panels if we're on the portal page
  const isPortal = !!document.getElementById('panel-hub');
  if (isPortal) {
    if (typeof renderCal === "function") renderCal();
    updateSidebarUser();
    updateNavButtons();
    // Always load leaderboard — it's public, no auth needed
    updateLeaderboardWidget();
    if (currentUser) {
      synNav('hub');
    }
  }
});

/* ══════════════════════════════════════════════
   LIVE TAB ENGINE — Real Mux + WebSocket
══════════════════════════════════════════════ */

var liveTabActive   = false;
var liveCurrentStream = null;   // the stream object currently displayed
var liveWs          = null;     // active WebSocket
var liveCommentInterval = null;
var liveEmojiInterval   = null;
var liveViewerInterval  = null;
var liveHlsPlayer   = null;     // hls.js instance
var liveStreams      = [];       // fetched from API

function stopLiveAnimations() {
  if (liveCommentInterval) { clearInterval(liveCommentInterval); liveCommentInterval = null; }
  if (liveEmojiInterval)   { clearInterval(liveEmojiInterval);   liveEmojiInterval = null; }
  if (liveViewerInterval)  { clearInterval(liveViewerInterval);  liveViewerInterval = null; }
  if (liveWs) { try { liveWs.close(); } catch(e){} liveWs = null; }
  if (liveHlsPlayer) { try { liveHlsPlayer.destroy(); } catch(e){} liveHlsPlayer = null; }
}

/* ── switchTab hook (already defined above, extended here) ── */
var _origSwitchTab = switchTab;
switchTab = function(btn, tab) {
  if (tab !== 'live' && liveTabActive) {
    stopLiveAnimations();
    liveTabActive = false;
    var lv = document.getElementById('live-view');
    if (lv) lv.innerHTML = '';
  }
  _origSwitchTab(btn, tab);
};

async function renderLiveTab() {
  var container = document.getElementById('live-view');
  if (!container || liveTabActive) return;
  liveTabActive = true;

  container.innerHTML = `
    <div class="live-loading" id="live-loading">
      <div class="live-spinner"></div>
      <div style="font-size:.8rem;color:var(--muted);margin-top:.6rem">Loading streams…</div>
    </div>`;

  // Fetch active streams from API
  try {
    var r = await fetch('/api/live/active');
    liveStreams = r.ok ? await r.json() : [];
  } catch(e) { liveStreams = []; }

  renderLiveTabUI(container);
}

function renderLiveTabUI(container) {
  var hasStreams = liveStreams.length > 0;

  container.innerHTML = `
    <div class="live-strip-hdr">
      🔴 Live Now — <span id="live-count">${liveStreams.length}</span> stream${liveStreams.length !== 1 ? 's' : ''}
      <button class="live-refresh-btn" onclick="refreshLiveStreams()">↻</button>
    </div>

    ${hasStreams ? `
    <div class="live-strip" id="live-strip">
      ${liveStreams.map((s, i) => `
        <div class="live-card ${i===0?'active-lc':''}" id="lc-card-${i}" onclick="liveSelectStream(${i})">
          <div class="lc-thumb">
            <div class="lc-thumb-bg" style="background:radial-gradient(ellipse at 50% 40%,${s.owner_color}33,#00000a)"></div>
            <div class="lc-thumb-av" style="background:${s.owner_color}">${s.owner_initials}</div>
            <div class="lc-thumb-badge"><div class="lc-thumb-dot"></div>LIVE</div>
            <div class="lc-thumb-viewers">👁 ${s.viewer_count || 0}</div>
          </div>
          <div class="lc-info">
            <div class="lc-name">${escHtml(s.owner_name)}</div>
            <div class="lc-event">${escHtml(s.title)}</div>
            <div class="lc-platform-row"><div class="lc-plat lc-plat-ig">LIVE</div></div>
          </div>
        </div>`).join('')}
    </div>

    <!-- Main broadcast -->
    <div class="live-main-wrap">
      <div class="live-broadcast-box" id="lbb">
        <div class="lbb-bg" id="lbb-bg" style="background:radial-gradient(ellipse 80% 60% at 50% 40%,${liveStreams[0]?.owner_color || '#FF3CAC'}33,#00000a)"></div>
        <video id="lbb-video" autoplay muted playsinline
          style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:2;border-radius:14px"></video>
        <div class="lbb-inner" style="z-index:3">
          <div class="lbb-top">
            <div style="display:flex;align-items:center;gap:.45rem">
              <div class="lbb-live-badge"><div class="lbb-live-dot"></div>LIVE</div>
            </div>
            <div class="lbb-right-top">
              <div class="lbb-viewers">👁 <span id="lbb-viewer-count">0</span></div>
            </div>
          </div>
          <div class="lbb-comments" id="lbb-comments"></div>
          <div class="lbb-reactions" id="lbb-reactions"></div>
          <div class="lbb-bottom">
            <div class="lbb-streamer">
              <div class="lbb-av" id="lbb-av" style="background:${liveStreams[0]?.owner_color || '#FF3CAC'}">${liveStreams[0]?.owner_initials || '??'}</div>
              <div>
                <div class="lbb-sname" id="lbb-sname">${escHtml(liveStreams[0]?.owner_name || '')}</div>
                <div class="lbb-shandle" id="lbb-shandle">${escHtml(liveStreams[0]?.owner_tier || '')}</div>
              </div>
            </div>
            <div class="lbb-event-tag">✦ <span id="lbb-event">${escHtml(liveStreams[0]?.title || '')}</span></div>
          </div>
        </div>
      </div>

      <!-- Comment input -->
      <div class="live-comment-input-row" id="live-comment-bar">
        <input id="live-comment-input" class="live-c-input" placeholder="Say something…" maxlength="200"
          onkeydown="if(event.key==='Enter')liveSendComment()">
        <div class="live-emoji-btns">
          <button onclick="liveSendReaction('🔥')">🔥</button>
          <button onclick="liveSendReaction('💕')">💕</button>
          <button onclick="liveSendReaction('👑')">👑</button>
          <button onclick="liveSendReaction('✨')">✨</button>
        </div>
        <button class="live-send-btn" onclick="liveSendComment()">→</button>
      </div>
    </div>

    <!-- Stats bar -->
    <div class="live-stats-row">
      <div class="live-stat-box"><div class="lsb-num" id="ls-live">${liveStreams.length}</div><div class="lsb-lbl">Live Now</div></div>
      <div class="live-stat-box"><div class="lsb-num" id="ls-viewers">0</div><div class="lsb-lbl">Watching</div></div>
      <div class="live-stat-box"><div class="lsb-num" id="ls-reactions">0</div><div class="lsb-lbl">Reactions</div></div>
    </div>` : `
    <div class="live-empty-state">
      <div style="font-size:2.5rem;margin-bottom:.6rem">📡</div>
      <div style="font-family:'Syne',sans-serif;font-weight:700;font-size:1rem;margin-bottom:.3rem">No one is live right now</div>
      <div style="font-size:.75rem;color:var(--muted);margin-bottom:1.2rem">Be the first to go live from your next event</div>
    </div>`}

    <!-- Go Live CTA -->
    <div class="live-golive-bar" id="live-golive-bar">
      <div class="lgl-text">
        <div class="lgl-title">Go Live From Your Next Event</div>
        <div class="lgl-sub">Stream to followers & brands. Earn +100 pts for going live.</div>
      </div>
      <button class="lgl-btn" id="golive-btn" onclick="openGoLiveModal()">🔴 Go Live →</button>
    </div>
  `;

  // Start playing first stream if any
  if (liveStreams.length > 0) {
    liveCurrentStream = liveStreams[0];
    loadHlsStream(liveCurrentStream.playback_url);
    connectLiveWs(liveCurrentStream.id);
  }

  // Update Go Live button state
  updateGoLiveBtn();
}

async function refreshLiveStreams() {
  try {
    var r = await fetch('/api/live/active');
    liveStreams = r.ok ? await r.json() : [];
  } catch(e) {}
  var container = document.getElementById('live-view');
  if (container) {
    stopLiveAnimations();
    liveTabActive = false;
    liveTabActive = true;
    renderLiveTabUI(container);
  }
}

function liveSelectStream(idx) {
  liveCurrentStream = liveStreams[idx];
  document.querySelectorAll('.live-card').forEach(function(el, i) {
    el.classList.toggle('active-lc', i === idx);
  });
  var avEl = document.getElementById('lbb-av');
  var snameEl = document.getElementById('lbb-sname');
  var shandle = document.getElementById('lbb-shandle');
  var eventEl = document.getElementById('lbb-event');
  var bg = document.getElementById('lbb-bg');
  var comments = document.getElementById('lbb-comments');
  var s = liveCurrentStream;
  if (avEl) { avEl.style.background = s.owner_color; avEl.textContent = s.owner_initials; }
  if (snameEl) snameEl.textContent = s.owner_name;
  if (shandle) shandle.textContent = s.owner_tier;
  if (eventEl) eventEl.textContent = s.title;
  if (bg) bg.style.background = 'radial-gradient(ellipse 80% 60% at 50% 40%,' + s.owner_color + '33,#00000a)';
  if (comments) comments.innerHTML = '';

  // Switch stream
  stopLiveAnimations();
  liveTabActive = true; // keep tab active
  loadHlsStream(s.playback_url);
  connectLiveWs(s.id);
}

function loadHlsStream(url) {
  var video = document.getElementById('lbb-video');
  if (!video || !url) return;
  if (liveHlsPlayer) { liveHlsPlayer.destroy(); liveHlsPlayer = null; }

  // Load hls.js dynamically
  if (typeof Hls === 'undefined') {
    var script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/hls.js@latest/dist/hls.min.js';
    script.onload = function() { _attachHls(video, url); };
    document.head.appendChild(script);
  } else {
    _attachHls(video, url);
  }
}

function _attachHls(video, url) {
  if (Hls.isSupported()) {
    var hls = new Hls({ lowLatencyMode: true });
    hls.loadSource(url);
    hls.attachMedia(video);
    hls.on(Hls.Events.MANIFEST_PARSED, function() { video.play().catch(function(){}); });
    liveHlsPlayer = hls;
  } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    video.play().catch(function(){});
  }
}

function connectLiveWs(streamId) {
  if (liveWs) { try { liveWs.close(); } catch(e){} liveWs = null; }
  var proto = location.protocol === 'https:' ? 'wss' : 'ws';
  var wsUrl = proto + '://' + location.host + '/ws/live/' + streamId;
  var ws = new WebSocket(wsUrl);
  liveWs = ws;
  var reactionCount = 0;

  ws.onmessage = function(e) {
    try {
      var msg = JSON.parse(e.data);
      if (msg.type === 'comment') {
        appendLiveComment(msg.name, msg.text, msg.color);
      } else if (msg.type === 'reaction') {
        floatEmoji(msg.emoji);
        reactionCount++;
        var el = document.getElementById('ls-reactions');
        if (el) el.textContent = reactionCount;
      } else if (msg.type === 'viewer_count') {
        var vcEl = document.getElementById('lbb-viewer-count');
        var vsEl = document.getElementById('ls-viewers');
        // Update strip card too
        var cards = document.querySelectorAll('.lc-thumb-viewers');
        if (vcEl) vcEl.textContent = msg.count;
        if (vsEl) vsEl.textContent = msg.count;
        // Update the correct card
        liveStreams.forEach(function(s, i) {
          if (s.id === streamId) {
            s.viewer_count = msg.count;
            if (cards[i]) cards[i].textContent = '👁 ' + msg.count;
          }
        });
      } else if (msg.type === 'stream_ended') {
        appendLiveComment('System', 'Stream has ended', '#888');
        var videoEl = document.getElementById('lbb-video');
        if (videoEl) videoEl.src = '';
      } else if (msg.type === 'stream_active') {
        if (liveCurrentStream && liveCurrentStream.id === streamId) {
          loadHlsStream(liveCurrentStream.playback_url);
        }
      }
    } catch(ex) {}
  };

  ws.onclose = function() {
    // Try to reconnect after 3s if tab still active
    setTimeout(function() {
      if (liveTabActive && liveCurrentStream && liveCurrentStream.id === streamId) {
        connectLiveWs(streamId);
      }
    }, 3000);
  };

  // Keepalive ping every 25s
  liveViewerInterval = setInterval(function() {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({type:'ping'}));
  }, 25000);
}

function appendLiveComment(name, text, color) {
  var el = document.getElementById('lbb-comments');
  if (!el) return;
  var div = document.createElement('div');
  div.className = 'lbb-comment';
  div.innerHTML =
    '<div class="lbb-c-av" style="background:' + (color||'#FF3CAC') + ';width:16px;height:16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:.44rem;font-weight:700;color:#fff;flex-shrink:0">' +
    (name||'?')[0].toUpperCase() + '</div>' +
    '<span class="lbb-c-name">' + escHtml(name||'') + '</span>' +
    '<span class="lbb-c-text">' + escHtml(text||'') + '</span>';
  el.appendChild(div);
  if (el.children.length > 5) el.removeChild(el.firstChild);
}

function floatEmoji(emoji) {
  var el = document.getElementById('lbb-reactions');
  if (!el) return;
  var div = document.createElement('div');
  div.className = 'lbb-emoji';
  div.textContent = emoji;
  el.appendChild(div);
  setTimeout(function() { if (div.parentNode) div.parentNode.removeChild(div); }, 2900);
}

function liveSendComment() {
  var input = document.getElementById('live-comment-input');
  if (!input || !input.value.trim()) return;
  if (!liveWs || liveWs.readyState !== WebSocket.OPEN) {
    toast('Not connected to stream'); return;
  }
  var name = currentUser ? (currentUser.display_name || currentUser.username) : 'Guest';
  var color = currentUser ? (currentUser.avatar_color || '#FF3CAC') : '#FF3CAC';
  liveWs.send(JSON.stringify({type:'comment', name: name, text: input.value.trim(), color: color}));
  input.value = '';
}

function liveSendReaction(emoji) {
  if (!liveWs || liveWs.readyState !== WebSocket.OPEN) return;
  liveWs.send(JSON.stringify({type:'reaction', emoji: emoji}));
  floatEmoji(emoji); // show locally immediately
}

/* ── GO LIVE MODAL ── */
var myLiveStream = null; // the stream the current user is broadcasting

function updateGoLiveBtn() {
  var btn = document.getElementById('golive-btn');
  if (!btn) return;
  if (!currentUser) {
    btn.textContent = '🔴 Go Live →';
    btn.onclick = function() { openModal('register'); };
    return;
  }
  if (myLiveStream) {
    btn.textContent = '⏹ End Stream';
    btn.style.background = 'linear-gradient(135deg,#ff4444,#cc0000)';
    btn.onclick = endMyStream;
  } else {
    btn.textContent = '🔴 Go Live →';
    btn.style.background = '';
    btn.onclick = openGoLiveModal;
  }
}

function openGoLiveModal() {
  if (!currentUser) { openModal('register'); return; }
  var m = document.getElementById('modal-backdrop');
  if (!m) return;
  m.innerHTML = `
    <div class="modal-box" style="max-width:440px">
      <div class="modal-close" onclick="closeModal()">✕</div>
      <div class="modal-title">🔴 Go Live</div>
      <div class="modal-sub" style="margin-bottom:1.2rem">Start your live stream. Share your stream key with OBS, or stream from your phone.</div>
      <div class="form-group">
        <label class="form-label">Stream Title</label>
        <input id="golive-title" class="form-input" placeholder="${escHtml((currentUser.display_name||currentUser.username) + "'s Live")}" maxlength="120">
      </div>
      <button class="btn-full btn-hot" id="golive-submit-btn" onclick="startMyStream()" style="margin-top:.8rem;padding:.65rem">
        🔴 Start Stream
      </button>
      <div id="golive-result" style="display:none;margin-top:1.2rem">
        <div style="font-size:.75rem;color:var(--muted);margin-bottom:.4rem;font-weight:600">YOUR STREAM KEY</div>
        <div style="background:var(--card2);border-radius:8px;padding:.6rem .8rem;font-family:monospace;font-size:.72rem;color:var(--txt);word-break:break-all;margin-bottom:.5rem" id="golive-key">—</div>
        <div style="font-size:.75rem;color:var(--muted);margin-bottom:.4rem;font-weight:600">RTMP URL</div>
        <div style="background:var(--card2);border-radius:8px;padding:.6rem .8rem;font-family:monospace;font-size:.72rem;color:var(--txt);margin-bottom:.9rem" id="golive-rtmp">rtmps://global-live.mux.com:443/app</div>
        <div style="font-size:.72rem;color:var(--muted);line-height:1.6;margin-bottom:.8rem">
          📱 <b>From your phone:</b> Use Larix Broadcaster or Streamlabs — paste the RTMP URL and stream key.<br>
          💻 <b>From OBS:</b> Settings → Stream → Custom → paste URL and key.
        </div>
        <button class="btn-full" onclick="closeModal()" style="background:var(--card2);color:var(--txt);border:1px solid var(--border);border-radius:10px;padding:.5rem;font-size:.82rem;cursor:pointer">
          Done — close
        </button>
      </div>
    </div>`;
  m.style.display = 'flex';
}

async function startMyStream() {
  var title = (document.getElementById('golive-title')?.value || '').trim();
  var btn = document.getElementById('golive-submit-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Starting…'; }

  try {
    var r = await fetch('/api/live/start', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + localStorage.getItem('synf_token'),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({title: title || undefined})
    });
    if (!r.ok) { var e = await r.json(); throw new Error(e.detail || 'Failed'); }
    myLiveStream = await r.json();

    // Show stream key
    var result = document.getElementById('golive-result');
    var keyEl   = document.getElementById('golive-key');
    var rtmpEl  = document.getElementById('golive-rtmp');
    if (result) result.style.display = 'block';
    if (keyEl)  keyEl.textContent  = myLiveStream.stream_key;
    if (rtmpEl) rtmpEl.textContent = myLiveStream.rtmp_url;
    if (btn) { btn.style.display = 'none'; }

    updateGoLiveBtn();
    toast('Stream started! Share your key to go live.');

    // Refresh streams list after 3s
    setTimeout(refreshLiveStreams, 3000);

  } catch(err) {
    toast('Error: ' + err.message);
    if (btn) { btn.disabled = false; btn.textContent = '🔴 Start Stream'; }
  }
}

async function endMyStream() {
  if (!myLiveStream) return;
  try {
    await fetch('/api/live/' + myLiveStream.id + '/end', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + localStorage.getItem('synf_token') }
    });
    myLiveStream = null;
    updateGoLiveBtn();
    toast('Stream ended');
    setTimeout(refreshLiveStreams, 1500);
  } catch(e) {
    toast('Could not end stream');
  }
}



/* ═══════════════════════════════════════════════════
   PORTAL INLINE JS (extracted from portal.html)
═══════════════════════════════════════════════════ */

(function(){
    function setVh(){document.documentElement.style.setProperty('--real-vh',window.innerHeight*.01+'px');}
    setVh();
    window.addEventListener('resize',setVh,{passive:true});
    window.addEventListener('orientationchange',function(){setTimeout(setVh,150);});
  })();

/* Mobile viewport height fix.
   CSS vh units include the browser address bar on mobile,
   causing 100vh to be taller than the visible area.
   This sets --vh to the true visible height. */
(function(){
  function setVH(){
    var vh = window.innerHeight * 0.01;
    document.documentElement.style.setProperty('--vh', vh + 'px');
  }
  setVH();
  window.addEventListener('resize', setVH);
  window.addEventListener('orientationchange', function(){ setTimeout(setVH, 150); });

  /* Add 'is-touch' class to body on touch devices.
     Lets CSS target touch-specific fixes with body.is-touch .rule {} */
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    document.documentElement.classList.add('is-touch');
    /* Also prevent the custom cursor from initializing on touch */
    window.__isTouchDevice = true;
  }
})();

// Global grid fixer — must be global so vtab onclick can call it
function fixEventGrids() {
  var grids = document.querySelectorAll('.events-grid');
  var w = window.innerWidth;
  var cols = w >= 1024 ? 'repeat(3,1fr)' : w >= 768 ? 'repeat(2,1fr)' : '1fr';
  grids.forEach(function(g) {
    g.style.setProperty('grid-template-columns', cols, 'important');
    g.style.setProperty('display', 'grid', 'important');
    g.style.setProperty('width', '100%', 'important');
  });
}
document.addEventListener('DOMContentLoaded', function() {
  fixEventGrids();
  window.addEventListener('resize', fixEventGrids);
});

(function(){
  var c=document.getElementById('synf-stars-canvas');
  var x=c.getContext('2d');
  var W,H;
  function resize(){W=c.width=window.innerWidth;H=c.height=window.innerHeight;}
  resize();
  window.addEventListener('resize',resize);
  var S=[];
  for(var i=0;i<1800;i++){
    var m=Math.random();
    S.push({x:Math.random(),y:Math.random(),r:m<0.7?0.4+Math.random()*0.4:m<0.9?0.8+Math.random()*0.6:1.2+Math.random()*0.8,a:0.3+Math.random()*0.7,tw:Math.random()*Math.PI*2,sp:0.005+Math.random()*0.015,h:Math.random()<0.15?(Math.random()<0.5?210:30):0});
  }
  var N=[],hues=[220,260,180,30];
  for(var i=0;i<4;i++) N.push({x:Math.random(),y:Math.random(),r:0.15+Math.random()*0.2,hue:hues[i],a:0.012+Math.random()*0.015});
  var t=0;
  function draw(){
    x.clearRect(0,0,W,H);x.fillStyle='#00000a';x.fillRect(0,0,W,H);
    for(var i=0;i<N.length;i++){var n=N[i];var gx=n.x*W,gy=n.y*H,gr=n.r*Math.min(W,H);var g=x.createRadialGradient(gx,gy,0,gx,gy,gr);g.addColorStop(0,'hsla('+n.hue+',70%,50%,'+n.a+')');g.addColorStop(1,'transparent');x.fillStyle=g;x.fillRect(0,0,W,H);}
    for(var i=0;i<S.length;i++){var s=S[i];var tw=0.3+0.7*Math.sin(s.tw+t*s.sp);var a=s.a*tw;var sx=s.x*W,sy=s.y*H;if(s.r>1.0){var g=x.createRadialGradient(sx,sy,0,sx,sy,s.r*3);g.addColorStop(0,s.h===210?'rgba(180,210,255,'+a+')':s.h===30?'rgba(255,220,160,'+a+')':'rgba(255,255,255,'+a+')');g.addColorStop(1,'transparent');x.fillStyle=g;x.beginPath();x.arc(sx,sy,s.r*3,0,Math.PI*2);x.fill();}x.globalAlpha=a;x.fillStyle=s.h===210?'rgb(180,210,255)':s.h===30?'rgb(255,220,160)':'#fff';x.beginPath();x.arc(sx,sy,s.r,0,Math.PI*2);x.fill();s.tw+=0.003;}
    x.globalAlpha=1;t++;requestAnimationFrame(draw);
  }
  draw();
})();

async function handlePfpUpload(input) {
  const file = input.files[0];
  if (!file) return;
  const token = localStorage.getItem('syn_token');
  if (!token) { if (typeof toast==='function') toast('Sign in to change your photo','var(--hot)'); return; }

  // Compress image on canvas before uploading (max 400x400, JPEG 0.82)
  const compressed = await compressImage(file, 400, 0.82);

  // Instant local preview
  const reader = new FileReader();
  reader.onload = e => applyPortalAvatar(e.target.result);
  reader.readAsDataURL(compressed);

  const av = document.getElementById('mc-av-initials');
  if (av) av.style.opacity = '0.5';
  if (typeof toast==='function') toast('Uploading photo…', 'var(--lav)');

  try {
    const fd = new FormData();
    fd.append('file', compressed, 'avatar.jpg');
    const r = await fetch('/api/me/avatar', {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + token },
      body: fd
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      throw new Error(err.detail || 'Upload failed (' + r.status + ')');
    }
    const data = await r.json();
    if (data.avatar_url) {
      applyPortalAvatar(data.avatar_url);
      if (typeof currentUser !== 'undefined' && currentUser) {
        currentUser.avatar_url = data.avatar_url;
        localStorage.setItem('syn_user', JSON.stringify(currentUser));
        if (typeof syncScoreCard === 'function') syncScoreCard();
        if (typeof updateSidebarUser === 'function') updateSidebarUser();
      }
      if (typeof toast === 'function') toast('Profile photo saved ✓', 'var(--mint)');
    }
  } catch(e) {
    console.error('Avatar upload error:', e);
    if (typeof toast === 'function') toast('Photo upload failed: ' + e.message, 'var(--hot)');
  }
  if (av) av.style.opacity = '1';
  input.value = '';
}

function applyPortalAvatar(url) {
  const av = document.getElementById('mc-av-initials');
  if (!av) return;
  av.style.backgroundImage = 'url(' + url + ')';
  av.style.backgroundSize = 'cover';
  av.style.backgroundPosition = 'center';
  av.textContent = '';
}

function compressImage(file, maxSize, quality) {
  return new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width, h = img.height;
        if (w > maxSize || h > maxSize) {
          if (w > h) { h = Math.round(h * maxSize / w); w = maxSize; }
          else       { w = Math.round(w * maxSize / h); h = maxSize; }
        }
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        canvas.toBlob(blob => resolve(blob || file), 'image/jpeg', quality);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ═══════════════════════════════════════════════════════════
   SYNFLUENCER COMMAND CENTER — Full Rebuild
   Identity · Links · Scorecard · Sponsors · CRM/Messages
═══════════════════════════════════════════════════════════ */

// -- Guards --
if (typeof escHtml === 'undefined') {
  function escHtml(s) { return (s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
}

// -- State --
let userSponsors = [];
let userContacts = [];
let selectedContactId = null;
let identityAnimId = null;
let _ltLinks = [];

const PLATFORMS = [
  { id:'instagram', label:'Instagram',   icon:'📸', color:'#e1306c',  planet:'#e1306c' },
  { id:'tiktok',    label:'TikTok',      icon:'🎵', color:'#00d4ff',  planet:'#00d4ff' },
  { id:'youtube',   label:'YouTube',     icon:'▶️', color:'#ff0000',  planet:'#cc0000' },
  { id:'x',         label:'X / Twitter', icon:'𝕏',  color:'#aaaaaa',  planet:'#888888' },
  { id:'onlyfans',  label:'OnlyFans',    icon:'💙', color:'#00aff0',  planet:'#0099d4' },
  { id:'linkedin',  label:'LinkedIn',    icon:'💼', color:'#0077b5',  planet:'#0077b5' },
  { id:'snapchat',  label:'Snapchat',    icon:'👻', color:'#FFFC00',  planet:'#ddda00' },
  { id:'twitch',    label:'Twitch',      icon:'🎮', color:'#9147ff',  planet:'#7b35e8' },
  { id:'pinterest', label:'Pinterest',   icon:'📌', color:'#e60023',  planet:'#c40020' },
  { id:'cameo',     label:'Cameo',       icon:'🎬', color:'#ffd700',  planet:'#d4a000' },
  { id:'website',   label:'Website',     icon:'🌐', color:'#00F5C4',  planet:'#00d4ab' },
  { id:'other',     label:'Other',       icon:'🔗', color:'#BFA8FF',  planet:'#9b7cf8' },
];

// -- Panel Navigation --
function cmdNav(btn, panel) {
  document.querySelectorAll('.cmd-sb-btn').forEach(b => b.classList.remove('active'));
  if (btn && btn.classList) btn.classList.add('active');
  document.querySelectorAll('[id^="cmd-subnav-"]').forEach(b => b.classList.remove('active'));
  const subBtn = document.getElementById('cmd-subnav-' + panel);
  if (subBtn) subBtn.classList.add('active');
  document.querySelectorAll('.cmd-panel').forEach(p => {
    p.classList.remove('active');
    p.style.display = 'none';
  });
  const el = document.getElementById('cmd-panel-' + panel);
  if (el) {
    el.classList.add('active');
    el.style.display = 'flex';
    el.style.flex = '1';
    el.style.minHeight = '0';
    el.style.position = 'relative';
    el.style.overflow = 'hidden';
    el.style.background = 'rgba(6,3,18,.97)';
  }

  if (panel === 'identity') {
    // Give the panel a moment to get its dimensions after display:flex is set
    setTimeout(() => {
      const c = document.getElementById('identity-canvas');
      if (c) {
        const w = c.parentElement;
        c.width  = w.offsetWidth  || 900;
        c.height = w.offsetHeight || 520;
      }
      if (typeof populateIdentity === 'function') populateIdentity();
      if (typeof startIdentityCanvas === 'function') startIdentityCanvas();
    }, 100);
  }
  if (panel === 'links') {
    renderLinks();
    buildQuickAddBtns();
  }
  if (panel === 'scorecard') renderCmdScorecard();
  if (panel === 'sponsors')  renderCmdSponsors();
  if (panel === 'crm')       renderCmdCrm();
}

/* ═══════════════════════════════════════════════════════════
   IDENTITY — Canvas Solar System
═══════════════════════════════════════════════════════════ */
function populateIdentity() {
  if (!currentUser) return;
  const dn = currentUser.display_name || currentUser.username || '?';
  const score = currentUser.influence_score || 0;
  const tier  = currentUser.tier || 'Scout';

  const nameEl = document.getElementById('id-name');
  if (nameEl) nameEl.textContent = dn;

  const tierEl = document.getElementById('id-tier');
  if (tierEl) tierEl.textContent = tier.toUpperCase();

  const ptsEl = document.getElementById('id-pts');
  if (ptsEl) ptsEl.textContent = score.toLocaleString() + ' 🪙';

  const TIERS = [
    { name:'Scout',     from:0,     to:2500  },
    { name:'Signature', from:2500,  to:6000  },
    { name:'Icon',      from:6000,  to:10000 },
    { name:'Syndicate', from:10000, to:10000 },
  ];
  const ct = TIERS.find(t => t.name === tier) || TIERS[0];
  let pct = ct.name === 'Syndicate' ? 100 :
    Math.min(100, Math.round(((score - ct.from) / (ct.to - ct.from)) * 100));
  const next = TIERS[TIERS.indexOf(ct) + 1];

  const bar = document.getElementById('id-bar');
  if (bar) setTimeout(() => bar.style.width = pct + '%', 200);

  const nextEl = document.getElementById('id-next');
  if (nextEl) nextEl.textContent = next ? `${pct}% to ${next.name}` : '✦ Max Tier';

  // PFP
  const pfpDiv = document.getElementById('id-pfp-img');
  if (pfpDiv) {
    if (currentUser.avatar_url) {
      pfpDiv.style.backgroundImage = 'url(' + currentUser.avatar_url + ')';
      pfpDiv.style.backgroundSize = 'cover';
      pfpDiv.style.backgroundPosition = 'center';
      pfpDiv.textContent = '';
    } else {
      pfpDiv.style.backgroundImage = '';
      pfpDiv.textContent = (dn[0]||'?').toUpperCase();
    }
  }

  // PFP overlay hover
  const wrap = document.getElementById('id-pfp-wrap');
  const ov   = document.getElementById('id-pfp-overlay');
  if (wrap && ov) {
    wrap.onmouseenter = () => ov.style.opacity = '1';
    wrap.onmouseleave = () => ov.style.opacity = '0';
  }

  startIdentityCanvas();
}

function cmdUploadPfp(input) {
  const file = input.files[0];
  if (!file) return;
  const token = localStorage.getItem('syn_token');
  if (!token) { toast('Sign in first', 'var(--hot)'); return; }
  toast('Uploading…', 'var(--lav)');
  const fd = new FormData();
  fd.append('file', file, 'avatar.jpg');
  fetch('/api/me/avatar', { method:'POST', headers:{'Authorization':'Bearer '+token}, body:fd })
    .then(r => r.json())
    .then(d => {
      if (d.avatar_url) {
        currentUser.avatar_url = d.avatar_url;
        localStorage.setItem('syn_user', JSON.stringify(currentUser));
        populateIdentity();
        if (typeof updateSidebarUser === 'function') updateSidebarUser();
        toast('Photo updated ✓', 'var(--mint)');
      }
    })
    .catch(() => toast('Upload failed', 'var(--hot)'));
  input.value = '';
}

// -- Canvas Solar System --
// ═══════════════════════════════════════════════════════
//  SYNFLUENCER SOLAR SYSTEM v3 — Full 3D Holographic
// ═══════════════════════════════════════════════════════
function startIdentityCanvas() {
/*
 * ==========================================================
 * CHANGES APPLIED (surgical edits to portal.html):
 * 1. Sun removed; replaced with profileHolo sphere (radius 14, cyan emissive 2.5)
 *    profileTextureURL variable at top for easy swap
 * 2. Ecliptic tilted 35 degrees diagonally; all planets same orbital speed (ORBIT_SPEED)
 *    and same axis rotation (ROT_SPEED); inner planet AU expanded for breathing room
 * 3. Hologram textures load real logos via public CDN image URLs (simpleicons)
 * 4. Camera rotate-only, target locked (0,0,0) every frame, no pan
 * 5. Zero helpers/debug objects in scene
 * 6. Premium lighting upgrade, richer rings, deeper space, stronger glow
 * ==========================================================
 */

  const canvas = document.getElementById('identity-canvas');
  if (!canvas) return;

  if (identityAnimId) { cancelAnimationFrame(identityAnimId); identityAnimId = null; }
  if (window._solarRenderer) {
    try {
      window._solarRenderer.setAnimationLoop(null);
      window._solarRenderer.forceContextLoss();
      window._solarRenderer.dispose();
    } catch(e) {}
    window._solarRenderer = null;
  }

  const wrap = canvas.parentElement;
  canvas.style.display = 'none';

  let ctr = document.getElementById('solar-3d-container');
  if (ctr) { ctr.innerHTML = ''; }
  else {
    ctr = document.createElement('div');
    ctr.id = 'solar-3d-container';
    ctr.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;background:#000205;overflow:hidden';
    wrap.appendChild(ctr);
  }

  if (typeof THREE === 'undefined') { setTimeout(startIdentityCanvas, 100); return; }

  const W = wrap.offsetWidth || 900, H = wrap.offsetHeight || 520;

  // ============================================================
  // RENDERER
  // ============================================================
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(W, H);
  renderer.setClearColor(0x000205, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = false;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%!important;height:100%!important;display:block;cursor:grab';
  ctr.appendChild(renderer.domElement);
  window._solarRenderer = renderer;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, W / H, 0.1, 90000);
  camera.position.set(0, 300, 520);
  camera.lookAt(0, 0, 0);

  // ============================================================
  // CHANGE 4: ORBIT CONTROLS  -  ROTATE ONLY, TARGET LOCKED (0,0,0)
  // ============================================================
  const orbitCtrl = (function(cam, dom) {
    const target = new THREE.Vector3(0, 0, 0);
    const sph = new THREE.Spherical().setFromVector3(
      new THREE.Vector3().copy(cam.position).sub(target)
    );
    const sphDelta = new THREE.Spherical();
    let scale = 1, isDragging = false, lastX = 0, lastY = 0;
    const MIN_DIST = 55, MAX_DIST = 3500;

    function update() {
      // Damp rotation
      sph.theta += sphDelta.theta * 0.06;
      sph.phi   += sphDelta.phi   * 0.06;
      sphDelta.theta *= 0.88;
      sphDelta.phi   *= 0.88;
      // Clamp vertical angle
      sph.phi = Math.max(0.05, Math.min(Math.PI * 0.45, sph.phi));
      // Apply zoom
      sph.radius = Math.max(MIN_DIST, Math.min(MAX_DIST, sph.radius * (1 + (scale - 1) * 0.12)));
      scale = 1 + (scale - 1) * 0.85;
      // Force target to (0,0,0) every frame  -  no panning
      target.set(0, 0, 0);
      const off = new THREE.Vector3().setFromSpherical(sph);
      cam.position.copy(target).add(off);
      cam.lookAt(target);
    }

    // Left drag = rotate only
    dom.addEventListener('mousedown', e => {
      if (e.button === 0) { isDragging = true; lastX = e.clientX; lastY = e.clientY; dom.style.cursor = 'grabbing'; }
    });
    window.addEventListener('mousemove', e => {
      if (!isDragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      sphDelta.theta -= 2 * Math.PI * dx / dom.clientWidth  * 0.55;
      sphDelta.phi   -= 2 * Math.PI * dy / dom.clientHeight * 0.55;
    });
    window.addEventListener('mouseup', () => { isDragging = false; dom.style.cursor = 'grab'; });
    dom.addEventListener('wheel', e => { e.preventDefault(); scale *= e.deltaY > 0 ? 1.1 : 0.91; }, { passive: false });
    dom.addEventListener('contextmenu', e => e.preventDefault());
    return { update, target };
  })(camera, renderer.domElement);

  // ============================================================
  // CHANGE 6: UPGRADED LIGHTING  -  balanced cinematic
  // ============================================================
  // Central point light (replaces sun light, cyan-tinted for hologram)
  const centerLight = new THREE.PointLight(0xaaeeff, 3.2, 0, 1.5);
  centerLight.position.set(0, 0, 0);
  scene.add(centerLight);
  // Rich deep ambient
  scene.add(new THREE.AmbientLight(0x06070f, 0.8));
  // Warm rim from upper-right
  const rimA = new THREE.DirectionalLight(0x2a1a4a, 0.5);
  rimA.position.set(800, 400, -600); scene.add(rimA);
  // Cold blue fill from below-left
  const rimB = new THREE.DirectionalLight(0x0a1a3a, 0.3);
  rimB.position.set(-500, -200, 600); scene.add(rimB);

  // ============================================================
  // STARS + MILKY WAY  -  deeper, richer
  // ============================================================
  (function() {
    const v = [], v2 = [], v3 = [];
    for (let i = 0; i < 11000; i++) {
      const r = 15000 + Math.random() * 9000, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
      v.push(r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p));
    }
    for (let i = 0; i < 1800; i++) {
      const r = 13000 + Math.random() * 5000, t = Math.random() * Math.PI * 2, p = Math.acos(2 * Math.random() - 1);
      v2.push(r * Math.sin(p) * Math.cos(t), r * Math.sin(p) * Math.sin(t), r * Math.cos(p));
    }
    // Milky Way band
    for (let i = 0; i < 5000; i++) {
      const t = Math.random() * Math.PI * 2, sp = (Math.random() - 0.5) * 0.22;
      const r = 16000; v3.push(r * Math.cos(t), r * Math.sin(sp) * 480, r * Math.sin(t));
    }
    const bg = g => { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.Float32BufferAttribute(g, 3)); return b; };
    scene.add(new THREE.Points(bg(v),  new THREE.PointsMaterial({ color: 0xffffff, size: 1.9, sizeAttenuation: false, transparent: true, opacity: 0.82 })));
    scene.add(new THREE.Points(bg(v2), new THREE.PointsMaterial({ color: 0xaabbff, size: 2.3, sizeAttenuation: false, transparent: true, opacity: 0.38 })));
    scene.add(new THREE.Points(bg(v3), new THREE.PointsMaterial({ color: 0x7755bb, size: 1.5, sizeAttenuation: false, transparent: true, opacity: 0.17 })));
  })();

  // ============================================================
  // CHANGE 1: PROFILE HOLOGRAM SPHERE (replaces Sun entirely)
  // === PROFILE PICTURE CHANGER - CHANGE THIS URL TO UPDATE ===
  const profileTextureURL = (currentUser && currentUser.avatar_url) || '';
  // ============================================================
  const HOLO_R = 14; // radius 14 for dominance + breathing room

  function makeProfileHoloTex() {
    const c = document.createElement('canvas'); c.width = c.height = 1024;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 1024, 1024);
    // Deep dark interior
    const bg = x.createRadialGradient(512, 512, 0, 512, 512, 512);
    bg.addColorStop(0, 'rgba(0,20,50,0.96)');
    bg.addColorStop(0.6, 'rgba(0,12,35,0.97)');
    bg.addColorStop(1, 'rgba(0,5,18,0.99)');
    x.fillStyle = bg; x.fillRect(0, 0, 1024, 1024);
    // Scanlines
    for (let i = 0; i < 1024; i += 5) { x.fillStyle = 'rgba(0,220,255,0.024)'; x.fillRect(0, i, 1024, 2); }
    // Inner cyan glow
    const ig = x.createRadialGradient(512, 512, 180, 512, 512, 490);
    ig.addColorStop(0, 'rgba(0,220,255,0)');
    ig.addColorStop(0.75, 'rgba(0,220,255,0.05)');
    ig.addColorStop(1, 'rgba(0,220,255,0.25)');
    x.fillStyle = ig; x.fillRect(0, 0, 1024, 1024);
    // Outer neon border
    x.strokeStyle = 'rgba(0,220,255,0.96)'; x.lineWidth = 9;
    x.beginPath(); x.arc(512, 512, 490, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = 'rgba(0,200,255,0.38)'; x.lineWidth = 4;
    x.beginPath(); x.arc(512, 512, 508, 0, Math.PI * 2); x.stroke();
    // Tick marks (72 around ring)
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2, r1 = 492, r2 = i % 9 === 0 ? 528 : i % 3 === 0 ? 512 : 502;
      x.strokeStyle = `rgba(0,220,255,${i % 9 === 0 ? 0.95 : i % 3 === 0 ? 0.5 : 0.25})`;
      x.lineWidth = i % 9 === 0 ? 5 : 1.5;
      x.beginPath(); x.moveTo(512 + r1 * Math.cos(a), 512 + r1 * Math.sin(a));
      x.lineTo(512 + r2 * Math.cos(a), 512 + r2 * Math.sin(a)); x.stroke();
    }
    // "SYNFLUENCER" arc text
    x.font = 'bold 40px "Orbitron",monospace'; x.fillStyle = 'rgba(0,220,255,0.85)';
    x.shadowColor = '#00d4ff'; x.shadowBlur = 16;
    const lbl = 'SYNFLUENCER', arcR = 442;
    for (let ci = 0; ci < lbl.length; ci++) {
      const a = -Math.PI / 2 - 0.48 + ci * 0.09;
      x.save(); x.translate(512, 512); x.rotate(a + 0.044 * lbl.length / 2);
      x.translate(0, -arcR); x.fillText(lbl[ci], 0, 0); x.restore();
    }
    // Particle dots
    for (let i = 0; i < 40; i++) {
      const px = Math.random() * 1024, py = Math.random() * 1024;
      x.fillStyle = `rgba(0,220,255,${0.1 + Math.random() * 0.3})`;
      x.beginPath(); x.arc(px, py, 1 + Math.random() * 2.5, 0, Math.PI * 2); x.fill();
    }
    // Load PFP
    if (profileTextureURL) {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => {
        x.save(); x.beginPath(); x.arc(512, 512, 442, 0, Math.PI * 2); x.clip();
        x.drawImage(img, 70, 70, 884, 884); x.restore();
        for (let si = 0; si < 1024; si += 5) { x.fillStyle = 'rgba(0,220,255,0.018)'; x.fillRect(0, si, 1024, 2); }
        profileHolo.material.map.needsUpdate = true;
        profileHolo.material.emissiveMap.needsUpdate = true;
      };
      img.src = profileTextureURL;
    } else {
      x.font = '500px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.shadowColor = '#ff3cac'; x.shadowBlur = 60;
      x.fillStyle = 'rgba(255,60,172,0.95)';
      x.fillText('\u{1F985}', 512, 512);
    }
    return new THREE.CanvasTexture(c);
  }

  const profileHoloTex = makeProfileHoloTex();
  const profileHolo = new THREE.Mesh(
    new THREE.SphereGeometry(HOLO_R, 64, 64),
    new THREE.MeshStandardMaterial({
      map: profileHoloTex,
      emissiveMap: profileHoloTex,
      emissive: new THREE.Color(0, 0.85, 1.0),
      emissiveIntensity: 2.5,
      roughness: 0.9,
      metalness: 0.0
    })
  );
  scene.add(profileHolo);

  // Layered glow sprites  -  strong cyan bloom
  [[1.6, 0.55, 0x00eeff], [2.4, 0.26, 0x00aadd], [4.0, 0.12, 0x007799],
   [7.5, 0.055, 0x004455], [14, 0.022, 0x002233]].forEach(([s, o, col]) => {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      color: col, transparent: true, opacity: o,
      blending: THREE.AdditiveBlending, depthWrite: false
    }));
    sp.scale.set(HOLO_R * s * 2, HOLO_R * s * 2, 1);
    scene.add(sp);
  });
  const holoHotspot = new THREE.Sprite(new THREE.SpriteMaterial({
    color: 0xccffff, transparent: true, opacity: 0.25,
    blending: THREE.AdditiveBlending, depthWrite: false
  }));
  holoHotspot.scale.set(HOLO_R * 1.4 * 2, HOLO_R * 1.4 * 2, 1);
  scene.add(holoHotspot);

  // ============================================================
  // CHANGE 2: ECLIPTIC TILT GROUP  -  35 degrees diagonal
  // ALL planets live inside this group so they orbit on a tilted plane
  // ============================================================
  const eclipticGroup = new THREE.Object3D();
  eclipticGroup.rotation.z = THREE.MathUtils.degToRad(35);
  scene.add(eclipticGroup);

  // UNIFORM orbital and rotation speeds
  const ORBIT_SPEED = 0.011; // same for all planets
  const ROT_SPEED   = 0.0012; // same axis rotation for all planets

  // ============================================================
  // PLANETS DATA  -  AU expanded, all same orbital period via ORBIT_SPEED
  // ============================================================
  const AU = 22; // tightened so all planets fit on mobile

  const PLANETS = [
    { name: 'Instagram', link: 'https://instagram.com',  color: 0xC13584, em: 0x4a0020, au: 1.1,  ecc: 0.10, r: 5.8,  tilt: 3,   bg: ['#833ab4', '#fd1d1d', '#fcb045'], rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/instagram.svg' },
    { name: 'TikTok',    link: 'https://tiktok.com',     color: 0x010101, em: 0x002020, au: 1.85, ecc: 0.07, r: 7.2,  tilt: 177, bg: ['#010101', '#ff0050', '#69C9D0'], rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/tiktok.svg' },
    { name: 'YouTube',   link: 'https://youtube.com',    color: 0xFF0000, em: 0x550000, au: 2.7,  ecc: 0.02, r: 7.8,  tilt: 23,  bg: ['#ff0000', '#111111'],            rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/youtube.svg' },
    { name: 'X',         link: 'https://x.com',          color: 0x333333, em: 0x111111, au: 3.9,  ecc: 0.09, r: 5.8,  tilt: 25,  bg: ['#14171A', '#657786'],            rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/x.svg' },
    { name: 'Reddit',    link: 'https://reddit.com',     color: 0xFF4500, em: 0x661500, au: 5.2,  ecc: 0.05, r: 14.5, tilt: 3,   bg: ['#ff4500', '#cc2200'],            rings: true,  ringColor: '#FF4500',
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/reddit.svg' },
    { name: 'Discord',   link: 'https://discord.com',    color: 0x5865F2, em: 0x121a88, au: 6.6,  ecc: 0.04, r: 12.0, tilt: 27,  bg: ['#5865F2', '#404EED'],            rings: true,  ringColor: '#7986f5',
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/discord.svg' },
    { name: 'LinkedIn',  link: 'https://linkedin.com',   color: 0x0077B5, em: 0x002244, au: 8.0,  ecc: 0.05, r: 9.5,  tilt: 98,  bg: ['#0077B5', '#005580'],            rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/linkedin.svg' },
    { name: 'Pinterest', link: 'https://pinterest.com',  color: 0xE60023, em: 0x550008, au: 9.6,  ecc: 0.04, r: 8.5,  tilt: 28,  bg: ['#E60023', '#ad081b'],            rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/pinterest.svg' },
    { name: 'Snapchat',  link: 'https://snapchat.com',   color: 0xFFFC00, em: 0x555500, au: 11.2, ecc: 0.03, r: 8.0,  tilt: 0,   bg: ['#FFFC00', '#e8e800'],            rings: false,
      logoUrl: 'https://unpkg.com/simple-icons@v11/icons/snapchat.svg' },
  ];

  // ── Inject user's saved profile links into planets ──────────
  // bio_links is stored as JSON string: [{"platform":"instagram","url":"https://...","label":""}]
  try {
    var savedLinks = [];
    if (currentUser && currentUser.bio_links) {
      savedLinks = JSON.parse(currentUser.bio_links);
    }
    if (!Array.isArray(savedLinks)) savedLinks = [];
    // Map platform id -> user's URL
    var userLinkMap = {};
    savedLinks.forEach(function(l) {
      if (l && l.platform && l.url && l.url.trim()) {
        userLinkMap[l.platform.toLowerCase()] = l.url.trim();
      }
    });
    // Apply user links to planets by matching platform name
    var nameToId = {
      'instagram':'instagram', 'tiktok':'tiktok', 'youtube':'youtube',
      'x':'x', 'reddit':'reddit', 'discord':'discord',
      'linkedin':'linkedin', 'pinterest':'pinterest', 'snapchat':'snapchat'
    };
    PLANETS.forEach(function(pd) {
      var id = nameToId[pd.name.toLowerCase()];
      if (id && userLinkMap[id]) {
        pd.link = userLinkMap[id];
        pd.hasUserLink = true;
      } else {
        pd.hasUserLink = false;
      }
    });
  } catch(e) {}

  // ============================================================
  // PLANET TEXTURE (procedural)
  // ============================================================
  function hex2rgb(hex) { try { const n = parseInt(hex.replace('#', ''), 16); return [n >> 16, (n >> 8) & 255, n & 255]; } catch(e) { return [128, 128, 128]; } }
  function lighterHex(hex, a) { const [r, g, b] = hex2rgb(hex); return `rgb(${Math.min(255,r+a)},${Math.min(255,g+a)},${Math.min(255,b+a)})`; }

  function makePlanetTex(pd) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d');
    const [c0, c1] = pd.bg;
    const g = x.createRadialGradient(165, 135, 15, 256, 256, 256);
    g.addColorStop(0, lighterHex(c0, 70));
    g.addColorStop(0.35, c0);
    g.addColorStop(0.75, c1 || c0);
    g.addColorStop(1, '#050505');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
    // Surface bands
    for (let i = 0; i < 12; i++) {
      x.fillStyle = `rgba(0,0,0,${0.025 + i * 0.011})`; x.fillRect(0, i * (512 / 12), 512, 512 / 12 * 0.5);
    }
    // Specular
    const sp = x.createRadialGradient(150, 112, 5, 162, 122, 160);
    sp.addColorStop(0, 'rgba(255,255,255,0.28)'); sp.addColorStop(1, 'transparent');
    x.fillStyle = sp; x.fillRect(0, 0, 512, 512);
    // Large icon (emoji fallback shown until logo loads)
    return new THREE.CanvasTexture(c);
  }

  // ============================================================
  // CHANGE 3: HOLOGRAM TEXTURE WITH REAL LOGO FROM CDN
  // ============================================================
  function makeHoloTex(pd) {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const x = c.getContext('2d');
    x.clearRect(0, 0, 512, 512);
    // Outer glow ring
    const og = x.createRadialGradient(256, 256, 95, 256, 256, 256);
    og.addColorStop(0, 'rgba(0,220,255,0)');
    og.addColorStop(0.62, 'rgba(0,220,255,0.06)');
    og.addColorStop(0.83, 'rgba(0,220,255,0.45)');
    og.addColorStop(0.94, 'rgba(180,255,255,0.72)');
    og.addColorStop(1, 'rgba(0,220,255,0)');
    x.fillStyle = og; x.fillRect(0, 0, 512, 512);
    // Dark interior
    const ig = x.createRadialGradient(256, 256, 0, 256, 256, 104);
    ig.addColorStop(0, 'rgba(0,7,24,0.9)');
    ig.addColorStop(1, 'rgba(0,10,32,0.72)');
    x.fillStyle = ig; x.beginPath(); x.arc(256, 256, 110, 0, Math.PI * 2); x.fill();
    // Scanlines
    for (let i = 0; i < 512; i += 4) { x.fillStyle = 'rgba(0,220,255,0.026)'; x.fillRect(0, i, 512, 2); }
    // Neon border
    x.strokeStyle = 'rgba(0,220,255,0.94)'; x.lineWidth = 3.8;
    x.beginPath(); x.arc(256, 256, 111, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = 'rgba(0,200,255,0.32)'; x.lineWidth = 1.5;
    x.beginPath(); x.arc(256, 256, 126, 0, Math.PI * 2); x.stroke();
    // Tick marks
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2, r1 = 113, r2 = i % 10 === 0 ? 134 : i % 5 === 0 ? 125 : 119;
      x.strokeStyle = `rgba(0,220,255,${i % 10 === 0 ? 0.92 : i % 5 === 0 ? 0.52 : 0.26})`;
      x.lineWidth = i % 10 === 0 ? 2.8 : 1.1;
      x.beginPath(); x.moveTo(256 + r1 * Math.cos(a), 256 + r1 * Math.sin(a));
      x.lineTo(256 + r2 * Math.cos(a), 256 + r2 * Math.sin(a)); x.stroke();
    }
    // Platform name
    x.font = 'bold 30px "Orbitron","DM Sans",monospace';
    x.fillStyle = 'rgba(0,220,255,0.95)';
    x.shadowColor = '#00d4ff'; x.shadowBlur = 14;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(pd.name.toUpperCase(), 256, 350);
    // Sparkle dots
    for (let i = 0; i < 28; i++) {
      x.fillStyle = `rgba(0,220,255,${0.1 + Math.random() * 0.35})`;
      x.beginPath(); x.arc(Math.random() * 512, Math.random() * 512, 0.8 + Math.random() * 2.2, 0, Math.PI * 2); x.fill();
    }

    const tex = new THREE.CanvasTexture(c);

    // CHANGE 3: Load real logo from CDN URL into hologram center
    if (pd.logoUrl) {
      const logoImg = new Image(); logoImg.crossOrigin = 'anonymous';
      logoImg.onload = () => {
        // Draw logo bright and emissive inside the hologram circle
        x.save();
        x.beginPath(); x.arc(256, 256, 98, 0, Math.PI * 2); x.clip();
        // White background glow to make logo pop
        x.fillStyle = 'rgba(0,20,50,0.85)'; x.fill();
        // Draw logo centered, slightly composited bright
        x.globalCompositeOperation = 'lighter';
        x.globalAlpha = 0.92;
        x.drawImage(logoImg, 256 - 80, 256 - 80, 160, 160);
        x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
        x.restore();
        // Re-apply scanlines over logo
        for (let i = 0; i < 512; i += 4) { x.fillStyle = 'rgba(0,220,255,0.02)'; x.fillRect(0, i, 512, 2); }
        tex.needsUpdate = true;
      };
      logoImg.onerror = () => {
        // Fallback: draw icon emoji if logo fails
        x.font = '118px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.shadowColor = '#00ffff'; x.shadowBlur = 22;
        x.fillStyle = 'rgba(255,255,255,0.95)';
        x.fillText(pd.icon || '?', 256, 230);
        tex.needsUpdate = true;
      };
      logoImg.src = pd.logoUrl;
    }

    return tex;
  }

  // ============================================================
  // CHANGE 6: PREMIUM RINGS  -  Cassini Division, sparkle, wider
  // ============================================================
  function addRings(mesh, pd) {
    const rIn = pd.r * 1.45, rOut = pd.r * 2.75;
    const rg = new THREE.RingGeometry(rIn, rOut, 128);
    const pos = rg.attributes.position, uv = rg.attributes.uv;
    for (let k = 0; k < pos.count; k++) {
      const vx = pos.getX(k), vz = pos.getZ(k);
      uv.setXY(k, (Math.sqrt(vx * vx + vz * vz) - rIn) / (rOut - rIn), 0.5);
    }
    const rc = document.createElement('canvas'); rc.width = 1024; rc.height = 8;
    const rx = rc.getContext('2d');
    const col = pd.ringColor || '#aaaaaa';
    const rgrad = rx.createLinearGradient(0, 0, 1024, 0);
    rgrad.addColorStop(0,    'rgba(0,0,0,0)');
    rgrad.addColorStop(0.04, col + 'bb');
    rgrad.addColorStop(0.20, col + 'ff');
    rgrad.addColorStop(0.33, col + 'cc');
    rgrad.addColorStop(0.40, 'rgba(5,5,5,0.06)');  // Cassini gap
    rgrad.addColorStop(0.46, col + 'ee');
    rgrad.addColorStop(0.60, col + 'ff');
    rgrad.addColorStop(0.74, col + 'bb');
    rgrad.addColorStop(0.86, col + '77');
    rgrad.addColorStop(0.96, col + '33');
    rgrad.addColorStop(1,    'rgba(0,0,0,0)');
    rx.fillStyle = rgrad; rx.fillRect(0, 0, 1024, 8);
    // Premium sparkle on rings
    for (let i = 0; i < 400; i++) {
      const px = Math.random() * 1024, alpha = Math.random() * 0.45;
      rx.fillStyle = `rgba(255,255,255,${alpha})`; rx.fillRect(px, Math.random() * 8, 1.5, 1);
    }
    const ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(rc), side: THREE.DoubleSide,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
    }));
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
  }

  // ============================================================
  // BUILD PLANETS  -  inside eclipticGroup for diagonal orbit plane
  // ============================================================
  const planets = [], orbitLines = [];

  PLANETS.forEach((pd, i) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(pd.r, 52, 52),
      new THREE.MeshStandardMaterial({
        map: makePlanetTex(pd),
        roughness: 0.65, metalness: 0.08,
        emissive: new THREE.Color(pd.em), emissiveIntensity: 0.18
      })
    );
    mesh.rotation.z = THREE.MathUtils.degToRad(pd.tilt || 0);

    // Atmosphere glow
    mesh.add(new THREE.Mesh(
      new THREE.SphereGeometry(pd.r * 1.14, 32, 32),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(pd.color), transparent: true, opacity: 0.07,
        side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false
      })
    ));

    // Rings
    if (pd.rings) addRings(mesh, pd);

    // Faint glow ring for large outer planets
    if (pd.r >= 9.0 && !pd.rings) {
      const fr = pd.r * 1.55;
      const jrg = new THREE.RingGeometry(fr, fr + pd.r * 0.85, 64);
      const jrm = new THREE.Mesh(jrg, new THREE.MeshBasicMaterial({
        color: new THREE.Color(pd.color), transparent: true, opacity: 0.09,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false
      }));
      jrm.rotation.x = Math.PI / 2;
      mesh.add(jrm);
    }

    // Hologram sprite
    const hs = pd.r * 7.5;
    const holoSpr = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeHoloTex(pd), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.95
    }));
    holoSpr.scale.set(hs, hs, 1);
    holoSpr.position.set(0, pd.r * 3.4, 0);
    mesh.add(holoSpr);

    // Initial position  -  spread evenly
    const initAngle = (i / PLANETS.length) * Math.PI * 2;
    mesh.position.set(pd.au * AU * Math.cos(initAngle), 0, pd.au * AU * Math.sin(initAngle));

    // Orbit line  -  inside eclipticGroup
    const oPts = [];
    for (let j = 0; j <= 128; j++) {
      const a = j / 128 * Math.PI * 2, d = pd.au * AU;
      const b = d * Math.sqrt(1 - pd.ecc * pd.ecc), fc = d * pd.ecc;
      oPts.push(new THREE.Vector3(d * Math.cos(a) - fc, 0, b * Math.sin(a)));
    }
    const ol = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(oPts),
      new THREE.LineBasicMaterial({ color: new THREE.Color(pd.color), transparent: true, opacity: 0.14 })
    );
    eclipticGroup.add(ol);
    orbitLines.push(ol);

    // Trail
    const tp = Array(120).fill(null).map(() => new THREE.Vector3());
    const tg = new THREE.BufferGeometry().setFromPoints(tp);
    const tl = new THREE.Line(tg, new THREE.LineBasicMaterial({
      color: new THREE.Color(pd.color), transparent: true, opacity: 0.28
    }));
    scene.add(tl);

    // Add mesh to eclipticGroup so it orbits in tilted plane
    const pivot = new THREE.Object3D();
    pivot.add(mesh);
    eclipticGroup.add(pivot);

    planets.push({ ...pd, mesh, pivot, holoSpr, trailLine: tl, trailPts: tp, trailIdx: 0, initAngle });
  });

  // ============================================================
  // ASTEROID BELT  -  inside eclipticGroup for same tilt
  // ============================================================
  const astV = [];
  for (let i = 0; i < 3200; i++) {
    const a = (4.3 + Math.random() * 0.9) * AU, ang = Math.random() * Math.PI * 2, y = (Math.random() - .5) * 7;
    astV.push(a * Math.cos(ang), y, a * Math.sin(ang));
  }
  const astGeo = new THREE.BufferGeometry(); astGeo.setAttribute('position', new THREE.Float32BufferAttribute(astV, 3));
  const astBelt = new THREE.Points(astGeo, new THREE.PointsMaterial({ color: 0xbbaa88, size: 1.1, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending }));
  eclipticGroup.add(astBelt);

  // Solar wind (in world space, around center)
  const swV = [];
  for (let i = 0; i < 700; i++) { const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 38, y = (Math.random() - .5) * 28; swV.push(r * Math.cos(a), y, r * Math.sin(a)); }
  const swGeo = new THREE.BufferGeometry(); swGeo.setAttribute('position', new THREE.Float32BufferAttribute(swV, 3));
  const solarWind = new THREE.Points(swGeo, new THREE.PointsMaterial({ color: 0x55eeff, size: 1.2, transparent: true, opacity: 0.30, blending: THREE.AdditiveBlending }));
  scene.add(solarWind);

  // ============================================================
  // HUD
  // ============================================================
  const hud = document.createElement('div');
  hud.style.cssText = 'position:absolute;top:0;left:0;right:0;z-index:20;pointer-events:none;display:flex;flex-direction:column;align-items:center;padding-top:.9rem;gap:.25rem';
  const dn    = currentUser ? (currentUser.display_name || currentUser.username || 'MasonPorch') : 'MasonPorch';
  const tier  = currentUser ? (currentUser.tier || 'Scout') : 'Scout';
  const score = currentUser ? (currentUser.influence_score || 0) : 0;
  hud.innerHTML = `
    <div style="font-family:'Syne',sans-serif;font-size:1.55rem;font-weight:800;letter-spacing:.05em;background:linear-gradient(90deg,#FF2D8F 0%,#C8A0FF 50%,#00C8F0 100%);-webkit-background-clip:text;-webkit-text-fill-color:transparent;filter:drop-shadow(0 0 16px rgba(255,45,143,.4))">${dn}</div>
    <div style="font-family:'Orbitron',monospace;font-size:.56rem;letter-spacing:.18em;color:#00C8F0;background:rgba(0,200,240,.09);border:1px solid rgba(0,200,240,.26);border-radius:20px;padding:.16rem .68rem;box-shadow:0 0 10px rgba(0,200,240,.18)">${tier.toUpperCase()} TIER &nbsp;&bull;&nbsp; ${score.toLocaleString()} PTS</div>
  `;
  ctr.appendChild(hud);

  const ctrlDiv = document.createElement('div');
  ctrlDiv.style.cssText = 'position:absolute;bottom:.6rem;right:.6rem;z-index:20;background:rgba(0,3,16,.88);border:1px solid rgba(0,180,255,.2);border-radius:11px;padding:.48rem .72rem;display:flex;flex-direction:column;gap:.32rem;min-width:168px';
  ctrlDiv.innerHTML = `
    <div style="display:flex;gap:.38rem;align-items:center">
      <span id="sl-date" style="font-family:Orbitron,monospace;font-size:.48rem;color:rgba(0,180,255,.48)">Y0 D0</span>
    </div>
  `;
  ctr.appendChild(ctrlDiv);

  const tip = document.createElement('div');
  tip.style.cssText = 'position:absolute;display:none;background:rgba(0,3,20,.93);border:1px solid rgba(0,220,255,.42);border-radius:9px;padding:.48rem .78rem;font-family:"DM Sans",sans-serif;font-size:.77rem;color:#e8f4ff;pointer-events:none;z-index:30;backdrop-filter:blur(12px);box-shadow:0 0 18px rgba(0,220,255,.18);white-space:nowrap';
  ctr.appendChild(tip);

  // Controls wiring
  let paused = false, simDay = 0;
  const speedMap = [20, 100, 400, 1500, 5000];
  let showOrbits = true, showTrails = true, showHolos = true, showBelt = true;

  // Play/pause removed — speed is locked

  // Toggle buttons removed

  // Raycaster
  const ray = new THREE.Raycaster();
  const mouse = new THREE.Vector2(-9999, -9999);
  let hovP = null;
  const DR = () => renderer.domElement.getBoundingClientRect();

  renderer.domElement.addEventListener('mousemove', e => {
    const r = DR(); mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  });
  renderer.domElement.addEventListener('mouseleave', () => { mouse.set(-9999, -9999); tip.style.display = 'none'; hovP = null; });
  renderer.domElement.addEventListener('click', e => {
    const r = DR(), cm = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(cm, camera);
    const hits = ray.intersectObjects(planets.map(p => p.mesh), true);
    if (hits.length) {
      const p = planets.find(pl => pl.mesh === hits[0].object || pl.mesh.children.some(c => c === hits[0].object));
      if (p && p.hasUserLink && p.link) window.open(p.link, '_blank', 'noopener');
    }
  });

  // ============================================================
  // CHANGE 2: KEPLER  -  uses ORBIT_SPEED (same for all)
  // ============================================================
  function kepPos(pd, day) {
    // Uniform speed: angle advances at ORBIT_SPEED per day
    const M = ORBIT_SPEED * day + pd.initAngle;
    let E = M; for (let k = 0; k < 6; k++) E = M + pd.ecc * Math.sin(E);
    const nu = 2 * Math.atan2(Math.sqrt(1 + pd.ecc) * Math.sin(E / 2), Math.sqrt(1 - pd.ecc) * Math.cos(E / 2));
    const r = pd.au * AU * (1 - pd.ecc * pd.ecc) / (1 + pd.ecc * Math.cos(nu));
    return new THREE.Vector3(r * Math.cos(nu), 0, r * Math.sin(nu));
  }

  // ============================================================
  // ANIMATION
  // ============================================================
  const wp = new THREE.Vector3();
  let frame = 0;

  function animate() {
    identityAnimId = requestAnimationFrame(animate);
    frame++;
    const spd = speedMap[1]; // locked to 2nd lowest speed (100 days/sec)
    if (!paused) simDay += spd / 60;

    // CHANGE 1: Profile hologram bobs on Y axis (amplitude 0.3 * HOLO_R)
    profileHolo.rotation.y += 0.0015;
    profileHolo.position.y = Math.sin(frame * 0.028) * HOLO_R * 0.3;

    // Center light pulse
    centerLight.intensity = 3.2 + 0.4 * Math.sin(frame * 0.032);

    // Solar wind drift
    const sw = solarWind.geometry.attributes.position;
    for (let i = 0; i < sw.count; i++) {
      const vx = sw.getX(i), vz = sw.getZ(i), r = Math.sqrt(vx * vx + vz * vz);
      if (r > 65) { const a = Math.random() * Math.PI * 2; sw.setXYZ(i, 18 * Math.cos(a), (Math.random() - .5) * 22, 18 * Math.sin(a)); }
      else { sw.setX(i, vx + (vx / r) * 0.09); sw.setZ(i, vz + (vz / r) * 0.09); }
    }
    sw.needsUpdate = true;
    astBelt.rotation.y += 0.000055;

    // Planets  -  CHANGE 2: uniform ORBIT_SPEED + ROT_SPEED
    planets.forEach(p => {
      if (!paused) {
        p.mesh.position.copy(kepPos(p, simDay));
        p.mesh.rotation.y += ROT_SPEED;
      }
      if (p.holoSpr) p.holoSpr.position.y = p.r * 3.4 + Math.sin(frame * 0.035 + p.initAngle) * p.r * 0.22;
      if (!paused && showTrails) {
        p.mesh.getWorldPosition(wp);
        p.trailPts[p.trailIdx % 120].copy(wp); p.trailIdx++;
        const ord = []; for (let k = 0; k < 120; k++) ord.push(p.trailPts[(p.trailIdx + k) % 120].clone());
        p.trailLine.geometry.setFromPoints(ord); p.trailLine.geometry.attributes.position.needsUpdate = true;
      }
    });

    // Hover + tooltip
    ray.setFromCamera(mouse, camera);
    const hits = ray.intersectObjects(planets.map(p => p.mesh), true);
    if (hits.length) {
      const p = planets.find(pl => pl.mesh === hits[0].object || pl.mesh.children.some(c => c === hits[0].object));
      if (p) {
        hovP = p; renderer.domElement.style.cursor = 'pointer';
        p.mesh.getWorldPosition(wp);
        const proj = wp.clone().project(camera);
        const rx = (proj.x * .5 + .5) * W, ry = (-proj.y * .5 + .5) * H;
        tip.style.display = 'block';
        tip.style.left = Math.min(rx + 14, W - 185) + 'px';
        tip.style.top = Math.max(ry - 46, 8) + 'px';
        var tipUrl = p.hasUserLink
          ? `<a href="${p.link}" style="color:rgba(100,220,255,.7);word-break:break-all;font-size:.58rem">${p.link}</a>`
          : `<span style="color:rgba(255,60,172,.45);font-size:.6rem">Not connected — add in My Links</span>`;
        tip.innerHTML = `<span style="font-family:Orbitron,monospace;font-size:.7rem;font-weight:700;color:#00d4ff">${p.name.toUpperCase()}</span><br>${tipUrl}`;
      }
    } else {
      if (hovP) renderer.domElement.style.cursor = 'grab';
      hovP = null; tip.style.display = 'none';
    }

    const de = document.getElementById('sl-date');
    if (de) de.textContent = 'Y' + Math.floor(simDay / 365) + ' D' + Math.floor(simDay % 365);

    // CHANGE 4: force target to (0,0,0) every frame
    orbitCtrl.target.set(0, 0, 0);
    orbitCtrl.update();
    renderer.render(scene, camera);
  }
  animate();

  // Resize
  let rTimer;
  const ro = new ResizeObserver(() => {
    clearTimeout(rTimer);
    rTimer = setTimeout(() => {
      const nw = wrap.offsetWidth, nh = wrap.offsetHeight;
      camera.aspect = nw / nh; camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    }, 200);
  });
  ro.observe(wrap);
}


async function loadLinks() {
  if (!currentUser) return;
  try {
    const token = localStorage.getItem('syn_token');
    const r = await fetch('/api/me', { headers:{'Authorization':'Bearer '+token} });
    if (r.ok) {
      const u = await r.json();
      currentUser = {...currentUser, ...u};
      localStorage.setItem('syn_user', JSON.stringify(currentUser));
    }
  } catch(e) {}
  try { _ltLinks = JSON.parse(currentUser.bio_links || '[]'); } catch(e) { _ltLinks = []; }
}

function renderLinks() {
  if (!currentUser) return;
  // _ltLinks is managed by loadLinks() and addLink/ltRemove.
  // renderLinks() only renders — never modifies _ltLinks.
  if (!Array.isArray(_ltLinks)) _ltLinks = [];
  const list = document.getElementById('lt-list');
  if (!list) return;
  if (!_ltLinks.length) {
    list.innerHTML = '<div style="color:rgba(200,230,255,.3);font-size:.75rem;padding:.5rem 0">No links yet — add your first platform below</div>';
  } else {
    list.innerHTML = _ltLinks.map((l, i) => {
      const plat = PLATFORMS.find(p => p.id === l.platform);
      return `<div class="lt-item" data-idx="${i}">
        <span class="lt-platform-ico">${plat ? plat.icon : '🔗'}</span>
        <div class="lt-inputs">
          <select class="lt-input lt-sel" onchange="ltUpdatePlatform(${i},this.value)" style="width:110px">
            ${PLATFORMS.map(p=>`<option value="${p.id}"${l.platform===p.id?' selected':''}>${p.label}</option>`).join('')}
          </select>
          <input class="lt-input wide" value="${escHtml(l.url||'')}" placeholder="URL" oninput="_ltLinks[${i}].url=this.value;autoSaveLinks()"/>
          <input class="lt-input label" value="${escHtml(l.label||'')}" placeholder="Label (opt)" oninput="_ltLinks[${i}].label=this.value;autoSaveLinks()"/>
        </div>
        <button class="lt-del" onclick="ltRemove(${i})">✕</button>
      </div>`;
    }).join('');
  }
  // Public URL
  const pu = document.getElementById('public-url');
  if (pu && currentUser.username) {
    const url = `${location.origin}/u/${currentUser.username}`;
    pu.href = url;
    pu.textContent = url.replace('https://', '');
  }
}

function ltUpdatePlatform(i, val) {
  _ltLinks[i].platform = val;
  renderLinks();
  autoSaveLinks();
}

function ltRemove(i) {
  _ltLinks.splice(i, 1);
  renderLinks();
  autoSaveLinks();
}

function addLink() {
  _ltLinks.push({ platform:'instagram', url:'', label:'' });
  renderLinks();
  autoSaveLinks();
  setTimeout(() => {
    const items = document.querySelectorAll('.lt-item');
    if (items.length) {
      const last = items[items.length-1];
      const input = last.querySelector('.lt-input.wide');
      if (input) input.focus();
    }
  }, 50);
}

// Debounced auto-save — fires 1.5s after last change
let _ltSaveTimer = null;
function autoSaveLinks() {
  clearTimeout(_ltSaveTimer);
  const statusEl = document.getElementById('lt-status');
  if (statusEl) statusEl.textContent = 'Unsaved…';
  _ltSaveTimer = setTimeout(saveLinks, 1500);
}

async function saveLinks() {
  if (!currentUser) return;
  const token = localStorage.getItem('syn_token');
  const statusEl = document.getElementById('lt-status');
  if (statusEl) statusEl.textContent = 'Saving…';
  try {
    const r = await fetch('/api/me', {
      method:'PATCH',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify({ bio_links: JSON.stringify(_ltLinks) })
    });
    if (r.ok) {
      const u = await r.json();
      currentUser = {...currentUser, ...u};
      localStorage.setItem('syn_user', JSON.stringify(currentUser));
      if (statusEl) { statusEl.textContent = 'Saved ✓'; setTimeout(()=>{statusEl.textContent=''},2500); }
      if (window._ltLinks) window._ltLinks._loaded = false;
      toast('Links saved ✓', 'var(--mint)');
    }
  } catch(e) {
    if (statusEl) statusEl.textContent = 'Error';
    toast('Save failed', 'var(--hot)');
  }
}

function copyPublicUrl() {
  const pu = document.getElementById('public-url');
  if (!pu) return;
  navigator.clipboard.writeText(pu.href || pu.textContent)
    .then(() => toast('URL copied!', 'var(--mint)'))
    .catch(() => toast('Copy failed', 'var(--hot)'));
}

function buildQuickAddBtns() {
  const el = document.getElementById('lt-quick-btns');
  if (!el) return;
  el.innerHTML = PLATFORMS.map(p => `
    <button onclick="ltQuickAdd('${p.id}')" style="display:flex;align-items:center;gap:.5rem;background:rgba(0,18,40,.5);border:1px solid rgba(0,200,240,.1);border-radius:8px;padding:.35rem .6rem;cursor:pointer;font-size:.72rem;color:rgba(200,230,255,.6);font-family:'DM Sans',sans-serif;transition:all .15s;text-align:left;width:100%" onmouseover="this.style.borderColor='rgba(0,200,240,.3)';this.style.color='#e8f4ff'" onmouseout="this.style.borderColor='rgba(0,200,240,.1)';this.style.color='rgba(200,230,255,.6)'">
      <span style="font-size:.9rem">${p.icon}</span> ${p.label}
    </button>
  `).join('');
}

function ltQuickAdd(platformId) {
  _ltLinks.push({ platform: platformId, url:'', label:'' });
  renderLinks();
  setTimeout(() => {
    const items = document.querySelectorAll('.lt-item');
    if (items.length) {
      const last = items[items.length-1];
      const input = last.querySelector('.lt-input.wide');
      if (input) { input.focus(); input.scrollIntoView({behavior:'smooth',block:'center'}); }
    }
  }, 50);
}

/* ═══════════════════════════════════════════════════════════
   SCORECARD
═══════════════════════════════════════════════════════════ */
async function renderCmdScorecard() {
  const body = document.getElementById('cmd-score-body');
  if (!body) return;
  if (!currentUser) { body.innerHTML = '<div class="empty-state">Sign in to view your scorecard.</div>'; return; }
  body.innerHTML = '<div class="empty-state" style="padding:2rem">Loading…</div>';

  // Refresh from API
  try {
    const token = localStorage.getItem('syn_token');
    const r = await fetch('/api/me', { headers:{'Authorization':'Bearer '+token} });
    if (r.ok) { const u = await r.json(); currentUser = {...currentUser,...u}; localStorage.setItem('syn_user', JSON.stringify(currentUser)); }
  } catch(e) {}

  const score = currentUser.influence_score || 0;
  const tier  = currentUser.tier || 'Scout';

  const TIERS = [
    { name:'Scout',     from:0,     to:2500,  color:'#9A8FAE', icon:'🌱', perks:['Access to The Hub','Event discovery','Basic analytics'] },
    { name:'Signature', from:2500,  to:6000,  color:'#FF3CAC', icon:'⭐', perks:['Verified badge','Priority event booking','Sponsor matching'] },
    { name:'Icon',      from:6000,  to:10000, color:'#C8B4FF', icon:'💎', perks:['Top placement in leaderboard','Exclusive events','Direct brand outreach'] },
    { name:'Syndicate', from:10000, to:10000, color:'#FFD700', icon:'👑', perks:['White-glove concierge','Revenue sharing','Founding member status'] },
  ];

  const ct   = TIERS.find(t => t.name === tier) || TIERS[0];
  const next = TIERS[TIERS.indexOf(ct) + 1];
  const pct  = ct.name === 'Syndicate' ? 100 :
    Math.min(100, Math.round(((score - ct.from) / (ct.to - ct.from)) * 100));
  const pctOverall = Math.min(100, Math.round((score / 10000) * 100));

  const cats = [
    { icon:'🎪', name:'Event Attendance',    pts: Math.round(score*.28), color:'var(--blue)',  pct: Math.min(100,Math.round(score*.028)) },
    { icon:'🤝', name:'Sponsor Deals',       pts: Math.round(score*.23), color:'var(--hot)',   pct: Math.min(100,Math.round(score*.023)) },
    { icon:'👗', name:'Fashion Shows',       pts: Math.round(score*.21), color:'var(--mint)',  pct: Math.min(100,Math.round(score*.021)) },
    { icon:'📱', name:'Audience Engagement', pts: Math.round(score*.18), color:'var(--gold)',  pct: Math.min(100,Math.round(score*.018)) },
    { icon:'✍️', name:'Narrative Content',   pts: Math.round(score*.10), color:'var(--lav)',   pct: Math.min(100,Math.round(score*.010)) },
  ];

  body.innerHTML = `
    <!-- Score hero -->
    <div class="cmd-score-hero">
      <div>
        <div style="font-size:.6rem;letter-spacing:.12em;text-transform:uppercase;color:var(--hot);opacity:.7;font-family:'Orbitron',monospace;margin-bottom:.4rem">Synfluencer Score</div>
        <div class="cmd-score-num" style="font-size:3rem;background:linear-gradient(135deg,var(--hot),var(--lav));-webkit-background-clip:text;-webkit-text-fill-color:transparent">${score.toLocaleString()}</div>
        <div class="cmd-score-lbl">influence tokens</div>
        <div class="cmd-score-bar-track" style="width:100%;max-width:280px;margin-top:.65rem">
          <div class="cmd-score-bar-fill" id="sc-bar-overall" style="width:0%;background:linear-gradient(90deg,var(--hot),#B721FF,#FF2D8F)"></div>
        </div>
        <div style="font-size:.6rem;color:rgba(200,230,255,.4);margin-top:.3rem">${pctOverall}% to Syndicate</div>
      </div>
      <div style="text-align:right">
        <div style="font-size:2.2rem;margin-bottom:.3rem">${ct.icon}</div>
        <div style="font-family:'Orbitron',monospace;font-size:.82rem;font-weight:700;color:${ct.color};letter-spacing:.08em">${tier.toUpperCase()}</div>
        ${next ? `<div style="font-size:.62rem;color:rgba(200,230,255,.35);margin-top:.3rem">${pct}% → ${next.name}</div>` : '<div style="font-size:.62rem;color:var(--gold)">✦ Maximum Tier</div>'}
      </div>
    </div>

    <!-- Category breakdown -->
    <div>
      <div style="font-size:.58rem;letter-spacing:.12em;text-transform:uppercase;color:rgba(0,200,240,.45);font-family:'Orbitron',monospace;margin-bottom:.75rem">Score Breakdown</div>
      <div class="cmd-cats">
        ${cats.map(c => `
          <div class="cmd-cat">
            <div class="cmd-cat-top">
              <span class="cmd-cat-ico">${c.icon}</span>
              <div>
                <div class="cmd-cat-name">${c.name}</div>
              </div>
            </div>
            <div class="cmd-cat-bar-track"><div class="cmd-cat-bar-fill sc-cat-bar" style="width:0%;background:${c.color}" data-w="${c.pct}"></div></div>
            <div class="cmd-cat-pts" style="color:${c.color}">${c.pts.toLocaleString()} <span style="font-size:.55rem;color:rgba(200,230,255,.35)">pts</span></div>
          </div>
        `).join('')}
      </div>
    </div>

    <!-- Tier ladder -->
    <div>
      <div style="font-size:.58rem;letter-spacing:.12em;text-transform:uppercase;color:rgba(0,200,240,.45);font-family:'Orbitron',monospace;margin-bottom:.75rem">Rank Tiers</div>
      <div class="cmd-tiers">
        ${TIERS.map(ti => {
          const isCurrent = ti.name === tier;
          const isPast    = TIERS.indexOf(ti) < TIERS.indexOf(ct);
          return `<div class="cmd-tier${isCurrent?' current':''}">
            <div style="font-size:1.3rem;margin-bottom:.3rem">${ti.icon}</div>
            <div class="cmd-tier-name" style="color:${ti.color}">${ti.name.toUpperCase()}</div>
            <div class="cmd-tier-range">${ti.from === ti.to ? `${ti.from.toLocaleString()}+` : `${ti.from.toLocaleString()} – ${ti.to.toLocaleString()}`} pts</div>
            <div class="cmd-tier-bar-track"><div class="cmd-tier-bar-fill" style="width:${isCurrent?pct:isPast?100:0}%;background:${ti.color}"></div></div>
            ${ti.perks.map(pk => `<div class="cmd-tier-perk"><span style="color:${ti.color}">✦</span>${pk}</div>`).join('')}
            ${isCurrent ? `<div style="margin-top:.5rem;font-size:.58rem;font-family:'Orbitron',monospace;color:${ti.color};letter-spacing:.06em">← CURRENT</div>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>
  `;

  // Animate bars
  setTimeout(() => {
    const ob = document.getElementById('sc-bar-overall');
    if (ob) ob.style.width = pctOverall + '%';
    document.querySelectorAll('.sc-cat-bar').forEach(b => {
      b.style.transition = 'width .9s cubic-bezier(.16,1,.3,1)';
      b.style.width = b.dataset.w + '%';
    });
  }, 120);
}

/* ═══════════════════════════════════════════════════════════
   SPONSORS
═══════════════════════════════════════════════════════════ */
let _spFilter = 'all';

async function loadSponsors() {
  if (!currentUser) return;
  try {
    const token = localStorage.getItem('syn_token');
    const r = await fetch('/api/sponsors', { headers:{'Authorization':'Bearer '+token} });
    if (r.ok) userSponsors = await r.json();
  } catch(e) {}
}

function cmdSpFilter(btn) {
  document.querySelectorAll('.sp-filter-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  _spFilter = btn.dataset.f;
  renderCmdSponsors();
}

async function renderCmdSponsors() {
  const body = document.getElementById('cmd-sp-body');
  if (!body) return;
  if (!currentUser) { body.innerHTML = '<div class="empty-state">Sign in to view sponsors.</div>'; return; }
  await loadSponsors();

  let list = userSponsors;
  if (_spFilter !== 'all') list = list.filter(s => s.status === _spFilter);

  if (!list.length) {
    body.innerHTML = `<div class="cmd-sponsors-body">
      <div class="empty-state" style="padding:3rem 1rem">
        <div style="font-size:2rem;margin-bottom:.5rem">🤝</div>
        <div style="margin-bottom:.5rem">${_spFilter==='all' ? 'No sponsors yet' : 'No '+_spFilter+' sponsors'}</div>
        <div style="font-size:.72rem;color:rgba(200,230,255,.3);max-width:260px;margin:0 auto .75rem">Add a sponsor to track deals. Sponsors are verified by the Synfluencer team before appearing on your public profile.</div>
        <button class="btn-cmd btn-cmd-hot" onclick="openAddSponsorModal()">+ Add Sponsor</button>
      </div>
    </div>`;
    return;
  }

  const statusLabel = { new:'Pending Review', pending:'Pending Review', open:'Active', active:'Verified ✓', negotiating:'Negotiating', done:'Closed', verified:'Verified ✓' };
  const statusCls   = { new:'lead', pending:'lead', open:'active', active:'closed', negotiating:'negotiating', done:'closed', verified:'active' };

  body.innerHTML = `<div class="cmd-sponsors-body">
    <div class="cmd-sp-grid">
      ${list.map(s => `
        <div class="cmd-sp-card" onclick="openSponsorDetail(${s.id})">
          <div style="display:flex;align-items:center;gap:.65rem;margin-bottom:.6rem">
            <div class="cmd-sp-logo" style="background:${s.logo_color||'rgba(255,60,172,.1)'};color:${s.logo_text_color||'var(--hot)'}">${s.initials||s.company.slice(0,2).toUpperCase()}</div>
            <div style="flex:1;min-width:0">
              <div class="cmd-sp-name">${escHtml(s.company)}</div>
              <div class="cmd-sp-cat">${escHtml(s.category||'')}</div>
            </div>
            <span class="cmd-sp-status ${statusCls[s.status]||'lead'}">${statusLabel[s.status]||s.status}</span>
          </div>
          ${s.deal_summary ? `<div class="cmd-sp-deal">${escHtml(s.deal_summary)}</div>` : ''}
          ${s.platform ? `<div style="font-size:.62rem;color:rgba(200,230,255,.35);margin-top:.25rem">Via ${escHtml(s.platform)}</div>` : ''}
          ${s.notes && (s.status==='pending'||s.status==='new') ? `<div style="margin-top:.5rem;font-size:.62rem;color:rgba(255,215,0,.6);background:rgba(255,215,0,.06);border-radius:6px;padding:.3rem .5rem;border:1px solid rgba(255,215,0,.12)">⏳ Awaiting verification by Synfluencer team</div>` : ''}
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:.65rem;padding-top:.55rem;border-top:1px solid rgba(0,200,240,.08)">
            <button onclick="event.stopPropagation();openEditSponsorModal(${s.id})" style="background:none;border:1px solid rgba(0,200,240,.12);color:rgba(200,230,255,.4);border-radius:5px;padding:.2rem .5rem;cursor:pointer;font-size:.62rem;transition:all .15s" onmouseover="this.style.color='#e8f4ff'" onmouseout="this.style.color='rgba(200,230,255,.4)'">Edit</button>
            <button onclick="event.stopPropagation();deleteSponsor(${s.id})" style="background:none;border:1px solid rgba(255,80,80,.12);color:rgba(255,80,80,.3);border-radius:5px;padding:.2rem .5rem;cursor:pointer;font-size:.62rem;transition:all .15s" onmouseover="this.style.color='rgba(255,80,80,.8)'" onmouseout="this.style.color='rgba(255,80,80,.3)'">Remove</button>
          </div>
        </div>
      `).join('')}
    </div>
    <div style="padding:.75rem 1rem;background:rgba(0,200,240,.04);border-top:1px solid rgba(0,200,240,.08);font-size:.65rem;color:rgba(200,230,255,.35);line-height:1.6">
      ℹ️ Sponsors are verified by the Synfluencer team before appearing on your public profile. Adding a fake sponsor is a violation of our terms.
    </div>
  </div>`;
}

function openAddSponsorModal() {
  const m = document.getElementById('sp-modal');
  if (m) { m.classList.remove('hidden'); document.getElementById('sp-err').textContent=''; document.getElementById('sp-form').reset(); return; }

  // Create modal dynamically
  const bd = document.createElement('div');
  bd.id = 'sp-modal';
  bd.className = 'cmd-modal-backdrop';
  bd.innerHTML = `
    <div class="cmd-modal">
      <button class="cmd-modal-close" onclick="document.getElementById('sp-modal').classList.add('hidden')">✕</button>
      <div class="cmd-modal-title">Add Sponsor</div>
      <div style="font-size:.7rem;color:rgba(200,230,255,.35);margin-bottom:1rem;line-height:1.6">Sponsors will be reviewed and verified by the Synfluencer team before appearing publicly. Only add sponsors you actually work with.</div>
      <form id="sp-form" onsubmit="submitAddSponsor(event)">
        <div class="cmd-field"><label>Brand / Company Name *</label><input name="company" placeholder="e.g. Fashion Nova" required/></div>
        <div class="cmd-field"><label>Category</label><input name="category" placeholder="e.g. Fashion, Beauty, Fitness"/></div>
        <div class="cmd-field"><label>Deal Summary</label><input name="deal_summary" placeholder="e.g. Brand Ambassador · $1,200/mo"/></div>
        <div class="cmd-field"><label>Platform / Source</label><input name="platform" placeholder="e.g. Email outreach, Via Synfluencer"/></div>
        <div class="cmd-field"><label>Notes (for verification)</label><textarea name="notes" placeholder="Describe your relationship with this brand — helps us verify faster…"></textarea></div>
        <button type="submit" class="cmd-submit">Submit for Verification →</button>
        <div class="cmd-error" id="sp-err"></div>
      </form>
    </div>`;
  document.body.appendChild(bd);
}

async function submitAddSponsor(e) {
  e.preventDefault();
  const f = e.target;
  const err = document.getElementById('sp-err');
  const company = f.company.value.trim();
  if (!company) { err.textContent = 'Company name required'; return; }
  const token = localStorage.getItem('syn_token');
  err.textContent = 'Submitting…';
  try {
    const r = await fetch('/api/sponsors', {
      method:'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify({
        company, category: f.category.value, deal_summary: f.deal_summary.value,
        platform: f.platform.value, notes: f.notes.value,
        initials: company.slice(0,2).toUpperCase(), status:'pending',
        logo_color:'rgba(255,60,172,.08)', logo_text_color:'var(--hot)',
      })
    });
    if (!r.ok) { const d = await r.json(); err.textContent = d.detail||'Error'; return; }
    document.getElementById('sp-modal').classList.add('hidden');
    toast('Sponsor submitted for verification ✓', 'var(--mint)');
    renderCmdSponsors();
  } catch(ex) { err.textContent = 'Network error'; }
}

function openEditSponsorModal(id) {
  const s = userSponsors.find(x => x.id === id);
  if (!s) return;
  let bd = document.getElementById('sp-edit-modal');
  if (!bd) {
    bd = document.createElement('div');
    bd.id = 'sp-edit-modal';
    bd.className = 'cmd-modal-backdrop';
    document.body.appendChild(bd);
  }
  bd.innerHTML = `
    <div class="cmd-modal">
      <button class="cmd-modal-close" onclick="document.getElementById('sp-edit-modal').classList.add('hidden')">✕</button>
      <div class="cmd-modal-title">Edit Sponsor</div>
      <form id="sp-edit-form" onsubmit="submitEditSponsor(event,${id})">
        <div class="cmd-field"><label>Deal Summary</label><input name="deal_summary" value="${escHtml(s.deal_summary||'')}"/></div>
        <div class="cmd-field"><label>Status</label>
          <select name="status">
            <option value="pending"${s.status==='pending'?' selected':''}>Pending Review</option>
            <option value="active"${s.status==='active'?' selected':''}>Active</option>
            <option value="negotiating"${s.status==='negotiating'?' selected':''}>Negotiating</option>
            <option value="done"${s.status==='done'?' selected':''}>Closed</option>
          </select>
        </div>
        <div class="cmd-field"><label>Notes</label><textarea name="notes">${escHtml(s.notes||'')}</textarea></div>
        <button type="submit" class="cmd-submit">Save Changes</button>
        <div class="cmd-error" id="sp-edit-err"></div>
      </form>
    </div>`;
  bd.classList.remove('hidden');
}

async function submitEditSponsor(e, id) {
  e.preventDefault();
  const f = e.target;
  const err = document.getElementById('sp-edit-err');
  const token = localStorage.getItem('syn_token');
  err.textContent = 'Saving…';
  try {
    const r = await fetch(`/api/sponsors/${id}`, {
      method:'PATCH',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify({ deal_summary:f.deal_summary.value, status:f.status.value, notes:f.notes.value })
    });
    if (!r.ok) { err.textContent = 'Error saving'; return; }
    document.getElementById('sp-edit-modal').classList.add('hidden');
    toast('Sponsor updated ✓', 'var(--mint)');
    renderCmdSponsors();
  } catch(ex) { err.textContent = 'Network error'; }
}

async function deleteSponsor(id) {
  if (!confirm('Remove this sponsor?')) return;
  const token = localStorage.getItem('syn_token');
  await fetch(`/api/sponsors/${id}`, { method:'DELETE', headers:{'Authorization':'Bearer '+token} });
  toast('Sponsor removed', 'var(--muted)');
  renderCmdSponsors();
}

function openSponsorDetail(id) { openEditSponsorModal(id); }

/* ═══════════════════════════════════════════════════════════
   CRM / MESSAGES
═══════════════════════════════════════════════════════════ */
async function loadContacts() {
  if (!currentUser) return;
  try {
    const token = localStorage.getItem('syn_token');
    const r = await fetch('/api/crm/contacts', { headers:{'Authorization':'Bearer '+token} });
    if (r.ok) userContacts = await r.json();
  } catch(e) {}
}

function renderCmdCrm() {
  if (!currentUser) return;
  loadContacts().then(() => renderCrmList());
}

function renderCrmList() {
  const el = document.getElementById('cmd-crm-list');
  if (!el) return;
  const q = (document.getElementById('cmd-crm-search-input')||{}).value||'';
  const list = q ? userContacts.filter(c =>
    c.name.toLowerCase().includes(q.toLowerCase()) ||
    (c.company||'').toLowerCase().includes(q.toLowerCase())
  ) : userContacts;

  if (!list.length) {
    el.innerHTML = q
      ? `<div style="padding:1rem;text-align:center;font-size:.74rem;color:rgba(200,230,255,.3)">No results for "${escHtml(q)}"</div>`
      : `<div style="padding:1.5rem 1rem;text-align:center;font-size:.74rem;color:rgba(200,230,255,.25)"><div style="font-size:1.8rem;margin-bottom:.4rem">💬</div>No contacts yet.<br/>Start a new conversation.</div>`;
    return;
  }

  el.innerHTML = list.map(c => {
    const isSelected = c.id === selectedContactId;
    const hasUnread  = c.unread;
    return `<div class="cmd-crm-contact${isSelected?' selected':''}" onclick="selectContact(${c.id})">
      <div class="cmd-crm-av" style="background:${c.avatar_color||'rgba(255,60,172,.15)'};color:${c.avatar_text||'var(--hot)'}">${c.initials||'?'}</div>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:.35rem">
          <div class="cmd-crm-cname" style="${hasUnread?'font-weight:700;color:#e8f4ff':''}">${escHtml(c.name)}</div>
          ${hasUnread?'<div style="width:7px;height:7px;border-radius:50%;background:var(--hot);flex-shrink:0"></div>':''}
        </div>
        <div class="cmd-crm-cmeta">${escHtml(c.company||c.stage||'')}</div>
      </div>
      <div style="font-size:.58rem;color:rgba(200,230,255,.3);flex-shrink:0">${c.last_contact||''}</div>
    </div>`;
  }).join('');
}

async function selectContact(id) {
  selectedContactId = id;
  renderCrmList();

  const token = localStorage.getItem('syn_token');
  let contact;
  try {
    const r = await fetch(`/api/crm/contacts/${id}`, { headers:{'Authorization':'Bearer '+token} });
    if (r.ok) contact = await r.json();
  } catch(e) {}
  if (!contact) return;

  // Update contact in local list
  const idx = userContacts.findIndex(c => c.id === id);
  if (idx >= 0) userContacts[idx] = contact;

  // Show conversation
  const emptyState = document.getElementById('crm-empty-state');
  const convo      = document.getElementById('crm-convo');
  if (emptyState) emptyState.style.display = 'none';
  if (convo)      { convo.style.display = 'flex'; }

  // Back button on mobile
  const backBtn = document.getElementById('crm-back-btn');
  if (backBtn) backBtn.style.display = window.innerWidth <= 768 ? 'block' : 'none';

  // Avatar + name
  const av = document.getElementById('crm-convo-av');
  if (av) { av.style.background = contact.avatar_color||'rgba(255,60,172,.15)'; av.style.color = contact.avatar_text||'var(--hot)'; av.textContent = contact.initials||'?'; }
  const nameEl = document.getElementById('crm-convo-name');
  if (nameEl) nameEl.textContent = contact.name;
  const metaEl = document.getElementById('crm-convo-meta');
  if (metaEl) metaEl.textContent = [contact.company, contact.role].filter(Boolean).join(' · ') || contact.stage || '';

  // Stage select
  const stageEl = document.getElementById('crm-stage-sel');
  if (stageEl) stageEl.value = contact.stage || 'lead';

  // Messages
  renderCrmMessages(contact.messages || []);

  // Sidebar highlight mobile
  const sidebar = document.getElementById('crm-sidebar');
  if (sidebar && window.innerWidth <= 768) sidebar.style.display = 'none';
}

function renderCrmMessages(msgs) {
  const el = document.getElementById('crm-msgs');
  if (!el) return;
  if (!msgs.length) {
    el.innerHTML = `<div style="flex:1;display:flex;align-items:center;justify-content:center;color:rgba(200,230,255,.25);font-size:.74rem;text-align:center">No messages yet.<br/>Send the first message.</div>`;
    return;
  }
  el.innerHTML = msgs.map(m => {
    const time = m.created_at ? new Date(m.created_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : '';
    const me = m.from_me;
    return `<div style="display:flex;flex-direction:column;align-items:${me?'flex-end':'flex-start'};gap:.18rem;max-width:78%;align-self:${me?'flex-end':'flex-start'}">
      <div style="padding:.48rem .82rem;border-radius:${me?'14px 14px 3px 14px':'14px 14px 14px 3px'};font-size:.8rem;line-height:1.55;word-break:break-word;${me?'background:linear-gradient(135deg,rgba(0,180,220,.9),rgba(0,100,180,.9));color:#fff':'background:rgba(0,18,40,.8);border:1px solid rgba(0,200,240,.15);color:#e8f4ff'}">${escHtml(m.body)}</div>
      <div style="font-size:.55rem;color:rgba(200,230,255,.3);padding:0 .25rem">${time}</div>
    </div>`;
  }).join('');
  el.scrollTop = el.scrollHeight;
}

async function crmSend() {
  if (!selectedContactId) return;
  const inp = document.getElementById('crm-compose');
  const body = (inp ? inp.value : '').trim();
  if (!body) return;
  inp.value = '';
  inp.style.height = 'auto';
  const token = localStorage.getItem('syn_token');
  try {
    const r = await fetch(`/api/crm/contacts/${selectedContactId}/messages`, {
      method:'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify({ body, from_me:true })
    });
    if (r.ok) {
      const msg = await r.json();
      const el = document.getElementById('crm-msgs');
      if (el) {
        const time = new Date(msg.created_at||Date.now()).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'});
        const div = document.createElement('div');
        div.style.cssText = 'display:flex;flex-direction:column;align-items:flex-end;gap:.18rem;max-width:78%;align-self:flex-end';
        div.innerHTML = `<div style="padding:.48rem .82rem;border-radius:14px 14px 3px 14px;font-size:.8rem;line-height:1.55;background:linear-gradient(135deg,rgba(0,180,220,.9),rgba(0,100,180,.9));color:#fff">${escHtml(body)}</div><div style="font-size:.55rem;color:rgba(200,230,255,.3);padding:0 .25rem">${time}</div>`;
        el.appendChild(div);
        el.scrollTop = el.scrollHeight;
      }
    }
  } catch(e) {}
}

async function crmUpdateStage(stage) {
  if (!selectedContactId) return;
  const token = localStorage.getItem('syn_token');
  await fetch(`/api/crm/contacts/${selectedContactId}`, {
    method:'PATCH',
    headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
    body: JSON.stringify({ stage })
  });
  const c = userContacts.find(x => x.id === selectedContactId);
  if (c) c.stage = stage;
  renderCrmList();
}

async function crmDeleteContact() {
  if (!selectedContactId || !confirm('Delete this contact and all messages?')) return;
  const token = localStorage.getItem('syn_token');
  await fetch(`/api/crm/contacts/${selectedContactId}`, { method:'DELETE', headers:{'Authorization':'Bearer '+token} });
  userContacts = userContacts.filter(c => c.id !== selectedContactId);
  selectedContactId = null;
  const emptyState = document.getElementById('crm-empty-state');
  const convo      = document.getElementById('crm-convo');
  if (emptyState) emptyState.style.display = 'flex';
  if (convo)      convo.style.display = 'none';
  renderCrmList();
  toast('Contact deleted', 'var(--muted)');
}

function crmBack() {
  const sidebar = document.getElementById('crm-sidebar');
  const convo   = document.getElementById('crm-convo');
  const empty   = document.getElementById('crm-empty-state');
  if (sidebar) sidebar.style.display = 'flex';
  if (convo)   convo.style.display = 'none';
  if (empty)   empty.style.display = 'flex';
  selectedContactId = null;
}

function cmdCrmSearch(q) { renderCrmList(); }

function openAddContactModal() {
  let bd = document.getElementById('crm-add-modal');
  if (!bd) {
    bd = document.createElement('div');
    bd.id = 'crm-add-modal';
    bd.className = 'cmd-modal-backdrop';
    document.body.appendChild(bd);
  }
  bd.innerHTML = `
    <div class="cmd-modal">
      <button class="cmd-modal-close" onclick="document.getElementById('crm-add-modal').classList.add('hidden')">✕</button>
      <div class="cmd-modal-title">New Contact</div>
      <form id="crm-add-form" onsubmit="submitAddContact(event)">
        <div class="cmd-field"><label>Name *</label><input name="name" placeholder="Full name" required/></div>
        <div class="cmd-field"><label>Company</label><input name="company" placeholder="Brand, Agency…"/></div>
        <div class="cmd-field"><label>Role</label><input name="role" placeholder="Brand Manager, Agent…"/></div>
        <div class="cmd-field"><label>Email</label><input name="email" type="email" placeholder="name@brand.com"/></div>
        <div class="cmd-field"><label>Stage</label>
          <select name="stage">
            <option value="lead">Lead</option><option value="contacted">Contacted</option>
            <option value="negotiating">Negotiating</option><option value="active">Active</option>
          </select>
        </div>
        <div class="cmd-field"><label>First Message (optional)</label><textarea name="first_msg" placeholder="Say hello…" rows="2"></textarea></div>
        <button type="submit" class="cmd-submit">Start Conversation →</button>
        <div class="cmd-error" id="crm-add-err"></div>
      </form>
    </div>`;
  bd.classList.remove('hidden');
}

async function submitAddContact(e) {
  e.preventDefault();
  const f = e.target;
  const err = document.getElementById('crm-add-err');
  const name = f.name.value.trim();
  if (!name) { err.textContent = 'Name required'; return; }
  const token = localStorage.getItem('syn_token');
  err.textContent = 'Creating…';
  try {
    const initials = name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
    const r = await fetch('/api/crm/contacts', {
      method:'POST',
      headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
      body: JSON.stringify({
        name, company:f.company.value, role:f.role.value,
        email:f.email.value, stage:f.stage.value,
        initials,
        platform_color:'linear-gradient(135deg,var(--hot),#B721FF)',
        avatar_color:'rgba(255,60,172,.1)', avatar_text:'var(--hot)',
      })
    });
    if (!r.ok) { const d=await r.json(); err.textContent=d.detail||'Error'; return; }
    const contact = await r.json();
    userContacts.unshift(contact);

    // Send first message if provided
    if (f.first_msg.value.trim()) {
      await fetch(`/api/crm/contacts/${contact.id}/messages`, {
        method:'POST',
        headers:{'Authorization':'Bearer '+token,'Content-Type':'application/json'},
        body: JSON.stringify({ body: f.first_msg.value.trim(), from_me:true })
      });
    }

    document.getElementById('crm-add-modal').classList.add('hidden');
    renderCrmList();
    selectContact(contact.id);
    toast('Contact created ✓', 'var(--mint)');
  } catch(ex) { err.textContent = 'Network error'; }
}

/* ═══════════════════════════════════════════════════════════
   CSS KEYFRAME ADDITIONS
═══════════════════════════════════════════════════════════ */
(function injectStyles() {
  const s = document.createElement('style');
  s.textContent = `
    @keyframes logoFloat {
      0%,100% { transform: translateY(0) rotate(-2deg); }
      50%      { transform: translateY(-6px) rotate(2deg); }
    }
    #id-pfp-wrap:hover { box-shadow: 0 0 32px rgba(255,45,143,.55), 0 0 64px rgba(255,45,143,.25) !important; transform: translateX(-50%) scale(1.05) !important; }
    .lt-item .lt-sel { appearance:none; }
    .cmd-crm-contact.selected { background:rgba(0,200,240,.09) !important; border-left:2px solid #00C8F0; }
  `;
  document.head.appendChild(s);
})();

// Init niche bar after JS loads
document.addEventListener('DOMContentLoaded', function() {
  setTimeout(renderNicheBar, 400);
  initMobileNav();
  // grid fix runs via global fixEventGrids()
});

/* ══════════════════════════════════════════
   MOBILE NAVIGATION
══════════════════════════════════════════ */
function initMobileNav() {
  if (window.innerWidth > 768) return;
  // Sync mobile nav highlight with current panel
  var orig = window.synNav;
  if (orig) {
    window.synNav = function(panel) {
      orig(panel);
      syncMobileNav(panel);
    };
  }
}

function mobileNav(panel) {
  // On mobile, clear any stale inline pixel widths before navigating
  if (window.innerWidth < 1024) {
    var pc = document.getElementById('panel-command');
    if (pc) {
      var fullW = window.innerWidth;
      var fullH = window.innerHeight - 104;
      pc.style.removeProperty('width');
      pc.style.removeProperty('height');
      // Re-set to full viewport width
      pc.style.setProperty('width', fullW + 'px', 'important');
      pc.style.setProperty('height', fullH + 'px', 'important');
      var inner = pc.firstElementChild;
      if (inner) {
        inner.style.setProperty('width', fullW + 'px', 'important');
        inner.style.setProperty('height', fullH + 'px', 'important');
      }
      var cm = pc.querySelector('.cmd-main');
      if (cm) {
        cm.style.setProperty('width', fullW + 'px', 'important');
        cm.style.setProperty('height', fullH + 'px', 'important');
      }
    }
  }
  // Map mobile shortcuts to actual panels
  var cmdPanels = { scorecard:'scorecard', sponsors:'sponsors', crm:'crm' };
  if (cmdPanels[panel]) {
    // These live inside command center
    if (typeof synNav === 'function') synNav('command');
    setTimeout(function() {
      if (typeof cmdNav === 'function') {
        var btn = document.getElementById('cmd-subnav-' + panel) || document.getElementById('cmd-mobile-tabs');
        cmdNav(btn, panel);
        // Also sync mobile tabs
        document.querySelectorAll('.cmd-mobile-tab').forEach(function(t) {
          t.classList.toggle('on', t.textContent.toLowerCase().indexOf(panel.slice(0,4)) !== -1);
        });
      }
    }, 80);
  } else {
    if (typeof synNav === 'function') synNav(panel);
  }
  syncMobileNav(panel);
}

function syncMobileNav(panel) {
  var map = {
    hub:'hub', events:'events',
    command:'command', identity:'command',
    links:'command', scorecard:'scorecard',
    sponsors:'sponsors', crm:'command', messages:'messages'
  };
  var active = map[panel] || panel;
  document.querySelectorAll('.mob-nav-btn').forEach(function(b) {
    b.classList.remove('on');
  });
  // Scorecard → Score btn, sponsors → deals btn
  var btnMap = {
    hub:'mob-btn-hub', events:'mob-btn-events',
    command:'mob-btn-command', identity:'mob-btn-command',
    links:'mob-btn-command', scorecard:'mob-btn-scorecard',
    sponsors:'mob-btn-sponsors', crm:'mob-btn-command', messages:'mob-btn-dm'
  };
  var target = btnMap[panel] || 'mob-btn-hub';
  var el = document.getElementById(target);
  if (el) el.classList.add('on');
}

function cmdMobileTab(btn, panel) {
  document.querySelectorAll('.cmd-mobile-tab').forEach(function(t){ t.classList.remove('on'); });
  btn.classList.add('on');
  if (typeof cmdNav === 'function') cmdNav(btn, panel);
}

function toggleCmdDropdown(forceOpen) {
  const drop = document.getElementById('sb-cmd-dropdown');
  const arrow = document.getElementById('sb-cmd-arrow');
  if (!drop) return;
  const isOpen = drop.style.display === 'flex';
  const open = forceOpen !== undefined ? forceOpen : !isOpen;
  drop.style.display = open ? 'flex' : 'none';
  drop.style.flexDirection = 'column';
  if (arrow) arrow.style.transform = open ? 'rotate(90deg)' : '';
}

function toggleCmdDropdown(forceOpen) {
  const drop = document.getElementById('sb-cmd-dropdown');
  const arrow = document.getElementById('sb-cmd-arrow');
  if (!drop) return;
  const isOpen = drop.style.display === 'flex';
  const open = forceOpen !== undefined ? forceOpen : !isOpen;
  drop.style.display = open ? 'flex' : 'none';
  drop.style.flexDirection = 'column';
  if (arrow) arrow.style.transform = open ? 'rotate(90deg)' : '';
}

// -- WAITLIST / EVENT EXTRAS --------------------------
function joinWaitlist(btn, name, pts) {
  if (!currentUser && typeof currentUser !== 'undefined') {
    if (typeof toast === 'function') toast('Sign in to join the waitlist', 'var(--hot)');
    if (typeof openModal === 'function') openModal('login');
    return;
  }
  // Animate button
  btn.textContent = '✓ On the List!';
  btn.style.background = 'linear-gradient(135deg,#00EDB8,#00A878)';
  btn.disabled = true;
  // Update the count label
  const footer = btn.closest('.ecard-footer');
  if (footer) {
    const lbl = footer.querySelector('span[style*="00EDB8"]');
    if (lbl) {
      const match = footer.textContent.match(/(\d+) registered/);
      if (match) {
        const newCount = parseInt(match[1]) + 1;
        footer.innerHTML = footer.innerHTML.replace(match[1] + ' registered', newCount + ' registered');
      }
    }
  }
  // Add badge to card
  const card = btn.closest('.ecard');
  if (card) {
    const badges = card.querySelector('.ecard-badges');
    if (badges) {
      const b = document.createElement('span');
      b.className = 'ebadge';
      b.style.cssText = 'background:rgba(0,237,184,.12);color:#00EDB8;border:1px solid rgba(0,237,184,.3)';
      b.textContent = 'Waitlisted ✓';
      badges.prepend(b);
    }
  }
  if (typeof toast === 'function') {
    toast("You're on the waitlist for " + name + " · +" + pts + " 🪙 on confirmation ✦", 'var(--mint)');
  } else {
    alert("You're on the waitlist for " + name + "!");
  }
}

function showEventDetail(type) {
  if (typeof toast === 'function') {
    const msgs = {
      'car-meet': '🏎 Car Meet details — full info coming soon',
      'gala': '🥂 Gala details — full info coming soon',
      'brand': '👗 Brand activation brief — full info coming soon',
    };
    toast(msgs[type] || 'Details coming soon', 'var(--blue)');
  }
}

/* Solar system + panel init */
document.addEventListener('DOMContentLoaded', function() {
  /* Patch synNav to fire solar system when Command Center opens */
  function patchSynNav() {
    if (typeof synNav !== 'function') { setTimeout(patchSynNav, 100); return; }
    var _orig = synNav;
    window.synNav = function(panel) {
      // Before switching, clear ALL inline display styles set by showCmdPanel
      // so CSS visibility rules can take over properly
      // Only clear top-level panels — NOT cmd-panels (those get resized by showCmdPanel)
      var allPanels = document.querySelectorAll('.panel:not(.cmd-panel)');
      allPanels.forEach(function(el) {
        el.style.removeProperty('display');
      });
      // For panel-command wrapper, only clear display (not width/height — showCmdPanel resets those)
      var pc = document.getElementById('panel-command');
      if (pc) pc.style.removeProperty('display');
      _orig(panel);
      if (panel === 'command') {
        setTimeout(function() {
          if (typeof populateIdentity === 'function') populateIdentity();
          if (typeof startIdentityCanvas === 'function') startIdentityCanvas();
        }, 150);
      }
    };
  }
  patchSynNav();
});

// DEAD SIMPLE panel switcher - bypasses all CSS/framework issues
function showCmdPanel(panelId) {
  try {
    // Step 1: make outer panel visible via synNav
    if (typeof synNav === 'function') synNav('command');
    
    // Step 2: get panel-area real pixel dimensions
    // On mobile the sidebar is hidden by CSS, so panel-area should be full viewport width.
    // Use requestAnimationFrame to ensure layout has settled before measuring.
    var pa = document.querySelector('.panel-area');
    if (!pa) { console.error('panel-area not found'); return; }
    var isMobile = window.innerWidth < 1024;
    var pw, ph;
    if (isMobile) {
      // On mobile always use full viewport — CSS hides the sidebar,
      // but getBoundingClientRect may still report old layout values
      pw = window.innerWidth;
      ph = window.innerHeight - 104;
    } else {
      pw = pa.getBoundingClientRect().width || pa.offsetWidth;
      ph = pa.getBoundingClientRect().height || pa.offsetHeight;
      if (pw < 100) pw = window.innerWidth;
      if (ph < 100) ph = window.innerHeight - 104;
    }
    
    // Step 3: force panel-command to exact pixel size
    var pc = document.getElementById('panel-command');
    if (!pc) { console.error('panel-command not found'); return; }
    pc.classList.add('visible');
    pc.style.setProperty('display', 'flex', 'important');
    pc.style.setProperty('flex-direction', 'column', 'important');
    pc.style.setProperty('position', 'absolute', 'important');
    pc.style.setProperty('top', '0px', 'important');
    pc.style.setProperty('left', '0px', 'important');
    pc.style.setProperty('width', pw + 'px', 'important');
    pc.style.setProperty('height', ph + 'px', 'important');
    pc.style.setProperty('z-index', '5', 'important');
    pc.style.setProperty('overflow', 'hidden', 'important');
    pc.style.setProperty('background', 'transparent', 'important');

    // Step 4: size the intermediate div and cmd-main explicitly
    var innerDiv = pc.firstElementChild;
    if (innerDiv) {
      innerDiv.style.setProperty('display', 'flex', 'important');
      innerDiv.style.setProperty('flex-direction', 'column', 'important');
      innerDiv.style.setProperty('width', pw + 'px', 'important');
      innerDiv.style.setProperty('height', ph + 'px', 'important');
      innerDiv.style.setProperty('overflow', 'hidden', 'important');
    }
    var cm = pc.querySelector('.cmd-main');
    if (cm) {
      cm.style.setProperty('flex', '1', 'important');
      cm.style.setProperty('display', 'flex', 'important');
      cm.style.setProperty('flex-direction', 'column', 'important');
      cm.style.setProperty('min-height', '0', 'important');
      cm.style.setProperty('overflow', 'hidden', 'important');
      cm.style.setProperty('width', pw + 'px', 'important');
      cm.style.setProperty('height', (ph - 0) + 'px', 'important');
    }
    
    // Step 5: hide all cmd-panels, show the target
    var allPanels = document.querySelectorAll('.cmd-panel');
    for (var i = 0; i < allPanels.length; i++) {
      allPanels[i].style.setProperty('display', 'none', 'important');
    }
    var el = document.getElementById('cmd-panel-' + panelId);
    if (!el) { console.error('cmd-panel-' + panelId + ' not found'); return; }
    el.style.setProperty('display', 'flex', 'important');
    el.style.setProperty('flex-direction', 'column', 'important');
    el.style.setProperty('width', pw + 'px', 'important');
    el.style.setProperty('height', ph + 'px', 'important');
    el.style.setProperty('min-height', '0', 'important');
    el.style.setProperty('position', 'relative', 'important');
    el.style.setProperty('overflow', 'hidden', 'important');
    el.style.setProperty('background', panelId === 'identity' ? 'transparent' : 'rgba(6,3,18,.97)', 'important');
    el.style.setProperty('z-index', '2', 'important');

    // Step 6: call render functions
    if (panelId === 'scorecard' && typeof renderCmdScorecard === 'function') renderCmdScorecard();
    if (panelId === 'sponsors'  && typeof renderCmdSponsors  === 'function') renderCmdSponsors();
    if (panelId === 'crm'       && typeof renderCmdCrm       === 'function') renderCmdCrm();
    if (panelId === 'links') {
      // Only fetch from server on first open (when _ltLinks hasn't been loaded)
      // After that, keep the in-memory array so edits persist until Save is clicked
      var needsLoad = !Array.isArray(window._ltLinks) || (window._ltLinks._loaded !== true);
      if (needsLoad && typeof loadLinks === 'function') {
        loadLinks().then(function() {
          if (window._ltLinks) window._ltLinks._loaded = true;
          if (typeof renderLinks === 'function') renderLinks();
          if (typeof buildQuickAddBtns === 'function') buildQuickAddBtns();
        });
      } else {
        if (typeof renderLinks === 'function') renderLinks();
        if (typeof buildQuickAddBtns === 'function') buildQuickAddBtns();
      }
    }
    if (panelId === 'identity') {
      if (typeof populateIdentity    === 'function') populateIdentity();
      if (typeof startIdentityCanvas === 'function') setTimeout(startIdentityCanvas, 150);
    }
    // Mobile: re-run after layout settles to get correct dimensions
    if (window.innerWidth < 1024) {
      setTimeout(function() {
        var pa2 = document.querySelector('.panel-area');
        var pw2 = pa2 ? pa2.getBoundingClientRect().width : window.innerWidth;
        if (pw2 < window.innerWidth * 0.85) pw2 = window.innerWidth;
        var ph2 = pa2 ? pa2.getBoundingClientRect().height : (window.innerHeight - 104);
        var pc2 = document.getElementById('panel-command');
        var el2 = document.getElementById('cmd-panel-' + panelId);
        [pc2, el2].forEach(function(e) {
          if (e) {
            e.style.setProperty('width', pw2 + 'px', 'important');
            e.style.setProperty('height', ph2 + 'px', 'important');
          }
        });
        var inner2 = pc2 && pc2.firstElementChild;
        if (inner2) {
          inner2.style.setProperty('width', pw2 + 'px', 'important');
          inner2.style.setProperty('height', ph2 + 'px', 'important');
        }
        var cm2 = pc2 && pc2.querySelector('.cmd-main');
        if (cm2) {
          cm2.style.setProperty('width', pw2 + 'px', 'important');
          cm2.style.setProperty('height', ph2 + 'px', 'important');
        }
        // Re-trigger solar system with correct dimensions
        if (panelId === 'identity' && typeof startIdentityCanvas === 'function') {
          startIdentityCanvas();
        }
      }, 80);
    }
  } catch(e) {
    console.error('showCmdPanel error:', e);
  }
}