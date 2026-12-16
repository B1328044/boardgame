import {ROLES,METRICS,METRIC_LABELS,GLOBAL_EVENTS,PERSONAL_EVENTS,SECTOR_EVENTS,ALL_EVENTS,FED_RULES,BOARD,MAP,SPECIAL,STAFF,CUSTOMER_GROUPS,CUSTOMER_GROUP_LABELS,MACRO_LABELS} from './data.js';
import {createGame,rollDice,confirmMove,drawEvent,resolveChoice,movementPath,endTurn,adjustStaff,issueLoan,repayLoan,updateBadLoans,financials,companyPosition,effectBreakdown,eventRemaining,makeSnapshot,getEconomicSnapshot,getFedRuleEvaluations,getFedDecision,exportGame,importGame,staffPreview,availableLabor,layoffRoom,severancePerHead,assetValue,customerRivals} from './engine.js';
import {syncInfo,isNewerGame} from './sync.js';
import {GLOBAL_NEWS} from './global-news.js';
import {FINANCE_PROJECTS,FINANCE_SERVICES,financeCashPreview,financeAssets,financeMarket,creditProfile,financeLoanQuote,projectPreview,financeServiceActive,buyFinanceProject,buyFinanceService,tradeFinanceAsset} from './finance.js';
import {BOT_LEVELS,LOW_STYLES,makeBot,botLabel,botAdjust,botChoice,botManageStep} from './bot.js';
import {createIsoBoard,TABLE_SLOTS} from '../personal/iso.js';

