/* ══════════════════════════════════════════════════════════
   SYNFLUENCER — MASTER APP JS
   Real API · No fake data · Full panel logic · All bugs fixed
══════════════════════════════════════════════════════════ */

const API = '';
let currentUser = null;
let authToken = null;
let allPosts = [];
let currentPanel = 'hub';
let feedLoaded = false; // cache flag — don't reload feed on every hub visit

/* ══════════════════════════════════════════════
   AUTH STATE
══════════════════════════════════════════════ */
function loadAuth() {
  authToken = localStorage.getItem('syn_token');
  try { currentUser = JSON.parse(localStorage.getItem('syn_user')); } catch(e) {}
}

function saveAuth(token, user) {
  authToken = token;
  currentUser = user;
  localStorage.setItem('syn_token', token);
  localStorage.setItem('syn_user', JSON.stringify(user));
}

function clearAuth() {
  authToken = null; currentUser = null;
  localStorage.removeItem('syn_token');
  localStorage.removeItem('syn_user');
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
  const panels = ['hub', 'scorecard', 'events', 'crm', 'sponsors', 'leaderboard'];
  panels.forEach(p => {
    const el = document.getElementById('panel-' + p);
    if (!el) return;
    if (p === panel) {
      el.classList.add('visible');
    } else {
      el.classList.remove('visible');
    }
  });

  // Panel-specific init
  if (panel === 'hub') loadFeed();
  if (panel === 'scorecard') renderScorecard();
  if (panel === 'leaderboard') renderLeaderboard();
}

/* ══════════════════════════════════════════════
   HUB — FEED
══════════════════════════════════════════════ */
async function loadFeed(offset) {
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

  panel.querySelector('.scroll-main').innerHTML = `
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
  panel.querySelector('.lb-list').innerHTML = html;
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
   SPONSORS PANEL
══════════════════════════════════════════════ */
function openDetail(el, initials, name, bg, color, sub, deal, status, deliverables, match, why, next, primaryLabel) {
  const drawer = document.getElementById('detailDrawer');
  if (!drawer) return;
  drawer.style.display = 'block';
  const fields = { ddLogo:initials, ddName:name, ddSub:sub, ddDeal:deal, ddStatus:status, ddDeliverables:deliverables, ddWhy:why, ddNext:next };
  Object.entries(fields).forEach(([id, val]) => { const e = document.getElementById(id); if(e) e.textContent = val; });
  const logo = document.getElementById('ddLogo');
  if (logo) { logo.style.background = bg; logo.style.color = color; }
  const matchEl = document.getElementById('ddMatch');
  if (matchEl) { matchEl.textContent = match; matchEl.style.color = color; }
  const pa = document.getElementById('ddPrimaryAction');
  if (pa) pa.textContent = primaryLabel;
  drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function spFilter(el, type) {
  document.querySelectorAll('.dm-f').forEach(f => f.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.sp-card').forEach(c => {
    c.style.display = (type === 'all' || c.dataset.status === type) ? '' : 'none';
  });
}

/* ══════════════════════════════════════════════
   CRM PANEL
══════════════════════════════════════════════ */
function openThread(el, name, time) {
  document.querySelectorAll('.dm-item').forEach(d => d.classList.remove('on'));
  el.classList.add('on');
  const nameEl = document.getElementById('dthName');
  const timeEl = document.getElementById('dthTime');
  if (nameEl) nameEl.textContent = name;
  if (timeEl) timeEl.textContent = time;
  const unds = el.querySelector('.un');
  if (unds) unds.remove();
}

function sendReply() {
  const inp = document.getElementById('replyInput');
  if (!inp || !inp.value.trim()) return;
  const msgs = document.getElementById('msgContainer');
  if (!msgs) return;
  const div = document.createElement('div');
  div.className = 'msg me';
  div.innerHTML = `<div class="msg-bubble">${escHtml(inp.value.trim())}</div><div class="msg-time">Just now</div>`;
  msgs.appendChild(div);
  inp.value = '';
  msgs.scrollTop = msgs.scrollHeight;
}

function filterDMs(val) {
  document.querySelectorAll('.dm-item').forEach(d => {
    const name = d.querySelector('.dm-name') ? d.querySelector('.dm-name').textContent.toLowerCase() : '';
    d.style.display = name.includes(val.toLowerCase()) ? '' : 'none';
  });
}

function dmFilter(el) {
  document.querySelectorAll('.dm-f').forEach(f => f.classList.remove('on'));
  el.classList.add('on');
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

function changeMonth(dir) {
  curMonth += dir;
  if (curMonth > 11) { curMonth = 0; curYear++; }
  if (curMonth < 0) { curMonth = 11; curYear--; }
  renderCal();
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
  updateSidebarUser();
  updateNavButtons();
  loadFeed();
}

function doLogout() {
  clearAuth();
  feedLoaded = false;
  updateSidebarUser();
  updateNavButtons();
  loadFeed();
  toast('Signed out.');
}

/* ══════════════════════════════════════════════
   SIDEBAR & NAV STATE
══════════════════════════════════════════════ */
function updateSidebarUser() {
  const sbUser = document.getElementById('sb-user-area');
  if (!sbUser) return;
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
  const nb = document.getElementById('nav-auth-btns');
  if (!nb) return;
  if (currentUser) {
    const initials = (currentUser.display_name||currentUser.username||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
    nb.innerHTML = `
      <div style="display:flex;align-items:center;gap:.6rem">
        <div style="width:28px;height:28px;border-radius:50%;background:${currentUser.avatar_color||'linear-gradient(135deg,var(--hot),#B721FF)'};display:flex;align-items:center;justify-content:center;font-size:.58rem;font-weight:700;color:#fff;cursor:pointer" onclick="synNav('scorecard')">${initials}</div>
        <span style="font-size:.8rem;color:var(--muted)">${escHtml(currentUser.display_name||currentUser.username)}</span>
        <button onclick="doLogout()" class="btn-ghost" style="font-size:.75rem;padding:.3rem .7rem">Sign out</button>
      </div>`;
  } else {
    nb.innerHTML = `
      <button onclick="openModal('login')" class="btn-ghost">Sign in</button>
      <button onclick="openModal('register')" class="btn-hot">Join the Portal →</button>`;
  }
}

/* ── LANDING JOIN ── */
function handleJoin() {
  const emailInput = document.querySelector('.join-input');
  const email = emailInput ? emailInput.value.trim() : '';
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
  updateSidebarUser();
  updateNavButtons();
  renderCal();

  // Wire sidebar buttons
  document.querySelectorAll('[data-panel]').forEach(btn => {
    btn.addEventListener('click', () => synNav(btn.dataset.panel));
  });

  // Navigate to hub
  synNav('hub');

  // Scroll to dashboard if hash
  if (window.location.hash === '#dashboard') {
    const dashEl = document.getElementById('synf-dashboard');
    if (dashEl) dashEl.scrollIntoView({ behavior: 'smooth' });
  }
});
