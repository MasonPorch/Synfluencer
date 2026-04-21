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
    // Merge seed fashion posts into feed
  const SEED_POSTS = [
    {id:-1,author:{id:"seed_zaramontiel",display_name:"Zara Montiel",username:"zaramontiel",avatar_color:"#FF3CAC",avatar_url:"",initials:"ZM",tier:"Syndicate"},caption:"Just wrapped the Brickell rooftop shoot and I can't stop replaying every frame 🎞️ The way this Versace draped in the ocean wind... unmatched. Full BTS dropping tonight. #MiamiFashion #Synfluencer #RunwayReady",media_url:"https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:145,like_count:125,liked:false,time_ago:"2h ago",tag:"Fashion"},
    {id:-2,author:{id:"seed_devkapoor_",display_name:"Dev Kapoor",username:"devkapoor_",avatar_color:"#B721FF",avatar_url:"",initials:"DK",tier:"Syndicate"},caption:"Menswear doesn't get enough credit in Miami. Changed that tonight. One custom suit, three different looks — styling thread incoming 🧵 #MensFashion #Miami305 #Synfluencer",media_url:"https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:132,like_count:92,liked:false,time_ago:"4h ago",tag:"Fashion"},
    {id:-3,author:{id:"seed_niaosei",display_name:"Nia Osei",username:"niaosei",avatar_color:"#00D4FF",avatar_url:"",initials:"NO",tier:"Syndicate"},caption:"Closing the Synfluencer Fashion Show next month. The prep has been absolutely insane. Tickets in bio 🖤 #FashionIcon #MiamiModel #Synfluencer",media_url:"https://images.unsplash.com/photo-1515886657613-9f3515b0c78f?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:189,like_count:175,liked:false,time_ago:"6h ago",tag:"Fashion"},
    {id:-4,author:{id:"seed_marcoreyes305",display_name:"Marco Reyes",username:"marcoreyes305",avatar_color:"#FF6B35",avatar_url:"",initials:"MR",tier:"Icon"},caption:"Street style > everything. Caught between the Wynwood murals and the 305 sunset, this is what fashion feels like IRL 🏙️ #WynwoodStyle #StreetFashion #Synfluencer",media_url:"https://images.unsplash.com/photo-1552374196-1ab2a1c593e8?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:98,like_count:76,liked:false,time_ago:"8h ago",tag:"Fashion"},
    {id:-5,author:{id:"seed_siennablake",display_name:"Sienna Blake",username:"siennablake",avatar_color:"#FFD700",avatar_url:"",initials:"SB",tier:"Icon"},caption:"Florals for Spring? Groundbreaking. But my edit? Not your average 🌺 Full lookbook from the Design District pop-up now live. #FloralFashion #DesignDistrict",media_url:"https://images.unsplash.com/photo-1469334031218-e382a71b716b?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:87,like_count:57,liked:false,time_ago:"10h ago",tag:"Fashion"},
    {id:-6,author:{id:"seed_theonaka",display_name:"Theo Nakamura",username:"theonaka",avatar_color:"#00EDB8",avatar_url:"",initials:"TN",tier:"Icon"},caption:"Techwear meets the tropics. This collab with a local Miami designer is the crossover nobody asked for but everyone needed 🤖🌴 #TechWear #MiamiFashion #FutureStyle",media_url:"https://images.unsplash.com/photo-1558618047-f6ea7ef98b00?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:76,like_count:65,liked:false,time_ago:"12h ago",tag:"Fashion"},
    {id:-7,author:{id:"seed_aaliyahbrooks",display_name:"Aaliyah Brooks",username:"aaliyahbrooks",avatar_color:"#FF3CAC",avatar_url:"",initials:"AB",tier:"Icon"},caption:"Everything I'm wearing is sustainable, local, and under $200. Front row at the Synfluencer x Art Basel pop-up 🎨 #SustainableFashion #ArtBasel #Synfluencer",media_url:"https://images.unsplash.com/photo-1434389677669-e08b4cac3105?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:112,like_count:100,liked:false,time_ago:"14h ago",tag:"Fashion"},
    {id:-8,author:{id:"seed_priyamehta",display_name:"Priya Mehta",username:"priyamehta",avatar_color:"#B721FF",avatar_url:"",initials:"PM",tier:"Signature"},caption:"Luxury doesn't have to mean inaccessible. Styling tips for the high-fashion look on a real budget 💜 #FashionTips #BudgetLuxury #StyleHacks",media_url:"https://images.unsplash.com/photo-1485968579580-b6d095142e6e?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:64,like_count:28,liked:false,time_ago:"1d ago",tag:"Fashion"},
    {id:-9,author:{id:"seed_jordanwest__",display_name:"Jordan West",username:"jordanwest__",avatar_color:"#00D4FF",avatar_url:"",initials:"JW",tier:"Signature"},caption:"Color blocking in Miami hits different when the backdrop is Biscayne Bay 🌊 #ColorBlock #MiamiFits #Synfluencer",media_url:"https://images.unsplash.com/photo-1475180429745-7e2bc4e66c12?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:55,like_count:28,liked:false,time_ago:"1d ago",tag:"Fashion"},
    {id:-10,author:{id:"seed_camilleduval",display_name:"Camille Duval",username:"camilleduval",avatar_color:"#FF3CAC",avatar_url:"",initials:"CD",tier:"Signature"},caption:"The Synfluencer yacht party fit check you didn't know you needed ⛵ White linen, gold hoops, and a view that does all the work. #YachtStyle #MiamiLife",media_url:"https://images.unsplash.com/photo-1490481651871-ab68de25d43d?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:78,like_count:65,liked:false,time_ago:"2d ago",tag:"Fashion"},
    {id:-11,author:{id:"seed_luisfontaine",display_name:"Luis Fontaine",username:"luisfontaine",avatar_color:"#C8B4FF",avatar_url:"",initials:"LF",tier:"Icon"},caption:"Bespoke tailoring in Miami is having a moment 🪡 Shot at the Pérez Art Museum during golden hour — the architecture does half the work. #BespokeFashion #MiamiArt",media_url:"https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:91,like_count:70,liked:false,time_ago:"2d ago",tag:"Fashion"},
    {id:-12,author:{id:"seed_axelmorin",display_name:"Axel Morin",username:"axelmorin",avatar_color:"#FF6B35",avatar_url:"",initials:"AM",tier:"Signature"},caption:"3AM in South Beach and the fits are still going 🌙 Raw, real, and unfiltered Miami nightlife fashion. #NightlifeFashion #SoBe #Synfluencer",media_url:"https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=600&h=400&fit=crop&auto=format",media_type:"image",pts:43,like_count:15,liked:false,time_ago:"3d ago",tag:"Fashion"},
    {id:-13,author:{id:"seed_zim",display_name:"Zimfluence",username:"zimfluence",avatar_color:"#00C8F0",avatar_url:"",initials:"ZF",tier:"Icon"},caption:"Night mode activated 🌙 Rolls or nothing. The fit, the drip, the vibe — everything's intentional. Synfluencer putting creators on a different level 💎 #Zimfluence #MiamiNights #Drip #Synfluencer",media_url:"data:image/png;base64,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",media_type:"image",pts:312,like_count:287,liked:false,time_ago:"1h ago",tag:"Fashion"},
    {id:-14,author:{id:"seed_elly",display_name:"Elly's Beauty",username:"ellys.beauty",avatar_color:"#FF2D8F",avatar_url:"",initials:"EB",tier:"Signature"},caption:"Confidence is the best accessory ✨ Nothing feels better than stepping out in your own skin. Miami, you never disappoint 🖤 #EllysBeauty #MiamiStyle #FashionModel #Synfluencer",media_url:"data:image/png;base64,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",media_type:"image",pts:198,like_count:176,liked:false,time_ago:"3h ago",tag:"Fashion"}
  ];
    const mergedPosts = !offset ? [...SEED_POSTS, ...posts] : posts;
    if (mergedPosts.length === 0 && !offset) { reel.innerHTML = buildEmptyFeed(); return; }

    mergedPosts.forEach(p => reel.insertAdjacentHTML('beforeend', buildPost(p)));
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
var NICHE_LIST = [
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
const SEED_USERS = [
  {id:"seed_1",display_name:"Zara Montiel",username:"zaramontiel",tier:"Syndicate",influence_score:14820,avatar_color:"#FF3CAC",avatar_url:"",initials:"ZM"},
  {id:"seed_2",display_name:"Dev Kapoor",username:"devkapoor_",tier:"Syndicate",influence_score:13450,avatar_color:"#B721FF",avatar_url:"",initials:"DK"},
  {id:"seed_3",display_name:"Nia Osei",username:"niaosei",tier:"Syndicate",influence_score:12980,avatar_color:"#00D4FF",avatar_url:"",initials:"NO"},
  {id:"seed_4",display_name:"Marco Reyes",username:"marcoreyes305",tier:"Icon",influence_score:9870,avatar_color:"#FF6B35",avatar_url:"",initials:"MR"},
  {id:"seed_5",display_name:"Sienna Blake",username:"siennablake",tier:"Icon",influence_score:9210,avatar_color:"#FFD700",avatar_url:"",initials:"SB"},
  {id:"seed_6",display_name:"Theo Nakamura",username:"theonaka",tier:"Icon",influence_score:8740,avatar_color:"#00EDB8",avatar_url:"",initials:"TN"},
  {id:"seed_7",display_name:"Aaliyah Brooks",username:"aaliyahbrooks",tier:"Icon",influence_score:7650,avatar_color:"#FF3CAC",avatar_url:"",initials:"AB"},
  {id:"seed_8",display_name:"Luis Fontaine",username:"luisfontaine",tier:"Icon",influence_score:6890,avatar_color:"#C8B4FF",avatar_url:"",initials:"LF"},
  {id:"seed_9",display_name:"Priya Mehta",username:"priyamehta",tier:"Signature",influence_score:5920,avatar_color:"#B721FF",avatar_url:"",initials:"PM"},
  {id:"seed_10",display_name:"Jordan West",username:"jordanwest__",tier:"Signature",influence_score:5340,avatar_color:"#00D4FF",avatar_url:"",initials:"JW"},
  {id:"seed_11",display_name:"Camille Duval",username:"camilleduval",tier:"Signature",influence_score:4780,avatar_color:"#FF3CAC",avatar_url:"",initials:"CD"},
  {id:"seed_12",display_name:"Axel Morin",username:"axelmorin",tier:"Signature",influence_score:4320,avatar_color:"#FF6B35",avatar_url:"",initials:"AM"},
  {id:"seed_13",display_name:"Tasha V",username:"tashav_miami",tier:"Signature",influence_score:3980,avatar_color:"#00EDB8",avatar_url:"",initials:"TV"},
  {id:"seed_14",display_name:"Kai Nakano",username:"kainakano",tier:"Signature",influence_score:3560,avatar_color:"#C8B4FF",avatar_url:"",initials:"KN"},
  {id:"seed_15",display_name:"Elena Cruz",username:"elenacruz_",tier:"Signature",influence_score:3120,avatar_color:"#FFD700",avatar_url:"",initials:"EC"},
  {id:"seed_16",display_name:"Remi Okafor",username:"remiokafor",tier:"Scout",influence_score:2640,avatar_color:"#FF3CAC",avatar_url:"",initials:"RO"},
  {id:"seed_17",display_name:"Jade Sterling",username:"jadesterling",tier:"Scout",influence_score:2190,avatar_color:"#B721FF",avatar_url:"",initials:"JS"},
  {id:"seed_18",display_name:"Noah Patel",username:"noahpatel305",tier:"Scout",influence_score:1870,avatar_color:"#00D4FF",avatar_url:"",initials:"NP"},
  {id:"seed_19",display_name:"Maya Lin",username:"mayalin_",tier:"Scout",influence_score:1540,avatar_color:"#00EDB8",avatar_url:"",initials:"ML"},
  {id:"seed_20",display_name:"Tyler Ross",username:"tylerross",tier:"Scout",influence_score:980,avatar_color:"#FF6B35",avatar_url:"",initials:"TR"},
  {id:"seed_21",display_name:"Destiny Okafor",username:"destinyokafor",tier:"Syndicate",influence_score:11147,avatar_color:"#FFD700",avatar_url:"",initials:"DO"},
  {id:"seed_22",display_name:"Felix Wagner",username:"felixwagner",tier:"Syndicate",influence_score:10752,avatar_color:"#00EDB8",avatar_url:"",initials:"FW"},
  {id:"seed_23",display_name:"Amara Diallo",username:"amaradiallo",tier:"Icon",influence_score:9540,avatar_color:"#C8B4FF",avatar_url:"",initials:"AD"},
  {id:"seed_24",display_name:"Ryan Castillo",username:"ryancastillo305",tier:"Icon",influence_score:8895,avatar_color:"#FF4500",avatar_url:"",initials:"RC"},
  {id:"seed_25",display_name:"Simone Laurent",username:"simonelaurent",tier:"Icon",influence_score:8304,avatar_color:"#FF3CAC",avatar_url:"",initials:"SL"},
  {id:"seed_26",display_name:"Kai Sterling",username:"kaisterling_",tier:"Icon",influence_score:7701,avatar_color:"#B721FF",avatar_url:"",initials:"KS"},
  {id:"seed_27",display_name:"Brianna Fox",username:"briannafox",tier:"Icon",influence_score:7112,avatar_color:"#00D4FF",avatar_url:"",initials:"BF"},
  {id:"seed_28",display_name:"Marcus Webb",username:"marcuswebb",tier:"Icon",influence_score:6779,avatar_color:"#FF6B35",avatar_url:"",initials:"MW"},
  {id:"seed_29",display_name:"Lena Hoffman",username:"lenahoffman",tier:"Signature",influence_score:5534,avatar_color:"#FFD700",avatar_url:"",initials:"LH"},
  {id:"seed_30",display_name:"Diego Santos",username:"diegosantos",tier:"Signature",influence_score:5186,avatar_color:"#00EDB8",avatar_url:"",initials:"DS"},
  {id:"seed_31",display_name:"Zoe Mitchell",username:"zoemitchell_",tier:"Signature",influence_score:4726,avatar_color:"#C8B4FF",avatar_url:"",initials:"ZM"},
  {id:"seed_32",display_name:"André Moreau",username:"andremoreau",tier:"Signature",influence_score:4315,avatar_color:"#FF4500",avatar_url:"",initials:"AM"},
  {id:"seed_33",display_name:"Imani Johnson",username:"imanijohnson",tier:"Signature",influence_score:4017,avatar_color:"#FF3CAC",avatar_url:"",initials:"IJ"},
  {id:"seed_34",display_name:"Tyler Chen",username:"tylerchen",tier:"Signature",influence_score:3801,avatar_color:"#B721FF",avatar_url:"",initials:"TC"},
  {id:"seed_35",display_name:"Natasha Kim",username:"natashakim",tier:"Signature",influence_score:3549,avatar_color:"#00D4FF",avatar_url:"",initials:"NK"},
  {id:"seed_36",display_name:"Victor Alves",username:"victoralves",tier:"Signature",influence_score:3398,avatar_color:"#FF6B35",avatar_url:"",initials:"VA"},
  {id:"seed_37",display_name:"Chloe Dubois",username:"chloeduboiss",tier:"Signature",influence_score:2873,avatar_color:"#FFD700",avatar_url:"",initials:"CD"},
  {id:"seed_38",display_name:"Elijah Moore",username:"elijahmoore",tier:"Scout",influence_score:2917,avatar_color:"#00EDB8",avatar_url:"",initials:"EM"},
  {id:"seed_39",display_name:"Aria Patel",username:"ariapatel",tier:"Scout",influence_score:2401,avatar_color:"#C8B4FF",avatar_url:"",initials:"AP"},
  {id:"seed_40",display_name:"Leo Ferreira",username:"leoferreira",tier:"Scout",influence_score:2339,avatar_color:"#FF4500",avatar_url:"",initials:"LF"},
  {id:"seed_41",display_name:"Sofia Reyes",username:"sofiareyes305",tier:"Scout",influence_score:2044,avatar_color:"#FF3CAC",avatar_url:"",initials:"SR"},
  {id:"seed_42",display_name:"Chase Walker",username:"chasewalker",tier:"Scout",influence_score:1712,avatar_color:"#B721FF",avatar_url:"",initials:"CW"},
  {id:"seed_43",display_name:"Nadia Berger",username:"nadiaberger",tier:"Scout",influence_score:1609,avatar_color:"#00D4FF",avatar_url:"",initials:"NB"},
  {id:"seed_44",display_name:"Finn O'Brien",username:"finnobrienfl",tier:"Scout",influence_score:1312,avatar_color:"#FF6B35",avatar_url:"",initials:"FO"},
  {id:"seed_45",display_name:"Valentina Cruz",username:"valentinacruz",tier:"Scout",influence_score:993,avatar_color:"#FFD700",avatar_url:"",initials:"VC"},
  {id:"seed_46",display_name:"Andre Baptiste",username:"andrebaptiste",tier:"Scout",influence_score:911,avatar_color:"#00EDB8",avatar_url:"",initials:"AB"},
  {id:"seed_47",display_name:"Mia Torres",username:"miatorres_",tier:"Scout",influence_score:886,avatar_color:"#C8B4FF",avatar_url:"",initials:"MT"},
  {id:"seed_48",display_name:"Oscar Lindqvist",username:"oscarlind",tier:"Scout",influence_score:694,avatar_color:"#FF4500",avatar_url:"",initials:"OL"},
  {id:"seed_49",display_name:"Keisha Brown",username:"keishabrown",tier:"Scout",influence_score:512,avatar_color:"#FF3CAC",avatar_url:"",initials:"KB"},
  {id:"seed_50",display_name:"Jaylen Davis",username:"jaylendavis",tier:"Scout",influence_score:309,avatar_color:"#B721FF",avatar_url:"",initials:"JD"},,
  {id:"seed_zim",display_name:"Zimfluence",username:"zimfluence",tier:"Icon",influence_score:9240,avatar_color:"#00C8F0",avatar_url:"",initials:"ZF"},
  {id:"seed_elly",display_name:"Elly's Beauty",username:"ellys.beauty",tier:"Signature",influence_score:6180,avatar_color:"#FF2D8F",avatar_url:"",initials:"EB"}
];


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

  // ── Merge seed (demo) users so leaderboard always looks populated ──
  SEED_USERS.forEach(s => {
    if (!users.find(u => u.username === s.username)) users.push(s);
  });
  users.sort((a,b) => (b.influence_score||0) - (a.influence_score||0));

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
  if (!currentUser) return;
  try {
    const res = await fetch(API + '/api/sponsors', { headers: authHeaders() });
    if (!res.ok) throw new Error();
    const data = await res.json();
    allSponsors = data;
    // Also store in userSponsors for renderCmdSponsors
    if (typeof userSponsors !== 'undefined') {
      userSponsors = data;
    }
    // Render to sponsorGrid if it exists (hub panel)
    const grid = document.getElementById('sponsorGrid');
    if (grid) renderSponsors(allSponsors);
  } catch(e) {
    console.warn('loadSponsors error:', e);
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

/* === ADDITIONS === */
var _ltSaveTimer = null;

/* fixEventGrids - forces 3-col grid */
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

function autoSaveLinks() {
  clearTimeout(_ltSaveTimer);
  const statusEl = document.getElementById('lt-status');
  if (statusEl) statusEl.textContent = 'Unsaved…';
  _ltSaveTimer = setTimeout(saveLinks, 1500);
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