const $=s=>document.querySelector(s),h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Math.round(n).toLocaleString('zh-TW'),decimal=(n,d=1)=>n===null||n===undefined?'—（資料不足）':Number(n).toFixed(d),signed=n=>`${n>=0?'+':'−'}${money(Math.abs(n))}`;
const colors=['#0f9688','#5979b0','#ce9460','#aa6b91','#c55d5d','#7e9541','#348da5','#7a60ad'];
const scopes={global:'全球事件',personal:'個人事件',sector:'產業事件'};
const scopeColor={global:'#cc6d61',personal:'#597bae',sector:'#ca9451'};
const role=id=>ROLES.find(x=>x.id===id),event=id=>ALL_EVENTS.find(x=>x.id===id);
const roleStories={
  auto:'清晨六點，沖壓機的第一聲巨響傳遍廠房，經銷商已打來追問交車日期。你得讓產線不停，還要在原物料、電力和出口費上漲時守住利潤。',
  electronics:'海外客戶催著下一批產品出貨，採購單上的零件報價卻又變了。訂單金額不小，但材料、人力和關稅一項都不能漏算。',
  retail:'捲門一拉開，週末人潮就往百貨湧來。你得讓熱賣商品留在貨架上，同時控制補貨成本，才不會忙了一整天卻賺得很薄。',
  bank:'櫃檯前有人等著貸款，另一邊有人急著提款。利息收入撐起獲利，但每筆壞帳都在考驗銀行手上的現金。',
  investment:'開盤鐘聲一響，螢幕上的報價不停跳動。你盯著持有的資產等待機會，也知道市場一轉向，投資收益和資產價值都可能跟著變。',
  energy:'調度室電話響個不停，工廠和城市都在等你的供應。需求帶來訂單，你還得算清原料、日常營運和借款利息的壓力。',
  logistics:'天還沒亮，車隊已排在倉庫門口，客戶催問貨物何時送到。每趟運送都要用人、用能源；價格一變，這季利潤就跟著晃動。',
  property:'接待中心的燈亮著，買方正等著下一次看屋。成交能帶進營收，但銀行利息和案場營運費每季照樣到期，空等也有代價。',
  agriculture:'第一台貨車開進市場，司機等著你確認這批食品的去向。從原料到運輸都要算進成本，價格稍有變動，這季盈虧就可能改寫。',
  technology:'版本上線倒數，工程師還在修最後一個問題，客戶已打來確認交付時間。人才撐起服務收入，也讓人力成為每季最大的成本。'
};
const manageGuides={
  auto:['交車期限就在眼前，產線每多開一班，薪資和材料也跟著增加。','先看人力與原料成本，再決定要聘僱、裁員或借款周轉。'],
  electronics:['海外訂單催著出貨，零件、關稅與薪資正一項項吃掉利潤。','比較收入與材料成本，調整人手前先確認手上的現金。'],
  retail:['客人湧進店裡，缺貨會失單，備貨太多又會壓住現金。','留意商品和人力成本，再決定是否增員或借款備貨。'],
  bank:['櫃檯忙著放款和提款，每筆壞帳都考驗銀行的資金調度。','留意流動資產與壞帳，必要時認列或收回壞帳。'],
  investment:['開盤數字不停跳動，投資收益與資產價值可能一季內翻轉。','先看投資損益與現金，再決定是否借款度過波動。'],
  energy:['調度室亮到深夜，訂單增加，原料與能源支出也跟著升高。','比較收入與原料、能源成本，再安排人手和資金。'],
  logistics:['車隊等著發車，每趟運送都消耗人力與燃料。','留意能源成本，決定要增員、裁員或借款周轉。'],
  property:['買方還在看屋，利息和案場支出卻已照常到期。','先看現金與利息成本，再謹慎調整人手和借款。'],
  agriculture:['清晨的貨車已出發，原料與運輸漲價會吃掉每箱食品的利潤。','比較銷售與原料、能源成本，再決定人手與周轉。'],
  technology:['產品即將上線，工程師仍在處理最後的問題。','人才是關鍵，也最花錢；聘僱前先看收入與人力成本。']
};
const strikeStories={
  auto:['警報聲壓過沖壓機，整條產線突然停住。交車期限還在倒數，工資、廠房與原料帳單卻一張張送來。','車子一台也交不出去；守住現金，等下一回合重新開線。'],
  electronics:['無塵室外擠滿停工的人，出貨倒數歸零。晶片還鎖在產線裡，海外客戶的電話已經響個不停。','訂單收入歸零，零件、關稅與薪資照付；這回合只能看著貨櫃空等。'],
  retail:['開門前，員工把百貨大門拉下。顧客聚在門外，收銀機整天沒響，租金和備貨款卻準時到期。','沒有一筆成交，商品與人力成本仍在；先撐過這場停業。'],
  bank:['櫃檯一夜之間空了，提款人潮排到街角。放款與利息收入停擺，維持分行運作的費用仍不停流出。','收入歸零，壞帳與營運壓力還在；這回合無法調整放款與人手。'],
  investment:['開盤鐘響，交易室卻只剩閃爍的螢幕。分析師集體離席，機會從眼前滑過，辦公室帳單照常入帳。','投資與交易收入歸零，固定支出繼續扣；下一回合再追市場。'],
  energy:['調度中心的對講機突然沉默，機組停在半途。需求仍在飆升，原料、設備與能源費卻沒有跟著停。','供應收入歸零，原料與維護照付；先把資金撐到下一班。'],
  logistics:['司機把車鑰匙整排放在桌上，貨車堵滿月台。客戶催貨的訊息狂跳，油費、倉租與薪資仍持續累積。','一趟貨也送不出去，運輸成本照算；這回合只能停車等候。'],
  property:['工地吊臂停在半空，銷售中心也熄了燈。買方等著交屋，貸款利息和案場費用卻分秒不停。','成交收入歸零，利息與固定支出照付；等復工再推進案子。'],
  agriculture:['包裝線突然停轉，剛採下的作物堆在冷藏庫門口。通路催著上架，冷鏈和原料費每分鐘都在燒。','食品賣不出去，保存與運輸成本照付；先撐住這批貨。'],
  technology:['上線倒數最後一刻，工程師關上筆電離開。客戶仍盯著進度條，伺服器和人力帳單卻不會暫停。','服務收入歸零，維運與薪資照付；這回合無法再做經營調整。']
};
const storageKey='economy-board-v1';
const viewKey='economy-board-view-v1';
const tabId=globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`;
let channel=null;
try{if('BroadcastChannel' in globalThis)channel=new BroadcastChannel(storageKey)}catch{}
let openPlayerId=null,state=null,page=location.hash==='#setup'?'game':'home',tab='business',snapshotSelection='latest',setupPlayers=[{name:'玩家 1',roleId:'auto',control:'human'},{name:'Bot 1',roleId:'retail',control:'mid'},{name:'Bot 2',roleId:'bank',control:'high'}],toastTimer,resetAt=0;
let animation=null,animationSerial=0;
let dismissedCardKey=null;
// 電腦玩家：速度可調、可暫停；每一步都透過 run() 取得最新狀態並上鎖，多個頁籤也不會重複操作。
const BOT_SPEEDS={slow:{label:'慢',ms:1500},normal:{label:'正常',ms:800},fast:{label:'快',ms:250}};
// 翻開的卡至少停留這麼久，讓人看得清楚抽到什麼（Bot 速度設成「快」也一樣）。
const READ_MS=2500;
let botTimer=null,botPaused=false,botSpeed='normal',botMemo={key:null,memo:{}};
try{const v=JSON.parse(localStorage.getItem('economy-board-bot'));if(BOT_SPEEDS[v?.speed])botSpeed=v.speed}catch{}
// 不論走幾格，總移動時間約 2.4 秒；每格介於 150–600ms。
const MOVE_TOTAL_MS=2400,stepMsFor=steps=>Math.max(150,Math.min(600,MOVE_TOTAL_MS/Math.max(1,steps)));
try{const view=JSON.parse(sessionStorage.getItem(viewKey));if(['business','events','dashboard','fed','history'].includes(view?.tab))tab=view.tab;if(typeof view?.snapshotSelection==='string')snapshotSelection=view.snapshotSelection}catch{}
function rememberView(){try{sessionStorage.setItem(viewKey,JSON.stringify({tab,snapshotSelection}))}catch{}}

function notify(message){const el=$('#toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),3200)}
function newGameId(){return globalThis.crypto?.randomUUID?.()||`${Date.now()}-${Math.random()}`}
function prepareNewSession(game){const previous=syncInfo(state);game.sync={gameId:newGameId(),revision:0,updatedAt:Math.max(Date.now(),(previous?.updatedAt||0)+1,resetAt+1),writerId:tabId}}
function readStored(){try{const raw=localStorage.getItem(storageKey);return raw?importGame(raw):null}catch{return undefined}}
function cancelAnimation(){animationSerial++;animation=null}
function save(){
  if(!state)return;
  if(!state.sync)prepareNewSession(state);
  state.sync.revision++;
  state.sync.updatedAt=Math.max(Date.now(),state.sync.updatedAt+1);
  state.sync.writerId=tabId;
  try{localStorage.setItem(storageKey,exportGame(state));$('#save-status').textContent='多頁籤已同步'}catch{$('#save-status').textContent=channel?'即時同步中；請匯出備份':'本機儲存不可用，請匯出備份'}
  try{channel?.postMessage({type:'state',writerId:tabId,game:state})}catch{}
}
function clearSave(){
  const updatedAt=Math.max(Date.now(),(syncInfo(state)?.updatedAt||0)+1,resetAt+1);
  resetAt=updatedAt;
  try{localStorage.removeItem(storageKey)}catch{}
  try{channel?.postMessage({type:'reset',updatedAt,writerId:tabId})}catch{}
}
function adoptShared(incoming){
  if(!isNewerGame(incoming,state))return false;
  const previous=state;
  const sameTurn=previous&&syncInfo(previous).gameId===syncInfo(incoming).gameId&&previous.round===incoming.round&&previous.turnIndex===incoming.turnIndex&&Number.isInteger(incoming.dice);
  const moved=['draw','manage','strike','choice'].includes(incoming.phase);
  const sharedRoll=sameTurn&&previous.phase==='roll'&&(moved||incoming.phase==='adjust'),sharedMove=sameTurn&&previous.phase==='adjust'&&moved;
  const from=sharedRoll||sharedMove?previous.players[previous.turnIndex].position:null;
  cancelAnimation();state=incoming;render();
  $('#save-status').textContent='已從其他頁籤同步';
  if(sharedRoll||sharedMove)beginRollAnimation({playerId:incoming.players[incoming.turnIndex].id,from,dice:incoming.dice,reels:incoming.reels,reelsOnly:incoming.phase==='adjust',skipReels:sharedMove});
  return true;
}
function ensureFresh(){
  const stored=readStored();
  if(stored===null&&state){cancelAnimation();state=null;render();notify('其他頁籤已開始新遊戲，畫面已更新。');return false}
  if(stored&&isNewerGame(stored,state)){adoptShared(stored);notify('對局已由其他頁籤更新，請確認目前回合後再操作。');return false}
  return true;
}
async function withGameLock(work){
  if(globalThis.navigator?.locks?.request)return navigator.locks.request(`${storageKey}-write`,{mode:'exclusive'},work);
  return work();
}
async function run(fn){
  if(animation)return;
  try{await withGameLock(()=>{if(!ensureFresh())return;fn();save();render()})}
  catch(e){notify(e.message||'操作失敗')}
}

function effectChips(e,factor=1){return e.effects.map(x=>`<span class="effect-chip">${h(METRIC_LABELS[x.metric])} ${x.pct>=0?'+':''}${decimal(x.pct*factor,factor===1?0:1)}%</span>`).join('')}
function eventSummary(e){const text=e.desc||e.effects.map(x=>`${METRIC_LABELS[x.metric]} ${x.pct>=0?'+':''}${x.pct}%`).join('、');const limits=e.roles?`（適用：${e.roles.map(id=>role(id).name).join('、')}）`:e.special==='transfer'?`（客群：${Object.entries(CUSTOMER_GROUPS).map(([k,v])=>`${CUSTOMER_GROUP_LABELS[k]}＝${v.map(id=>role(id).name).join('、')}`).join('；')}）`:'';return text+limits}
function rollLabel(){if(!state.reels)return `${state.dice}`;const sum=state.reels[0]+state.reels[1],adj=state.dice-sum;return `${state.reels.join(' + ')}${adj?`（AEO ${adj>0?'+':'−'}${Math.abs(adj)}）`:''} = ${state.dice}`}
function homeFlowLabel(metric,value){
  if(metric==='interest')return value>0?'利息收入':'利息支出';
  if(metric==='investment')return value>0?'投資收益':'投資損失';
  if(metric==='export_cost')return '出口貿易費';
  if(metric==='fixed')return '固定營運費';
  return METRIC_LABELS[metric];
}
function renderHomeRoles(){
  $('#home-roles').innerHTML=ROLES.map(r=>{
    const income=METRICS.reduce((sum,m)=>sum+Math.max(0,r.base[m]),0);
    const expense=METRICS.reduce((sum,m)=>sum+Math.max(0,-r.base[m]),0);
    const flowList=positive=>METRICS.filter(m=>positive?r.base[m]>0:r.base[m]<0).map(m=>`<div><dt>${h(homeFlowLabel(m,r.base[m]))}</dt><dd>${money(Math.abs(r.base[m]))}</dd></div>`).join('');
    return `<article class="home-role"><div class="home-role-title"><span class="home-role-icon" aria-hidden="true">${r.icon}</span><div><span class="home-role-sector">${h(r.sector)} · 起始 ${r.baseHeadcount} 人</span><h3>${h(r.name)}</h3></div></div><p class="home-role-story">${h(roleStories[r.id])}</p><p class="home-role-macro"><b>景氣連動</b>${h(MACRO_LABELS[r.id])}</p><div class="home-role-totals"><div><span>基準收入</span><strong>+${money(income)}</strong></div><div><span>基準成本</span><strong>−${money(expense)}</strong></div><div><span>預估淨利</span><strong>${signed(income-expense)}</strong></div></div><div class="home-role-flows"><div><h4>收入來源</h4><dl>${flowList(true)}</dl></div><div><h4>成本與支出</h4><dl>${flowList(false)}</dl></div></div></article>`;
  }).join('');
}
function renderSetup(){
  $('#setup-players').innerHTML=setupPlayers.map((p,i)=>`<div class="setup-player"><span class="player-numeral">${i+1}</span><input data-setup-name="${i}" aria-label="玩家 ${i+1} 名稱" maxlength="16" value="${h(p.name)}"><select data-setup-role="${i}" aria-label="玩家 ${i+1} 企業">${ROLES.map(r=>`<option value="${r.id}" ${r.id===p.roleId?'selected':''}>${h(r.name)}</option>`).join('')}</select><select data-setup-control="${i}" aria-label="玩家 ${i+1} 操作者"><option value="human" ${p.control==='human'?'selected':''}>👤 人類</option>${Object.entries(BOT_LEVELS).map(([k,v])=>`<option value="${k}" ${p.control===k?'selected':''} title="${h(v.desc)}">🤖 Bot·${v.label}</option>`).join('')}</select><button class="remove-player" data-remove-player="${i}" type="button" aria-label="移除玩家 ${i+1}" ${setupPlayers.length<=2?'disabled':''}>×</button></div>`).join('');
  $('#add-player').disabled=setupPlayers.length>=8;
}
function currentPlayer(){return state?.players[state.turnIndex]}
function boardCoords(i){if(i<=6)return [1,i+1];if(i<=12)return [i-5,7];if(i<=18)return [7,19-i];return [25-i,1]}
function sectorForTile(i){const sectors=['製造業','消費業','金融業','能源與運輸','民生業','科技業'];return sectors[((Math.floor((i-3)/3)%6)+6)%6]}
function tileName(tile,i){return tile.type==='sector'?sectorForTile(i):tile.label}
function currentCard(){
  if(state.phase!=='manage'||!state.lastDraw||!state.dice)return null;
  const card=state.lastDraw;
  if(card.startedRound!==state.round||card.ownerId&&card.ownerId!==currentPlayer().id)return null;
  if(event(card.eventId).choice)return null;
  const key=`${state.sync?.gameId||'local'}:${state.round}:${state.turnIndex}:${card.instanceId}`;
  return key===dismissedCardKey?null:{card,key,event:event(card.eventId)};
}
function globalNewsMedia(e){
  const news=GLOBAL_NEWS[e.id];
  return `<img class="global-news-image" src="./assets/global-news/${e.id.toLowerCase()}.webp" alt="${h(news.alt)}" width="900" height="400">`;
}
function globalNewsEffects(e){
  return e.effects.map(effect=>{
    let target='適用企業';
    if(effect.target==='interest_negative')target='有利息支出的企業';
    else if(effect.target==='except_technology')target='科技以外的企業';
    else if(effect.target!=='all')target=effect.target.split(',').map(id=>role(id).name).join('、');
    const metric=effect.metric==='interest'&&effect.target==='interest_negative'?'利息支出':METRIC_LABELS[effect.metric];
    return `<li><span>${h(target)} · ${h(metric)}</span><strong>${effect.pct>0?'+':''}${effect.pct}%</strong></li>`;
  }).join('');
}
function globalNewsReveal(e){
  const news=GLOBAL_NEWS[e.id];
  const next=currentPlayer().bot?'<p class="card-instruction">🤖 Bot 正在看卡…</p>':'<button class="card-continue" type="button" data-action="dismiss-card">繼續經營 →</button>';
  return `<article class="global-news card-reveal" aria-labelledby="global-news-headline">
    <header class="global-news-header"><span>全球事件快報</span><small>第 ${state.round} 季 · ${h(e.id)}</small></header>
    ${globalNewsMedia(e)}
    <div class="global-news-body">
      <p class="global-news-event">${h(e.name)} · 持續 ${e.duration} 季</p>
      <h3 id="global-news-headline">${h(news.headline)}</h3>
      <p>${h(news.summary)}</p>
      <h4>首季影響</h4>
      <ul class="global-news-effects">${globalNewsEffects(e)}</ul>
    </div>
    <footer class="global-news-footer">${next}</footer>
  </article>`;
}
function cardCenter(){
  if(!animation&&state.phase==='draw'){
    const scope=BOARD[currentPlayer().position].type;
    return `<div class="card-scene scope-${scope}"><p class="card-hint">停在${scopes[scope]}格 · 輪到你抽卡</p><button class="draw-deck" type="button" data-action="draw-card" ${currentPlayer().bot?'disabled':''} aria-label="點擊抽${scopes[scope]}卡"><span class="deck-shadow" aria-hidden="true"></span><span class="deck-back"><span>✦</span><strong>${scopes[scope]}</strong><small>點一下抽卡</small></span></button><p class="card-instruction">卡片正在洗牌，點擊卡背翻開結果</p></div>`;
  }
  if(!animation&&state.phase==='choice'&&state.pendingChoice){
    const e=event(state.pendingChoice.eventId);
    return `<div class="card-scene card-reveal" role="status"><p class="card-hint">個人事件 · ${h(e.id)} · 請做出決定</p><div class="revealed-card"><span class="revealed-symbol">✦</span><h3>${h(e.name)}</h3><p class="revealed-desc">${h(e.desc)}</p><div class="revealed-effects">${effectChips(e)}</div></div><div class="choice-row">${choiceButtons(e)}</div></div>`;
  }
  const shown=!animation&&currentCard();
  if(shown){
    const {card,event:e}=shown;
    if(card.scope==='global'&&GLOBAL_NEWS[e.id])return globalNewsReveal(e);
    const target=card.scope==='sector'?`${card.sector}所有企業`:'只有抽卡玩家';
    return `<div class="card-scene card-reveal" role="status"><p class="card-hint">${h(scopes[card.scope])} · ${h(e.id)}</p><div class="revealed-card"><span class="revealed-symbol">✦</span><h3>${h(e.name)}</h3><p>影響 ${h(target)} · 持續 ${e.duration} 季</p>${card.fallback?`<p class="revealed-desc">${h(card.fallback)}，這格改抽個人事件。</p>`:''}${e.desc?`<p class="revealed-desc">${h(e.desc)}</p>`:''}<div class="revealed-effects">${effectChips(e)}</div></div>${currentPlayer().bot?'<p class="card-instruction">🤖 Bot 正在看卡…</p>':'<button class="card-continue" type="button" data-action="dismiss-card">繼續經營 →</button>'}</div>`;
  }
  return null;
}
function choiceButtons(e){
  const p=currentPlayer(),btn=(value,label,primary)=>`<button class="card-continue ${primary?'':'ghost'}" type="button" data-action="choose" data-value="${h(value)}" ${p.bot?'disabled':''}>${h(label)}</button>`;
  if(e.choice==='target')return (e.special==='transfer'?customerRivals(state,p):state.players.filter(x=>x.id!==p.id)).map(x=>btn(x.id,`${x.name}（${role(x.roleId).name}）`,true)).join('');
  if(e.special==='equity')return btn('accept',`接受，現金 +${SPECIAL.equityCash}`,true)+btn('decline','放棄');
  if(e.special==='leaseback'){const value=assetValue(state,p.roleId);return (value>0?btn('accept',`出售資產，換得 ${money(value)}`,true):'')+btn('decline','放棄')}
  if(e.choice==='ransom')return btn('pay',`支付贖金 ${SPECIAL.ransomCost}`,true)+btn('refuse','拒付，下回合停擺');
  return '';
}
function effectiveFedNotice(){
  if(animation||state.status!=='playing'||state.phase!=='roll'||state.turnIndex!==0)return null;
  const decision=state.decisions.at(-1);
  return decision&&['rate','program','rescue','restriction'].includes(decision.kind)&&decision.nextEffectiveRound===state.round?decision:null;
}
function fedCenter(decision){
  if(!decision)return null;
  const theme=decision.kind==='rate'?decision.delta>0?'tighten':'ease':decision.kind;
  const icon={tighten:'↗',ease:'↘',program:'✦',rescue:'✚',restriction:'⛨'}[theme];
  const detail=decision.kind==='rate'?`目前政策利率 ${decimal(state.fedRatePercent,2)}%`:decision.kind==='program'?`${state.monetaryProgram?.type||'貨幣政策'} 已啟動`:decision.kind==='rescue'?'銀行流動性支援已生效':'高風險放款限制已生效';
  const headline=`聯準會政策更新　✦　${decision.action}　✦　第 ${state.round} 季生效　✦　`;
  return `<div class="fed-broadcast ${theme}" role="status" aria-live="polite"><div class="fed-broadcast-top"><span class="fed-live-dot"></span><span>FED LIVE · 第 ${state.round} 季</span><span class="fed-live-dot"></span></div><div class="fed-orbit" aria-hidden="true"><span>${icon}</span></div><h3>聯準會政策快報</h3><strong class="fed-action">${h(decision.action)}</strong><div class="fed-marquee" aria-hidden="true"><div class="fed-marquee-track"><span>${h(headline)}</span><span>${h(headline)}</span></div></div><p class="fed-detail">${h(detail)}</p><small>新一季已開始 · 可以啟動拉霸</small></div>`;
}
function manageCenter(){
  if(animation||state.status!=='playing'||state.phase!=='manage'||currentCard())return null;
  const p=currentPlayer(),r=role(p.roleId),[scene,tip]=manageGuides[p.roleId],f=financials(state,p.roleId),c=state.companies[p.roleId];
  return `<div class="manage-scene" role="status" style="--manage-accent:${colors[p.color]}"><div class="manage-label">第 ${state.round} 季 · ${h(p.name)} 的經營時間</div><div class="manage-icon" aria-hidden="true">${r.icon}</div><h3>${h(r.name)}</h3><p class="manage-story">${h(scene)}</p><p class="manage-tip"><strong>本回合怎麼做</strong>${h(tip)}</p><div class="manage-stats"><div><span>預估淨利</span><strong class="${f.netProfit<0?'negative':''}">${signed(f.netProfit)}</strong></div><div><span>目前現金</span><strong>${money(c.cash)}</strong></div></div><small>請在右側調整員工、借貸，完成後交給下一位玩家。</small></div>`;
}
function strikeCenter(){
  if(animation||state.status!=='playing'||state.phase!=='strike')return null;
  const p=currentPlayer(),r=role(p.roleId),[scene]=strikeStories[p.roleId],f=financials(state,p.roleId),ransom=state.strikeCause==='ransomware';
  return `<div class="strike-scene" role="status" aria-live="polite"><span class="strike-siren">${ransom?'資安事件':'罷工警報'} · 第 ${state.round} 季</span><span class="strike-ghost" aria-hidden="true">${ransom?'🔒':'👻'}</span><h3>${h(r.name)}${ransom?'系統停擺':'全面停工'}</h3><p>${ransom?'上一回合拒付贖金，所有系統仍被加密鎖住。訂單無法處理，帳單照樣到期。':h(scene)}</p><div class="strike-effects"><span>本季收入 <strong>0</strong></span><span>支出照付 <strong>${money(-f.costs)}</strong></span></div><small>本回合不能抽事件卡，也不能聘僱、裁員或借貸。</small></div>`;
}
function slotMarkup(values){
  return `<div class="slot-machine" role="group" aria-label="兩個 0 到 6 的拉霸轉輪">${values.map((value,i)=>{
    const position=animation?.reelPositions?.[i]??value;
    const cells=Array.from({length:49},(_,cell)=>`<strong class="slot-cell">${cell%7}</strong>`).join('');
    return `<span class="slot-reel ${animation?.stage==='rolling'&&animation.spinning[i]?'spinning':''}" aria-label="第 ${i+1} 個轉輪：${value}"><span class="slot-strip" style="transform:translateY(-${position*100}%)">${cells}</span></span>`;
  }).join('')}</div>`;
}
/* ---------- 等角棋盤（和個人版共用 personal/iso.js 的桌面模式） ---------- */
// 棋盤只建立一次，之後每次 render 更新格子、棋子、罷工幽靈與桌上的卡。
// 中央浮出：拉霸、抽卡、選擇、聯準會快報、停工畫面；棋子走路時收起來讓出棋盤；經營改在右側的回合面板。
let isoBoard=null,centerHtml=null;
// 座位：4 人以下坐四個角落（2 人坐對角）；5–8 人依序加上左中、右中、上中、下中（和個人版相同）。
const SEAT_ORDER=['bl','l','tl','t','tr','r','br','b'];
function seatPositions(n){
  const chosen=n<=2?['bl','tr'].slice(0,n):n<=4?['bl','tl','tr','br'].slice(0,n):['bl','tl','tr','br',...['l','r','t','b'].slice(0,n-4)];
  return chosen.sort((a,b)=>SEAT_ORDER.indexOf(a)-SEAT_ORDER.indexOf(b));
}
// 玩家面前桌上的卡：企業卡、銀行借款、團體協約／AEO、作用中的個人事件。單機版大家都看得到彼此的財務，所以全部朝上。
function tableCards(p){
  const r=role(p.roleId),c=state.companies[p.roleId];
  const cards=[{face:'up',tone:'job',kind:'company',id:p.roleId,icon:r.icon,name:r.name}];
  if(c.debt>0)cards.push({face:'up',tone:'debt',kind:'loan',id:p.id,icon:'🏦',name:'銀行借款'});
  if(p.strikeShield)cards.push({face:'up',tone:'special',kind:'event',id:'P07',icon:'🛡',name:'團體協約'});
  if(p.moveAdjust)cards.push({face:'up',tone:'special',kind:'event',id:'P08',icon:'🛃',name:'AEO認證'});
  for(const a of state.activeEvents)if(a.scope==='personal'&&(a.ownerId===p.id||a.partnerId===p.id||a.targetId===p.id)&&eventRemaining(a,state.round)>0&&!['P07','P08'].includes(a.eventId))cards.push({face:'up',tone:'personal',kind:'active',id:String(a.instanceId),icon:'◇',name:event(a.eventId).name});
  return cards.slice(0,TABLE_SLOTS);
}
let seatList=[];
// 罷工幽靈：沿著 ghostTrail 一格一格飄過去；畫面上的位置是 ghostShown。
let ghostShown=null,ghostTimer=null;
function syncGhost(){
  const target=state.ghostPosition;
  if(ghostShown===null||document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches){clearTimeout(ghostTimer);ghostTimer=null;ghostShown=target;return}
  if(ghostShown===target||ghostTimer)return;
  const trail=state.ghostTrail?.[0]===ghostShown&&state.ghostTrail.at(-1)===target&&state.ghostTrail.length>1?state.ghostTrail.slice(1):[target];
  const step=()=>{
    if(!state||!trail.length||state.ghostPosition!==target){ghostTimer=null;if(state){ghostShown=state.ghostPosition;renderPawns()}return}
    ghostShown=trail.shift();document.documentElement.style.setProperty('--iso-step','340ms');renderPawns();
    ghostTimer=setTimeout(step,360);
  };
  step();
}
function isoModel(){
  const pawns=state.players.map(p=>({id:p.id,key:`main-${animation?.playerId===p.id?animation.position:p.position}`,color:colors[p.color],icon:role(p.roleId).icon,name:p.name,current:state.status==='playing'&&p.id===currentPlayer()?.id,moving:animation?.playerId===p.id}));
  pawns.unshift({id:'ghost',key:`main-${ghostShown??state.ghostPosition}`,color:'#efe6fa',icon:'👻',name:`罷工幽靈（第 ${state.ghostPosition} 格）${state.ghostPinnedBy?'：被勞資談判破裂釘住':''}`,cls:'ghost'});
  const pos=seatPositions(state.players.length);
  seatList=state.players.map((p,i)=>({pos:pos[i],player:p,cards:tableCards(p)}));
  return {tiles:{main:BOARD.map((t,i)=>({type:t.type,label:t.type==='sector'?sectorForTile(i):null})),highway:[],abroad:[]},
    pawns,activeKey:animation?.stage==='moving'?`main-${animation.position}`:null,
    seats:seatList.map(s=>({pos:s.pos,color:colors[s.player.color],cards:s.cards.map(({face,tone,icon,name})=>({face,tone,icon,name}))}))};
}
function onTableCard(si,ci){const s=seatList[si],c=s?.cards[ci];if(c&&c.face!=='empty')openCardView(c.kind,c.id,s.player.id)}
function renderPawns(){if(isoBoard&&state)isoBoard.render(isoModel())}
function adjustCenter(){
  if(animation||state.status!=='playing'||state.phase!=='adjust')return null;
  const p=currentPlayer(),dice=state.pendingRoll.dice,opt=d=>{const steps=Math.max(0,dice+d);return `<button type="button" data-action="move-adjust" data-value="${d}" ${dice+d<0||p.bot?'disabled':''}><b>${d>0?'+1':d<0?'−1':'±0'}</b><small>${steps} 格 · 第 ${(p.position+steps)%BOARD.length} 格</small></button>`};
  return `<div class="center-icon">🛃</div><h3>AEO 認證：調整步數</h3><p>拉出 <strong>${state.reels.join(' + ')} = ${dice}</strong> · 罷工幽靈在第 ${state.ghostPosition} 格</p>${slotMarkup(state.reels)}${p.bot?'<p class="card-instruction">🤖 Bot 正在選擇…</p>':`<div class="adjust-row">${[-1,0,1].map(opt).join('')}</div>`}`;
}
function renderBoard(){
  const wrap=$('#board');if(!wrap)return;
  if(!isoBoard)isoBoard=createIsoBoard({table:true,onCard:onTableCard,map:MAP,title:'經濟棋局棋盤',backMark:'經濟'});
  if(isoBoard.el.parentNode!==wrap)wrap.prepend(isoBoard.el);
  syncGhost();
  const p=currentPlayer();
  const legacyRoll=state.dice!==null&&state.reels?.length===3&&!animation;
  const values=animation?.displayReels||(state.reels?.length===2?state.reels:[0,0]);
  const slotDisplay=legacyRoll?`<div class="legacy-roll">舊回合點數<br><strong>${state.reels.join(' + ')} = ${state.dice}</strong></div>`:slotMarkup(values);
  const total=animation?.stage==='rolling'?'數字跳動中…':state.dice===null?'啟動拉霸前進':state.dice===0?'原地停留':`前進 ${state.dice} 格`;
  const notice=fedCenter(effectiveFedNotice()),card=cardCenter(),strike=strikeCenter(),adjust=adjustCenter();
  const rollBtn=!animation&&state.status==='playing'&&state.phase==='roll'&&!p.bot?`<button class="card-continue" type="button" data-action="roll">啟動拉霸　▦</button>`:'';
  const center=card||adjust||strike||(notice?notice.replace('<small>新一季已開始 · 可以啟動拉霸</small>',`${rollBtn||'<small>新一季已開始</small>'}`):null);
  let box=wrap.querySelector('.board-center');if(!box){box=document.createElement('div');wrap.appendChild(box)}
  // 中央浮出：有卡片／選擇／快報／停工畫面時顯示；拉霸只在擲之前與轉動時顯示，棋子走路時收起來讓出棋盤。
  const rolling=animation&&animation.stage!=='moving';
  const show=!!center||rolling||(!animation&&state.status==='playing'&&state.phase==='roll');
  box.className=`board-center ${center&&center.includes('fed-broadcast')?'fed-live':''} ${strike?'strike-mode':''}`;
  box.hidden=!show;
  if(!show){box.innerHTML='';centerHtml=null;renderPawns();return}
  const html=center||`<div class="center-icon">⌁</div><h3>${h(p.name)} 的回合</h3><p>兩輪拉霸 · 逐格前進 · 每季結算</p>${slotDisplay}<div class="slot-total">${total}</div>${rollBtn}<small>${animation?.stage==='rolling'?'兩個數字依序停下':animation?.stage==='result'?'結果已出現，稍後開始移動':p.moveAdjust?`AEO 認證：停定後可調整 ±1 格（剩 ${p.moveAdjust} 次）`:'經過起點可獲得 250 遊戲幣；停在罷工幽靈那一格會停工'}</small>`;
  // 內容沒變就不重畫，翻牌與快報動畫不會因為其他頁籤同步或 Bot 操作而重播。
  if(html!==centerHtml){box.innerHTML=html;centerHtml=html}
  renderPawns();
}
function actionRow(id,buttons,min=1){return `<div class="action-row"><input id="${id}" type="number" min="${min}" step="1" value="${id==='staff-count'?10:100}" aria-label="${id==='staff-count'?'人數':'金額'}">${buttons.map(([label,action])=>`<button type="button" data-action="${action}">${label}</button>`).join('')}</div>`}
function staffPreviewHtml(roleId,n){
  if(!Number.isInteger(n)||n<=0)return '<span class="muted-line">輸入人數即可預覽效果。</span>';
  const line=(label,pv)=>{
    if(!pv)return `<div class="staff-preview-line disabled"><b>${label}</b><span>超出可調整範圍</span></div>`;
    const parts=[pv.severance?`資遣費 −${money(pv.severance)}（本季一次）`:'',`人力成本 ${signed(pv.labor)}`,`產值與原料 ${signed(pv.output)}`];
    const verdict=`<strong class="${pv.net>=0?'positive':'negative'}">每季淨效果 ${signed(pv.net)}</strong>`;
    const extra=[pv.payback?`約 ${pv.payback} 季回收資遣費`:'',pv.moraleHit?`⚠ 士氣 −${pv.moraleHit}`:'',`規模 ${pv.scale.toFixed(2)} 倍`].filter(Boolean).join(' · ');
    return `<div class="staff-preview-line"><b>${label}</b>${verdict}<span>${parts.filter(Boolean).join(' · ')}</span><small>${extra}</small></div>`;
  };
  const room=layoffRoom(state,roleId),pool=availableLabor(state);
  return line(`聘僱 ${n} 人`,n<=pool?staffPreview(state,roleId,n):null)+line(`裁員 ${n} 人`,n<=room?staffPreview(state,roleId,-n):null);
}
function renderStaffPreview(){const el=$('#staff-preview'),p=currentPlayer();if(!el||!p)return;el.innerHTML=staffPreviewHtml(p.roleId,Number($('#staff-count')?.value))}

function financeDecisionPanel(p){
  if(!state.financeLearning)return '';
  const c=state.companies[p.roleId],f=financials(state,p.roleId),cash=financeCashPreview(state,p.roleId,f);
  const credit=creditProfile(state,p.roleId),market=financeMarket(state),assets=financeAssets(state,p.roleId);
  const serviceButtons=FINANCE_SERVICES.map(service=>{
    const active=financeServiceActive(state,p.roleId,service.id);
    const relevant=service.id!=='fx'||['auto','electronics','energy','logistics','agriculture'].includes(p.roleId);
    if(!relevant)return '';
    return `<div class="finance-option"><b>${h(service.name)} · ${service.cost}</b><p>${h(service.description)}</p><button type="button" data-action="finance-service" data-value="${service.id}" ${active?'disabled':''}>${active?`有效至第 ${c.finance.services[service.id].until} 季`:'購買服務'}</button></div>`;
  }).join('');
  const projects=FINANCE_PROJECTS.map(project=>{
    const preview=projectPreview(state,p.roleId,project.id);
    const owned=c.finance.projects.some(item=>item.id===project.id&&item.bookValue>0);
    return `<div class="finance-option"><b>${h(project.name)} · 投資 ${project.cost}</b><p>${h(project.description)}</p><p>每季最多省 ${preview.saving} · 回收 ${preview.payback??'—'} 季<br>本局尚可使用 ${preview.usableSeasons} 季 · 年折現率 ${preview.annualDiscountRate}%<br>本局 NPV ${signed(preview.npv)}（未含期末設備殘值）</p><button type="button" data-action="finance-project" data-value="${project.id}" ${owned||!preview.saving?'disabled':''}>${owned?'設備使用中':'投資設備'}</button></div>`;
  }).join('');
  return `<section class="action-block finance-learning"><h4>金融實戰 · 本季決策</h4>
    <div class="finance-cash-grid"><span>預估淨利<strong>${signed(f.netProfit)}</strong></span><span>季末現金<strong>${signed(cash.closingCash)}</strong></span><span>應收帳款<strong>${money(c.finance.receivables)}</strong></span><span>本季本金應還<strong>${money(cash.principalDue)}</strong></span></div>
    <p>本季營收的 ${financeServiceActive(state,p.roleId,'digital')?'10':'30'}% 下一季收回。應收帳款是資產；貸款本金還款會用現金，利息才是費用。季末現金低於 0 會發生資金斷裂。</p>
    <p>信用 ${credit.rating} 級 · 負債／總資產 ${decimal(credit.leverage*100)}% · 固定年利率 ${credit.fixedRate}%／浮動 ${credit.floatingRate}%</p>
    <details open><summary>貸款試算與還款</summary><label>利率方式<select id="finance-loan-type"><option value="floating">浮動利率（跟隨政策）</option><option value="fixed">固定利率（核貸時鎖定）</option></select></label>
      ${actionRow('loan-amount',[['借款','loan'],['提前還款','repay']])}<div id="finance-loan-preview"></div>
      <p>四季等額本金。季利息＝未償本金 × 年利率 ÷ 4；浮動利率試算假設政策利率維持不變。</p>
    </details>
    <details><summary>設備投資與淨現值 NPV</summary><p>NPV＝未來節省現金的折現值 − 投資。折現率以目前浮動貸款年利率換算季利率，省下費用隨實際成本而變。</p>${projects}</details>
    <details><summary>股票、債券與分散風險</summary><p>ETF 價格 ${market.stocks} · 債券價格 ${market.bonds}<br>持有市值 ${money(assets.securities)} · 債券每單位每季配息 1。股票依全球資產事件變動；債券每升息一個百分點跌 2%。</p>
      <label>投資標的<select id="finance-asset"><option value="stocks">股票 ETF</option><option value="bonds">債券</option></select></label>
      ${actionRow('finance-asset-amount',[['買入','finance-buy'],['出售','finance-sell']])}
      <p>投資市值列入淨資產，未實現損益不會直接變成現金。</p>
    </details>
    <details><summary>數位支付、保險、資安與外匯</summary><p>本季外匯指數 ${market.fx}（基準 1）。出口型企業有 30% 營收與進口原料依匯率換算。升值與貶值的利弊取決於收入、成本比例。</p>${serviceButtons}</details>
  </section>`;
}
function renderFinanceLoanPreview(){
  const el=$('#finance-loan-preview'),p=currentPlayer();
  if(!el||!p)return;
  const q=financeLoanQuote(state,p.roleId,Number($('#loan-amount')?.value),$('#finance-loan-type')?.value);
  el.textContent=`年利率 ${q.annualRate}% · 每季本金 ${money(q.principal)} · 首季利息 ${money(q.firstInterest)} · 四季總利息 ${money(q.totalInterest)}`;
}
function financePlayerSummary(p){
  if(!state.financeLearning)return '';
  const f=financials(state,p.roleId),cash=financeCashPreview(state,p.roleId,f),assets=financeAssets(state,p.roleId);
  const last=state.financeHistory.filter(item=>item.roleId===p.roleId).at(-1);
  return `<details class="finance-details"><summary>現金流與金融資產</summary><p class="finance-player-summary">預估營運現金流 ${signed(cash.operatingCash)}<br>本季本金應還 ${money(cash.principalDue)} · 季末現金 ${signed(cash.closingCash)}<br>應收 ${money(assets.receivables)} · 設備帳面 ${money(assets.equipment)} · 證券市值 ${money(assets.securities)}</p>
    ${last?`<p class="finance-player-summary">第 ${last.round} 季淨利 ${signed(last.profit)}，營運現金流 ${signed(last.operatingCash)}；收到前季應收 ${money(last.collections)}，付息 ${money(last.interest)}、還本 ${money(last.principalPaid)}，設備省下 ${money(last.savings)}。</p>`:''}
    ${state.companies[p.roleId].finance.latePayments?`<p class="finance-player-summary">逾期紀錄 ${state.companies[p.roleId].finance.latePayments} 筆，信用評等降為 C。</p>`:''}
  </details>`;
}

function renderTurn(){
  const p=currentPlayer(),r=role(p.roleId),done=state.phase==='manage',finished=state.status!=='playing';
  const head=`<h2 class="turn-name" style="color:${colors[p.color]}">${h(p.name)}</h2><p class="turn-role">${h(r.name)} · ${h(r.sector)}</p>`;
  if(animation){$('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span class="done"></span><span></span></div><p class="turn-meta">${animation.stage==='rolling'?'兩個數字正在跳動…':animation.stage==='result'?'結果已停定，稍後開始移動。':animation.dice===0?'本次停留原地。':`前進 ${animation.dice} 格。`}</p><button class="primary" disabled>請稍候…</button>`;return}
  if(finished){
    const winners=state.players.filter(x=>state.winnerIds.includes(x.id)).map(x=>x.name).join('、');
    const cause=state.status==='bankruptcy'?'有玩家破產或資金斷裂':state.status==='goal'?'有人達成淨資產目標':'到達季數上限';
    $('#turn-content').innerHTML=`<h2 class="turn-name">對局結束</h2><p class="turn-role">${cause}</p><p class="turn-meta">勝出：<strong>${h(winners||'無')}</strong></p><button class="secondary" data-action="new-game">再玩一局</button>`;
    return;
  }
  if(p.bot){$('#turn-content').innerHTML=`${head}<div class="bot-status"><span class="bot-dot"></span>🤖 ${h(botLabel(p.bot))}${botPaused?' · 已暫停':` · ${botPhaseText()}`}</div><p class="turn-meta">${h(p.bot.style?LOW_STYLES[p.bot.style].desc:BOT_LEVELS[p.bot.level].desc)}。</p><p class="turn-meta bot-last">${h(state.log[0]||'')}</p>${botControls()}`;return}
  if(state.phase==='strike'){
    const [,tip]=strikeStories[p.roleId],f=financials(state,p.roleId),ransom=state.strikeCause==='ransomware';
    $('#turn-content').innerHTML=`<h2 class="turn-name strike-turn-name">${h(p.name)} ${ransom?'系統停擺':'遇上罷工'}</h2><p class="turn-role">${h(r.name)} · ${h(r.sector)}</p><div class="turn-steps"><span class="done"></span><span class="done"></span><span></span></div><p class="turn-meta">${ransom?'上一回合拒付勒索軟體贖金，本回合無法拉霸與經營。':(p.position===(state.ghostPosition)&&state.log[0]?.includes('剩餘步數作廢')?`勞資談判破裂，走到第 ${p.position} 格時被幽靈攔下，剩餘步數作廢。`:`停在第 ${p.position} 格，正好是罷工幽靈所在的位置。`)}</p><p class="turn-meta strike-turn-copy">${h(ransom?'先守住現金，下一回合系統就會恢復。':tip)}</p><div class="strike-turn-effect"><strong>收入歸零</strong><span>本季支出仍有 ${money(-f.costs)} 遊戲幣</span></div><p class="turn-meta">這回合不能抽事件卡，也無法聘僱、裁員或借貸。</p><button class="primary" data-action="end-turn">${state.turnIndex===state.players.length-1?'停工結算本季 →':'停工，交給下一位 →'}</button>`;
    return;
  }
  if(state.phase==='adjust'){
    const dice=state.pendingRoll.dice,opt=d=>{const steps=Math.max(0,dice+d);return `<button type="button" data-action="move-adjust" data-value="${d}" ${dice+d<0?'disabled':''}><b>${d>0?'+1':d<0?'−1':'±0'}</b><small>${steps} 格 · 第 ${(p.position+steps)%BOARD.length} 格</small></button>`};
    $('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span></span><span></span></div><p class="turn-meta">拉出 <strong>${state.reels.join(' + ')} = ${dice}</strong>。AEO 認證生效（剩 ${p.moveAdjust} 次），請在棋盤中央選擇實際前進格數。罷工幽靈在第 ${state.ghostPosition} 格。</p><div class="adjust-row">${[-1,0,1].map(opt).join('')}</div>`;
    return;
  }
  if(state.phase==='choice'){
    $('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span class="done"></span><span></span></div><p class="turn-meta">抽到「${h(event(state.pendingChoice.eventId).name)}」。請在棋盤中央的卡片上做出決定，之後才能經營。</p>`;
    return;
  }
  if(state.phase==='draw'||currentCard()){
    const waiting=state.phase==='draw';
    $('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span class="done"></span><span></span></div><p class="turn-meta">拉出 <strong>${rollLabel()}</strong>，停在「${h(tileName(BOARD[p.position],p.position))}」。${waiting?'請點棋盤中央流動的卡片，親手抽出事件。':'事件已翻開。看完卡片後，按「繼續經營」。'}</p>${waiting?'':turnCardChips()}`;
    return;
  }
  if(!done){$('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span></span><span></span></div><p class="turn-meta">輪到你啟動拉霸。兩個轉輪各顯示 0–6，相加就是前進格數。${p.moveAdjust?`AEO 認證：停定後可調整 ±1 格（剩 ${p.moveAdjust} 次）。`:''}</p><button class="primary" data-action="roll">啟動拉霸　▦</button>`;return}
  const c=state.companies[p.roleId],room=layoffRoom(state,p.roleId),pool=availableLabor(state);
  const staffBlock=`<div class="action-block"><h4>員工調整 · 目前 ${c.headcount} 人（基準 ${r.baseHeadcount}，峰值 ${r.baseHeadcount*2}）</h4><div class="staff-meta"><span>士氣 <b class="${c.morale<STAFF.attritionMorale?'negative':''}">${c.morale}</b></span><span>本季可裁 <b>${room}</b></span><span>市場可聘 <b>${pool}</b></span><span>資遣費 <b>${severancePerHead(p.roleId).toFixed(2)}</b>／人</span></div><p>人數越接近 2 倍基準，新員工帶來的產值越少，超過後反而下降。單季最多裁季初人數的 1/3；兩季累計裁員超過 20% 會打擊士氣。</p>${actionRow('staff-count',[['聘僱','hire'],['裁員','layoff']])}<div id="staff-preview" class="staff-preview">${staffPreviewHtml(p.roleId,10)}</div></div>`;
  $('#turn-content').innerHTML=`${head}<div class="turn-steps"><span class="done"></span><span class="done"></span><span></span></div><p class="turn-meta">拉出 <strong>${state.reels?rollLabel():'舊回合'}</strong>，停在「${h(tileName(BOARD[p.position],p.position))}」。${state.dice===0?'本次原地停留，不抽事件卡。':'完成經營後交給下一位玩家。'}</p>${turnCardChips()}${staffBlock}${financeDecisionPanel(p)}<div class="action-block" ${state.financeLearning?'hidden':''}><h4>銀行借貸 · 未償 ${money(c.debt)}</h4><p>借款增加現金與負債，不計入收入。銀行流動資產 ${money(state.bank.liquidAssets)}。</p>${actionRow('loan-amount',[['借款','loan'],['還款','repay']])}</div>${p.roleId==='bank'?`<div class="action-block"><h4>銀行壞帳</h4><p>目前不良放款 ${money(state.bank.nonperformingLoans)}。</p>${actionRow('bad-amount',[['認列','mark-bad'],['收回','recover-bad']])}</div>`:''}<button class="secondary" style="margin-top:18px" data-action="end-turn">${state.turnIndex===state.players.length-1?'結算本季 →':'交給下一位 →'}</button>`;
  renderFinanceLoanPreview();
}
function botPhaseText(){if(animation)return '移動中';return {roll:'準備拉霸',adjust:'調整步數',draw:'準備抽卡',choice:'考慮中',manage:'經營中',strike:'停工中'}[state.phase]||'思考中'}
function botControls(){return `<div class="bot-controls"><button type="button" data-action="bot-pause" class="${botPaused?'on':''}">${botPaused?'▶ 繼續':'⏸ 暫停'} Bot</button><div class="bot-speed" role="group" aria-label="Bot 速度">${Object.entries(BOT_SPEEDS).map(([k,v])=>`<button type="button" data-action="bot-speed" data-value="${k}" class="${botSpeed===k?'on':''}">${v.label}</button>`).join('')}</div></div>`}
function activeForPlayer(a,p){return a.scope==='global'||a.scope==='personal'&&(a.ownerId===p.id||a.partnerId===p.id||a.targetId===p.id)||a.scope==='sector'&&a.sector===role(p.roleId).sector}
function effectTextForActive(a,roleId){
  const items=METRICS.concat('asset_value').filter(m=>m==='asset_value'||role(roleId).base[m]!==0).flatMap(m=>effectBreakdown(state,roleId,m).filter(x=>x.instanceId===a.instanceId).map(x=>`${METRIC_LABELS[m]} ${x.pct>=0?'+':''}${decimal(x.pct,1)}%`));
  if(a.eventId==='P14'&&a.targetId)return a.ownerId===state.players.find(p=>p.roleId===roleId)?.id?'取得對方營收 10%':'營收的 10% 轉給對手';
  if(!items.length&&event(a.eventId).desc)return event(a.eventId).desc;
  return items.length?items.join(' · '):'本企業無直接數值影響';
}
function playerBadges(p){
  const c=state.companies[p.roleId],m=financials(state,p.roleId).macro,items=[`<span class="badge ${c.morale<STAFF.attritionMorale?'warn':''}">士氣 ${c.morale}</span>`,`<span class="badge ${m>1.005?'good':m<.995?'warn':''}" title="${h(MACRO_LABELS[p.roleId])}">景氣 ×${m.toFixed(2)}</span>`];
  if(p.bot)items.unshift(`<span class="badge bot">🤖 ${h(botLabel(p.bot))}</span>`);
  if(p.strikeShield)items.push('<span class="badge good">🛡 團體協約</span>');
  if(p.moveAdjust)items.push(`<span class="badge good">AEO ±1 · ${p.moveAdjust} 次</span>`);
  if(c.hedgeUntil&&state.round<=c.hedgeUntil)items.push(`<span class="badge good">避險至第 ${c.hedgeUntil} 季</span>`);
  if(c.leaseUntil&&state.round<=c.leaseUntil)items.push(`<span class="badge">租回至第 ${c.leaseUntil} 季</span>`);
  if(c.equityUntil&&state.round<=c.equityUntil)items.push(`<span class="badge">增資分配至第 ${c.equityUntil} 季</span>`);
  if(p.stallNext)items.push('<span class="badge warn">🔒 下回合停擺</span>');
  if(state.ghostPinnedBy===p.id)items.push('<span class="badge warn">👻 幽靈守在前方</span>');
  return `<div class="player-badges">${items.join('')}</div>`;
}
// 目前玩家的完整卡片放在回合面板下方；其他玩家縮成頭像列，點一下展開細節。
function playerCard(p,extra=''){
  const r=role(p.roleId),f=financials(state,p.roleId),pos=companyPosition(state,p.roleId),c=state.companies[p.roleId];
  const events=state.activeEvents.filter(a=>activeForPlayer(a,p)&&eventRemaining(a,state.round)>0);
  const playerIndex=state.players.indexOf(p);
  const turnState=(state.status==='playing'&&playerIndex===state.turnIndex?'current':'')+(extra?` ${extra}`:'');
  return `<article class="player-card ${turnState}" style="--player-color:${colors[p.color]}"><div class="player-card-head"><div class="player-identity"><span class="role-icon">${r.icon}</span><div><h3>${h(p.name)}</h3><small>${h(r.name)} · ${h(r.sector)}</small></div></div><span class="position-label">第 ${p.position} 格</span></div><div class="wealth-line"><span>目前淨資產</span><strong>${signed(pos.netWorth)}</strong></div>${playerBadges(p)}<div class="finance-grid"><div class="finance-stat positive"><span>本季收入</span><strong>${signed(f.revenue+f.otherIncome)}</strong></div><div class="finance-stat negative"><span>本季成本</span><strong>${signed(f.costs)}</strong></div><div class="finance-stat ${f.netProfit>=0?'positive':'negative'}"><span>預估淨利</span><strong>${signed(f.netProfit)}</strong></div><div class="finance-stat"><span>現金</span><strong>${money(c.cash)}</strong></div><div class="finance-stat"><span>投資資產</span><strong>${money(pos.assetValue)}</strong></div><div class="finance-stat"><span>借款／員工</span><strong>${money(c.debt)} / ${c.headcount}</strong></div></div><div class="event-impact"><div class="event-impact-head"><span>作用中的事件與影響</span><span>${events.length} 張</span></div>${events.length?events.map(a=>`<div class="effect-entry"><i class="dot scope-dot ${a.scope}"></i><span><b>${h(event(a.eventId).name)}</b> · 剩 ${eventRemaining(a,state.round)} 季<br><em>${h(effectTextForActive(a,p.roleId))}</em></span></div>`).join(''):'<span class="no-events">目前沒有適用的事件</span>'}</div><details class="finance-details"><summary>查看十項收支與事件後數值</summary><table class="flow-table"><tbody>${METRICS.map(m=>`<tr><td>${METRIC_LABELS[m]}${m==='revenue'&&f.transfer?`（含客戶轉單 ${signed(f.transfer)}）`:''}</td><td>${signed(f.flows[m])}</td></tr>`).join('')}${f.payout?`<tr><td>新股東分配（25%）</td><td>${signed(-f.payout)}</td></tr>`:''}</tbody></table></details>${financePlayerSummary(p)}</article>`;
}
// 座位頭像：四個角落（5–8 人再加四邊中間）。點頭像在旁邊彈出完整的玩家卡；目前玩家的完整卡片也放在右側回合面板。
function renderPlayers(){
  const cur=state.status==='playing'?currentPlayer():null;
  if(openPlayerId&&!state.players.some(p=>p.id===openPlayerId))openPlayerId=null;
  $('#current-player').innerHTML=cur?playerCard(cur):'';
  const pos=seatPositions(state.players.length),slots={t:'',b:''};let corner='';
  state.players.forEach((p,i)=>{
    const r=role(p.roleId),wealth=companyPosition(state,p.roleId).netWorth,prog=Math.max(0,Math.min(100,Math.round(wealth/state.targetWealth*100))),isCur=p.id===cur?.id,win=state.winnerIds?.includes(p.id);
    const html=`<button type="button" class="tg-seat pos-${pos[i]} ${isCur?'current':''} ${p.id===openPlayerId?'open':''}" data-seat-player="${p.id}" style="--player-color:${colors[p.color]};--prog:${prog}" aria-expanded="${p.id===openPlayerId}" title="點一下查看 ${h(p.name)} 的資料"><span class="tg-ring"><span class="tg-face">${r.icon}</span>${isCur?'<span class="tg-now">輪到</span>':''}</span><span class="tg-meta"><b>${h(p.name)}${win?' 🏆':''}</b><small>${h(r.name)}${p.bot?' · 🤖':''}</small><strong>${signed(wealth)}</strong><i class="tg-bar"><i style="width:${prog}%"></i></i></span></button>`;
    if(pos[i]==='t'||pos[i]==='b')slots[pos[i]]=html;else corner+=html;
  });
  $('#seats').innerHTML=corner;$('#seat-slot-t').innerHTML=slots.t;$('#seat-slot-b').innerHTML=slots.b;
  const open=state.players.find(p=>p.id===openPlayerId),panel=$('#panel-player');
  if(open){panel.innerHTML=playerCard(open,'detail');if(openPanel!=='player')openPanel='player';placePanel(panel,document.querySelector(`[data-seat-player="${open.id}"]`))}
  else if(openPanel==='player'){openPanel=null}
  syncPanels();
}
/* ---------- 浮動面板（市場快照、選單、玩家資料）：一次只開一個 ---------- */
let openPanel=null;
const PANEL_ANCHOR={econ:'#econ-pill',menu:'[data-panel="menu"]'};
function placePanel(panel,anchor){
  if(!anchor)return;
  panel.hidden=false;
  const r=anchor.getBoundingClientRect(),pw=panel.offsetWidth,ph=panel.offsetHeight,W=innerWidth,H=innerHeight;
  let x=r.left+r.width/2-pw/2,y=r.bottom+10;
  if(y+ph>H-12)y=r.top-ph-10;
  if(y<12){y=Math.max(12,Math.min(H-ph-12,r.top+r.height/2-ph/2));x=r.left<W/2?r.right+10:r.left-pw-10}
  panel.style.left=`${Math.max(12,Math.min(W-pw-12,x))}px`;panel.style.top=`${Math.max(12,Math.min(H-ph-12,y))}px`;
}
function syncPanels(){
  for(const k of ['econ','menu','player']){const el=$(`#panel-${k}`);if(openPanel!==k)el.hidden=true}
  document.querySelectorAll('[data-panel]').forEach(b=>b.setAttribute('aria-expanded',String(b.dataset.panel===openPanel)));
  if(openPanel&&openPanel!=='player')placePanel($(`#panel-${openPanel}`),document.querySelector(PANEL_ANCHOR[openPanel]));
}
function togglePanel(name){openPlayerId=null;openPanel=openPanel===name?null:name;renderPlayers()}
function toggleSeat(id){if(openPlayerId===id){openPlayerId=null;openPanel=null}else{openPlayerId=id;openPanel='player'}renderPlayers()}
function closePanels(){if(!openPanel&&!openPlayerId)return;openPanel=null;openPlayerId=null;renderPlayers()}
/* ---------- 上方膠囊：季數＋景氣＋利率 ---------- */
function regimeOf(){const g=state.economicHistory.at(-1)?.growthPct;return g==null?'normal':g<=-2?'recession':g>=4?'boom':'normal'}
function renderEconPill(){
  const regime=regimeOf(),label={normal:'景氣平穩',recession:'景氣衰退',boom:'景氣過熱'}[regime];
  $('#econ-pill').innerHTML=`<b>第 ${state.round}／${state.maxRounds} 季</b><small>政策利率 ${decimal(state.fedRatePercent,2)}%</small><span class="tg-econ ${regime}">${regime==='recession'?'📉':regime==='boom'?'📈':'📊'} ${label}</span>`;
}
/* ---------- 下方回合列＋右側回合面板 ---------- */
// 回合面板放在右側抽屜：輪到真人經營或對局結束時自動打開，其他時候收起來。
let drawerOpen=false,drawerKey=null;
function drawerAuto(){
  const p=currentPlayer(),key=state.status!=='playing'?`end:${state.sync?.gameId}`:`${state.sync?.gameId}:${state.round}:${state.turnIndex}:${state.phase==='manage'&&!p?.bot&&!animation&&!currentCard()?'manage':'other'}`;
  if(key===drawerKey)return;
  drawerKey=key;drawerOpen=state.status!=='playing'||key.endsWith(':manage');
}
const PHASE_LABEL={roll:'啟動拉霸',adjust:'AEO 調整步數',draw:'抽事件卡',choice:'做出決定',manage:'經營時間',strike:'停工中'};
function lastTurn(){return state.turnIndex===state.players.length-1}
function renderDock(){
  drawerAuto();
  const dock=$('#dock'),p=currentPlayer();
  $('#turn-drawer').classList.toggle('open',drawerOpen);
  const toggle=`<button type="button" class="tg-btn" data-action="toggle-drawer" aria-expanded="${drawerOpen}">${drawerOpen?'收起面板 ▸':'回合面板 ◂'}</button>`;
  if(state.status!=='playing'){
    const winners=state.players.filter(x=>state.winnerIds.includes(x.id)).map(x=>x.name).join('、')||'無';
    dock.innerHTML=`<span class="tg-dock-who"><b>🏁 對局結束</b><small>勝出：${h(winners)}</small></span>${toggle}<button type="button" class="tg-btn primary" data-action="new-game">再玩一局</button>`;return;
  }
  // 拉霸還在轉的時候不要先把結果寫出來。
  const last=animation&&animation.stage!=='moving'?'▦ 拉霸轉動中…':state.log[0]||'';
  const phase=animation?(animation.stage==='moving'?'前進中':'拉霸轉動中'):PHASE_LABEL[state.phase]||'';
  let main='';
  if(p.bot)main=botControls();
  else if(animation)main='';
  else if(currentCard())main=`<button type="button" class="tg-btn primary" data-action="dismiss-card">繼續經營 →</button>`;
  else if(state.phase==='roll')main=`<button type="button" class="tg-btn primary" data-action="roll">啟動拉霸 ▦</button>`;
  else if(state.phase==='manage'||state.phase==='strike')main=`<button type="button" class="tg-btn primary" data-action="end-turn">${lastTurn()?'結算本季 →':'交給下一位 →'}</button>`;
  dock.innerHTML=`<span class="tg-dot" style="background:${colors[p.color]}"></span><span class="tg-dock-who"><b>${h(p.name)} · ${h(phase)}${p.bot?' 🤖':''}</b><small title="${h(last)}">${h(last)}</small></span>${toggle}${main}`;
}
// 本回合抽到的事件卡：放在回合面板，點一下可以再看一次。
function turnCardChips(){
  const a=state.lastDraw;if(!a)return '';
  const e=event(a.eventId);
  return `<div class="held-cards turn-cards"><span class="held-label">本回合抽到</span><button type="button" class="card-chip t-${a.scope==='global'?'loss':a.scope==='sector'?'fortune':'market'}" data-action="view-card" data-kind="active" data-id="${a.instanceId}">${h(e.name)}</button></div>`;
}
/* ---------- 卡牌檢視 ---------- */
function cardViewMarkup(kind,id,playerId){
  const row=(a,b)=>`<div><dt>${a}</dt><dd>${b}</dd></div>`;
  if(kind==='company'){
    const r=role(id),p=state.players.find(x=>x.roleId===id),c=state.companies[id],pos=companyPosition(state,id);
    return {type:'job',label:`企業卡 · ${r.sector}`,icon:r.icon,name:r.name,desc:h(roleStories[id]),facts:(p?row('經營者',h(p.name)):'')+row('淨資產',signed(pos.netWorth))+row('現金',money(c.cash))+row('員工',`${c.headcount} 人（基準 ${r.baseHeadcount}）`)+row('士氣',String(c.morale))+row('景氣連動',h(MACRO_LABELS[id]))};
  }
  if(kind==='loan'){
    const p=state.players.find(x=>x.id===id||x.id===playerId);if(!p)return null;const c=state.companies[p.roleId];
    return {type:'debt',label:'銀行借款',icon:'🏦',name:`${p.name} 的借款`,desc:'借款增加現金與負債，不計入收入；淨資產＝現金＋投資資產－借款。可以在經營時間還款。',facts:row('未償借款',money(c.debt))+row('目前現金',money(c.cash))};
  }
  const active=kind==='active'?state.activeEvents.find(a=>String(a.instanceId)===String(id))||(String(state.lastDraw?.instanceId)===String(id)?state.lastDraw:null):null;
  const e=event(active?active.eventId:id);if(!e)return null;
  const scope=active?.scope||(GLOBAL_EVENTS.includes(e)?'global':SECTOR_EVENTS.includes(e)?'sector':'personal');
  const target=scope==='global'?'所有適用企業':scope==='sector'?`${active?.sector||e.sector}所有企業`:'只影響抽卡玩家';
  const news=scope==='global'?GLOBAL_NEWS[e.id]:null;
  if(news)return {type:scope,label:`全球事件快報 · ${e.id}`,name:e.name,media:globalNewsMedia(e),desc:`<strong>${h(news.headline)}</strong><br>${h(news.summary)}`,facts:row('影響',h(target))+row('持續',`${e.duration} 季`)+(active?row('剩餘',`${eventRemaining(active,state.round)} 季`):'')+row('首季影響',`<ul class="global-news-effects">${globalNewsEffects(e)}</ul>`)};
  return {type:scope,label:`${scopes[scope]} · ${e.id}`,icon:'✦',name:e.name,desc:`${e.desc?h(e.desc):''}<span class="revealed-effects">${effectChips(e)}</span>`,facts:row('影響',h(target))+row('持續',`${e.duration} 季`)+(active?row('剩餘',`${eventRemaining(active,state.round)} 季`):'')};
}
function openCardView(kind,id,playerId){
  const v=cardViewMarkup(kind,id,playerId);if(!v)return;
  const el=$('#card-viewer');
  el.innerHTML=`<div class="viewer-card scope-${v.type}" role="dialog" aria-modal="true" aria-label="${h(v.name)}"><p class="card-hint">${h(v.label)}</p>${v.media||`<span class="revealed-symbol big">${v.icon}</span>`}<h3>${h(v.name)}</h3><p class="revealed-desc">${v.desc}</p>${v.facts?`<dl class="viewer-facts">${v.facts}</dl>`:''}<button type="button" class="card-continue" data-action="close-viewer">關閉</button></div>`;
  el.hidden=false;el.querySelector('[data-action="close-viewer"]').focus();
}
function closeCardView(){const el=$('#card-viewer');el.hidden=true;el.innerHTML=''}
// 遊戲中：全螢幕桌面。上方工具列收起來，整組按鈕（含聲音、存檔）搬進 ☰ 選單；離開遊戲畫面再搬回去。
function setTableMode(on){
  document.body.classList.toggle('table-mode',on);
  const actions=document.querySelector('.top-actions'),home=on?$('#menu-actions'):document.querySelector('.topbar');
  if(actions&&actions.parentNode!==home)home.appendChild(actions);
  if(!on){openPanel=null;openPlayerId=null}
}
function renderMini(){const s=makeSnapshot(state);const fields=[['預估通膨',`${decimal(s.inflationPct,2)}%`],['預估成長',s.growthPct===null?'資料不足':`${decimal(s.growthPct,1)}%`],['失業率',`${decimal(s.unemploymentPct,1)}%`],['政策利率',`${decimal(s.fedRatePct,2)}%`]];$('#mini-economy').innerHTML=fields.map(([label,value])=>`<div class="mini-stat"><span>${label}</span><strong>${value}</strong></div>`).join('')}
function renderGoals(){
  $('#goal-copy').textContent=`淨資產達 ${money(state.targetWealth)}、任一玩家破產，或第 ${state.maxRounds} 季結束。`;
  $('#goal-progress').innerHTML=state.players.map(p=>{const wealth=companyPosition(state,p.roleId).netWorth;return `<div class="goal-person"><span>${h(p.name)}</span><span>${money(wealth)} / ${money(state.targetWealth)}</span></div><div class="goal-track"><i style="width:${Math.max(0,Math.min(100,wealth/state.targetWealth*100))}%"></i></div>`}).join('');
}
function extraTargetText(a){const name=id=>state.players.find(p=>p.id===id)?.name;if(a.partnerId)return `<p>聯盟對象：${h(name(a.partnerId))}</p>`;if(a.targetId)return `<p>轉單對象：${h(name(a.targetId))}</p>`;return ''}
function renderEvents(){
  $('#active-events').innerHTML=state.activeEvents.length?state.activeEvents.map(a=>{
    const e=event(a.eventId),remaining=eventRemaining(a,state.round),age=state.round-a.startedRound;
    const target=a.scope==='global'?'全市場適用企業':a.scope==='personal'?`${state.players.find(p=>p.id===a.ownerId)?.name||'玩家'}本人`:`${a.sector}企業`;
    return `<article class="event-card" style="--event-color:${scopeColor[a.scope]}"><div class="event-head"><span class="eyebrow">${e.id} · ${scopes[a.scope]}</span><span class="remaining">剩 ${remaining} 季</span></div><h3>${h(e.name)}</h3><p>${h(target)} · 本季倍率 ${decimal(e.decay[age]*100,1)}%</p>${e.desc?`<p>${h(e.desc)}</p>`:''}${extraTargetText(a)}<div class="effect-list">${effectChips(e,e.decay[age])}</div></article>`;
  }).join(''):'<div class="empty-state">目前沒有作用中的事件。啟動拉霸並停在事件格即可抽卡。</div>';
  $('#event-library').innerHTML=[['全球事件',GLOBAL_EVENTS],['個人事件',PERSONAL_EVENTS],['產業事件',SECTOR_EVENTS]].flatMap(([category,items])=>items.map(e=>`<div class="library-item"><div><strong>${e.id} · ${h(e.name)}</strong><p>${category}${e.sector?` · ${h(e.sector)}`:''} · ${h(eventSummary(e))}</p></div><span>${e.duration} 季</span></div>`)).join('');
}

const dashboardGroups=[
  {title:'A · 景氣、物價與就業',items:[
    ['inflationPct','本季通膨率','%','2 + 0.08×能源漲幅 + 0.06×原料漲幅'],['previousInflationPct','上季通膨率','%','上一季快照'],['energyChangePct','全市場能源成本漲幅','%','Σ本季能源成本 / Σ基準能源成本 − 1'],['materialChangePct','全市場原物料成本漲幅','%','Σ本季原物料成本 / Σ基準原物料成本 − 1'],['revenueTotal','本季營收總額','幣','Σ企業調整後營收'],['previousRevenueTotal','上季營收總額','幣','上一季快照'],['growthPct','本季營收成長率','%','本季營收 / 上季營收 − 1'],['previousGrowthPct','上季營收成長率','%','上一季快照'],['laborForce','勞動人口','人','初始 1,000，每季成長 2%'],['wageFactor','薪資係數','倍','1 + 0.03 × max(0, 5 − 失業率)'],['employed','就業人口','人','Σ企業員工人數'],['unemployed','失業人口','人','勞動人口 − 就業人口'],['unemploymentPct','本季失業率','%','失業人口 / 勞動人口'],['previousUnemploymentPct','上季失業率','%','上一季快照']]},
  {title:'B · 股市與信貸',items:[
    ['stockIndex','本季股市指數','點','100 × (1 + 全球市場事件與 QE/QT 衝擊)'],['previousStockIndex','上季股市指數','點','上一季快照；第 0 季基準 100'],['stockIndex3Ago','三季前股市指數','點','第 t−3 季快照'],['stockReturn1Pct','單季股市變化','%','本季指數 / 上季指數 − 1'],['stockReturn3Pct','三季股市變化','%','本季指數 / 三季前指數 − 1'],['totalLoans','本季總放款','幣','銀行放款存量'],['totalLoans3Ago','三季前總放款','幣','第 t−3 季快照'],['loanGrowth3Pct','三季放款成長','%','本季放款 / 三季前放款 − 1']]},
  {title:'C · 銀行風險',items:[
    ['liquidAssets','流動資產','幣','銀行流動資產存量'],['shortTermLiabilities','短期負債','幣','銀行短期負債存量'],['liquidityPct','流動性比率','%','流動資產 / 短期負債'],['nonperformingLoans','不良放款','幣','銀行壞帳存量'],['nplPct','不良放款率','%','不良放款 / 總放款']]},
  {title:'D · 聯準會政策',items:[
    ['fedRatePct','本季政策利率','%','基準 4%，政策變動為持久狀態'],['rateCooldownRounds','利率冷卻剩餘','季','利率決策後 t+1、t+2 季冷卻'],['monetaryProgram','QE / QT 狀態','','兩季估值與利息效果'],['monetaryProgramRoundsLeft','QE / QT 剩餘','季','方案生效兩季']]}
];
function selectedSnapshot(){if(snapshotSelection==='preview'||!state.economicHistory.length)return {snapshot:makeSnapshot(state),preview:true};const n=snapshotSelection==='latest'?state.economicHistory.at(-1).round:Number(snapshotSelection);return {snapshot:getEconomicSnapshot(state,n)||state.economicHistory.at(-1),preview:false}}
function metricValue(s,key,unit){const value=s[key];if(key==='monetaryProgram')return `<strong>${value||'無'}</strong>`;if(value===null||value===undefined)return '<strong class="missing">—（資料不足）</strong>';const d=unit==='%'||unit==='倍'?2:unit==='點'?1:0;return `<strong>${Number(value).toLocaleString('zh-TW',{minimumFractionDigits:d,maximumFractionDigits:d})}${unit?` <small>${unit}</small>`:''}</strong>`}
function renderDashboard(){
  const options=[`<option value="preview">第 ${state.round} 季 · 目前預估</option>`,...state.economicHistory.slice().reverse().map(s=>`<option value="${s.round}">第 ${s.round} 季 · 已結算</option>`)];
  $('#snapshot-select').innerHTML=options.join('');
  $('#snapshot-select').value=snapshotSelection==='latest'&&state.economicHistory.length?String(state.economicHistory.at(-1).round):snapshotSelection;
  if(!$('#snapshot-select').value){snapshotSelection='latest';$('#snapshot-select').value=state.economicHistory.length?String(state.economicHistory.at(-1).round):'preview'}
  const {snapshot:s,preview}=selectedSnapshot();
  const dateLabel=`第 ${s.round} 季${preview?' · 尚未結算的預估':' · 已結算快照'}`;
  $('#dashboard-body').innerHTML=`<div class="dashboard-banner">${dateLabel}｜${preview?'本季抽卡與經營調整會立即更新預估；聯準會只讀取結算後保存的快照。':'以下數值與 F01–F10 判斷來自同一份已儲存快照。'} 缺少歷史值時顯示「資料不足」。</div>${dashboardGroups.map(g=>`<section class="dashboard-section"><h3>${g.title}</h3><div class="metric-grid">${g.items.map(([key,name,unit,formula])=>`<article class="metric-card"><span class="metric-name">${name}</span>${metricValue(s,key,unit)}<small>來源：${dateLabel} · ${s[key]===null&&key!=='monetaryProgram'?'資料不足':preview?'預估':'已結算'}</small><div class="formula">${formula}</div></article>`).join('')}</div></section>`).join('')}<section class="dashboard-section"><h3>D · 十條規則雷達</h3>${preview?'<div class="empty-state">本季規則會在所有玩家完成行動後評估。</div>':renderRuleList(getFedRuleEvaluations(state,s.round))}</section>`;
}
const statusNames={selected:'已採用',matched:'符合',not_matched:'未符合',insufficient_data:'資料不足',suppressed_by_priority:'優先序覆蓋',rate_cooldown:'利率冷卻'};
function renderRuleList(items){if(!items)return '<div class="empty-state">尚無規則評估。</div>';return `<div class="rule-list">${FED_RULES.map(r=>{const x=items.find(e=>e.ruleId===r.id);return `<article class="rule-card"><div class="rule-top"><h3>${r.id} · ${r.name}</h3><span class="status-pill ${x.status}">${statusNames[x.status]}</span></div><p>${x.comparisons.map(h).join('<br>')}</p><p>${h(x.reason||r.formula)}</p><code>欄位：${r.fields.join('、')}</code></article>`}).join('')}</div>`}
function renderFed(){
  const latest=state.economicHistory.at(-1);
  if(!latest){$('#fed-body').innerHTML='<div class="empty-state">第 1 季結算後，這裡會列出十條規則的比較數值、優先序及政策決策。</div>';return}
  const decision=getFedDecision(state,latest.round),evals=getFedRuleEvaluations(state,latest.round);
  const rulesOpen=$('#fed-rules')?.open;
  $('#fed-body').innerHTML=`<div class="fed-hero"><div><span>第 ${latest.round} 季已生效利率</span><strong>${decimal(latest.fedRatePct,2)}%</strong></div><div><span>候選／採用規則</span><strong>${decision.ruleId||'無'}</strong></div><div><span>本季政策結論</span><strong>${h(decision.action)}</strong></div><div><span>生效季數／冷卻</span><strong>第 ${decision.nextEffectiveRound} 季 · ${latest.rateCooldownRounds} 季</strong></div></div><details id="fed-rules" class="disclosure-panel" ${rulesOpen?'open':''}><summary><span><small>RULE EVALUATION</small><strong>規則判斷</strong><em>優先序：F08 → F09 → F07 → F03 → F01 → F06 → F04 → F02 → F05 → F10</em></span><i aria-hidden="true">⌄</i></summary><div class="disclosure-content">${renderRuleList(evals)}</div></details>`;
}
function chart(data,key,title,color){if(!data.length)return `<div class="empty-state">${title}：等待第一季結算。</div>`;const values=data.map(x=>x[key]).filter(Number.isFinite),min=Math.min(...values),max=Math.max(...values),span=max-min||1;const points=data.map((s,i)=>`${35+(i/(Math.max(data.length-1,1)))*660},${165-((s[key]-min)/span)*125}`).join(' ');return `<div class="history-chart"><h3>${title}</h3><svg viewBox="0 0 730 190" role="img" aria-label="${title}歷史折線圖"><line x1="30" y1="165" x2="700" y2="165" stroke="#dfe8e3"/><polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${data.map((s,i)=>{const x=35+(i/Math.max(data.length-1,1))*660,y=165-((s[key]-min)/span)*125;return `<circle cx="${x}" cy="${y}" r="4" fill="${color}"><title>第 ${s.round} 季：${decimal(s[key],1)}</title></circle><text x="${x}" y="185" text-anchor="middle" font-size="10" fill="#899b93">${s.round}</text>`}).join('')}</svg><div class="chart-legend"><span><i style="background:${color}"></i>${title} · 依已結算快照</span></div></div>`}
function renderHistory(){const data=state.economicHistory;$('#history-body').innerHTML=`<div class="history-layout"><div>${chart(data,'revenueTotal','全市場營收', '#0e9186')}${chart(data,'stockIndex','股市指數', '#597bae')}</div><div><div class="history-chart"><h3>各季數據</h3>${data.length?`<div style="overflow:auto"><table class="history-table"><thead><tr><th>季數</th><th>通膨</th><th>成長</th><th>失業</th><th>利率</th></tr></thead><tbody>${data.slice().reverse().map(s=>`<tr><td>${s.round}</td><td>${decimal(s.inflationPct,1)}%</td><td>${s.growthPct===null?'—':decimal(s.growthPct,1)+'%'}</td><td>${decimal(s.unemploymentPct,1)}%</td><td>${decimal(s.fedRatePct,2)}%</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">尚無已結算季數。</p>'}</div><div class="history-chart"><h3>遊戲動態</h3><div class="log-list">${state.log.length?state.log.slice(0,60).map(x=>`<div class="log-item">${h(x)}</div>`).join(''):'<div class="log-item">等待玩家啟動拉霸。</div>'}</div></div></div></div>`}
function render(){
  const onHome=page==='home';
  if(onHome||!state)setTableMode(false);
  $('#round-badge').hidden=onHome||!state;
  $('#home').hidden=!onHome;
  $('#home-btn').classList.toggle('active',onHome);
  if(onHome){
    $('#setup').hidden=true;$('#game').hidden=true;
    $('#home-play-btn').textContent=state?'返回對局 →':'設定玩家，開始遊戲 →';
    $('#home-status').textContent=state?`已有對局 · 第 ${state.round} 季，返回後可繼續遊玩。`:'一台電腦就能開始，大家輪流操作。';
    return;
  }
  if(!state){$('#setup').hidden=false;$('#game').hidden=true;renderSetup();soundWatch();return}
  $('#setup').hidden=true;$('#game').hidden=false;setTableMode(true);
  $('#round-number').textContent=String(state.round).padStart(2,'0');$('#round-limit').textContent=`／${state.maxRounds} 季`;
  // 事件、儀表板、聯準會、歷史紀錄：從選單打開，蓋在棋盤上面。
  document.querySelectorAll('#game .tab-page').forEach(p=>p.classList.toggle('active',p.id===`tab-${tab}`));
  renderBoard();renderTurn();renderDock();renderEconPill();renderMini();renderGoals();renderPlayers();renderEvents();renderDashboard();renderFed();renderHistory();
  scheduleBot();soundWatch();
}
/* ---------- 聲音（與連線版共用 online/sound.js） ---------- */
// 比對上一次畫面：新抽的卡、新的遊戲紀錄、換人、對局結束，各自播對應的音效；背景音樂跟著景氣換曲風。
// 右上角的「聲音」設定與第一次點擊解鎖。
if(typeof Sound!=='undefined'){Sound.autoUnlock();Sound.mountControls($('#snd-ctrl'))}
function sfx(name,arg){if(typeof Sound!=='undefined')Sound.play(name,arg)}
let soundLast=null;
function soundWatch(){
  if(typeof Sound==='undefined')return;
  if(!state){soundLast=null;Sound.setMood('lobby');return}
  const growth=state.economicHistory.at(-1)?.growthPct;
  Sound.setMood(state.status!=='playing'?'lobby':growth==null?'normal':growth<=-2?'recession':growth>=4?'boom':'normal');
  const now={game:state.sync?.gameId,log:state.log.length,draw:state.lastDraw?`${state.round}-${state.turnIndex}-${state.lastDraw.instanceId}`:null,turn:`${state.round}-${state.turnIndex}`,status:state.status};
  if(soundLast&&soundLast.game===now.game){
    let delay=0;
    if(now.draw&&now.draw!==soundLast.draw){Sound.play('flip');Sound.play({global:'market',personal:'chance',sector:'fortune'}[state.lastDraw.scope]);delay=700}
    if(now.log>soundLast.log)Sound.logEvent(state.log.slice(0,now.log-soundLast.log),delay);
    if(now.status==='playing'&&now.turn!==soundLast.turn)setTimeout(()=>Sound.play('turn'),300);
    if(now.status!=='playing'&&soundLast.status==='playing')setTimeout(()=>Sound.play('win'),1200);
  }
  soundLast=now;
}

function showCard(active){if(!active)return;const e=event(active.eventId);$('#modal-kicker').textContent=`${scopes[active.scope]} · ${e.id}`;$('#modal-title').textContent=e.name;$('#modal-target').textContent=`作用 ${e.duration} 季；${active.scope==='global'?'所有適用企業同時受影響':active.scope==='sector'?`${active.sector}所有企業受影響`:'只影響抽卡玩家'}`;$('#modal-effects').innerHTML=(e.desc?`<p>${h(e.desc)}</p>`:'')+effectChips(e);$('#card-modal').hidden=false}
function closeCard(){$('#card-modal').hidden=true}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// 棋子一格一格走：等角棋盤的棋子用 CSS transition 平滑移到下一格。
function moveTokenStep(position){
  animation?.visited.add(position);sfx('step',animation?.visited.size||1);
  if(tab!=='business'||page!=='game')return;
  document.documentElement.style.setProperty('--iso-step',`${Math.max(60,(animation?.stepMs??400)-60)}ms`);
  renderPawns();
}
function routeTo(from,dice,end){const full=movementPath(from,Math.min(dice,BOARD.length)),i=full.indexOf(end);return i>=0?full.slice(0,i+1):full}
function beginRollAnimation({playerId,from,dice,reels,path,reelsOnly=false,skipReels=false}){
  if(!state||state.players[state.turnIndex]?.id!==playerId||state.dice!==dice)return;
  if(document.hidden||tab!=='business'||page!=='game')return;
  cancelAnimation();
  const serial=animationSerial;
  const finalReels=Array.isArray(reels)&&reels.length===2?reels:[0,0];
  const route=reelsOnly?[]:path||routeTo(from,dice,state.players[state.turnIndex].position);
  animation={playerId,position:from,dice,reels:finalReels,path:route,stepMs:stepMsFor(route.length),displayReels:skipReels?[...finalReels]:[0,0],reelPositions:skipReels?[...finalReels]:[0,0],spinning:skipReels?[false,false]:[true,true],visited:new Set(),stage:skipReels?'moving':'rolling'};
  renderBoard();renderTurn();renderDock();
  void (async()=>{
    if(skipReels)return moveAlong(serial);
    const stopTicks=[8,14];sfx('spin');
    for(let tick=0;tick<16;tick++){
      await pause(110);
      if(serial!==animationSerial)return;
      const windows=document.querySelectorAll('#board .slot-reel');
      for(let i=0;i<2;i++){
        if(!animation.spinning[i])continue;
        if(tick<stopTicks[i])animation.reelPositions[i]++;
        else {
          const difference=(finalReels[i]-animation.reelPositions[i]%7+7)%7;
          animation.reelPositions[i]+=difference||7;
          animation.spinning[i]=false;sfx('reelStop',i);
        }
        animation.displayReels[i]=animation.reelPositions[i]%7;
        const reel=windows[i];if(!reel)continue;
        reel.querySelector('.slot-strip').style.transform=`translateY(-${animation.reelPositions[i]*100}%)`;
        reel.classList.toggle('spinning',animation.spinning[i]);
        reel.setAttribute('aria-label',`第 ${i+1} 個轉輪：${animation.displayReels[i]}`);
      }
    }
    if(serial!==animationSerial)return;
    animation.displayReels=[...finalReels];animation.spinning=[false,false];
    animation.stage='result';renderBoard();renderTurn();renderDock();
    await pause(600);
    if(serial!==animationSerial)return;
    if(reelsOnly){animation=null;renderBoard();renderTurn();renderDock();return}
    animation.stage='moving';renderBoard();renderTurn();renderDock();
    await moveAlong(serial);
  })();
}
async function moveAlong(serial){
  for(const position of animation.path){
    if(serial!==animationSerial)return;
    animation.position=position;moveTokenStep(position);
    await pause(animation.stepMs);
  }
  if(serial!==animationSerial)return;
  animation=null;renderBoard();renderTurn();renderDock();scheduleBot();
}

/* ---------- Bot 自動操作 ---------- */
function scheduleBot(){
  clearTimeout(botTimer);botTimer=null;
  if(!state||state.status!=='playing'||page!=='game'||botPaused||animation||document.hidden)return;
  const p=currentPlayer();if(!p?.bot)return;
  const reading=currentCard()||state.phase==='choice'||effectiveFedNotice();
  botTimer=setTimeout(botTick,reading?Math.max(READ_MS,BOT_SPEEDS[botSpeed].ms*1.8):BOT_SPEEDS[botSpeed].ms);
}
async function botTick(){
  botTimer=null;
  if(!state||animation||botPaused||state.status!=='playing')return;
  const p=currentPlayer();if(!p?.bot)return;
  if(state.phase==='roll'){await rollWithAnimation();if(!animation)render();return}
  if(state.phase==='adjust'){await confirmWithAnimation(botAdjust(state,p,Math.random));if(!animation)render();return}
  const shown=state.phase==='manage'&&currentCard();
  if(shown){dismissedCardKey=shown.key;render();return}
  await run(()=>{
    const q=currentPlayer();if(!q?.bot||state.status!=='playing')return;
    if(state.phase==='strike')return void endTurn(state);
    if(state.phase==='draw')return void drawEvent(state);
    if(state.phase==='choice')return void resolveChoice(state,q.id,botChoice(state,q,Math.random));
    if(state.phase==='manage'){
      const key=`${state.sync?.gameId}:${state.round}:${state.turnIndex}`;
      if(botMemo.key!==key)botMemo={key,memo:{}};
      const step=botManageStep(state,q,botMemo.memo,Math.random);
      if(!step)return void endTurn(state);
      if(step.type==='loan')issueLoan(state,q.id,step.amount);
      else if(step.type==='project')buyFinanceProject(state,q.id,step.id);
      else if(step.type==='service')buyFinanceService(state,q.id,step.id);
      else adjustStaff(state,q.id,step.delta);
    }
  });
}
document.addEventListener('visibilitychange',()=>scheduleBot());

async function rollWithAnimation(){
  if(animation)return;
  let result=null,from=null,playerId=null;
  try{
    await withGameLock(()=>{
      if(!ensureFresh())return;
      const player=currentPlayer();from=player.position;playerId=player.id;
      result=rollDice(state);save();render();
    });
    if(result)beginRollAnimation({playerId,from,dice:result.dice,reels:result.reels,path:result.path,reelsOnly:!!result.pending});
  }catch(e){notify(e.message||'無法啟動拉霸')}
}
async function confirmWithAnimation(adjust){
  if(animation)return;
  let result=null,from=null,playerId=null;
  try{
    await withGameLock(()=>{
      if(!ensureFresh())return;
      const player=currentPlayer();from=player.position;playerId=player.id;
      result=confirmMove(state,player.id,adjust);save();render();
    });
    if(result)beginRollAnimation({playerId,from,dice:result.dice,reels:result.reels,path:result.path,skipReels:true});
  }catch(e){notify(e.message||'無法調整步數')}
}

$('#add-player').addEventListener('click',()=>{if(setupPlayers.length<8){const used=new Set(setupPlayers.map(x=>x.roleId));let number=1;while(setupPlayers.some(x=>x.name===`玩家 ${number}`))number++;setupPlayers.push({name:`玩家 ${number}`,roleId:ROLES.find(x=>!used.has(x.id)).id,control:'human'});renderSetup()}});
$('#setup-players').addEventListener('input',e=>{if(e.target.dataset.setupName!==undefined)setupPlayers[Number(e.target.dataset.setupName)].name=e.target.value});
$('#setup-players').addEventListener('change',e=>{if(e.target.dataset.setupRole!==undefined)setupPlayers[Number(e.target.dataset.setupRole)].roleId=e.target.value;if(e.target.dataset.setupControl!==undefined)setupPlayers[Number(e.target.dataset.setupControl)].control=e.target.value});
$('#setup-players').addEventListener('click',e=>{const i=e.target.dataset.removePlayer;if(i!==undefined&&setupPlayers.length>2){setupPlayers.splice(Number(i),1);renderSetup()}});
$('#start-btn').addEventListener('click',async()=>{try{await withGameLock(()=>{const saved=readStored();if(saved){adoptShared(saved);notify('已加入另一個頁籤的對局。');return}const next=createGame({players:setupPlayers.map(p=>({name:p.name,roleId:p.roleId,bot:p.control&&p.control!=='human'?makeBot(p.control):null})),targetWealth:$('#target-input').value,maxRounds:$('#rounds-input').value,financeLearning:$('#finance-learning').checked});prepareNewSession(next);state=next;page='game';$('#setup-error').textContent='';tab='business';snapshotSelection='preview';rememberView();save();render()})}catch(e){$('#setup-error').textContent=e.message}});
// 全螢幕桌面：覆蓋頁、浮動面板、座位頭像；點面板以外的地方就把面板收起來。
$('#game').addEventListener('click',e=>{
  if(!state)return;
  const tb=e.target.closest('[data-tab]');if(tb){tab=tb.dataset.tab;openPanel=null;openPlayerId=null;rememberView();render();return}
  const pb=e.target.closest('[data-panel]');if(pb){togglePanel(pb.dataset.panel);return}
  const seat=e.target.closest('[data-seat-player]');if(seat){toggleSeat(seat.dataset.seatPlayer);return}
  if(openPanel&&!e.target.closest('.tg-panel'))closePanels();
});
$('#snapshot-select').addEventListener('change',e=>{snapshotSelection=e.target.value;rememberView();renderDashboard()});
$('#game').addEventListener('click',e=>{
  const a=e.target.closest('[data-action]');if(!a||!state)return;
  const action=a.dataset.action,p=currentPlayer();
  if(action==='new-game'){void resetGame();return}
  if(action==='toggle-drawer'){drawerOpen=!drawerOpen;renderDock();return}
  if(action==='view-card'){openCardView(a.dataset.kind,a.dataset.id,a.dataset.player);return}
  if(action==='bot-pause'){botPaused=!botPaused;render();return}
  if(action==='bot-speed'){botSpeed=a.dataset.value;try{localStorage.setItem('economy-board-bot',JSON.stringify({speed:botSpeed}))}catch{}render();return}
  if(p?.bot)return;
  if(action==='roll'){void rollWithAnimation();return}
  if(animation)return;
  if(action==='draw-card'){void run(()=>drawEvent(state));return}
  if(action==='move-adjust'){void confirmWithAnimation(Number(a.dataset.value));return}
  if(action==='choose'){void run(()=>resolveChoice(state,p.id,a.dataset.value));return}
  if(action==='dismiss-card'){dismissedCardKey=currentCard()?.key||null;renderBoard();renderTurn();renderDock();renderPlayers();scheduleBot();return}
  if(state.phase==='draw'||currentCard())return;
  if(action==='end-turn'){run(()=>{const result=endTurn(state);if(result){snapshotSelection='latest';rememberView();notify(result.finished?'對局結束，請查看勝負結果。':`第 ${result.snapshot.round} 季已結算。`)}});return}
  if(action==='finance-project'){void run(()=>buyFinanceProject(state,p.id,a.dataset.value));return}
  if(action==='finance-service'){void run(()=>buyFinanceService(state,p.id,a.dataset.value));return}
  if(['finance-buy','finance-sell'].includes(action)){void run(()=>tradeFinanceAsset(state,p.id,$('#finance-asset').value,Number($('#finance-asset-amount').value),action==='finance-buy'?'buy':'sell'));return}
  const numberId=['hire','layoff'].includes(action)?'#staff-count':['loan','repay'].includes(action)?'#loan-amount':'#bad-amount';
  const n=Number($(numberId)?.value);
  run(()=>{if(action==='hire')adjustStaff(state,p.id,n);else if(action==='layoff')adjustStaff(state,p.id,-n);else if(action==='loan')issueLoan(state,p.id,n,$('#finance-loan-type')?.value);else if(action==='repay')repayLoan(state,p.id,n);else if(action==='mark-bad')updateBadLoans(state,p.id,n);else if(action==='recover-bad')updateBadLoans(state,p.id,-n)});
});
$('#game').addEventListener('input',e=>{if(e.target.id==='staff-count')renderStaffPreview();if(e.target.id==='loan-amount')renderFinanceLoanPreview()});
$('#game').addEventListener('change',e=>{if(e.target.id==='finance-loan-type')renderFinanceLoanPreview()});
document.querySelectorAll('[data-close-modal]').forEach(x=>x.addEventListener('click',closeCard));
$('#card-viewer').addEventListener('click',e=>{if(e.target.id==='card-viewer'||e.target.closest('[data-action="close-viewer"]'))closeCardView()});
// Esc：依序關掉卡牌檢視、浮動面板、覆蓋頁、回合面板。
document.addEventListener('keydown',e=>{
  if(e.key!=='Escape')return;
  if(!$('#card-modal').hidden){closeCard();return}
  if(!$('#card-viewer').hidden){closeCardView();return}
  if(!state||page!=='game')return;
  if(openPanel||openPlayerId){closePanels();return}
  if(tab!=='business'){tab='business';rememberView();render();return}
  if(drawerOpen){drawerOpen=false;renderDock()}
});
addEventListener('resize',()=>{if(openPanel&&state&&page==='game')renderPlayers()});
let resetArmedUntil=0;
async function resetGame(){
  // 不使用 confirm()：部分嵌入環境會直接回傳 false。改為 4 秒內再按一次確認。
  if(state&&state.status==='playing'&&Date.now()>resetArmedUntil){resetArmedUntil=Date.now()+4000;notify('再按一次確認開始新遊戲；目前對局會清除，建議先匯出備份。');return}
  resetArmedUntil=0;
  await withGameLock(()=>{const stored=readStored();if(stored&&isNewerGame(stored,state))state=stored;clearSave();cancelAnimation();closeCard();state=null;page='game';tab='business';rememberView();render()});
}
$('#home-btn').addEventListener('click',()=>{page='home';closeCard();render();window.scrollTo({top:0,behavior:'smooth'})});
$('#home-play-btn').addEventListener('click',()=>{page='game';render();window.scrollTo({top:0,behavior:'smooth'})});
$('#new-game-btn').addEventListener('click',()=>{void resetGame()});
$('#open-tab-btn').addEventListener('click',()=>{window.open(location.href,'_blank','noopener')});
$('#export-btn').addEventListener('click',()=>{if(!state){notify('目前沒有可匯出的對局。');return}const blob=new Blob([exportGame(state)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`經濟棋局-第${state.round}季.json`;a.click();URL.revokeObjectURL(url)});
$('#import-file').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;try{const imported=importGame(await file.text());await withGameLock(()=>{const stored=readStored();if(stored&&isNewerGame(stored,state))state=stored;prepareNewSession(imported);cancelAnimation();state=imported;page='game';tab='business';snapshotSelection='latest';rememberView();save();render()});notify('存檔已載入，其他頁籤也已更新。')}catch(err){notify(err.message||'無法讀取存檔')}e.target.value=''});
window.addEventListener('storage',e=>{
  if(e.key!==storageKey)return;
  if(e.newValue){try{adoptShared(importGame(e.newValue))}catch{}}
  else{const saved=readStored();if(saved)adoptShared(saved);else if(saved===null){resetAt=Math.max(resetAt,Date.now());cancelAnimation();closeCard();state=null;render()}}
});
if(channel)channel.onmessage=e=>{
  const message=e.data;if(!message||message.writerId===tabId)return;
  if(message.type==='state'){try{adoptShared(importGame(JSON.stringify(message.game)))}catch{}}
  if(message.type==='reset'&&(!state||message.updatedAt>=syncInfo(state).updatedAt)){resetAt=Math.max(resetAt,message.updatedAt);cancelAnimation();closeCard();state=null;render()}
};
function syncOnFocus(){const saved=readStored();if(saved)adoptShared(saved);else if(saved===null&&state){cancelAnimation();closeCard();state=null;render()}}
window.addEventListener('focus',syncOnFocus);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncOnFocus()});
const savedAtStart=readStored();if(savedAtStart){state=savedAtStart;snapshotSelection='latest'}
renderHomeRoles();
render();
