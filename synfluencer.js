
/* ── LANDING PAGE JS ── */

const evts=["Art Basel Miami","Cannes Film Festival","Dubai Fashion Week","NYFW Afterparty","Monaco Grand Prix","LA Brand Summit","Ibiza Luxury Retreat","London Pop-Up Gala","Paris Editorial Shoot","Vegas VIP Activation","Coachella Brand House","Mykonos Yacht Week","Milan Fashion Week","Dubai Creator Summit"];
const d=[...evts,...evts];
document.getElementById('tickerEl').innerHTML=d.map(e=>`<span class="tick"><span class="ts">✦</span><b>${e}</b></span>`).join('');

function handleJoin(){
  var email = document.getElementById ? document.querySelector('.join-input') : null;
  var val = email ? email.value.trim() : '';
  if(val && val.includes('@')){
    email.value = '';
    email.placeholder = "✓ You're on the list!";
    email.style.borderColor = 'rgba(0,245,196,.5)';
    email.style.color = '#00F5C4';
    setTimeout(function(){ 
      email.placeholder = 'Enter your email';
      email.style.borderColor = '';
      email.style.color = '';
    }, 3000);
  } else {
    if(email){ email.style.borderColor = 'rgba(255,60,172,.5)'; setTimeout(function(){ email.style.borderColor=''; }, 2000); }
  }
}


/* ── DASHBOARD NAV ── */
function synfNav(btn, panel) {
  // Update sidebar buttons
  document.querySelectorAll('.sb-btn').forEach(b => b.classList.remove('on'));
  btn.classList.add('on');

  // Hide all panels
  ['hub','scorecard','events','sponsors','crm'].forEach(function(id) {
    var el = document.getElementById('panel-' + id);
    if (el) el.classList.remove('active');
  });

  // Show selected
  var target = document.getElementById('panel-' + panel);
  if (target) {
    target.classList.add('active');
    target.scrollIntoView({behavior:'smooth', block:'nearest'});
  }
}

/* ── HUB JS ── */

function toggleLike(id){const b=document.getElementById(id);if(b)b.classList.toggle('liked')}
function markSeen(el){const r=el.querySelector('.story-ring');if(r){r.classList.remove('active');r.classList.add('seen');const i=r.querySelector('.story-inner');if(i)i.style.color='var(--muted)'}}
function switchTab(btn,tab){
  document.querySelectorAll('.htab').forEach(t=>t.classList.remove('on'));btn.classList.add('on');
  document.getElementById('reel').style.display=tab==='grid'?'none':'block';
  const g=document.getElementById('grid');
  g.style.display=tab==='grid'?'grid':'none';
}
function filterLb(btn,type){
  document.querySelectorAll('.lb-fil').forEach(b=>b.classList.remove('on'));btn.classList.add('on');
}
function addPost(){
  const feed=document.getElementById('reel');
  const div=document.createElement('div');div.className='post';
  div.innerHTML=`<div class="post-hdr"><div class="post-av" style="background:linear-gradient(135deg,var(--mint),#0A66C2)">NB</div><div style="flex:1"><div class="post-author">Nina Blanco <span class="tier-pill" style="background:rgba(255,60,172,.1);color:var(--hot)">★ Icon</span></div><div class="post-time">2d ago <span class="ev-tag">Brand Creator Summit NYC</span></div></div><button class="post-menu">···</button></div><div class="post-media"><div class="media-bg" style="height:260px;background:linear-gradient(135deg,#0a1510,#0d2518)">🌟<div class="media-overlay"></div><div class="media-pts">✦ +380 pts</div><div class="media-event">📍 SoHo Grand · NYC</div></div></div><div class="post-cap">Brand Creator Summit NYC was everything. Left with 3 new sponsor conversations 🌟 <span class="hashtag">#creatorsummit</span> <span class="hashtag">#synfluencer</span></div><div class="post-acts"><button class="act">❤️ <span>2.9K</span></button><button class="act">💬 <span>142</span></button><button class="act">🔖 <span>380</span></button><div class="pts-tag"><div class="pts-tag-dot"></div>+380 pts</div></div>`;
  const loadBtn=feed.lastElementChild;feed.insertBefore(div,loadBtn);
}


/* ── SCORECARD JS ── */

function toggleMult(el){
  el.classList.toggle('active-mult');
}
function setRange(r,btn){
  document.querySelectorAll('.top-btns .btn-ghost').forEach(b=>{
    b.style.borderColor='var(--border)';b.style.color='var(--muted)';
  });
  btn.style.borderColor='rgba(255,60,172,.4)';btn.style.color='var(--hot)';
}


/* ── EVENTS JS ── */

function tabOn(el){document.querySelectorAll('.vtab').forEach(t=>t.classList.remove('on'));el.classList.add('on')}

function switchView(name){
  ['discover','booked','roi','vip'].forEach(v=>{
    const el=document.getElementById('view-'+v);
    if(el)el.style.display=v===name?'block':'none';
  });
  const titles={discover:'Discover Events',booked:'My Bookings',roi:'Event ROI Tracker',vip:'VIP Access'};
  const subs={discover:'Browse & book events matched to your profile',booked:'Your confirmed & past events',roi:'Points and revenue earned per event',vip:'Score-gated exclusive experiences'};
  document.getElementById('pageTitle').textContent=titles[name]||'Events';
  document.getElementById('pageSub').textContent=subs[name]||'';
}

function filterEvents(el,type){
  document.querySelectorAll('.fchip:not(.lav)').forEach(c=>c.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.ecard').forEach(c=>{
    const match=type==='all'||c.dataset.type===type;
    c.style.display=match?'block':'none';
  });
}

