'use strict';
const PRIZES = __PRIZE_CATALOG__;
const RULES_VERSION = __RULES_VERSION__;
const TOTAL = PRIZES.reduce((n,p)=>n+p.count,0);
const $ = id => document.getElementById(id);
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const flower = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 3 39 24 61 32 39 39 32 61 24 39 3 32 24 24Z" fill="currentColor"/><path d="M32 18 36 28 46 32 36 36 32 46 28 36 18 32 28 28Z" fill="#fff2fc"/></svg>';
document.querySelectorAll('[data-flower]').forEach(el => el.innerHTML = flower);
const demo = location.pathname === '/preview' || location.pathname.startsWith('/preview/');
const empty = () => ({ total: TOTAL, remaining: TOTAL, winners: [], prizes: PRIZES.map(p => ({ ...p, remaining: p.count })) });
let state = demo ? empty() : null;
let tab = 'draw', selected = null, busy = false, result = null, attempt = null, connectionError = false, toastTimer;
let peelProgress = 0, peelPointer = null, peelCommitted = false;
function prizeVisual(p, extra = '', eager = false) { return p.image ? `<img class="prize-photo ${extra}" src="${esc(p.image)}" alt="${esc(p.name)}" loading="${eager?'eager':'lazy'}" decoding="async">` : `<span class="prize-emoji ${extra}" aria-hidden="true">${p.emoji}</span>`; }
const STORE = 'dasom-kuji-2027-attempt-v1';
const FLOW_STORE = 'dasom-kuji-agreement-v1-' + (demo ? 'demo' : 'live');
let currentStep = 'entry', acceptedName = '', acceptedRules = '', pendingName = '';
try { const saved = JSON.parse(sessionStorage.getItem(FLOW_STORE) ?? 'null'); if(saved?.rules === RULES_VERSION && typeof saved.name === 'string'){acceptedName=saved.name;acceptedRules=saved.rules;$('participant-name').value=acceptedName;} } catch {}
if (demo) { $('demo-banner').hidden = false; document.querySelector('.brand').href = '/preview'; $('auto-refresh').textContent = '체험 기록은 새로고침하면 초기화돼요.'; $('refresh-winners').hidden = true; }
function showError(message) { $('form-error').textContent = message; $('form-error').hidden = !message; }
function toast(message) { clearTimeout(toastTimer); $('toast').textContent = message; $('toast').hidden = false; toastTimer = setTimeout(() => $('toast').hidden = true, 3000); }
function normalizedName(value) {
  const name = value.normalize('NFKC').trim().replace(/\s+/gu,' ');
  return [...name].length >= 1 && [...name].length <= 16 && !/[\p{Cc}\p{Cf}<>]/u.test(name) ? name : null;
}
function hasConsent() { return acceptedRules === RULES_VERSION && !!acceptedName && normalizedName($('participant-name').value) === acceptedName; }
function clearConsent() { acceptedName='';acceptedRules='';try{sessionStorage.removeItem(FLOW_STORE);}catch{} }
function showJoinError(message) { $('join-error').textContent=message;$('join-error').hidden=!message; }
function stepFromPath() { const last=location.pathname.replace(/\/$/,'').split('/').pop();return last==='join'?'join':last==='draw'?'draw':'entry'; }
function setStep(next, mode='push', focus=true) {
  if(next==='draw'&&!result&&!hasConsent())next='join';
  currentStep=next;
  for(const step of ['entry','join','draw'])$('screen-'+step).hidden=step!==next;
  const index=['entry','join','draw'].indexOf(next);
  document.querySelectorAll('[data-step-indicator]').forEach(el=>{const i=['entry','join','draw'].indexOf(el.dataset.stepIndicator);if(i===index)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');el.classList.toggle('completed',i<index);});
  const base=demo?'/preview':'';const url=next==='entry'?(base||'/'):base+'/'+next;
  if(location.pathname!==url)history[mode==='replace'?'replaceState':'pushState']({step:next},'',url);
  if(focus){window.scrollTo({top:0,behavior:'instant'});const target=$(next==='entry'?'entry-heading':next==='join'?'join-heading':'draw-heading');target?.focus({preventScroll:true});}
}
function setTab(next, focus = false) {
  tab=next;
  document.querySelectorAll('[data-tab]').forEach(el=>{const active=el.dataset.tab===tab;el.setAttribute('aria-selected',String(active));el.tabIndex=active?0:-1;});
  $('panel-draw').hidden=tab!=='draw';$('panel-winners').hidden=tab!=='winners';
  if(focus)$('tab-'+tab).focus();
}
document.querySelectorAll('[data-tab]').forEach(el=>{
  el.addEventListener('click',()=>setTab(el.dataset.tab));
  el.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const ids=['draw','winners'];setTab(e.key==='Home'?'draw':e.key==='End'?'winners':ids[(ids.indexOf(tab)+1)%2],true);});
});
$('enter-button').addEventListener('click',()=>{if(result){setStep('draw');showResult();}else setStep(hasConsent()?'draw':'join');});
$('join-form').addEventListener('submit',e=>{
  e.preventDefault();showJoinError('');
  const name=normalizedName($('participant-name').value);
  if(!name){showJoinError('이름을 1~16자로 정확하게 적어 주세요.');$('participant-name').focus();return;}
  if(!state||state.remaining===0||connectionError){showJoinError(state?.remaining===0?'모든 쿠지가 소진되었어요.':'경품 정보를 확인한 뒤 다시 시도해 주세요.');return;}
  const key=value=>value.normalize('NFKC').replace(/\s/gu,'').toLocaleLowerCase('ko-KR');
  if(state.winners.some(w=>key(w.name)===key(name))){showJoinError('이미 참여한 이름입니다. 동명이인은 이름 뒤에 구분할 글자를 붙여 주세요.');return;}
  pendingName=name;$('participant-name').value=name;$('agreement-dialog').showModal();
});
$('agree-button').addEventListener('click',()=>{
  const name=normalizedName($('participant-name').value);if(!name||name!==pendingName){$('agreement-dialog').close();showJoinError('이름을 다시 확인해 주세요.');return;}
  acceptedName=name;acceptedRules=RULES_VERSION;try{sessionStorage.setItem(FLOW_STORE,JSON.stringify({name,rules:RULES_VERSION}));}catch{}
  $('agreement-dialog').close();selected=null;setTab('draw');setStep('draw');render();
});
$('agreement-dialog').addEventListener('click',e=>{if(e.target===$('agreement-dialog'))$('agreement-dialog').close();});
window.addEventListener('popstate',()=>setStep(stepFromPath(),'replace'));
function render() {
  $('remaining').textContent = state?.remaining ?? '–'; $('winner-count').textContent = state?.winners.length ?? 0;
  $('progress').innerHTML = Array.from({length:TOTAL},(_,i) => `<i class="${state && i >= state.remaining ? 'used' : ''}"></i>`).join('');
  $('progress').setAttribute('aria-label', `남은 쿠지 ${state?.remaining ?? '확인 중'}개`);
  const taken = new Set(state?.winners.map(w => w.envelope) ?? []);
  $('envelopes').innerHTML = Array.from({length:TOTAL}, (_,i) => { const n = i+1, used = taken.has(n), mine = result?.envelope === n, chosen = selected === n && !result;
    return `<button class="ticket ${chosen?'selected':''} ${used?'taken':''} ${mine?'mine':''}" data-envelope="${n}" aria-pressed="${selected === n}" aria-label="${n}번 쿠지${used ? mine ? ', 내 당첨 쿠지' : ', 추첨 완료' : ''}" ${used || busy || result || !state || attempt || state?.remaining===0 || !hasConsent() ? 'disabled' : ''}><span class="ticket-paper"><span class="ticket-stub">福</span><span class="ticket-mini-label">${String(n).padStart(2,'0')}</span><span class="ticket-mini-grip" aria-hidden="true">${used ? '✓' : '⋮'}</span></span>${chosen ? '<span class="selected-check" aria-hidden="true">✓</span>' : ''}</button>`;
  }).join('');
  $('prizes').innerHTML = (state?.prizes ?? PRIZES.map(p=>({...p,remaining:null}))).map(p=>`<article class="prize-card ${p.remaining===0?'exhausted':''}" aria-label="${p.grade}상 ${esc(p.name)}"><div class="prize-art ${p.image?'has-photo':''}" style="background:${p.color}"><span class="prize-grade">${p.grade}상</span>${prizeVisual(p)}</div><div class="prize-copy"><h3>${esc(p.short)}</h3><p>${esc(p.message)}</p><span class="prize-quantity ${p.remaining===0?'out':''}">${p.remaining===0?'모두 당첨 완료':`<b>${p.remaining??'–'}</b> / ${p.count}개 남음`}</span></div></article>`).join('');
  const winners = state?.winners ?? [];
  $('winners').innerHTML = !state ? '<div class="empty-winners">당첨 결과를 불러오는 중이에요.</div>' : !winners.length ? `<div class="empty-winners">${flower}<h3>첫 번째 행운의 주인공을 기다려요</h3><p>쿠지 속 선물이 친구들을 기다리고 있어요.</p><button class="small-button" data-action="draw-tab">쿠지 뽑으러 가기</button></div>` : `<div class="winner-list">${winners.map(w=>{const p=PRIZES.find(p=>p.grade===w.grade);return `<article class="winner-row"><span class="winner-emoji" style="background:${p.color}">${prizeVisual(p)}</span><div><h3>${esc(w.name)}<span>님</span></h3><p>${esc(p.short)}</p></div><strong class="winner-grade" style="background:${p.color}">${p.grade}상</strong><span class="winner-envelope">${String(w.envelope).padStart(2,'0')}번 쿠지</span></article>`;}).join('')}</div>`;
  $('participant-name').disabled = busy || !!attempt || !!result;
  $('join-form').hidden=!!result;$('join-existing').hidden=!result;
  $('join-submit').disabled=busy||!state||state.remaining===0||connectionError;
  $('join-submit').textContent=state?.remaining===0?'모든 쿠지가 소진되었어요':'참여하기';
  $('participant-display').textContent=result?.name||acceptedName||attempt?.name||'';
  $('enter-button').textContent=result?'내 당첨 결과 보기':hasConsent()?'이어서 참여하기':'입장하기';
  $('name-field').hidden = !!result; $('my-result').hidden = !result;
  if (result) { const p = PRIZES.find(p=>p.grade===result.grade); $('my-result').style.background=p.color; $('my-result').innerHTML=`<span class="result-mini-emoji">${prizeVisual(p)}</span><div><strong>${esc(result.name)}님은 ${result.grade}상 당첨!</strong><p>${esc(p.short)}</p></div><button class="small-button" data-action="show-result">결과 보기</button>`; }
  $('draw-button').hidden = !!result;
  // A retry may need to recover a committed last prize after the pool reached zero.
  $('draw-button').disabled = busy || !state || (!attempt && state.remaining===0) || connectionError || !hasConsent();
  $('draw-button').innerHTML = busy ? '두근두근' : attempt ? '내 추첨 결과 다시 확인하기' : state?.remaining===0 ? '모든 행운이 주인을 찾았어요' : selected ? `${String(selected).padStart(2,'0')}번 쿠지 라벨 뜯기` : '마음에 드는 쿠지를 골라 주세요';
  $('draw-caption').textContent=result?'참여해 주셔서 감사해요. 쿠지가 모두 끝나면 다솜이 보내드려요!':'라벨을 끝까지 뜯으면 추첨이 완료돼요. 한 사람당 한 번씩 ♡';
  $('connection-error').hidden=!connectionError;
}
async function refresh() {
  if (demo) return;
  try { const response=await fetch('/api/state',{cache:'no-store',signal:AbortSignal.timeout(12000)}); const data=await response.json(); if(!response.ok)throw new Error(); const changed=JSON.stringify(data)!==JSON.stringify(state)||connectionError; state=data;connectionError=false;if(changed)render(); }
  catch {connectionError=true;render();}
}
$('envelopes').addEventListener('click',e=>{const button=e.target.closest('[data-envelope]');if(!button||button.disabled)return;selected=Number(button.dataset.envelope);showError('');render();document.querySelector(`[data-envelope="${selected}"]`)?.focus();});
$('participant-name').addEventListener('input',()=>{showJoinError('');showError('');if(normalizedName($('participant-name').value)!==acceptedName)clearConsent();});
$('retry-state').addEventListener('click',()=>void refresh());
$('refresh-winners').addEventListener('click',async()=>{$('refresh-winners').disabled=true;await refresh();$('refresh-winners').disabled=false;});
$('draw-button').addEventListener('click',()=>beginPeel());
$('reset-demo').addEventListener('click',()=>{if(!demo)return;state=empty();result=null;attempt=null;selected=null;clearConsent();$('participant-name').value='';$('result-dialog').close();$('agreement-dialog').close();showError('');showJoinError('');setTab('draw');setStep('entry','replace');render();});
document.addEventListener('click',e=>{const action=e.target.closest('[data-action]')?.dataset.action;if(action==='draw-tab')setTab('draw');if(action==='go-entry')setStep('entry');if(action==='go-join')setStep('join');if(action==='go-result'){setStep('draw');showResult();}if(action==='close-agreement')$('agreement-dialog').close();if(action==='show-result')showResult();if(action==='close-result'&&!busy)$('result-dialog').close();if(action==='winners-tab'){$('result-dialog').close();setTab('winners');$('tab-winners').focus();}if(action==='copy-result')void copyResult();if(action==='peel-open')finishPeel();if(action==='retry-draw')void runDraw();if(action==='reselect'){$('result-dialog').close();setTab('draw');}});
$('result-dialog').addEventListener('click',e=>{if(e.target===$('result-dialog')&&!busy)$('result-dialog').close();});
$('result-dialog').addEventListener('cancel',e=>{if(busy)e.preventDefault();});
function beginPeel() {
  if(busy)return;
  if(result){showResult();return;}
  if(!hasConsent()){setStep('join');showJoinError('작은 약속에 동의한 뒤 참여해 주세요.');return;}
  const name=$('participant-name').value.trim();
  if(!name){showError('행운의 주인공 이름을 먼저 적어 주세요.');$('participant-name').focus();return;}
  if([...name.normalize('NFKC')].length>16){showError('이름은 1~16자로 입력해 주세요.');return;}
  if(!selected){showError('마음에 드는 쿠지를 하나 골라 주세요.');return;}
  if(!state||(!attempt&&state.remaining===0)||connectionError)return;
  peelProgress=0;peelPointer=null;peelCommitted=false;showError('');
  $('result-dialog').classList.remove('is-revealed');$('result-dialog').classList.add('peel-dialog');
  $('result-content').innerHTML=`<button class="dialog-close" data-action="close-result" aria-label="쿠지 개봉 닫기">×</button>${demo?'<p class="demo-result-label">체험 화면 · 실제 경품은 차감되지 않아요</p>':''}<h2 id="result-heading">${esc(name)}님,<br>쓰윽 뜯어 확인해 보세요!</h2><p class="peel-intro">왼쪽 탭을 잡고 오른쪽 끝까지 끌어 주세요.</p><div class="peel-stage" id="peel-stage" role="slider" tabindex="0" aria-label="${selected}번 쿠지 라벨 뜯기" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-valuetext="라벨을 오른쪽으로 끌어 뜯어 주세요" aria-describedby="peel-feedback" style="--peel:0%"><div class="peel-under" id="peel-under"><span>두근두근</span><i class="reveal-spark" aria-hidden="true">✦</i></div><div class="peel-cover" id="peel-cover"><span class="peel-cover-flower" aria-hidden="true">✦</span><strong>${selected}번</strong><span>쓰윽 뜯어 주세요</span><i class="peel-dashes" aria-hidden="true"></i></div><div class="peel-curl" aria-hidden="true"></div><span class="peel-grip" aria-hidden="true">잡고<br><b>⋮⋮</b></span></div><p class="peel-feedback" id="peel-feedback" role="status">라벨을 끝까지 뜯으면 추첨이 완료돼요.</p><button class="peel-accessible-button" id="peel-open" data-action="peel-open">눌러서 라벨 뜯기</button>`;
  const stage=$('peel-stage');
  stage.addEventListener('pointerdown',e=>{
    if(peelCommitted||busy||!e.isPrimary||e.button>0)return;
    const box=stage.getBoundingClientRect();if(e.clientX-box.left>box.width*.35&&peelProgress===0)return;
    stage.classList.remove('settling');peelPointer={id:e.pointerId,x:e.clientX,progress:peelProgress};stage.setPointerCapture(e.pointerId);stage.classList.add('dragging');
  });
  stage.addEventListener('pointermove',e=>{
    if(!peelPointer||peelPointer.id!==e.pointerId||peelCommitted)return;
    updatePeel(peelPointer.progress+(e.clientX-peelPointer.x)/(stage.getBoundingClientRect().width-42));
  });
  stage.addEventListener('pointerup',e=>{
    if(!peelPointer||peelPointer.id!==e.pointerId)return;
    peelPointer=null;stage.classList.remove('dragging');if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);
    if(peelProgress>=.78)finishPeel();else{stage.classList.add('settling');updatePeel(0);}
  });
  stage.addEventListener('pointercancel',()=>{peelPointer=null;stage.classList.remove('dragging');stage.classList.add('settling');if(!peelCommitted)updatePeel(0);});
  stage.addEventListener('keydown',e=>{
    if(peelCommitted||busy)return;
    if(['Enter',' ','End'].includes(e.key)){e.preventDefault();finishPeel();}
    else if(['ArrowRight','ArrowLeft','Home'].includes(e.key)){e.preventDefault();updatePeel(e.key==='Home'?0:peelProgress+(e.key==='ArrowRight'?.1:-.1));if(peelProgress>=.99)finishPeel();}
  });
  if(!$('result-dialog').open)$('result-dialog').showModal();stage.focus();
}
function updatePeel(progress) {
  peelProgress=Math.max(0,Math.min(1,progress));const stage=$('peel-stage');if(!stage)return;
  stage.style.setProperty('--peel',`${peelProgress*100}%`);stage.setAttribute('aria-valuenow',String(Math.round(peelProgress*100)));stage.setAttribute('aria-valuetext',`라벨 ${Math.round(peelProgress*100)}% 뜯음`);
  if($('peel-feedback'))$('peel-feedback').textContent=peelProgress>=.78?'손을 놓으면 행운이 공개돼요!':peelProgress>0?'조금만 더, 오른쪽 끝까지 쓰윽!':'라벨을 끝까지 뜯으면 추첨이 완료돼요.';
}
function finishPeel() {
  if(peelCommitted||busy)return;peelCommitted=true;peelPointer=null;updatePeel(1);
  const stage=$('peel-stage');if(stage){stage.classList.add('is-opening');stage.classList.remove('dragging');stage.setAttribute('aria-disabled','true');}
  if($('peel-under'))$('peel-under').innerHTML='<span>두근두근</span><i class="reveal-spark" aria-hidden="true">✦</i>';
  if($('peel-feedback'))$('peel-feedback').textContent='';
  if($('peel-open'))$('peel-open').disabled=true;
  void runDraw();
}
async function runDraw() {
  if(busy||result)return;
  if(!hasConsent()){setStep('join');$('result-dialog').close();showJoinError('작은 약속에 동의한 뒤 참여해 주세요.');return;}
  const name=$('participant-name').value.trim();
  if(!name){showError('행운의 주인공 이름을 먼저 적어 주세요.');$('participant-name').focus();return;}
  if(!selected){showError('마음에 드는 쿠지를 하나 골라 주세요.');return;}
  if(!state||(!attempt&&state.remaining===0)||connectionError)return;
  if([...name.normalize('NFKC')].length>16){showError('이름은 1~16자로 입력해 주세요.');return;}
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const revealStarted=performance.now();
  $('peel-stage')?.classList.add('is-charging');
  if($('peel-feedback')){$('peel-feedback').textContent='';$('peel-feedback').classList.remove('peel-feedback-error');}
  if($('peel-open'))$('peel-open').disabled=true;
  busy=true;showError('');attempt??={name,envelope:selected,requestId:crypto.randomUUID(),acceptedRules:RULES_VERSION};
  if(!demo)try{localStorage.setItem(STORE,JSON.stringify(attempt));}catch{}
  render();
  try {
    let win;
    if(demo){const pool=state.prizes.flatMap(p=>Array.from({length:p.remaining},()=>p.grade));win={name:attempt.name,envelope:attempt.envelope,grade:pool[Math.floor(Math.random()*pool.length)],createdAt:new Date().toISOString()};state={...state,remaining:state.remaining-1,winners:[win,...state.winners],prizes:state.prizes.map(p=>p.grade===win.grade?{...p,remaining:p.remaining-1}:p)};}
    else{const response=await fetch('/api/draw',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(attempt),signal:AbortSignal.timeout(18000)});const data=await response.json();if(!response.ok){if(response.status>=400&&response.status<500){attempt=null;try{localStorage.removeItem(STORE);}catch{}if(data.code==='ENVELOPE_TAKEN')selected=null;if(data.code==='AGREEMENT_REQUIRED'){clearConsent();$('result-dialog').close();setStep('join');showJoinError(data.error);}}throw new Error(data.error??'다시 시도해 주세요.');}win=data.winner;}
    result=win;attempt=null;
    const prize=PRIZES.find(p=>p.grade===win.grade);if(prize?.image){const image=new Image();image.src=prize.image;void image.decode().catch(()=>{});}
    await new Promise(resolve=>setTimeout(resolve,reducedMotion?0:Math.max(0,1350-(performance.now()-revealStarted))));
    $('peel-stage')?.classList.remove('is-charging');$('peel-stage')?.classList.add('is-transforming');
    if(!reducedMotion)await new Promise(resolve=>setTimeout(resolve,240));
    showResult(true);
  }catch(reason){$('peel-stage')?.classList.remove('is-charging','is-transforming');const message=reason instanceof Error&&!['TimeoutError','AbortError','TypeError'].includes(reason.name)?reason.message:'연결이 잠시 끊겼어요. 같은 추첨을 다시 확인해 주세요.';showError(message);if($('peel-feedback')){$('peel-feedback').textContent=message;$('peel-feedback').classList.add('peel-feedback-error');$('peel-open').textContent=attempt?'같은 추첨 결과 다시 확인':'쿠지 다시 고르기';$('peel-open').dataset.action=attempt?'retry-draw':'reselect';$('peel-open').disabled=false;}}
  finally{busy=false;render();if(!demo)void refresh();}
}
function showResult(reveal=false){
  if(!result)return;const p=PRIZES.find(p=>p.grade===result.grade);
  $('result-dialog').classList.remove('peel-dialog');$('result-dialog').classList.toggle('is-revealed',reveal);
  $('result-content').innerHTML=`<button class="dialog-close" data-action="close-result" aria-label="당첨 결과 닫기">×</button><div class="confetti" aria-hidden="true">${Array.from({length:18},(_,i)=>`<i style="left:${(i*17+3)%100}%;background:${['#ff73d6','#b1ff4c','#7160ff','#fff7fc'][i%4]};animation-delay:${i*.07}s;transform:rotate(${i*31}deg)"></i>`).join('')}</div>${demo?'<p class="demo-result-label">체험 결과 · 실제 당첨이 아닙니다</p>':''}<h2 id="result-heading">${esc(result.name)}님,<br><span>${result.grade}상</span> 당첨을 축하해요!</h2><div class="result-art ${p.image?'has-photo':''}" style="background:${p.color}">${prizeVisual(p,'',true)}<b>${p.grade}상</b></div><h3>${esc(p.name)}</h3><p class="congrats">${esc(p.message)}</p><p class="collection">쿠지가 모두 끝나면 다솜이 보내드려요 ♡</p><button class="draw-button" data-action="copy-result">당첨 결과 복사하기</button><div class="result-links"><button data-action="winners-tab">친구들 결과 보기</button></div>`;
  if(!$('result-dialog').open)$('result-dialog').showModal();document.querySelector('#result-content .dialog-close')?.focus();
}
async function copyResult(){if(!result)return;const p=PRIZES.find(p=>p.grade===result.grade);try{await navigator.clipboard.writeText(`2027년 새해 기념 다솜 쿠지\n${result.name}님 ${result.grade}상 당첨! ${p.name}\n${p.message}`);toast('당첨 결과를 복사했어요!');}catch{toast('화면을 캡처해서 결과를 남겨 주세요.');}}
async function init(){
  if(!demo){try{const saved=JSON.parse(localStorage.getItem(STORE)??'null');if(saved&&typeof saved.name==='string'&&Number.isInteger(saved.envelope)&&typeof saved.requestId==='string'){attempt=saved;selected=saved.envelope;$('participant-name').value=saved.name;const response=await fetch('/api/result?id='+encodeURIComponent(saved.requestId),{cache:'no-store',signal:AbortSignal.timeout(12000)});if(response.ok){result=(await response.json()).winner;attempt=null;}else if(response.status===400||response.status===404){attempt=null;selected=null;$('participant-name').value='';localStorage.removeItem(STORE);}}}catch{} }
  setStep(stepFromPath(),'replace',false);render();await refresh();
  if(!demo){setInterval(()=>{if(document.visibilityState==='visible')void refresh();},8000);window.addEventListener('focus',()=>void refresh());}
}
setStep(stepFromPath(),'replace',false);
void init();
