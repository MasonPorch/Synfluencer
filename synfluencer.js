/* ============================================================
   SYNFLUENCER.JS — Full Influencer Operating System
   All panels, auth, live feed, leaderboard, events, sponsors, CRM
   No fake accounts — feed starts empty, populates from API
   ============================================================ */

// ── CONFIG ──
const API = '';
let currentUser = null;
let authToken = localStorage.getItem('synf_token') || null;
let allPosts = [];
let postOffset = 0;
let allUsers = [];
let registeredEvents = JSON.parse(localStorage.getItem('synf_events') || '[]');
let sponsors = JSON.parse(localStorage.getItem('synf_sponsors') || '[]');
let pipelineItems = JSON.parse(localStorage.getItem('synf_pipeline') || '[]');
let tasks = JSON.parse(localStorage.getItem('synf_tasks') || '[]');
let dmThreads = JSON.parse(localStorage.getItem('synf_dms') || '[]');
let activeDM = null;
let selectedMedia = null;
let mediaPublicId = null;

// ── TIERS ──
const TIERS = [
  {name:'Scout',min:0,max:200,color:'#9A8FAE'},
  {name:'Rising',min:200,max:1000,color:'#C8B4FF'},
  {name:'Signature',min:1000,max:5000,color:'#FF3CAC'},
  {name:'Icon',min:5000,max:10000,color:'#FFD700'},
  {name:'Syndicate',min:10000,max:Infinity,color:'#00F5C4'}
];
function getTier(pts){return TIERS.find(t=>pts>=t.min&&pts<t.max)||TIERS[0]}
function getInitials(name){return (name||'?').split(' ').map(p=>p[0]).join('').substring(0,2).toUpperCase()}
function gradColor(name){
  const cols=['linear-gradient(135deg,#FF3CAC,#B721FF)','linear-gradient(135deg,#00F5C4,#0A66C2)','linear-gradient(135deg,#FFD700,#ff8acd)','linear-gradient(135deg,#C8B4FF,#7c4dff)','linear-gradient(135deg,#ff6b6b,#ffa500)'];
  let h=0;for(const c of(name||''))h+=c.charCodeAt(0);return cols[h%cols.length];
}
function timeAgo(ts){
  const d=(Date.now()-ts)/1000;
  if(d<60)return 'just now';
  if(d<3600)return Math.floor(d/60)+'m ago';
  if(d<86400)return Math.floor(d/3600)+'h ago';
  return Math.floor(d/86400)+'d ago';
}
function showToast(msg,duration=2500){
  const t=document.getElementById('toast');
  t.textContent=msg;t.style.display='block';
  clearTimeout(t._t);t._t=setTimeout(()=>t.style.display='none',duration);
}

// ── INIT ──
window.addEventListener('DOMContentLoaded', async()=>{
  initCRMPlatforms();
  renderEvents();
  renderBrands();
  renderLeaderboard();
  loadAnalytics();
  updateQuickStats();
  if(authToken){
    await verifyAuth();
  }
  await loadFeed();
});

// ── AUTH ──
async function verifyAuth(){
  try{
    const r=await apiFetch('/auth/me');
    if(r&&!r.detail){setUser(r);}
    else{clearAuth();}
  }catch{clearAuth();}
}
function setUser(u){
  currentUser=u;
  authToken=localStorage.getItem('synf_token');
  const tier=getTier(u.influence_score||0);
  document.getElementById('sb-name').textContent=u.display_name||u.username||'User';
  document.getElementById('sb-tier').textContent=tier.name+' · '+(u.city||'');
  const av=document.getElementById('sb-av');
  av.textContent=getInitials(u.display_name||u.username);
  av.style.background=gradColor(u.username);
  document.getElementById('auth-btn').style.display='none';
  document.getElementById('signout-btn').style.display='flex';
  document.getElementById('my-story-av').textContent=getInitials(u.display_name||u.username);
  document.getElementById('pm-av').textContent=getInitials(u.display_name||u.username);
  document.getElementById('pm-av').style.background=gradColor(u.username);
  document.getElementById('crm-av').textContent=getInitials(u.display_name||u.username);
  document.getElementById('crm-av').style.background=gradColor(u.username);
  refreshScorecard();
  updateEventsScoreBar();
  updateQuickStats();
}
function clearAuth(){
  currentUser=null;authToken=null;
  localStorage.removeItem('synf_token');
  document.getElementById('sb-name').textContent='Guest';
  document.getElementById('sb-tier').textContent='Not signed in';
  document.getElementById('sb-av').textContent='?';
  document.getElementById('sb-av').style.background='linear-gradient(135deg,var(--hot),#B721FF)';
  document.getElementById('auth-btn').style.display='flex';
  document.getElementById('signout-btn').style.display='none';
}
async function apiFetch(path,opts={}){
  if(authToken)opts.headers={...(opts.headers||{}),Authorization:'Bearer '+authToken,'Content-Type':'application/json'};
  else opts.headers={...(opts.headers||{}),'Content-Type':'application/json'};
  try{
    const r=await fetch(API+path,{...opts,credentials:'omit',mode:'cors'});
    if(r.status===401){clearAuth();return null;}
    if(r.status===204)return null;
    return r.json();
  }catch{return null;}
}

function openAuth(){document.getElementById('auth-overlay').style.display='flex';switchAuthTab('login');}
function closeAuth(){document.getElementById('auth-overlay').style.display='none';}
function switchAuthTab(tab){
  document.getElementById('auth-login').style.display=tab==='login'?'block':'none';
  document.getElementById('auth-register').style.display=tab==='register'?'block':'none';
  document.getElementById('tab-login').classList.toggle('on',tab==='login');
  document.getElementById('tab-register').classList.toggle('on',tab==='register');
}
async function doLogin(){
  const email=document.getElementById('login-email').value.trim();
  const pass=document.getElementById('login-pass').value;
  const err=document.getElementById('login-err');
  err.style.display='none';
  if(!email||!pass){err.textContent='Please fill in all fields.';err.style.display='block';return;}
  const r=await apiFetch('/api/login',{method:'POST',body:JSON.stringify({email,password:pass})});
  if(r&&r.access_token){
    authToken=r.access_token;
    localStorage.setItem('synf_token',authToken);
    await verifyAuth();
    await loadFeed();
    closeAuth();
    showToast('Welcome back!');
  } else {
    err.textContent=(r&&r.detail)||'Invalid credentials.';err.style.display='block';
  }
}
async function doRegister(){
  const name=document.getElementById('reg-name').value.trim();
  const username=document.getElementById('reg-username').value.trim().replace('@','');
  const email=document.getElementById('reg-email').value.trim();
  const pass=document.getElementById('reg-pass').value;
  const city=document.getElementById('reg-city').value.trim();
  const err=document.getElementById('reg-err');
  err.style.display='none';
  if(!name||!username||!email||!pass){err.textContent='Please fill in all required fields.';err.style.display='block';return;}
  if(pass.length<6){err.textContent='Password must be at least 6 characters.';err.style.display='block';return;}
  const r=await apiFetch('/api/register',{method:'POST',body:JSON.stringify({display_name:name,username,email,password:pass,city})});
  if(r&&r.access_token){
    authToken=r.access_token;
    localStorage.setItem('synf_token',authToken);
    await verifyAuth();
    await loadFeed();
    closeAuth();
    showToast('Welcome to Synfluencer!');
  } else {
    err.textContent=(r&&r.detail)||'Registration failed. Email or username may already exist.';err.style.display='block';
  }
}
async function doSignout(){
  clearAuth();
  showToast('Signed out');
  document.getElementById('scorecard-auth-msg').style.display='block';
  document.getElementById('scorecard-data').style.display='none';
}
function requireAuth(fn){
  if(currentUser){fn();}else{openAuth();}
}