function cityFilter(el,city){
  document.querySelectorAll('.fchip.lav').forEach(c=>c.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.ecard').forEach(c=>{
    const match=city==='all'||c.dataset.city===city;
    c.style.display=match?'block':'none';
  });
}

function searchEvents(val){
  const q=val.toLowerCase();
  document.querySelectorAll('.ecard').forEach(c=>{
    c.style.display=c.dataset.name.toLowerCase().includes(q)?'block':'none';
  });
}

function bookEvent(btn,name,pts){
  btn.textContent='✓ Booked!';
  btn.className='ebtn booked-btn';
  btn.disabled=true;
  const card=btn.closest('.ecard');
  if(card){
    card.classList.add('booked');
    card.style.borderColor='rgba(255,60,172,.4)';
    const badges=card.querySelector('.ecard-badges');
    if(badges){const b=document.createElement('span');b.className='ebadge eb-mint';b.textContent='Booked ✓';badges.prepend(b)}
  }
}


/* ── SPONSORS JS ── */

const eventData={
  artbasel:{emoji:'🎭',name:'Art Basel After-Party',detail:'Jan 18 · Faena Hotel, Miami · Curated luxury crowd · 200+ attendees',confirmed:2,potential:5,value:'$3,600'},
  yacht:{emoji:'⛵',name:'Luxury Yacht Brand Day',detail:'Jan 24 · Miami Marina · Private brand experience · 40 guests',confirmed:1,potential:4,value:'$2,800'},
  mfw:{emoji:'👗',name:'Miami Fashion Week Runway',detail:'Feb 2 · Wynwood Arts District · Industry crowd · 300 attendees',confirmed:2,potential:6,value:'$4,200'},
  nyfw:{emoji:'🎀',name:'NYFW Brand Showcase',detail:'Feb 12 · Spring Studios, Tribeca · Fashion press & buyers · 250 attendees',confirmed:1,potential:5,value:'$3,100'},
  summit:{emoji:'🌟',name:'Brand Creator Summit NYC',detail:'Feb 14 · SoHo Grand Hotel · Brand directors & creators · 180 attendees',confirmed:0,potential:8,value:'$5,400'},
};

function switchView(name,btn){
  document.querySelectorAll('.top-btns .btn-ghost').forEach(b=>b.classList.remove('on'));
  if(btn)btn.classList.add('on');
  document.getElementById('view-events').style.display=name==='events'?'flex':'none';
  document.getElementById('view-events').style.flexDirection='column';
  const pipe=document.getElementById('view-pipeline');
  pipe.className='pipeline-view'+(name==='pipeline'?' show':'');
  if(name==='events')document.getElementById('view-events').style.display='contents';
}

function selectEvent(el,key){
  document.querySelectorAll('.ev-chip').forEach(c=>c.classList.remove('on'));
  el.classList.add('on');
  const ev=eventData[key];
  if(!ev)return;
  document.getElementById('ctxEmoji').textContent=ev.emoji;
  document.getElementById('ctxName').textContent=ev.name;
  document.getElementById('ctxDetail').textContent=ev.detail;
  document.getElementById('ctxConfirmed').textContent=ev.confirmed;
  document.getElementById('ctxPotential').textContent=ev.potential;
  document.getElementById('ctxValue').textContent=ev.value;
  document.getElementById('confirmedTitle').textContent='Confirmed sponsors at this event';
  document.getElementById('confirmedSub').textContent='Brands with confirmed presence at '+ev.name;
  document.getElementById('potentialTitle').textContent='Potential sponsors to attract';
  document.getElementById('potentialSub').textContent='Brands attending '+ev.name+' you can pitch in person';
  document.getElementById('detailDrawer').classList.remove('show');
  document.querySelectorAll('.sp-confirmed,.sp-potential').forEach(c=>c.classList.remove('active-sp'));
}

function openDetail(el,initials,name,bg,color,sub,deal,status,deliverables,match,why,next,primaryLabel,isConfirmed){
  document.querySelectorAll('.sp-confirmed,.sp-potential').forEach(c=>c.classList.remove('active-sp'));
  el.classList.add('active-sp');
  const drawer=document.getElementById('detailDrawer');
  drawer.classList.add('show');
  const logo=document.getElementById('ddLogo');
  logo.textContent=initials;
  logo.style.background=bg;
  logo.style.color=color;
  document.getElementById('ddName').textContent=name;
  document.getElementById('ddSub').textContent=sub;
  document.getElementById('ddDeal').textContent=deal;
  document.getElementById('ddStatus').textContent=status;
  document.getElementById('ddDeliverables').textContent=deliverables;
  document.getElementById('ddMatch').textContent=match;
  document.getElementById('ddMatch').style.color=color;
  document.getElementById('ddWhy').textContent=why;
  document.getElementById('ddNext').textContent=next;
  const pa=document.getElementById('ddPrimaryAction');
  pa.textContent=primaryLabel;
  drawer.scrollIntoView({behavior:'smooth',block:'nearest'});
}

function openPipeDetail(initials,name,bg,color,cat,dealType,val,event,match){
  openDetail(null,initials,name,bg,color,cat+' · '+event,dealType+' · '+val,'In pipeline','TBD',match+' — Strong fit',cat,'Prioritize this week',name==='Nexora Beauty'?'Message now':'Start conversation',true);
  document.getElementById('detailDrawer').classList.add('show');
}


/* ── CRM JS ── */