// ── NAVIGATION ──
function synNav(btn,panel){
  document.querySelectorAll('.sb-btn').forEach(b=>b.classList.remove('on'));
  if(btn)btn.classList.add('on');
  document.querySelectorAll('.panel-page').forEach(p=>p.classList.remove('active'));
  const pg=document.getElementById('panel-'+panel);
  if(pg)pg.classList.add('active');
  if(panel==='scorecard')refreshScorecard();
  if(panel==='leaderboard')renderLeaderboard();
  if(panel==='analytics')loadAnalytics();
  if(panel==='crm')renderCRMInbox();
}

// ── FEED ──
async function loadFeed(){
  postOffset=0;allPosts=[];
  const r=await apiFetch('/api/posts?limit=20&offset=0');
  if(r&&Array.isArray(r)){
    allPosts=r;
    renderFeed();
    renderLeaderboard();
    buildStories();
    updateQuickStats();
  } else {
    renderFeed();
  }
}
async function loadMorePosts(){
  postOffset+=20;
  const r=await apiFetch('/api/posts?limit=20&offset='+postOffset);
  if(r&&Array.isArray(r)&&r.length>0){
    allPosts=[...allPosts,...r];
    renderFeed();
  } else {
    showToast('No more posts');
  }
}
function renderFeed(){
  const container=document.getElementById('feed-posts');
  const empty=document.getElementById('feed-empty');
  if(!allPosts||allPosts.length===0){
    container.innerHTML='';
    empty.style.display='block';
    return;
  }
  empty.style.display='none';
  container.innerHTML=allPosts.map(buildPost).join('');
}
function buildPost(p){
  const tier=getTier(p.author_score||0);
  const initials=getInitials(p.author_name||p.author_username||'?');
  const bg=gradColor(p.author_username||'x');
  const liked=currentUser&&p.liked_by&&p.liked_by.includes(currentUser.id);
  const isOwn=currentUser&&p.author_id===currentUser.id;
  const pts=p.points_value||0;
  const mediaHtml=p.media_url?(
    p.media_type==='video'?
    `<div class="post-media"><video src="${p.media_url}" controls preload="metadata"></video></div>`:
    `<div class="post-media"><img src="${p.media_url}" alt="Post media" loading="lazy"></div>`
  ):'';
  const evTag=p.event_tag?`<span class="ev-tag">${p.event_tag}</span>`:'';
  const menuItems=isOwn?
    `<div class="pmd-item" onclick="deletePost(${p.id},this)">🗑 Delete</div>`:
    `<div class="pmd-item" onclick="reportPost(${p.id},this)">🚩 Report</div>`;
  return `<div class="post" id="post-${p.id}">
    <div class="post-hdr">
      <div class="post-av" style="background:${bg}">${initials}</div>
      <div style="flex:1">
        <div class="post-author">${p.author_name||p.author_username||'User'} <span class="tier-pill" style="background:rgba(${hexToRgb(tier.color)},.12);color:${tier.color}">★ ${tier.name}</span></div>
        <div class="post-time">${timeAgo(p.created_at||Date.now())} ${evTag}</div>
      </div>
      <div style="position:relative">
        <button class="post-menu" onclick="togglePostMenu(${p.id},this)">···</button>
        <div class="post-menu-dropdown" id="menu-${p.id}" style="display:none">${menuItems}</div>
      </div>
    </div>
    ${mediaHtml}
    <div class="post-cap">${linkify(p.caption||'')}</div>
    <div class="post-acts">
      <button class="act ${liked?'liked':''}" id="like-btn-${p.id}" onclick="toggleLike(${p.id})">❤️ <span id="like-count-${p.id}">${p.like_count||0}</span></button>
      <button class="act">💬 <span>${p.comment_count||0}</span></button>
      <button class="act">🔖</button>
      ${pts>0?`<div class="pts-tag"><div class="pts-tag-dot"></div>+${pts} pts</div>`:''}
    </div>
  </div>`;
}
function hexToRgb(hex){
  const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);
  return `${r},${g},${b}`;
}
function linkify(text){
  return (text||'').replace(/#(\w+)/g,'<span class="hashtag">#$1</span>').replace(/@(\w+)/g,'<span style="color:var(--hot)">@$1</span>');
}
function buildStories(){
  const row=document.getElementById('stories-row');
  const authors=[...new Map(allPosts.map(p=>[p.author_id,p])).values()].slice(0,8);
  const myHtml=`<div class="story-wrap" onclick="requireAuth(openPostModal)">
    <div class="story-ring you"><div class="story-inner" id="my-story-av">${currentUser?getInitials(currentUser.display_name||currentUser.username):'+'}
      <div class="story-add-btn">+</div></div></div>
    <div class="story-name">Your Story</div></div>`;
  const othersHtml=authors.filter(p=>!currentUser||p.author_id!==currentUser.id).map(p=>{
    const init=getInitials(p.author_name||p.author_username||'?');
    const bg=gradColor(p.author_username||'x');
    return `<div class="story-wrap" onclick="markSeen(this)">
      <div class="story-ring active"><div class="story-inner" style="background:${bg.includes('linear')?'var(--card2)':bg}">${init}</div></div>
      <div class="story-name">${(p.author_name||p.author_username||'User').split(' ')[0]}</div></div>`;
  }).join('');
  row.innerHTML=myHtml+othersHtml;
}

// ── POST ACTIONS ──
function togglePostMenu(id,btn){
  document.querySelectorAll('.post-menu-dropdown').forEach(d=>{if(d.id!=='menu-'+id)d.style.display='none';});
  const m=document.getElementById('menu-'+id);
  if(m)m.style.display=m.style.display==='none'?'block':'none';
  document.addEventListener('click',function handler(e){
    if(!btn.contains(e.target)){m.style.display='none';document.removeEventListener('click',handler);}
  },{once:false});
}
async function toggleLike(id){
  if(!currentUser){openAuth();return;}
  const post=allPosts.find(p=>p.id===id);
  if(!post)return;
  const liked=post.liked_by&&post.liked_by.includes(currentUser.id);
  // Optimistic update
  const btn=document.getElementById('like-btn-'+id);
  const cnt=document.getElementById('like-count-'+id);
  if(liked){
    post.like_count=Math.max(0,(post.like_count||1)-1);
    post.liked_by=post.liked_by.filter(x=>x!==currentUser.id);
    btn.classList.remove('liked');
  } else {
    post.like_count=(post.like_count||0)+1;
    post.liked_by=[...(post.liked_by||[]),currentUser.id];
    btn.classList.add('liked');
  }
  if(cnt)cnt.textContent=post.like_count;
  const r=await apiFetch('/api/posts/'+id+'/like',{method:'POST'});
  if(r){
    post.like_count=r.like_count||post.like_count;
    if(cnt)cnt.textContent=post.like_count;
    refreshScorecard();
    updateQuickStats();
  }
}
async function deletePost(id,el){
  if(!confirm('Delete this post?'))return;
  const r=await apiFetch('/api/posts/'+id,{method:'DELETE'});
  if(r!==null||r===null){
    allPosts=allPosts.filter(p=>p.id!==id);
    document.getElementById('post-'+id)?.remove();
    showToast('Post deleted');
    if(allPosts.length===0)document.getElementById('feed-empty').style.display='block';
    updateQuickStats();
    refreshScorecard();
  }
}
function reportPost(id){showToast('Post reported — thank you');}
function markSeen(el){
  const r=el.querySelector('.story-ring');
  if(r){r.classList.remove('active');r.classList.add('seen');}
}
function switchFeedTab(btn,tab){
  document.querySelectorAll('.htab').forEach(t=>t.classList.remove('on'));
  btn.classList.add('on');
  document.getElementById('reel').style.display=tab==='grid'?'none':'flex';
  document.getElementById('grid-view').style.display=tab==='grid'?'block':'none';
  if(tab==='grid')renderGrid();
}
function renderGrid(){
  const grid=document.getElementById('grid-posts');
  grid.innerHTML=allPosts.filter(p=>p.media_url).map(p=>{
    const media=p.media_type==='video'?
      `<video src="${p.media_url}" preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`:
      `<img src="${p.media_url}" alt="post" style="width:100%;height:100%;object-fit:cover">`;
    return `<div class="grid-item" onclick="showToast('${(p.caption||'').substring(0,40)}')">
      ${media}
      <div class="grid-overlay"><span>❤️ ${p.like_count||0}</span><span>💬 ${p.comment_count||0}</span></div>
    </div>`;
  }).join('');
}

// ── POST MODAL ──
function openPostModal(){
  document.getElementById('post-overlay').style.display='flex';
  document.getElementById('post-caption').focus();
}
function closePostModal(){
  document.getElementById('post-overlay').style.display='none';
  document.getElementById('post-caption').value='';
  clearMedia();
  document.getElementById('post-event-tag').value='';
}
function insertEmoji(em){
  const ta=document.getElementById('post-caption');
  const pos=ta.selectionStart;
  ta.value=ta.value.slice(0,pos)+em+ta.value.slice(pos);
  ta.selectionStart=ta.selectionEnd=pos+em.length;
  ta.focus();
}
function handleMediaSelect(inp){
  const file=inp.files[0];
  if(!file)return;
  selectedMedia=file;
  const isVideo=file.type.startsWith('video');
  const preview=document.getElementById('media-preview');
  const dropZone=document.getElementById('media-drop-zone');
  const url=URL.createObjectURL(file);
  preview.innerHTML=`<button onclick="clearMedia()" style="position:absolute;top:.5rem;right:.5rem;background:rgba(0,0,0,.7);border:none;color:#fff;width:24px;height:24px;border-radius:50%;cursor:pointer;font-size:.7rem;z-index:2">✕</button>${isVideo?`<video src="${url}" controls style="width:100%;max-height:220px;object-fit:cover;display:block;border-radius:12px"></video>`:`<img src="${url}" style="width:100%;max-height:220px;object-fit:cover;display:block;border-radius:12px">`}`;
  preview.style.display='block';
  dropZone.style.display='none';
}
function clearMedia(){
  selectedMedia=null;mediaPublicId=null;
  document.getElementById('media-preview').style.display='none';
  document.getElementById('media-preview').innerHTML='';
  document.getElementById('media-drop-zone').style.display='block';
  document.getElementById('media-file').value='';
  document.getElementById('upload-progress').style.display='none';
}
async function submitPost(){
  if(!currentUser){openAuth();return;}
  const caption=document.getElementById('post-caption').value.trim();
  const eventTag=document.getElementById('post-event-tag').value;
  if(!caption&&!selectedMedia){showToast('Please write something or add media');return;}
  const btn=document.getElementById('post-submit-btn');
  btn.textContent='Posting...';btn.disabled=true;
  let mediaUrl=null,mediaType=null;
  if(selectedMedia){
    const prog=document.getElementById('upload-progress');
    const bar=document.getElementById('upload-bar');
    const status=document.getElementById('upload-status');
    prog.style.display='block';
    // Try Cloudinary upload
    const cloudName=window._cloudName||null;
    const uploadPreset=window._uploadPreset||null;
    if(cloudName&&uploadPreset){
      try{
        const fd=new FormData();
        fd.append('file',selectedMedia);
        fd.append('upload_preset',uploadPreset);
        const isVideo=selectedMedia.type.startsWith('video');
        const endpoint=`https://api.cloudinary.com/v1_1/${cloudName}/${isVideo?'video':'image'}/upload`;
        // Fake progress
        let pct=0;
        const pi=setInterval(()=>{pct=Math.min(pct+15,85);bar.style.width=pct+'%';},300);
        status.textContent='Uploading media...';
        const r=await fetch(endpoint,{method:'POST',body:fd});
        clearInterval(pi);
        const d=await r.json();
        if(d.secure_url){
          mediaUrl=d.secure_url;
          mediaType=selectedMedia.type.startsWith('video')?'video':'image';
          mediaPublicId=d.public_id;
          bar.style.width='100%';
          status.textContent='Upload complete!';
        }
      }catch(e){
        status.textContent='Media upload failed — posting without media';
      }
    } else {
      // No Cloudinary configured — skip media
      bar.style.width='100%';
      status.textContent='Media storage not configured — posting without media';
      await new Promise(r=>setTimeout(r,800));
    }
  }
  const body={caption,event_tag:eventTag||null};
  if(mediaUrl){body.media_url=mediaUrl;body.media_type=mediaType;body.media_public_id=mediaPublicId;}
  const r=await apiFetch('/api/posts',{method:'POST',body:JSON.stringify(body)});
  if(r&&r.id){
    allPosts=[r,...allPosts];
    renderFeed();
    buildStories();
    updateQuickStats();
    refreshScorecard();
    renderLeaderboard();
    closePostModal();
    showToast('Posted! +'+r.points_value+' pts');
  } else {
    showToast('Failed to post — please try again');
  }
  btn.textContent='Post';btn.disabled=false;
}

// ── QUICK STATS ──
function updateQuickStats(){
  const postCount=allPosts.length;
  const likeTotal=allPosts.reduce((s,p)=>s+(p.like_count||0),0);
  const uniqueAuthors=new Set(allPosts.map(p=>p.author_id)).size;
  document.getElementById('qs-posts').textContent=postCount;
  document.getElementById('qs-likes').textContent=likeTotal;
  document.getElementById('qs-members').textContent=uniqueAuthors;
  document.getElementById('qs-score').textContent=currentUser?(currentUser.influence_score||0):'—';
}

// ── LEADERBOARD ──
async function renderLeaderboard(){
  const r=await apiFetch('/api/leaderboard');
  const users=(r&&Array.isArray(r))?r:[];
  // Widget
  const wList=document.getElementById('lb-widget-list');
  if(users.length===0){wList.innerHTML='<div style="text-align:center;padding:1.5rem;color:var(--muted);font-size:.78rem">No users yet — be the first to join!</div>';return;}
  wList.innerHTML=users.slice(0,8).map((u,i)=>{
    const bg=gradColor(u.username);
    return `<div class="lb-widget-item">
      <div class="lb-w-num">${i===0?'🥇':i===1?'🥈':i===2?'🥉':i+1}</div>
      <div class="lb-w-av" style="background:${bg}">${getInitials(u.display_name||u.username)}</div>
      <div class="lb-w-name">${u.display_name||u.username}</div>
      <div class="lb-w-pts">${(u.influence_score||0).toLocaleString()}</div>
    </div>`;
  }).join('');
  // Podium top 3
  const top3=users.slice(0,3);
  const podium=document.getElementById('lb-podium');
  if(podium&&top3.length>0){
    const order=[1,0,2];// silver center-left, gold center, bronze center-right
    const heights=['70px','100px','55px'];
    const sizes=['52px','64px','48px'];
    podium.innerHTML=order.map(i=>{
      if(!top3[i])return '';
      const u=top3[i];
      const bg=gradColor(u.username);
      const ht=heights[i];
      const sz=sizes[i];
      const tier=getTier(u.influence_score||0);
      return `<div class="lb-pedestal">
        <div class="lb-ped-av" style="width:${sz};height:${sz};background:${bg};font-size:${i===0?'.9rem':'.75rem'}">${getInitials(u.display_name||u.username)}</div>
        <div class="lb-ped-rank" style="font-size:${i===0?'1.4rem':'1.1rem'}">${i===0?'🥇':i===1?'🥈':'🥉'}</div>
        <div class="lb-ped-name" style="max-width:80px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${u.display_name||u.username}</div>
        <div class="lb-ped-pts">${(u.influence_score||0).toLocaleString()} pts</div>
        <div class="lb-ped-block" style="height:${ht};background:rgba(255,215,0,${i===0?.15:.07});border:1px solid rgba(255,215,0,${i===0?.25:.1});">${i===0?'👑':i===1?'★':'☆'}</div>
      </div>`;
    }).join('');
  }
  // Full list
  const fullList=document.getElementById('lb-full-list');
  if(fullList){
    const myId=currentUser?.id;
    fullList.innerHTML=users.map((u,i)=>{
      const isMe=myId&&u.id===myId;
      const bg=gradColor(u.username);
      const tierColor=getTier(u.influence_score||0).color;
      const maxScore=users[0]?.influence_score||1;
      const pct=Math.round((u.influence_score||0)/maxScore*100);
      return `<div class="lb-row ${isMe?'you-row':''}">
        <div class="lb-num ${isMe?'y':i<3?'top3':''}">${i<3?['🥇','🥈','🥉'][i]:i+1}</div>
        <div class="lb-av" style="background:${bg}">${getInitials(u.display_name||u.username)}</div>
        <div class="lb-info"><div class="lb-name">${u.display_name||u.username}${isMe?' (you)':''}</div><div class="lb-sub">${getTier(u.influence_score||0).name} · ${u.city||'—'}</div></div>
        <div class="lb-score-bar"><div class="lb-score-fill" style="width:${pct}%;background:${tierColor}"></div></div>
        <div class="lb-right">
          <div class="lb-pts ${isMe?'you':''}">${(u.influence_score||0).toLocaleString()}</div>
          <div class="lb-delta up">▲</div>
        </div>
      </div>`;
    }).join('');
    if(users.length===0)fullList.innerHTML='<div style="text-align:center;padding:3rem;color:var(--muted);font-size:.8rem">No community members yet</div>';
  }
}
function filterLb(btn,type){
  document.querySelectorAll('.lb-fil').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  renderLeaderboard();
}

// ── SCORECARD ──
function refreshScorecard(){
  if(!currentUser){
    document.getElementById('scorecard-auth-msg').style.display='block';
    document.getElementById('scorecard-data').style.display='none';
    return;
  }
  document.getElementById('scorecard-auth-msg').style.display='none';
  document.getElementById('scorecard-data').style.display='flex';
  document.getElementById('scorecard-data').style.flexDirection='column';
  document.getElementById('scorecard-data').style.gap='1.2rem';
  const score=currentUser.influence_score||0;
  const tier=getTier(score);
  const nextTier=TIERS[TIERS.indexOf(tier)+1];
  document.getElementById('sc-score').textContent=score.toLocaleString();
  document.getElementById('sc-tier-name').textContent=tier.name;
  document.getElementById('sc-display-name').textContent=currentUser.display_name||currentUser.username||'You';
  if(nextTier){
    const pct=Math.round((score-tier.min)/(nextTier.min-tier.min)*100);
    const rem=nextTier.min-score;
    document.getElementById('sc-next-lbl').textContent=rem.toLocaleString()+' pts to '+nextTier.name+' tier';
    document.getElementById('sc-prog').style.width=pct+'%';
    document.getElementById('sc-prog-pct').textContent=pct+'%';
    const offset=345-(345*pct/100);
    document.getElementById('sc-ring').style.strokeDashoffset=offset;
  } else {
    document.getElementById('sc-next-lbl').textContent='Maximum tier reached!';
    document.getElementById('sc-prog').style.width='100%';
    document.getElementById('sc-prog-pct').textContent='100%';
    document.getElementById('sc-ring').style.strokeDashoffset=0;
  }
  const myPosts=allPosts.filter(p=>p.author_id===currentUser.id);
  const myLikes=myPosts.reduce((s,p)=>s+(p.like_count||0),0);
  document.getElementById('sc-posts-count').textContent=myPosts.length;
  document.getElementById('sc-likes-received').textContent=myLikes;
  // Rank
  apiFetch('/api/leaderboard').then(users=>{
    if(users&&Array.isArray(users)){
      const idx=users.findIndex(u=>u.id===currentUser.id);
      document.getElementById('sc-rank').textContent=idx>=0?('#'+(idx+1)):'#—';
    }
  });
  // Category breakdown
  const postPts=myPosts.length*100;
  const likePts=myLikes*10;
  const evPts=registeredEvents.length*200;
  const spPts=sponsors.filter(s=>s.status==='complete').length*500;
  const total=Math.max(score,1);
  document.getElementById('cat-posts-count').textContent=myPosts.length+' posts';
  document.getElementById('cat-posts-pts').textContent=postPts;
  document.getElementById('cat-posts-bar').style.width=Math.min(100,Math.round(postPts/total*100))+'%';
  document.getElementById('cat-likes-count').textContent=myLikes+' likes';
  document.getElementById('cat-likes-pts').textContent=likePts;
  document.getElementById('cat-likes-bar').style.width=Math.min(100,Math.round(likePts/total*100))+'%';
  document.getElementById('cat-events-count').textContent=registeredEvents.length+' events';
  document.getElementById('cat-events-pts').textContent=evPts;
  document.getElementById('cat-events-bar').style.width=Math.min(100,Math.round(evPts/total*100))+'%';
  document.getElementById('cat-sponsors-count').textContent=sponsors.filter(s=>s.status==='complete').length+' deals';
  document.getElementById('cat-sponsors-pts').textContent=spPts;
  document.getElementById('cat-sponsors-bar').style.width=Math.min(100,Math.round(spPts/total*100))+'%';
  // Activity log
  const log=document.getElementById('activity-log');
  const activities=[];
  myPosts.slice(0,5).forEach(p=>activities.push({icon:'📝',desc:'Posted: '+((p.caption||'').substring(0,35)+'...'),time:p.created_at,pts:100}));
  myPosts.filter(p=>p.like_count>0).slice(0,3).forEach(p=>activities.push({icon:'❤️',desc:'Your post got '+p.like_count+' likes',time:p.created_at,pts:p.like_count*10}));
  registeredEvents.slice(0,3).forEach(e=>activities.push({icon:'🎪',desc:'Registered for '+e.title,time:Date.now(),pts:200}));
  activities.sort((a,b)=>(b.time||0)-(a.time||0));
  if(activities.length===0){
    log.innerHTML='<div style="text-align:center;padding:1.5rem;color:var(--muted);font-size:.78rem">No activity yet — start posting!</div>';
  } else {
    log.innerHTML=activities.slice(0,8).map(a=>`<div class="activity-item">
      <div class="activity-icon" style="background:var(--card2)">${a.icon}</div>
      <div class="activity-info"><div class="activity-desc">${a.desc}</div><div class="activity-time">${timeAgo(a.time||Date.now())}</div></div>
      <div class="activity-pts">+${a.pts}</div>
    </div>`).join('');
  }
  // Update events score bar
  updateEventsScoreBar();
}

// ── EVENTS ──
const EVENTS_DATA=[
  {id:1,emoji:'🎤',title:'Brand Creator Summit NYC',date:'Apr 12, 2026',location:'SoHo Grand, NYC',type:'Conference',pts:500,badge:'eb-hot',badgeText:'HOT',color:'rgba(255,60,172,.12)',vip:false,capacity:200,registered:147},
  {id:2,emoji:'🌴',title:'Miami Influence Week',date:'May 3–7, 2026',location:'Faena Hotel, Miami',type:'Multi-Day',pts:800,badge:'eb-gold',badgeText:'VIP',color:'rgba(255,215,0,.1)',vip:true,capacity:50,registered:38},
  {id:3,emoji:'🎬',title:'LA Content Expo',date:'May 22, 2026',location:'Petersen Automotive, LA',type:'Expo',pts:350,badge:'eb-lav',badgeText:'OPEN',color:'rgba(200,180,255,.1)',vip:false,capacity:500,registered:312},
  {id:4,emoji:'🏙️',title:'Chicago Creator Con',date:'Jun 6, 2026',location:'Navy Pier, Chicago',type:'Convention',pts:400,badge:'eb-mint',badgeText:'NEW',color:'rgba(0,245,196,.08)',vip:false,capacity:300,registered:89},
  {id:5,emoji:'✨',title:'Vegas Luxury Brand Week',date:'Jun 19–21, 2026',location:'Wynn Resort, Las Vegas',type:'Multi-Day',pts:1000,badge:'eb-gold',badgeText:'VIP',color:'rgba(255,215,0,.1)',vip:true,capacity:30,registered:22},
  {id:6,emoji:'🌊',title:'Miami Beach Influencer Day',date:'Jul 4, 2026',location:'South Beach, Miami',type:'Outdoor',pts:250,badge:'eb-mint',badgeText:'FREE',color:'rgba(0,245,196,.08)',vip:false,capacity:1000,registered:456},
];
let filteredEvents=[...EVENTS_DATA];
let eventsSearchTerm='';
let eventsFilter='all';

function renderEvents(){
  const grid=document.getElementById('events-grid');
  document.getElementById('ev-loading').remove?.call(document.getElementById('ev-loading'));
  const userScore=currentUser?.influence_score||0;
  let list=EVENTS_DATA.filter(e=>{
    if(eventsFilter==='open'&&registeredEvents.includes(e.id))return false;
    if(eventsFilter==='booked'&&!registeredEvents.includes(e.id))return false;
    if(eventsFilter==='vip'&&!e.vip)return false;
    if(eventsSearchTerm&&!e.title.toLowerCase().includes(eventsSearchTerm.toLowerCase()))return false;
    return true;
  });
  if(list.length===0){
    grid.innerHTML='<div style="grid-column:1/-1;text-align:center;padding:3rem;color:var(--muted)">No events found</div>';
    return;
  }
  grid.innerHTML=list.map(e=>{
    const booked=registeredEvents.includes(e.id);
    const locked=e.vip&&userScore<500&&!booked;
    const pct=Math.round(e.registered/e.capacity*100);
    return `<div class="ecard ${booked?'booked':''} ${locked?'vip-locked':''}" style="background:var(--card)">
      <div class="ecard-img" style="background:${e.color}">
        ${e.emoji}
        <div class="ecard-badges">
          <span class="ebadge ${e.badge}">${e.badgeText}</span>
          ${locked?'<span class="ebadge" style="background:rgba(0,0,0,.7);color:var(--muted)">🔒 500pts</span>':''}
          ${booked?'<span class="ebadge eb-mint">✓ Registered</span>':''}
        </div>
      </div>
      <div class="ecard-body">
        <div class="ecard-title">${e.title}</div>
        <div class="ecard-meta">
          <span>📅 ${e.date}</span>
          <span>📍 ${e.location}</span>
          <span>👥 ${e.registered}/${e.capacity} spots · ${pct}% full</span>
        </div>
        <div class="ecard-footer">
          <div class="ecard-pts">+${e.pts} pts</div>
          <button class="ecard-btn ${booked?'booked':locked?'locked':'reg'}" onclick="${booked?'cancelEvent('+e.id+',this)':locked?'showToast(\'Reach 500 pts to unlock VIP events\')':'registerEvent('+e.id+',this)'}">
            ${booked?'✓ Registered':locked?'🔒 VIP':'Register →'}
          </button>
        </div>
      </div>
    </div>`;
  }).join('');
  updateEventStats();
}
function registerEvent(id,btn){
  if(!currentUser){openAuth();return;}
  if(!registeredEvents.includes(id)){
    registeredEvents.push(id);
    localStorage.setItem('synf_events',JSON.stringify(registeredEvents));
  }
  renderEvents();
  refreshScorecard();
  showToast('Registered! +200 pts earned');
  document.getElementById('badge-events').textContent=registeredEvents.length;
}
function cancelEvent(id,btn){
  registeredEvents=registeredEvents.filter(x=>x!==id);
  localStorage.setItem('synf_events',JSON.stringify(registeredEvents));
  renderEvents();
  refreshScorecard();
  showToast('Registration cancelled');
  document.getElementById('badge-events').textContent=registeredEvents.length;
}
function updateEventStats(){
  document.getElementById('ev-stat-reg').textContent=registeredEvents.length;
  document.getElementById('ev-stat-pts').textContent=(registeredEvents.length*200).toLocaleString();
}
function updateEventsScoreBar(){
  const score=currentUser?.influence_score||0;
  document.getElementById('ev-score-val').textContent=score+' pts';
  document.getElementById('ev-score-bar').style.width=Math.min(100,Math.round(score/500*100))+'%';
}
function filterEvents(btn,type){
  document.querySelectorAll('#panel-events .fchip').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  eventsFilter=type;
  renderEvents();
}
function searchEvents(val){eventsSearchTerm=val;renderEvents();}
function switchEventsView(btn,view){
  document.querySelectorAll('#panel-events .vtab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  const grid=document.getElementById('events-grid');
  if(view==='list'){grid.style.gridTemplateColumns='1fr';}
  else{grid.style.gridTemplateColumns='repeat(auto-fill,minmax(265px,1fr))';}
}

// ── SPONSORS ──
const BRANDS_DATA=[
  {id:1,name:'Glossier',cat:'Beauty',logo:'G',color:'rgba(255,192,203,.2)',ask:'UGC posts + story mentions',est:'$2,000–$4,000',match:92},
  {id:2,name:'Nike',cat:'Sportswear',logo:'N',color:'rgba(0,0,0,.3)',ask:'Lifestyle content + events',est:'$5,000–$15,000',match:78},
  {id:3,name:'Revolve',cat:'Fashion',logo:'R',color:'rgba(255,60,172,.15)',ask:'Outfit posts + hauls',est:'$1,500–$3,500',match:88},
  {id:4,name:'Liquid IV',cat:'Wellness',logo:'L',color:'rgba(0,245,196,.1)',ask:'Lifestyle integration',est:'$800–$2,000',match:85},
  {id:5,name:'Bumble',cat:'Tech/App',logo:'B',color:'rgba(255,215,0,.12)',ask:'Dating + lifestyle content',est:'$2,000–$6,000',match:71},
  {id:6,name:'Fenty Beauty',cat:'Beauty',logo:'F',color:'rgba(200,180,255,.15)',ask:'Makeup tutorials',est:'$3,000–$8,000',match:94},
];
function renderBrands(){
  const grid=document.getElementById('brands-grid');
  if(!grid)return;
  grid.innerHTML=BRANDS_DATA.map(b=>`<div class="brand-card" onclick="inquireBrand('${b.name}')">
    <div style="display:flex;align-items:center;gap:.8rem;margin-bottom:.8rem">
      <div style="width:44px;height:44px;border-radius:12px;background:${b.color};border:1px solid var(--border);display:flex;align-items:center;justify-content:center;font-family:'Syne',sans-serif;font-weight:800;font-size:.85rem;flex-shrink:0">${b.logo}</div>
      <div>
        <div style="font-family:'Syne',sans-serif;font-weight:800;font-size:.85rem">${b.name}</div>
        <div style="font-size:.68rem;color:var(--muted)">${b.cat}</div>
      </div>
      <div style="margin-left:auto;font-size:.72rem;color:var(--mint);font-weight:600">${b.match}% match</div>
    </div>
    <div style="font-size:.75rem;color:var(--muted);margin-bottom:.6rem">${b.ask}</div>
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div style="font-family:'Syne',sans-serif;font-size:.9rem;font-weight:800">${b.est}</div>
      <button class="ecard-btn reg" onclick="inquireBrand('${b.name}');event.stopPropagation()">Inquire →</button>
    </div>
  </div>`).join('');
}
function inquireBrand(name){
  if(!currentUser){openAuth();return;}
  const newSp={id:Date.now(),brand:name,status:'pending',value:'TBD',created:Date.now()};
  sponsors=[newSp,...sponsors];
  localStorage.setItem('synf_sponsors',JSON.stringify(sponsors));
  renderSponsorPipeline();
  updateSponsorStats();
  showToast('Inquiry sent to '+name+' — expect a reply within 3–5 days');
  document.getElementById('badge-sponsors').textContent=sponsors.filter(s=>s.status==='pending').length||'';
}
function openSponsorInquiry(){
  const name=prompt('Enter brand name to inquire:');
  if(name)inquireBrand(name.trim());
}
function renderSponsorPipeline(){
  const list=document.getElementById('sponsors-list');
  if(sponsors.length===0){
    list.innerHTML='<div style="text-align:center;padding:3rem;color:var(--muted)"><div style="font-size:2rem;margin-bottom:.6rem">💼</div><div style="font-family:\'Syne\',sans-serif;font-size:.9rem;font-weight:800;margin-bottom:.4rem;color:var(--txt)">No sponsor deals yet</div><div style="font-size:.78rem;margin-bottom:1rem">Reach out to brands or wait for inquiries</div><button class="btn-hot" onclick="switchSponsorsView(document.querySelectorAll(\'.vtab\')[1],\'discover\')">Discover Brands</button></div>';
    return;
  }
  list.innerHTML=sponsors.map(s=>{
    const statusClass={'active':'status-active','pending':'status-pending','complete':'status-complete'}[s.status]||'status-pending';
    const statusText={'active':'Active','pending':'Pending','complete':'Complete'}[s.status]||'Pending';
    return `<div class="sp-card ${s.status==='active'?'active':''}">
      <div class="sp-top">
        <div class="sp-logo" style="background:rgba(255,60,172,.15)">${(s.brand||'?').substring(0,2).toUpperCase()}</div>
        <div class="sp-info">
          <div class="sp-company">${s.brand||'Brand'}</div>
          <div class="sp-cat">Sponsorship Deal</div>
        </div>
        <span class="sp-status-pill ${statusClass}">${statusText}</span>
      </div>
      <div class="sp-row">
        <div><div class="sp-val">${s.value||'TBD'}</div><div class="sp-meta">Deal value</div></div>
        <div class="sp-actions">
          <button class="sp-act-btn" onclick="updateSponsorStatus(${s.id},'active')">Mark Active</button>
          <button class="sp-act-btn" onclick="updateSponsorStatus(${s.id},'complete')">Complete</button>
          <button class="sp-act-btn" onclick="removeSponsor(${s.id})" style="color:rgba(255,60,172,.7)">Remove</button>
        </div>
      </div>
    </div>`;
  }).join('');
  updateSponsorStats();
}
function updateSponsorStatus(id,status){
  const sp=sponsors.find(s=>s.id===id);
  if(sp){sp.status=status;localStorage.setItem('synf_sponsors',JSON.stringify(sponsors));renderSponsorPipeline();refreshScorecard();showToast('Deal updated');}
}
function removeSponsor(id){
  sponsors=sponsors.filter(s=>s.id!==id);
  localStorage.setItem('synf_sponsors',JSON.stringify(sponsors));
  renderSponsorPipeline();
  updateSponsorStats();
}
function updateSponsorStats(){
  document.getElementById('sp-stat-active').textContent=sponsors.filter(s=>s.status==='active').length;
  document.getElementById('sp-stat-pending').textContent=sponsors.filter(s=>s.status==='pending').length;
  document.getElementById('sp-stat-done').textContent=sponsors.filter(s=>s.status==='complete').length;
  document.getElementById('sp-stat-value').textContent='$'+sponsors.filter(s=>s.status!=='pending').length*2000;
  document.getElementById('sp-stat-cpe').textContent=sponsors.length>0?'$0.08':'—';
  document.getElementById('badge-sponsors').textContent=sponsors.filter(s=>s.status==='pending').length||'';
}
function switchSponsorsView(btn,view){
  document.querySelectorAll('#panel-sponsors .vtab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  document.getElementById('sp-view-pipeline').style.display=view==='pipeline'?'block':'none';
  document.getElementById('sp-view-discover').style.display=view==='discover'?'block':'none';
  document.getElementById('sp-view-analytics').style.display=view==='analytics'?'block':'none';
  if(view==='pipeline')renderSponsorPipeline();
}

// ── CRM ──
const PLATFORMS=[
  {id:'tt',name:'TikTok',handle:'@synfluencer',color:'#ff0050',ico:'🎵',followers:'142K',growth:'+8.2%',live:true},
  {id:'ig',name:'Instagram',handle:'@synfluencer',color:'#E1306C',ico:'📸',followers:'89K',growth:'+4.1%',live:true},
  {id:'yt',name:'YouTube',handle:'@synfluencer',color:'#FF0000',ico:'▶️',followers:'34K',growth:'+2.8%',live:true},
  {id:'tw',name:'Twitter/X',handle:'@synfluencer',color:'#1DA1F2',ico:'🐦',followers:'28K',growth:'+1.5%',live:false},
  {id:'li',name:'LinkedIn',handle:'@synfluencer',color:'#0077B5',ico:'💼',followers:'12K',growth:'+6.0%',live:true},
  {id:'pi',name:'Pinterest',handle:'@synfluencer',color:'#E60023',ico:'📌',followers:'8K',growth:'+0.8%',live:false},
];
function initCRMPlatforms(){
  const grid=document.getElementById('crm-platforms');
  if(!grid)return;
  grid.innerHTML=PLATFORMS.map(p=>`<div class="pc" style="border-color:${p.live?'rgba(0,245,196,.18)':'var(--border)'}">
    <div class="pc-top">
      <div class="pc-ico" style="background:${p.color}20;font-size:.85rem">${p.ico}</div>
      <div class="${p.live?'dot-live':'dot-warn'}"></div>
    </div>
    <div class="pc-name">${p.name}</div>
    <div class="pc-handle">${p.handle}</div>
    <div class="pc-num">${p.followers}</div>
    <div class="pc-grow ${p.live?'gup':'gwarn'}">${p.growth} this week</div>
  </div>`).join('');
  // Compose toggles
  const tog=document.getElementById('crm-plat-toggles');
  if(tog)tog.innerHTML=PLATFORMS.map(p=>`<div class="ptog" style="border-color:${p.color};background:${p.color}20" title="${p.name}" onclick="this.classList.toggle('off')">${p.ico}</div>`).join('');
  // Overview stats
  document.getElementById('crm-total-followers').textContent='313K';
  document.getElementById('crm-avg-eng').textContent='5.8%';
  document.getElementById('crm-best-plat').textContent='TikTok';
  document.getElementById('crm-weekly-posts').textContent='12';
  // Pipeline
  renderPipeline();
  // Tasks
  renderTasks();
  renderCRMInbox();
}
function switchCRM(btn,sec){
  document.querySelectorAll('#panel-crm .btn-ghost').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  document.getElementById('crm-'+sec)?.classList.add('active');
}
function aiSuggestContent(){
  const suggestions=['🔥 Just dropped something big — stay tuned #creator #exclusive','✨ The secret to growing your influence: authenticity. Here\'s what worked for me...','📊 6 months ago I had 0 followers. Here\'s exactly how I got to where I am today.'];
  document.getElementById('crm-caption').value=suggestions[Math.floor(Math.random()*suggestions.length)];
  showToast('AI suggestion applied');
}
function scheduleContent(){
  const cap=document.getElementById('crm-caption').value.trim();
  if(!cap){showToast('Write your content first');return;}
  if(!currentUser){openAuth();return;}
  const item={id:Date.now(),caption:cap,status:'scheduled',platform:'TikTok, Instagram',date:new Date(Date.now()+86400000).toLocaleDateString()};
  pipelineItems=[item,...pipelineItems];
  localStorage.setItem('synf_pipeline',JSON.stringify(pipelineItems));
  renderPipeline();
  document.getElementById('crm-caption').value='';
  showToast('Scheduled for tomorrow');
}
function postContent(){
  const cap=document.getElementById('crm-caption').value.trim();
  if(!cap){showToast('Write your content first');return;}
  if(!currentUser){openAuth();return;}
  showToast('Posted across selected platforms!');
  document.getElementById('crm-caption').value='';
}
function addPipelineItem(){
  const cap=prompt('Enter content caption:');
  if(!cap)return;
  const item={id:Date.now(),caption:cap,status:'draft',platform:'TikTok',date:'Draft'};
  pipelineItems=[item,...pipelineItems];
  localStorage.setItem('synf_pipeline',JSON.stringify(pipelineItems));
  renderPipeline();
}
function renderPipeline(){
  const list=document.getElementById('pipeline-list');
  if(pipelineItems.length===0){list.innerHTML='<div style="color:var(--muted);font-size:.78rem;text-align:center;padding:2rem">No content in pipeline. Add your first piece.</div>';return;}
  list.innerHTML=pipelineItems.map(item=>{
    const statusColor={'draft':'var(--muted)','scheduled':'var(--lav)','published':'var(--mint)'}[item.status]||'var(--muted)';
    return `<div class="post-item">
      <div class="post-plat" style="background:rgba(255,60,172,.15)">📱</div>
      <div class="post-info">
        <div class="post-cap">${item.caption}</div>
        <div class="post-meta"><span>${item.platform}</span><span>${item.date}</span><span style="color:${statusColor}">${item.status}</span></div>
      </div>
      <div class="post-acts-sm">
        <button class="pa-btn" onclick="publishPipelineItem(${item.id})">Publish</button>
        <button class="pa-btn" onclick="deletePipelineItem(${item.id})" style="color:rgba(255,60,172,.7)">✕</button>
      </div>
    </div>`;
  }).join('');
}
function filterPipeline(btn,type){
  document.querySelectorAll('.pipe-tab').forEach(b=>b.classList.remove('on'));
  btn.classList.add('on');
}
function publishPipelineItem(id){
  const item=pipelineItems.find(p=>p.id===id);
  if(item){item.status='published';localStorage.setItem('synf_pipeline',JSON.stringify(pipelineItems));renderPipeline();showToast('Published!');}
}
function deletePipelineItem(id){
  pipelineItems=pipelineItems.filter(p=>p.id!==id);
  localStorage.setItem('synf_pipeline',JSON.stringify(pipelineItems));
  renderPipeline();
}
function addTask(){
  const text=prompt('Enter task:');
  if(!text)return;
  const task={id:Date.now(),text:text.trim(),done:false,due:'No due date'};
  tasks=[...tasks,task];
  localStorage.setItem('synf_tasks',JSON.stringify(tasks));
  renderTasks();
}
function renderTasks(){
  const list=document.getElementById('task-list');
  if(tasks.length===0){list.innerHTML='<div style="color:var(--muted);font-size:.78rem;text-align:center;padding:2rem">No tasks yet</div>';return;}
  list.innerHTML=tasks.map(t=>`<div class="task-item">
    <div class="task-check ${t.done?'done':''}" onclick="toggleTask(${t.id})">${t.done?'✓':''}</div>
    <div class="task-text ${t.done?'done':''}">${t.text}</div>
    <div class="task-due">${t.due}</div>
    <button class="pa-btn" onclick="deleteTask(${t.id})" style="color:rgba(255,60,172,.7)">✕</button>
  </div>`).join('');
}
function toggleTask(id){
  const t=tasks.find(x=>x.id===id);
  if(t){t.done=!t.done;localStorage.setItem('synf_tasks',JSON.stringify(tasks));renderTasks();}
}
function deleteTask(id){
  tasks=tasks.filter(x=>x.id!==id);
  localStorage.setItem('synf_tasks',JSON.stringify(tasks));
  renderTasks();
}
function renderCRMInbox(){
  const list=document.getElementById('dm-list');
  if(dmThreads.length===0){list.innerHTML='<div style="color:var(--muted);font-size:.78rem;padding:1rem;text-align:center">No messages yet</div>';return;}
  list.innerHTML=dmThreads.map(d=>`<div class="dm-item ${activeDM===d.id?'active':''}" onclick="openDMThread(${d.id})">
    <div class="dm-av" style="background:${gradColor(d.name)}">${getInitials(d.name)}</div>
    <div class="dm-info">
      <div class="dm-name">${d.name}</div>
      <div class="dm-prev">${d.messages.length>0?d.messages[d.messages.length-1].text.substring(0,28)+'...':'No messages'}</div>
    </div>
    <div style="display:flex;flex-direction:column;align-items:flex-end;gap:.3rem">
      <div class="dm-time">${timeAgo(d.updated||Date.now())}</div>
      ${d.unread?`<div class="un">${d.unread}</div>`:''}
    </div>
  </div>`).join('');
}
function openDMThread(id){
  activeDM=id;
  const thread=dmThreads.find(d=>d.id===id);
  if(!thread)return;
  thread.unread=0;
  localStorage.setItem('synf_dms',JSON.stringify(dmThreads));
  renderCRMInbox();
  const container=document.getElementById('dm-thread');
  container.innerHTML=`
    <div style="padding:.8rem 1rem;border-bottom:1px solid var(--border);display:flex;align-items:center;gap:.6rem;background:#0A0A0A;flex-shrink:0">
      <div class="dm-av" style="background:${gradColor(thread.name)}">${getInitials(thread.name)}</div>
      <div><div style="font-size:.82rem;font-weight:500">${thread.name}</div><div style="font-size:.68rem;color:var(--mint)">● Online</div></div>
    </div>
    <div class="dm-thread-msgs" id="thread-msgs">
      ${thread.messages.map(m=>`<div class="msg ${m.me?'me':'them'}">
        <div class="msg-bubble">${m.text}</div>
        <div class="msg-time">${timeAgo(m.ts||Date.now())}</div>
      </div>`).join('')}
    </div>
    <div class="dm-input-row">
      <input class="dm-input" id="dm-inp-${id}" placeholder="Type a message..." onkeydown="if(event.key==='Enter')sendDM(${id})">
      <button class="send-btn" onclick="sendDM(${id})">➤</button>
    </div>`;
  const msgs=document.getElementById('thread-msgs');
  if(msgs)msgs.scrollTop=msgs.scrollHeight;
}
function sendDM(id){
  const inp=document.getElementById('dm-inp-'+id);
  if(!inp||!inp.value.trim())return;
  const thread=dmThreads.find(d=>d.id===id);
  if(!thread)return;
  thread.messages.push({me:true,text:inp.value.trim(),ts:Date.now()});
  thread.updated=Date.now();
  localStorage.setItem('synf_dms',JSON.stringify(dmThreads));
  inp.value='';
  openDMThread(id);
}

// ── ANALYTICS ──
function loadAnalytics(){
  const myPosts=currentUser?allPosts.filter(p=>p.author_id===currentUser.id):[];
  const myLikes=myPosts.reduce((s,p)=>s+(p.like_count||0),0);
  document.getElementById('an-posts').textContent=myPosts.length;
  document.getElementById('an-likes').textContent=myLikes;
  document.getElementById('an-score').textContent=(currentUser?.influence_score||0).toLocaleString();
  // Rank
  if(currentUser){
    apiFetch('/api/leaderboard').then(users=>{
      if(users&&Array.isArray(users)){
        const idx=users.findIndex(u=>u.id===currentUser.id);
        document.getElementById('an-rank').textContent=idx>=0?('#'+(idx+1)):'—';
      }
    });
  } else {document.getElementById('an-rank').textContent='—';}
  // Top posts
  const topList=document.getElementById('top-posts-list');
  if(myPosts.length===0){
    topList.innerHTML='<div style="color:var(--muted);font-size:.8rem;text-align:center;padding:2rem">Sign in and start posting to see analytics</div>';
  } else {
    const sorted=[...myPosts].sort((a,b)=>(b.like_count||0)-(a.like_count||0));
    topList.innerHTML=sorted.slice(0,5).map((p,i)=>`<div style="display:flex;align-items:center;gap:.8rem;padding:.6rem 0;border-bottom:1px solid rgba(255,255,255,.04)">
      <div style="font-family:'Syne',sans-serif;font-weight:800;color:var(--muted);width:18px;text-align:center">${i+1}</div>
      <div style="flex:1;font-size:.78rem;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.caption||'[No caption]'}</div>
      <div style="font-size:.78rem;color:var(--hot);font-weight:600">❤️ ${p.like_count||0}</div>
    </div>`).join('');
  }
  // Timeline placeholder
  const timeline=document.getElementById('analytics-timeline');
  if(myPosts.length>0){
    timeline.innerHTML=`<div style="font-size:.78rem;color:var(--muted);text-align:center">Showing ${myPosts.length} posts · ${myLikes} total likes · ${(currentUser?.influence_score||0)} influence pts</div>`;
  }
}