const sections={hub:'sec-hub',planner:'sec-planner',dms:'sec-dms',analytics:'sec-analytics',sponsors:'sec-sponsors',tasks:'sec-tasks',dash:'sec-hub'};
const titles={hub:'Platform Hub',planner:'Content Planner',dms:'Unified DMs',analytics:'Analytics',sponsors:'Sponsor CRM',tasks:'Brand Tasks',dash:'Platform Hub'};
const subs={hub:'6 platforms connected · last sync 2 min ago',planner:'Plan and schedule across all platforms',dms:'All messages in one inbox · 7 unread',analytics:'Cross-platform performance insights',sponsors:'Manage all brand partnerships and deals',tasks:'Your brand to-do list',dash:'6 platforms connected'};
const actions={hub:'Post to all',planner:'+ Schedule post',dms:'+ New message',analytics:'Export report',sponsors:'+ Add sponsor',tasks:'+ Add task',dash:'Post to all'};

function nav(el,key){
  document.querySelectorAll('.sb-btn').forEach(b=>b.classList.remove('on'));
  if(el&&el.classList)el.classList.add('on');
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  const sec=document.getElementById(sections[key]);
  if(sec)sec.classList.add('active');
  document.getElementById('pageTitle').textContent=titles[key]||'Platform Hub';
  document.getElementById('pageSub').textContent=subs[key]||'';
  document.getElementById('topAction').textContent=actions[key]||'Post to all';
}

function togglePlat(el){el.classList.toggle('off')}

function publishPost(){
  const txt=document.getElementById('composeText').value.trim();
  if(!txt){alert('Write something first!');return}
  const active=[...document.querySelectorAll('.ptog:not(.off)')].map(t=>t.textContent).join(', ');
  alert('Published to: '+active+'\n\n"'+txt+'"');
  document.getElementById('composeText').value='';
}

function filterPosts(el,type){
  document.querySelectorAll('.pipe-tab').forEach(t=>t.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.post-item').forEach(p=>{
    if(type==='all'){p.style.display='flex'}
    else{p.style.display=(p.dataset.status===type||p.dataset.status==='hot'&&type==='live')?'flex':'none'}
  });
}

function openDM(el,initials,name,bg,plat,type,msg,time){
  document.querySelectorAll('.dm-item').forEach(d=>d.classList.remove('on'));
  el.classList.add('on');
  document.getElementById('dthAv').textContent=initials;
  document.getElementById('dthAv').style.background=bg;
  document.getElementById('dthName').textContent=name;
  document.getElementById('dthPlat').textContent=plat;
  document.getElementById('dthPlat').style.background=bg;
  document.getElementById('dthType').textContent=type;
  document.getElementById('dthMsg').textContent=msg;
  document.getElementById('dthTime').textContent=time;
  const unds=el.querySelector('.un');
  if(unds)unds.remove();
}

function sendReply(){
  const inp=document.getElementById('replyInput');
  const val=inp.value.trim();
  if(!val)return;
  const msgs=document.getElementById('msgContainer');
  const div=document.createElement('div');div.className='msg me';
  div.innerHTML=`<div class="msg-bubble">${val}</div><div class="msg-time">Just now</div>`;
  msgs.appendChild(div);
  inp.value='';
  msgs.scrollTop=msgs.scrollHeight;
}

function filterDMs(val){
  document.querySelectorAll('.dm-item').forEach(d=>{
    const name=d.querySelector('.dm-name').textContent.toLowerCase();
    const prev=d.querySelector('.dm-prev').textContent.toLowerCase();
    d.style.display=(name.includes(val.toLowerCase())||prev.includes(val.toLowerCase()))?'flex':'none';
  });
}

function dmFilter(el,type){
  document.querySelectorAll('.dm-f').forEach(f=>f.classList.remove('on'));
  el.classList.add('on');
}

function spFilter(el,type){
  document.querySelectorAll('.dm-f').forEach(f=>f.classList.remove('on'));
  el.classList.add('on');
  document.querySelectorAll('.sp-card').forEach(c=>{
    c.style.display=(type==='all'||c.dataset.status===type)?'block':'none';
  });
}

function moveTask(el){
  const cols=document.querySelectorAll('.task-col');
  let cur=-1;
  cols.forEach((c,i)=>{if(c.contains(el))cur=i});
  if(cur<cols.length-1){
    const addBtn=cols[cur+1].querySelector('.add-task');
    cols[cur+1].insertBefore(el,addBtn);
    if(cur+1===2){el.style.opacity='.55';el.querySelector('.task-title').style.textDecoration='line-through'}
  }
}

const months=['January','February','March','April','May','June','July','August','September','October','November','December'];
let curYear=2026,curMonth=0;
const events={
  '2026-0-15':['TT: Art Basel recap','IG: Gala carousel'],
  '2026-0-16':['LI: Luxury brand article'],
  '2026-0-18':['SF: Art Basel Gala','IG: Yacht day reel'],
  '2026-0-20':['TT: Fashion Week prep'],
  '2026-0-24':['SF: Yacht Brand Day'],
  '2026-0-28':['LI: Icon Tier story'],
};
function renderCal(){
  document.getElementById('calMonth').textContent=months[curMonth]+' '+curYear;
  const grid=document.getElementById('calGrid');
  grid.innerHTML='';
  ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].forEach(d=>{const el=document.createElement('div');el.className='cal-day-hdr';el.textContent=d;grid.appendChild(el)});
  const first=new Date(curYear,curMonth,1).getDay();
  const days=new Date(curYear,curMonth+1,0).getDate();
  for(let i=0;i<first;i++){const el=document.createElement('div');el.className='cal-cell other';el.innerHTML=`<div class="cal-num">${new Date(curYear,curMonth,0).getDate()-first+i+1}</div>`;grid.appendChild(el)}
  for(let d=1;d<=days;d++){
    const el=document.createElement('div');el.className='cal-cell';
    const today=new Date();
    if(d===today.getDate()&&curMonth===today.getMonth()&&curYear===today.getFullYear())el.classList.add('today');
    const key=`${curYear}-${curMonth}-${d}`;
    let html=`<div class="cal-num">${d}</div>`;
    if(events[key]){events[key].forEach(ev=>{
      let cls='ce-hot';
      if(ev.startsWith('LI'))cls='ce-lav';
      else if(ev.startsWith('SF'))cls='ce-mint';
      else if(ev.startsWith('EV'))cls='ce-gold';
      html+=`<div class="cal-event ${cls}">${ev}</div>`;
    })}
    el.innerHTML=html;grid.appendChild(el);
  }
}
function changeMonth(dir){curMonth+=dir;if(curMonth>11){curMonth=0;curYear++}if(curMonth<0){curMonth=11;curYear--}renderCal()}
renderCal();



// ============================================================
// SYNFLUENCER LIVE API
// ============================================================
var SYN = {
  token: localStorage.getItem('syn_token'),
  user:  JSON.parse(localStorage.getItem('syn_user') || 'null'),

  setAuth: function(data) {
    SYN.token = data.access_token;
    SYN.user  = data;
    localStorage.setItem('syn_token', data.access_token);
    localStorage.setItem('syn_user',  JSON.stringify(data));
  },
  logout: function() {
    SYN.token = null; SYN.user = null;
    localStorage.removeItem('syn_token');
    localStorage.removeItem('syn_user');
  },
  fetch: async function(path, opts) {
    opts = opts || {};
    var headers = Object.assign({'Content-Type':'application/json'}, opts.headers || {});
    if (SYN.token) headers['Authorization'] = 'Bearer ' + SYN.token;
    var res = await fetch(path, Object.assign({}, opts, {headers: headers}));
    if (res.status === 204) return null;
    var data = await res.json().catch(function(){ return {}; });
    if (!res.ok) throw new Error(data.detail || 'Error ' + res.status);
    return data;
  }
};

// ── HANDLE JOIN (register) ──
function handleJoin() {
  var emailEl = document.querySelector('.join-input');
  var email = emailEl ? emailEl.value.trim() : '';
  if (!email || !email.includes('@')) {
    if (emailEl) { emailEl.style.borderColor='rgba(255,60,172,.4)'; setTimeout(function(){ emailEl.style.borderColor=''; },2000); }
    return;
  }
  showAuthModal('register', email);
}

// ── AUTH MODAL ──
function showAuthModal(mode, prefillEmail) {
  var existing = document.getElementById('syn-auth-modal');
  if (existing) existing.remove();

  var modal = document.createElement('div');
  modal.id = 'syn-auth-modal';
  modal.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.75);backdrop-filter:blur(8px)';

  modal.innerHTML = '<div style="background:#161616;border:1px solid rgba(255,60,172,.2);border-radius:20px;padding:2rem;width:360px;max-width:90vw;font-family:DM Sans,sans-serif">' +
    '<div style="font-family:Syne,sans-serif;font-size:1.3rem;font-weight:800;background:linear-gradient(90deg,#FF3CAC,#C8B4FF);-webkit-background-clip:text;-webkit-text-fill-color:transparent;margin-bottom:1.5rem">' +
      (mode === 'register' ? 'Join Synfluencer ✦' : 'Sign In') +
    '</div>' +
    (mode === 'register' ? '<input id="syn-username" placeholder="Username" style="width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:.7rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.85rem;margin-bottom:.7rem;outline:none">' : '') +
    (mode === 'register' ? '<input id="syn-displayname" placeholder="Display Name" style="width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:.7rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.85rem;margin-bottom:.7rem;outline:none">' : '') +
    '<input id="syn-email" type="email" placeholder="Email" value="' + (prefillEmail||'') + '" style="width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:.7rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.85rem;margin-bottom:.7rem;outline:none">' +
    '<input id="syn-password" type="password" placeholder="Password (min 6 chars)" style="width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:.7rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.85rem;margin-bottom:1rem;outline:none">' +
    '<div id="syn-auth-error" style="color:#FF3CAC;font-size:.75rem;margin-bottom:.7rem;min-height:16px"></div>' +
    '<button onclick="submitAuth(\'' + mode + '\')" style="width:100%;background:linear-gradient(135deg,#FF3CAC,#B721FF);color:#fff;border:none;padding:.8rem;border-radius:999px;font-size:.9rem;font-weight:600;cursor:pointer;font-family:DM Sans,sans-serif;margin-bottom:.7rem" id="syn-auth-btn">' +
      (mode === 'register' ? 'Create Account →' : 'Sign In →') +
    '</button>' +
    '<div style="text-align:center;font-size:.78rem;color:#9A8FAE">' +
      (mode === 'register' ? 'Already have an account? <span onclick="showAuthModal(\'login\')" style="color:#FF3CAC;cursor:pointer">Sign in</span>' : 'New here? <span onclick="showAuthModal(\'register\')" style="color:#FF3CAC;cursor:pointer">Create account</span>') +
    '</div>' +
    '<button onclick="document.getElementById(\'syn-auth-modal\').remove()" style="position:absolute;top:1rem;right:1rem;background:none;border:none;color:#9A8FAE;font-size:1.2rem;cursor:pointer;font-family:DM Sans,sans-serif">✕</button>' +
  '</div>';

  modal.querySelector('div').style.position = 'relative';
  document.body.appendChild(modal);
  modal.addEventListener('click', function(e){ if(e.target===modal) modal.remove(); });
  setTimeout(function(){ var f = document.getElementById(mode==='register'?'syn-username':'syn-email'); if(f) f.focus(); }, 100);
}

async function submitAuth(mode) {
  var btn   = document.getElementById('syn-auth-btn');
  var errEl = document.getElementById('syn-auth-error');
  var email = (document.getElementById('syn-email').value||'').trim();
  var pw    = document.getElementById('syn-password').value||'';
  errEl.textContent = '';

  if (!email || !email.includes('@')) { errEl.textContent = 'Valid email required'; return; }
  if (pw.length < 6) { errEl.textContent = 'Password must be at least 6 characters'; return; }

  if (mode === 'register') {
    var username = (document.getElementById('syn-username').value||'').trim();
    var dn       = (document.getElementById('syn-displayname').value||'').trim();
    if (!username || username.length < 2) { errEl.textContent = 'Username must be at least 2 characters'; return; }
    btn.disabled = true; btn.textContent = 'Creating account...';
    try {
      var data = await SYN.fetch('/api/register', {method:'POST', body: JSON.stringify({email:email,username:username,display_name:dn,password:pw})});
      SYN.setAuth(data);
      document.getElementById('syn-auth-modal').remove();
      onLoggedIn(data);
    } catch(e) {
      errEl.textContent = e.message || 'Registration failed';
      btn.disabled = false; btn.textContent = 'Create Account →';
    }
  } else {
    btn.disabled = true; btn.textContent = 'Signing in...';
    try {
      var data = await SYN.fetch('/api/login', {method:'POST', body: JSON.stringify({email:email,password:pw})});
      SYN.setAuth(data);
      document.getElementById('syn-auth-modal').remove();
      onLoggedIn(data);
    } catch(e) {
      errEl.textContent = e.message || 'Sign in failed';
      btn.disabled = false; btn.textContent = 'Sign In →';
    }
  }
}

function onLoggedIn(user) {
  // Update sidebar user display
  var sbAv = document.querySelector('.sb-av');
  var sbName = document.querySelector('.sb-user div div:first-child');
  var sbTier = document.querySelector('.sb-user div div:last-child');
  if (sbAv) { sbAv.textContent = (user.display_name||user.username).slice(0,2).toUpperCase(); sbAv.style.background = 'linear-gradient(135deg,'+user.avatar_color+',#B721FF)'; }
  if (sbName) sbName.textContent = user.display_name || user.username;
  if (sbTier) sbTier.textContent = (user.tier||'Scout') + ' · ' + (user.influence_score||0) + ' pts';

  // Show post button
  var postBtn = document.querySelector('.btn-post');
  if (postBtn) { postBtn.textContent = '+ Post'; postBtn.onclick = showPostModal; }

  // Load live feed
  loadFeed();
}

// ── LIVE FEED ──
async function loadFeed() {
  var reel = document.getElementById('reel');
  if (!reel) return;
  try {
    var posts = await SYN.fetch('/api/posts?limit=20');
    if (!posts || !posts.length) return; // keep sample posts if no real ones
    // Clear sample posts and render real ones
    reel.innerHTML = '';
    posts.forEach(function(p) { reel.insertAdjacentHTML('beforeend', renderPost(p)); });
    reel.insertAdjacentHTML('beforeend', '<div style="text-align:center;padding:1.2rem"><button onclick="loadMore()" style="background:#1E1E1E;border:1px solid rgba(255,255,255,.07);color:#9A8FAE;padding:.45rem 1.3rem;border-radius:999px;font-size:.72rem;cursor:pointer;font-family:DM Sans,sans-serif">Load more ↓</button></div>');
    // Wire up like buttons
    reel.querySelectorAll('.like-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { toggleLikeApi(btn.dataset.id, btn); });
    });
  } catch(e) {
    console.log('Feed load error:', e);
  }
}

var feedOffset = 20;
async function loadMore() {
  var reel = document.getElementById('reel');
  if (!reel) return;
  try {
    var posts = await SYN.fetch('/api/posts?limit=20&offset=' + feedOffset);
    if (!posts || !posts.length) return;
    var loadBtn = reel.lastElementChild;
    posts.forEach(function(p) { reel.insertBefore(createEl(renderPost(p)), loadBtn); });
    feedOffset += 20;
    reel.querySelectorAll('.like-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { toggleLikeApi(btn.dataset.id, btn); });
    });
  } catch(e) {}
}

function createEl(html) {
  var div = document.createElement('div'); div.innerHTML = html; return div.firstElementChild;
}

function renderPost(p) {
  var tierColor = p.author.tier === 'Syndicate' ? '#FFD700' : p.author.tier === 'Icon' ? '#FF3CAC' : p.author.tier === 'Signature' ? '#C8B4FF' : '#9A8FAE';
  var bgGrad = 'linear-gradient(135deg,' + p.author.avatar_color + ',#B721FF)';
  var mediaHtml = '';
  if (p.media_url) {
    if (p.media_type === 'image') {
      mediaHtml = '<div class="post-media" style="border-radius:13px;overflow:hidden;margin-bottom:.75rem"><img src="' + escHtml(p.media_url) + '" style="width:100%;max-height:400px;object-fit:cover;display:block;border-radius:13px" loading="lazy"></div>';
    } else if (p.media_type === 'video') {
      mediaHtml = '<div class="post-media" style="border-radius:13px;overflow:hidden;margin-bottom:.75rem"><video src="' + escHtml(p.media_url) + '" style="width:100%;max-height:400px;border-radius:13px" controls playsinline></video></div>';
    }
  }
  return '<div class="post" data-id="' + p.id + '">' +
    '<div class="post-hdr">' +
      '<div class="post-av" style="background:' + bgGrad + '">' + p.author.initials + '</div>' +
      '<div style="flex:1">' +
        '<div class="post-author">' + escHtml(p.author.display_name) +
          '<span class="tier-pill" style="background:rgba(255,60,172,.1);color:' + tierColor + ';font-size:.53rem;padding:.09rem .36rem;border-radius:999px;font-weight:600">' + p.author.tier + '</span>' +
        '</div>' +
        '<div class="post-time">' + p.time_ago + (p.tag ? ' <span class="ev-tag" style="font-size:.58rem;padding:.09rem .36rem;border-radius:999px;background:rgba(255,60,172,.08);color:#FF3CAC">' + escHtml(p.tag) + '</span>' : '') + '</div>' +
      '</div>' +
      (SYN.user && SYN.user.user_id === p.author.id ? '<button onclick="deletePost(' + p.id + ',this)" style="background:none;border:none;color:rgba(154,143,174,.4);cursor:pointer;font-size:.75rem;padding:.15rem .4rem" title="Delete">✕</button>' : '') +
    '</div>' +
    mediaHtml +
    '<div class="post-cap">' + escHtml(p.caption).replace(/#(\w+)/g,'<span class="hashtag">#$1</span>').replace(/@(\w+)/g,'<span class="mention">@$1</span>') + '</div>' +
    '<div class="post-acts">' +
      '<button class="act like-btn ' + (p.liked?'liked':'') + '" data-id="' + p.id + '">❤️ <span class="like-count">' + p.like_count + '</span></button>' +
      '<div class="pts-tag" style="margin-left:auto;font-size:.66rem;color:#00F5C4;display:flex;align-items:center;gap:.28rem"><div style="width:5px;height:5px;border-radius:50%;background:#00F5C4"></div>+' + p.pts + ' pts</div>' +
    '</div>' +
  '</div>';
}

function escHtml(str) {
  return String(str||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

async function toggleLikeApi(postId, btn) {
  if (!SYN.token) { showAuthModal('login'); return; }
  try {
    var data = await SYN.fetch('/api/posts/' + postId + '/like', {method:'POST'});
    btn.classList.toggle('liked', data.liked);
    var countEl = btn.querySelector('.like-count');
    if (countEl) countEl.textContent = data.like_count;
  } catch(e) { console.log('Like error:', e); }
}

async function deletePost(postId, btn) {
  if (!confirm('Delete this post?')) return;
  try {
    await SYN.fetch('/api/posts/' + postId, {method:'DELETE'});
    var postEl = btn.closest('.post');
    if (postEl) postEl.remove();
  } catch(e) { alert('Could not delete: ' + e.message); }
}

// ── POST MODAL ──
var selectedEmoji = '✨';
var uploadedMedia = { url: '', public_id: '', type: '' };

function selectEmoji(el, emoji) {
  selectedEmoji = emoji;
  document.querySelectorAll('[data-emoji]').forEach(function(e){ e.style.background=''; e.style.transform=''; });
  el.style.background = 'rgba(255,60,172,.15)';
  el.style.transform = 'scale(1.2)';
}

function showPostModal() {
  if (!SYN.token) { showAuthModal('login'); return; }
  var existing = document.getElementById('syn-post-modal');
  if (existing) existing.remove();
  uploadedMedia = { url: '', public_id: '', type: '' };
  selectedEmoji = '✨';

  var overlay = document.createElement('div');
  overlay.id = 'syn-post-modal';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.82);backdrop-filter:blur(10px)';

  var box = document.createElement('div');
  box.style.cssText = 'background:#161616;border:1px solid rgba(255,60,172,.25);border-radius:20px;padding:2rem;width:480px;max-width:92vw;max-height:90vh;overflow-y:auto;font-family:DM Sans,sans-serif;position:relative';

  // Title
  var title = document.createElement('div');
  title.style.cssText = 'font-family:Syne,sans-serif;font-size:1.15rem;font-weight:800;background:linear-gradient(90deg,#FF3CAC,#C8B4FF);-webkit-background-clip:text;-webkit-text-fill-color:transparent;margin-bottom:1.2rem';
  title.textContent = 'New Post ✦';
  box.appendChild(title);

  // Caption
  var caption = document.createElement('textarea');
  caption.id = 'syn-post-caption';
  caption.placeholder = "What's happening? Use #hashtags and @mentions...";
  caption.style.cssText = 'width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:.85rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.88rem;resize:none;height:110px;outline:none;margin-bottom:.75rem;transition:border-color .2s;display:block';
  caption.addEventListener('focus', function(){ this.style.borderColor='rgba(255,60,172,.4)'; });
  caption.addEventListener('blur',  function(){ this.style.borderColor='rgba(255,255,255,.1)'; });
  box.appendChild(caption);

  // Media upload area
  var mediaArea = document.createElement('div');
  mediaArea.id = 'syn-media-area';
  mediaArea.style.cssText = 'border:2px dashed rgba(255,255,255,.1);border-radius:14px;padding:1.2rem;text-align:center;margin-bottom:.75rem;cursor:pointer;transition:all .2s;position:relative';
  mediaArea.addEventListener('click', triggerMediaPicker);
  mediaArea.addEventListener('mouseenter', function(){ this.style.borderColor = uploadedMedia.url ? 'rgba(255,60,172,.3)' : 'rgba(255,60,172,.4)'; });
  mediaArea.addEventListener('mouseleave', function(){ this.style.borderColor = uploadedMedia.url ? 'rgba(255,60,172,.3)' : 'rgba(255,255,255,.1)'; });

  var placeholder = document.createElement('div');
  placeholder.id = 'syn-media-placeholder';
  placeholder.innerHTML = '<div style="font-size:1.8rem;margin-bottom:.4rem">📸</div><div style="font-size:.82rem;color:#9A8FAE;line-height:1.5">Add photo or video<br><span style="font-size:.72rem;color:rgba(154,143,174,.6)">JPG, PNG, GIF, MP4, MOV · Max 10MB photo / 100MB video</span></div>';
  mediaArea.appendChild(placeholder);

  var preview = document.createElement('div');
  preview.id = 'syn-media-preview';
  preview.style.display = 'none';
  mediaArea.appendChild(preview);

  var fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.id = 'syn-media-input';
  fileInput.accept = 'image/*,video/*';
  fileInput.style.display = 'none';
  fileInput.addEventListener('change', function(){ handleMediaSelect(this); });
  mediaArea.appendChild(fileInput);
  box.appendChild(mediaArea);

  // Tag input
  var tagInput = document.createElement('input');
  tagInput.id = 'syn-post-tag';
  tagInput.placeholder = 'Event tag (optional, e.g. Art Basel)';
  tagInput.style.cssText = 'width:100%;background:#0a0a0a;border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:.6rem 1rem;color:#fff;font-family:DM Sans,sans-serif;font-size:.82rem;margin-bottom:.75rem;outline:none;display:block';
  tagInput.addEventListener('focus', function(){ this.style.borderColor='rgba(255,60,172,.4)'; });
  tagInput.addEventListener('blur',  function(){ this.style.borderColor='rgba(255,255,255,.1)'; });
  box.appendChild(tagInput);

  // Emoji picker
  var emojiRow = document.createElement('div');
  emojiRow.style.cssText = 'display:flex;gap:.35rem;margin-bottom:1rem;flex-wrap:wrap';
  ['✨','🎭','🛥','👗','🎬','🌟','🎤','💫','🔥','🌊'].forEach(function(e) {
    var span = document.createElement('span');
    span.setAttribute('data-emoji', e);
    span.style.cssText = 'font-size:1.25rem;cursor:pointer;padding:.25rem .3rem;border-radius:8px;transition:all .15s';
    span.textContent = e;
    span.addEventListener('click', function(){ selectEmoji(this, e); });
    emojiRow.appendChild(span);
  });
  box.appendChild(emojiRow);

  // Error
  var errDiv = document.createElement('div');
  errDiv.id = 'syn-post-error';
  errDiv.style.cssText = 'color:#FF3CAC;font-size:.75rem;margin-bottom:.6rem;min-height:16px';
  box.appendChild(errDiv);

  // Progress bar
  var progDiv = document.createElement('div');
  progDiv.id = 'syn-upload-progress';
  progDiv.style.display = 'none';
  progDiv.style.marginBottom = '.75rem';
  progDiv.innerHTML = '<div style="background:#1E1E1E;border-radius:999px;height:4px;overflow:hidden"><div id="syn-progress-bar" style="height:100%;background:linear-gradient(90deg,#FF3CAC,#B721FF);width:0%;transition:width .3s;border-radius:999px"></div></div><div id="syn-upload-status" style="font-size:.72rem;color:#9A8FAE;margin-top:.35rem;text-align:center">Uploading...</div>';
  box.appendChild(progDiv);

  // Post button
  var postBtn = document.createElement('button');
  postBtn.id = 'syn-post-btn';
  postBtn.textContent = 'Post ✦';
  postBtn.style.cssText = 'width:100%;background:linear-gradient(135deg,#FF3CAC,#B721FF);color:#fff;border:none;padding:.85rem;border-radius:999px;font-size:.92rem;font-weight:600;cursor:pointer;font-family:DM Sans,sans-serif;transition:opacity .2s';
  postBtn.addEventListener('click', submitPost);
  box.appendChild(postBtn);

  // Close button
  var closeBtn = document.createElement('button');
  closeBtn.textContent = '✕';
  closeBtn.style.cssText = 'position:absolute;top:1.1rem;right:1.1rem;background:none;border:none;color:#9A8FAE;font-size:1.2rem;cursor:pointer;line-height:1';
  closeBtn.addEventListener('click', function(){ overlay.remove(); });
  box.appendChild(closeBtn);

  overlay.appendChild(box);
  document.body.appendChild(overlay);
  overlay.addEventListener('click', function(e){ if(e.target===overlay) overlay.remove(); });
  setTimeout(function(){ caption.focus(); }, 100);
}

function triggerMediaPicker() {
  var input = document.getElementById('syn-media-input');
  if (input) input.click();
}

function handleMediaSelect(input) {
  var file = input.files[0];
  if (!file) return;

  var isVideo = file.type.startsWith('video/');
  var isImage = file.type.startsWith('image/');

  if (!isImage && !isVideo) {
    document.getElementById('syn-post-error').textContent = 'Only images and videos allowed';
    return;
  }

  var maxSize = isVideo ? 100 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > maxSize) {
    document.getElementById('syn-post-error').textContent = isVideo ? 'Video too large (max 100MB)' : 'Image too large (max 10MB)';
    return;
  }

  // Show preview
  var preview = document.getElementById('syn-media-preview');
  var placeholder = document.getElementById('syn-media-placeholder');
  var area = document.getElementById('syn-media-area');

  if (isImage) {
    var reader = new FileReader();
    reader.onload = function(e) {
      preview.innerHTML = '<img src="'+e.target.result+'" style="max-width:100%;max-height:200px;border-radius:10px;object-fit:cover"><button onclick="clearMedia(event)" style="position:absolute;top:.4rem;right:.4rem;background:rgba(0,0,0,.7);border:none;color:#fff;border-radius:50%;width:24px;height:24px;cursor:pointer;font-size:.8rem;line-height:1">✕</button>';
      preview.style.display = 'block';
      placeholder.style.display = 'none';
      area.style.borderColor = 'rgba(255,60,172,.4)';
    };
    reader.readAsDataURL(file);
  } else {
    var objUrl = URL.createObjectURL(file);
    preview.innerHTML = '<video src="'+objUrl+'" style="max-width:100%;max-height:200px;border-radius:10px" controls></video><button onclick="clearMedia(event)" style="position:absolute;top:.4rem;right:.4rem;background:rgba(0,0,0,.7);border:none;color:#fff;border-radius:50%;width:24px;height:24px;cursor:pointer;font-size:.8rem;line-height:1">✕</button>';
    preview.style.display = 'block';
    placeholder.style.display = 'none';
    area.style.borderColor = 'rgba(255,60,172,.4)';
  }

  // Store file for upload on post
  area._pendingFile = file;
  area._pendingType = isVideo ? 'video' : 'image';
}

function clearMedia(e) {
  e.stopPropagation();
  uploadedMedia = { url: '', public_id: '', type: '' };
  document.getElementById('syn-media-preview').style.display = 'none';
  document.getElementById('syn-media-preview').innerHTML = '';
  document.getElementById('syn-media-placeholder').style.display = 'block';
  document.getElementById('syn-media-area').style.borderColor = 'rgba(255,255,255,.1)';
  document.getElementById('syn-media-area')._pendingFile = null;
  document.getElementById('syn-media-input').value = '';
}

async function submitPost() {
  var btn     = document.getElementById('syn-post-btn');
  var errEl   = document.getElementById('syn-post-error');
  var caption = (document.getElementById('syn-post-caption').value||'').trim();
  var tag     = (document.getElementById('syn-post-tag').value||'').trim();
  var area    = document.getElementById('syn-media-area');
  var pendingFile = area ? area._pendingFile : null;
  errEl.textContent = '';

  if (!caption) { errEl.textContent = 'Write something first'; return; }
  btn.disabled = true;

  // Step 1: Upload media if present
  if (pendingFile && !uploadedMedia.url) {
    btn.textContent = 'Uploading media...';
    var prog = document.getElementById('syn-upload-progress');
    var bar  = document.getElementById('syn-progress-bar');
    var stat = document.getElementById('syn-upload-status');
    if (prog) prog.style.display = 'block';

    try {
      // Animate progress bar
      var pct = 0;
      var progInt = setInterval(function(){
        pct = Math.min(pct + 3, 85);
        if (bar) bar.style.width = pct + '%';
      }, 200);

      var formData = new FormData();
      formData.append('file', pendingFile);

      var headers = {};
      if (SYN.token) headers['Authorization'] = 'Bearer ' + SYN.token;

      var res = await fetch('/api/upload', { method:'POST', headers:headers, body:formData });
      clearInterval(progInt);

      if (!res.ok) {
        var err = await res.json().catch(function(){return{detail:'Upload failed'};});
        throw new Error(err.detail || 'Upload failed');
      }

      var mediaData = await res.json();
      uploadedMedia = { url: mediaData.url, public_id: mediaData.public_id, type: mediaData.type };

      if (bar) bar.style.width = '100%';
      if (stat) stat.textContent = 'Upload complete ✓';
      await new Promise(function(r){ setTimeout(r, 400); });
      if (prog) prog.style.display = 'none';

    } catch(e) {
      errEl.textContent = e.message || 'Media upload failed. Try again.';
      btn.disabled = false; btn.textContent = 'Post ✦';
      var prog = document.getElementById('syn-upload-progress');
      if (prog) prog.style.display = 'none';
      return;
    }
  }

  // Step 2: Submit post
  btn.textContent = 'Posting...';
  try {
    var formData = new FormData();
    formData.append('caption', caption);
    formData.append('emoji', selectedEmoji);
    formData.append('tag', tag);
    formData.append('media_url', uploadedMedia.url || '');
    formData.append('media_type', uploadedMedia.type || '');
    formData.append('media_public_id', uploadedMedia.public_id || '');

    var headers = {};
    if (SYN.token) headers['Authorization'] = 'Bearer ' + SYN.token;
    var res = await fetch('/api/posts', { method:'POST', headers:headers, body:formData });
    if (!res.ok) {
      var err = await res.json().catch(function(){return{detail:'Post failed'};});
      throw new Error(err.detail || 'Post failed');
    }
    var post = await res.json();

    document.getElementById('syn-post-modal').remove();
    var reel = document.getElementById('reel');
    if (reel) {
      reel.insertAdjacentHTML('afterbegin', renderPost(post));
      var newLikeBtn = reel.querySelector('[data-id="'+post.id+'"] .like-btn');
      if (newLikeBtn) newLikeBtn.addEventListener('click', function(){ toggleLikeApi(post.id, newLikeBtn); });
    }
  } catch(e) {
    errEl.textContent = e.message || 'Post failed';
    btn.disabled = false; btn.textContent = 'Post ✦';
  }
}

// ── BOOT ──
window.addEventListener('load', function() {
  if (SYN.token && SYN.user) {
    // Verify token is still valid
    SYN.fetch('/api/me').then(function(me) {
      if (me) onLoggedIn(Object.assign({}, SYN.user, me));
    }).catch(function() {
      SYN.logout();
    });
  } else {
    // Load feed for guests (read-only)
    loadFeed();
  }
  // Wire post button
  var postBtn = document.querySelector('.btn-post');
  if (postBtn) postBtn.onclick = showPostModal;
  // Wire sign-in buttons
  document.querySelectorAll('.btn-ghost').forEach(function(btn){
    if (btn.textContent.toLowerCase().includes('sign')) btn.onclick = function(){ showAuthModal('login'); };
  });
  document.querySelectorAll('.btn-hot').forEach(function(btn){
    if (btn.textContent.toLowerCase().includes('join') || btn.textContent.toLowerCase().includes('portal')) btn.onclick = handleJoin;
  });
});

