import {TIERS,ROLES,START,GOAL,BASE_JOB,JOBS,DESTINIES,DESTINY_RULES,DESTINY_OFFER,BOARD,HIGHWAY,ABROAD,CAR,FORTUNE_CARDS,MARKET_EVENTS,CHANCE_CARDS,LOSS_CARDS,ABROAD_CARDS,ECONOMY,INSURANCE,FATIGUE,OVERTIME,CREDIT,CENTRAL_BANK_RULES,RATE_BOUNDS,ECON_TILES,INTERACT,ASSET_CARDS,ASSET_JOBS,diceOdds,HAND_LIMIT,LOTTERY,lotteryPrize} from './data.js';

// 兩種玩法共用同一套引擎：
//   jobs（A 工作卡版）：所有人從基本工作與學貸開始，靠工作卡換工作，淨資產先到目標者獲勝。
//   roles（B 角色版）：開局選四種角色之一，各有收入、負債與勝利目標，沒有工作卡。
// 天命卡、家鄉、買車與高速公路、機場與國外、合作／搶案子、景氣改變棋盤兩版都有。
export const VARIANTS={jobs:{label:'工作卡版',short:'A'},roles:{label:'角色版',short:'B'}};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const round2=n=>Math.round((n+Number.EPSILON)*100)/100;
export const tierById=id=>TIERS.find(r=>r.id===id);
export const roleById=id=>ROLES.find(r=>r.id===id);
export const jobById=id=>id?JOBS.find(j=>j.id===id)??ASSET_JOBS.find(j=>j.id===id):BASE_JOB;
// 角色版沒有工作卡：把角色當成一份固定的「工作」，收入、生活費與階層都來自角色。
const roleJob=r=>({id:`R-${r.id}`,name:r.title,icon:r.icon,tier:r.id,salary:r.salary,living:r.living,bonusMonths:r.bonusMonths,desc:r.story,role:true});
export const jobOf=p=>p.variant==='roles'?roleJob(roleById(p.roleId)):jobById(p.jobId);
export const destinyById=id=>DESTINIES.find(d=>d.id===id);
// 天命卡：開局那張（destinyId）加上好運卡「天命加持」多抽的（extraDestinies）都有效。
export const hasDestiny=(p,id)=>p.destinyId===id||!!p.extraDestinies?.includes(id);
export const destinyIds=p=>[p.destinyId,...(p.extraDestinies??[])].filter(Boolean);
const DR=DESTINY_RULES;
// 天命的覺醒進度與狀態跟著卡片存在玩家身上（交換人生時一起交換）。
export const destinyState=(p,id)=>((p.destinyState??={})[id]??={progress:0,awakened:false});
export const awakened=(p,id)=>hasDestiny(p,id)&&!!p.destinyState?.[id]?.awakened;
export function destinyStatus(p,id){const d=destinyById(id),st=p.destinyState?.[id]??{};return {need:d.awaken.need,progress:Math.min(st.progress||0,d.awaken.need),awakened:!!st.awakened}}
// 覺醒進度：add 累加、set 取較大值（例如同時持有的資產數）、reset 歸零（連續條件中斷）。
function bumpDestiny(state,p,id,{add=1,set=null,reset=false}={}){
  if(!hasDestiny(p,id))return false;
  const st=destinyState(p,id);if(st.awakened)return false;
  st.progress=reset?0:set!==null?Math.max(st.progress||0,set):(st.progress||0)+add;
  if(st.progress>=destinyById(id).awaken.need){awaken(state,p,id);return true}
  return false;
}
function awaken(state,p,id){
  const st=destinyState(p,id),d=destinyById(id);
  st.awakened=true;st.progress=d.awaken.need;
  let extra='';
  if(id==='D01'){const g=round2(DR.D01.lump*baseSalary(p));p.cash=round2(p.cash+g);extra=`（拿到 ${money(g)}）`}
  if(id==='D09')p.salaryFactor=round2(p.salaryFactor*(1+DR.D09.salary/100)*10000)/10000;
  if(id==='D11')st.mult=st.base;
  state.awakenSeq=(state.awakenSeq||0)+1;
  state.lastAwaken={playerId:p.id,destinyId:id,seq:state.awakenSeq};
  say(state,`✨ ${p.name}的天命「${d.name}」覺醒為「${d.awaken.name}」：${d.awaken.effect}${extra}`);
}
// 天命卡上手時的一次性效果（開局選的、天命加持多抽的都一樣）。
function applyDestinyStart(state,p,id){
  const st=destinyState(p,id);
  if(id==='D09'){
    const stu=p.debts.filter(d=>d.type==='student');
    if(stu.length)for(const d of stu)d.balance=round2(d.balance/2);
    else {const g=round2(DR.D09.scholarship*baseSalary(p));p.cash=round2(p.cash+g);say(state,`${p.name}沒有學貸，改拿獎學金 ${money(g)}。`)}
    st.debtId=smallestDebt(p)?.id??null;
    if(!st.debtId)awaken(state,p,id);
  }
  if(id==='D11'){st.base=DR.D11.base;st.mult=DR.D11.base}
}
const smallestDebt=p=>[...p.debts].sort((a,b)=>a.balance-b.balance)[0]??null;
// 學霸：開局金額最小的那筆債還清就覺醒。
function checkDebtAwaken(state,p){
  if(!hasDestiny(p,'D09')||awakened(p,'D09'))return;
  const st=destinyState(p,'D09');
  if(st.debtId===undefined)st.debtId=smallestDebt(p)?.id??null;
  if(!st.debtId||!p.debts.some(d=>d.id===st.debtId))bumpDestiny(state,p,'D09',{set:1});
}
// 擲骰的天命加成（應徵、應考、開分店另外算在 examTarget／expandAsset）。
const LUCKY_KINDS=['chance','steal','lawsuit','rent','angel','sea','alliance','family'];
function rollMod(state,p,r){
  if(!p)return 0;let m=0;
  if(hasDestiny(p,'D11')&&LUCKY_KINDS.includes(r.kind))m+=DR.D11.dice;
  if(hasDestiny(p,'D02')&&r.kind==='chance'&&DR.D02.speculative.includes(r.ctx?.cardId))m+=awakened(p,'D02')?DR.D02.awakenedDice:DR.D02.dice;
  return m;
}
const speculationFailed=o=>(o.stakeX??0)<1&&!o.investment&&!o.asset&&!o.delayedCash&&!o.cash;
// 疲勞：鐵人體質增加減半、恢復也減半（覺醒後恢復正常）；覺醒後過勞門檻提高。
export const burnoutOf=p=>awakened(p,'D04')?DR.D04.burnout:FATIGUE.burnout;
// 手牌上限：消息靈通 +1（覺醒後 +2）。
export const handLimit=p=>HAND_LIMIT+(hasDestiny(p,'D13')?awakened(p,'D13')?DR.D13.awakenedHand:DR.D13.hand:0);
// 手牌是不是明牌（消息靈通還沒覺醒）。
export const openHand=p=>hasDestiny(p,'D13')&&!awakened(p,'D13');
// 生活費倍數：勤儉持家打折、人脈王紅白帖。
export function livingFactor(p){
  let pct=0;
  if(hasDestiny(p,'D06'))pct+=awakened(p,'D06')?DR.D06.awakenedLiving:DR.D06.living;
  return 1+pct/100;
}
// 賭徒狂熱：這一把要押多少。
export function gambleStake(p){const st=destinyState(p,'D11');return round2((awakened(p,'D11')?st.base:st.mult??DR.D11.base)*baseSalary(p))}
export const cardById=id=>[...FORTUNE_CARDS,...MARKET_EVENTS,...CHANCE_CARDS,...LOSS_CARDS,...JOBS,...ABROAD_CARDS,...ASSET_CARDS].find(c=>c.id===id);
export const isAssetCard=card=>!!card?.asset;
export const isJobCard=card=>!!card&&card.id.startsWith('J');
// 階層相關數值：可以是數字，或 {low:..,office:..,exec:..,free:..,default:..}
export const val=(x,tier)=>x!==null&&typeof x==='object'&&!Array.isArray(x)?(x[tier]??x.default??0):x??0;
const nextRandom=state=>{let x=state.rng|0;x^=x<<13;x^=x>>>17;x^=x<<5;state.rng=x|0;return (x>>>0)/4294967296};
const weightedPick=(state,items)=>{const total=items.reduce((s,x)=>s+x.weight,0);let r=nextRandom(state)*total;for(const x of items){r-=x.weight;if(r<0)return x}return items.at(-1)};
const pickOutcome=(state,outcomes)=>{let r=nextRandom(state);for(const o of outcomes){r-=o.p;if(r<0)return o}return outcomes.at(-1)};
const d6=state=>1+Math.floor(nextRandom(state)*6);
const rollN=(state,n)=>{let sum=0;for(let k=0;k<n;k++)sum+=d6(state);return sum};
const rollEach=(state,n)=>Array.from({length:n},()=>d6(state));
// 幸運符：啟用後下一次擲骰（工作錄取、應考、開分店、機會卡）點數 +2，用掉就歸零。
const useLuck=p=>{const b=p.luckBonus||0;p.luckBonus=0;return b};
const playerById=(state,id)=>state.players.find(p=>p.id===id);
const current=state=>state.players[state.turnIndex];
const say=(state,text)=>state.log.unshift(`第 ${state.round} 季｜${text}`);
export const money=n=>`${round2(n).toLocaleString('zh-TW',{maximumFractionDigits:2})} 萬`;

/* ---------- 擲骰：每次都由玩家自己按 ---------- */
// requestRoll 建立一個待擲的骰子（dice 階段），由 spec.playerId 按下 rollPending 才真正擲出；
// 擲完交給 ROLL_HANDLERS[kind] 結算並決定下一個階段。autoDice 時直接擲（模擬、測試）。
function requestRoll(state,spec){
  state.rollSeq=(state.rollSeq||0)+1;
  const r={id:state.rollSeq,...spec};
  if(state.autoDice){resolveRoll(state,r);return {rolled:true,pending:false}}
  state.pendingRoll=r;state.phase='dice';
  return {rolled:true,pending:true};
}
// 現在該誰擲骰（季結算時可能不是輪到的玩家）。
export const roller=state=>state.phase==='dice'&&state.pendingRoll?playerById(state,state.pendingRoll.playerId):null;
export function rollPending(state,playerId,forced){
  const r=state.pendingRoll;
  if(state.status!=='playing'||state.phase!=='dice'||!r)throw Error('現在不需要擲骰。');
  if(r.playerId!==playerId)throw Error('現在不是你擲骰。');
  state.pendingRoll=null;
  return resolveRoll(state,r,forced);
}
function resolveRoll(state,r,forced){
  const p=playerById(state,r.playerId),dice=forced??rollEach(state,r.dice);
  const luck=r.luck?useLuck(p):0,bonus=luck+rollMod(state,p,r);
  let sum=dice.reduce((t,x)=>t+x,0)+bonus;
  if(r.kind==='income')sum=Math.min(6,sum);
  state.lastRoll={seq:r.id,playerId:r.playerId,kind:r.kind,label:r.label,dice,bonus,sum,text:''};
  const text=ROLL_HANDLERS[r.kind](state,r,sum,dice);
  if(state.lastRoll?.seq===r.id)state.lastRoll.text=text||'';
  return state.lastRoll;
}
// 不經過 dice 階段、但由玩家按鈕觸發的擲骰（應考、開分店）：也記成 lastRoll 讓畫面播動畫。
function noteRoll(state,p,kind,label,dice,bonus,text){
  state.rollSeq=(state.rollSeq||0)+1;
  state.lastRoll={seq:state.rollSeq,playerId:p.id,kind,label,dice,bonus,sum:dice.reduce((t,x)=>t+x,0)+bonus,text};
}
const ROLL_HANDLERS={
  chance(state,r,sum){
    const p=playerById(state,r.playerId),x=r.ctx,roll=clamp(sum,r.dice,6*r.dice);
    const o=x.outcomes.find(y=>roll>=y.roll[0]&&roll<=y.roll[1]);
    const before=p.cash;applyEffects(state,p,o,x.stake);
    if(DR.D02.speculative.includes(x.cardId)&&speculationFailed(o))bumpDestiny(state,p,'D02');
    const cash=round2(p.cash-before-x.stake),text=x.hideRoll?o.text:`擲出 ${roll}：${o.text}`;
    say(state,`${p.name}選擇「${x.label}」：${text}`);
    state.lastResult={text,cash,option:x.label};
    checkGoal(state,p);advanceQueue(state);
    return text;
  },
  job(state,r,sum){
    const p=playerById(state,r.playerId),card=jobById(r.ctx.jobId),{need,bonus}=examTarget(p,card),ok=sum+bonus>=need;
    state.lastExam={jobId:card.id,roll:sum,bonus,need,ok};
    let text;
    if(ok){setJob(state,p,card.id);text=`擲出 ${sum}${bonus?`＋${bonus}`:''}，錄取！`}
    else text=`擲出 ${sum}${bonus?`＋${bonus}`:''}，沒有錄取${r.ctx.cost?'，學費不退':''}。`;
    say(state,`${p.name}對「${card.name}」：${text}`);
    state.lastResult={text,cash:-(r.ctx.cost||0),option:r.ctx.label};
    checkGoal(state,p);advanceQueue(state);
    return text;
  },
  lottery(state,r,sum,dice){
    const p=playerById(state,r.playerId),L=LOTTERY,lo=state.lottery,prize=lotteryPrize(dice);
    let amount=0;
    if(prize==='jackpot'){amount=lo.pool;lo.pool=L.start;lo.jackpots++}
    else if(prize==='second')amount=L.second;
    else if(prize==='third')amount=L.third;
    p.cash=round2(p.cash+amount);p.stats.lotteryWon=round2((p.stats.lotteryWon||0)+amount);
    const ll=state.lastLottery;ll.tickets.push({dice,prize,amount});ll.pool=lo.pool;
    const NAME={jackpot:'頭獎',second:'二獎',third:'三獎'},text=`擲出 ${dice.join('-')}：${prize?`${NAME[prize]}！+${money(amount)}`:'沒中'}`;
    if(prize)say(state,`${p.name}的彩券擲出 ${dice.join('-')}，中了${NAME[prize]} ${money(amount)}！`);
    const left=r.ctx.left-1;
    if(left>0){requestRoll(state,{kind:'lottery',playerId:p.id,dice:3,label:`彩券第 ${r.ctx.total-left+1}／${r.ctx.total} 張`,ctx:{...r.ctx,left}});return text}
    const won=round2(ll.tickets.reduce((t,x)=>t+x.amount,0)),hits=ll.tickets.filter(t=>t.prize);
    state.lastResult={text:`${ll.tickets.length} 張彩券：${ll.tickets.map(t=>t.dice.join('-')).join('、')}。${hits.length?`共中 ${money(won)}！`:'全部沒中。'}`,cash:round2(won-r.ctx.cost),option:'彩券行'};
    say(state,`${p.name}的 ${ll.tickets.length} 張彩券開獎完畢：${hits.length?`共中 ${money(won)}`:'全部沒中'}。目前累積彩金 ${money(lo.pool)}。`);
    checkGoal(state,p);advanceQueue(state);
    return text;
  },
  alliance(state,r,roll){
    const p=playerById(state,r.ctx.fromId),t=playerById(state,r.ctx.targetId),A=INTERACT.alliance,ok=roll>=A.acceptRoll;
    if(ok){
      const until=state.round+A.rounds-1;
      for(const x of [p,t])x.effects.push({source:'C13',income:A.pct,until,partnerId:x===p?t.id:p.id});
      const losers=r.ctx.declined.map(id=>playerById(state,id)).filter(x=>x&&!x.bankrupt);
      for(const x of losers)x.effects.push({source:'C13-decline',income:A.declinePct,until:state.round+A.declineRounds-1});
      const extra=losers.length?`；拒絕邀請的${losers.map(x=>x.name).join('、')}收入 ${A.declinePct}%，持續 ${A.declineRounds} 季`:'';
      state.lastResult={text:`${t.name}答應了，擲出 ${roll}，合作順利：雙方收入 +${A.pct}%，到第 ${until} 季${extra}。`,cash:0,option:`邀請 ${t.name} 合作`};
      say(state,`${p.name}與${t.name}合作（擲出 ${roll}），雙方收入 +${A.pct}%，到第 ${until} 季${extra}。`);
    } else {
      const until=state.round+A.falloutRounds-1;
      for(const x of [p,t])x.effects.push({source:'C13-fallout',income:A.falloutPct,until});
      state.lastResult={text:`${t.name}答應了，但擲出 ${roll}，合作鬧翻：雙方收入 ${A.falloutPct}%，到第 ${until} 季。`,cash:0,option:`邀請 ${t.name} 合作`};
      say(state,`${p.name}和${t.name}合作鬧翻（擲出 ${roll}），雙方收入 ${A.falloutPct}%，到第 ${until} 季。`);
    }
    advanceQueue(state);
    return ok?'合作順利！':'合作鬧翻了。';
  },
  steal(state,r,roll){
    const S=INTERACT.steal,L=INTERACT.lawsuit,round=state.round,x=r.ctx;
    const p=playerById(state,x.fromId),t=playerById(state,x.targetId);
    const ally=activeAlliance(state,p),betray=ally?.partnerId===t.id,need=x.need,ok=roll>=need;
    const parts=[];
    if(x.countered)parts.push(`${t.name}花 ${money(S.counterFee)} 反制，門檻提高到 ${need}`);
    parts.push(`擲出 ${roll}（需 ≥ ${need}）`);
    let stolen=null;
    if(ok){
      const amount=stealAmount(t),until=round+S.rounds-1;
      stolen={amount,until};
      p.flatIncomes.push({amount,until,label:'搶下的案子',victimId:t.id});
      t.flatIncomes.push({amount:-amount,until,label:'被搶走的案子',byId:p.id});
      t.stealImmuneUntil=until+S.immunity;
      parts.push(`搶到了！到第 ${until} 季每季轉走${t.name} ${money(amount)}`);
    } else {
      parts.push('沒搶到');
      if(x.countered){t.cash=round2(t.cash+S.fee);parts.push(`投標費 ${money(S.fee)} 歸${t.name}`)}
    }
    if(betray){
      // 背叛：合作立刻結束、兩人不能再合作，並由對方擲骰打官司。
      const left=Math.max(0,ally.until-round+1);
      for(const y of [p,t])y.effects=y.effects.filter(e=>!(e.source==='C13'&&(e.partnerId===p.id||e.partnerId===t.id)));
      p.feuds=[...new Set([...(p.feuds??[]),t.id])];t.feuds=[...new Set([...(t.feuds??[]),p.id])];
      parts.push('背叛了合作，合作立刻結束');
      requestRoll(state,{kind:'lawsuit',playerId:t.id,dice:2,label:`${t.name}告${p.name}背叛：兩顆骰 ≥ ${L.winRoll} 告贏`,ctx:{fromId:p.id,targetId:t.id,parts,stolen,left}});
      return ok?'搶到了！但這是背叛，對方要打官司。':'沒搶到，而且背叛成立，對方要打官司。';
    }
    finishSteal(state,p,t,parts,0);
    return ok?'搶到了！':'沒搶到。';
  },
  lawsuit(state,r,lr){
    const L=INTERACT.lawsuit,x=r.ctx,p=playerById(state,x.fromId),t=playerById(state,x.targetId),parts=[...x.parts];let gained=0;
    if(lr>=L.winRoll){
      const comp=round2(x.left*L.pct/100*baseSalary(t));
      p.cash=round2(p.cash-comp);t.cash=round2(t.cash+comp);gained-=comp;
      if(x.stolen){p.flatIncomes=p.flatIncomes.filter(y=>!(y.label==='搶下的案子'&&y.victimId===t.id&&y.until===x.stolen.until));t.flatIncomes=t.flatIncomes.filter(y=>!(y.label==='被搶走的案子'&&y.byId===p.id&&y.until===x.stolen.until))}
      parts.push(`${t.name}打官司擲出 ${lr}，告贏了，${p.name}賠償 ${money(comp)}${x.stolen?'，案子也還回去':''}`);
    } else parts.push(`${t.name}打官司擲出 ${lr}（需 ≥ ${L.winRoll}），敗訴，沒有拿到賠償`);
    finishSteal(state,p,t,parts,gained);
    return lr>=L.winRoll?'告贏了！':'敗訴。';
  },
  sea(state,r,sum){
    const p=playerById(state,r.playerId),job=jobOf(p);
    if(sum<=job.skipRoll){state.phase='skip';state.skipReason=`出海作業中（擲出 ${sum}）`;say(state,`${p.name}擲出 ${sum}，出海作業，本回合無法移動。`);return '出海作業，這回合無法移動。'}
    state.phase='roll';return '沒出海，照常行動。';
  },
  income(state,r,sum){
    const p=playerById(state,r.playerId),[lo,span]=jobOf(p).vol??[.35,1.3];
    state.settleDice[r.ctx.key]=sum;nextSettleRoll(state);
    return `本季收入 ×${round2(lo+span*(sum-1)/5)}`;
  },
  rent(state,r,sum){
    const plan=assetPlan(r.ctx.cardId,r.ctx.planKey);
    state.settleDice[r.ctx.key]=sum;nextSettleRoll(state);
    return sum<=plan.vacancyRoll?'空租，這季沒有租金。':'順利收到租金。';
  },
  // 賭徒狂熱的強制賭博：7 莊家通殺；輸了下一把加倍，贏了底注永久提高。
  gamble(state,r,sum){
    const p=playerById(state,r.playerId),x=r.ctx,R=DR.D11,st=destinyState(p,'D11'),woke=awakened(p,'D11');
    const win=sum!==7&&(x.pick==='big'?sum>=R.big:sum<=R.small);
    const g=(p.stats.gamble??={bets:0,won:0,lost:0,net:0,maxStake:0});
    g.bets++;g.maxStake=Math.max(g.maxStake,x.stake);
    let text;
    if(win){
      p.cash=round2(p.cash+x.stake);g.won++;g.net=round2(g.net+x.stake);
      if(!woke)st.base=round2(st.base+R.raise);
      st.mult=st.base;
      text=`擲出 ${sum}，押${x.pick==='big'?'大':'小'}贏了！+${money(x.stake)}${woke?'':`，胃口變大：底注提高到 ${round2(st.base)} 季薪`}。`;
    } else {
      p.cash=round2(p.cash-x.stake);g.lost++;g.net=round2(g.net-x.stake);
      st.mult=woke?st.base:Math.min(R.cap,round2((st.mult??st.base)*2));
      text=`擲出 ${sum}${sum===7?'，莊家通殺':''}，輸了 ${money(x.stake)}${woke?'':`。下一把要追回來：賭注加倍到 ${round2(st.mult)} 季薪`}。`;
    }
    say(state,`${p.name}賭癮發作，押${x.pick==='big'?'大':'小'} ${money(x.stake)}：${text}`);
    state.lastResult={text,cash:win?x.stake:-x.stake,option:'賭一把'};
    bumpDestiny(state,p,'D11',win?{}:{reset:true});
    if(checkGoal(state,p))return text;
    continueTurn(state);
    return text;
  },
  // 家人後援：經過家鄉擲一顆骰子。
  family(state,r,sum){
    const p=playerById(state,r.playerId),R=DR.D10,S=baseSalary(p);let text;
    if(sum<=R.troubleRoll&&!awakened(p,'D10')){const c=round2(R.trouble*S);p.cash=round2(p.cash-c);text=`擲出 ${sum}：家裡出事，拿出 ${money(c)}。`}
    else {const c=round2(R.gift*S);p.cash=round2(p.cash+c);text=`擲出 ${sum}：家人塞給你 ${money(c)}。`;bumpDestiny(state,p,'D10')}
    say(state,`${p.name}經過家鄉，${text}`);
    const left=r.ctx.left-1;
    if(left>0){requestRoll(state,{kind:'family',playerId:p.id,dice:1,label:r.label,ctx:{left}});return text}
    if(checkGoal(state,p))return text;
    advanceQueue(state);
    return text;
  },
  angel(state,r,sum){
    const plan=assetPlan(r.ctx.cardId,r.ctx.planKey);
    state.settleDice[r.ctx.key]=sum;nextSettleRoll(state);
    return sum<=plan.fail?'公司倒閉，投資歸零。':sum>=6?`被併購！拿回 ${plan.winX} 倍。`:'公司繼續經營，之後每季有分紅。';
  }
};
function finishSteal(state,p,t,parts,gained){
  const S=INTERACT.steal,text=parts.join('；')+'。';
  state.lastResult={text,cash:round2(gained-S.fee),option:`搶 ${t.name} 的案子`};
  say(state,`${p.name}搶${t.name}的案子：${text}`);
  state.pendingResponse=null;
  checkGoal(state,p);checkGoal(state,t);
  advanceQueue(state);
}

/* ---------- 景氣改變棋盤 ---------- */
export function economyRegime(state){
  const g=state.economy.growth;
  return g<=ECON_TILES.recession.growth?'recession':g>=ECON_TILES.boom.growth?'boom':'normal';
}

/* ---------- 地圖 ---------- */
export const TRACKS={main:BOARD,highway:HIGHWAY.tiles,abroad:ABROAD.tiles};
// 這一格目前實際的類型（主地圖衰退時，部分市場格會變成災難格）。
export function tileAt(track,i,state){
  const tile=TRACKS[track][i];
  if(state&&track==='main'&&tile.type==='market'&&economyRegime(state)==='recession'&&ECON_TILES.recession.flip.includes(i))return {...tile,type:ECON_TILES.recession.to,flipped:true};
  return tile;
}
export const tileType=(state,i,track='main')=>tileAt(track,i,state).type;
export const tileFlipped=(state,i,track='main')=>!!tileAt(track,i,state).flipped;
export const nodeKey=n=>`${n.t}-${n.i}`;
const TILE_NAMES={home:'家鄉',fortune:'好運',lottery:'彩券行',market:'市場',chance:'機會',loss:'災難',airport:'機場',ramp:'交流道',toll:'收費站',arrival:'入境',abroad:'國外',return:'回國',exit:'出口'};
export function tileLabel(track,i,state){if(typeof track==='number'){state=i;i=track;track='main'}const t=tileAt(track,i,state).type;return `${track==='highway'?'高速公路·':track==='abroad'?'國外·':''}${TILE_NAMES[t]}`}
export function nextNode(n,p){
  if(n.t==='main'){if(n.i===HIGHWAY.from&&p.owns.car&&p.useHighway)return {t:'highway',i:0};return {t:'main',i:(n.i+1)%BOARD.length}}
  if(n.t==='highway')return n.i<HIGHWAY.tiles.length-1?{t:'highway',i:n.i+1}:{t:'main',i:HIGHWAY.to};
  return {t:'abroad',i:Math.min(n.i+1,ABROAD.tiles.length-1)};
}
// 從玩家目前位置走 steps 步的路徑（不含起點）；在國外走到「回國」就停。
export function movementPath(p,steps){
  const path=[];let n={t:p.track,i:p.position};
  for(let k=0;k<steps;k++){n=nextNode(n,p);path.push(n);if(n.t==='abroad'&&tileAt('abroad',n.i).type==='return')break}
  return path;
}

/* ---------- 建立對局 ---------- */
// variant：'jobs'（A 工作卡版）或 'roles'（B 角色版，每位玩家要給 roleId）。
// dealDestinies=true 時直接發完天命卡（模擬與測試用）；否則對局從「抽天命卡」階段開始，每位玩家輪流自己抽。
// autoDice=true 時擲骰直接結算（模擬與測試用）；否則每次擲骰都進入 dice 階段，等玩家自己按。
export function createGame({players,seed=Date.now(),maxRounds=24,dealDestinies=false,variant='jobs',autoDice=false}){
  if(!VARIANTS[variant])throw Error('玩法無效。');
  if(!Array.isArray(players)||players.length<2||players.length>8)throw Error('請選擇 2 至 8 位玩家。');
  if(variant==='roles'&&players.some(p=>!roleById(p.roleId)))throw Error('角色無效。');
  if(players.some(p=>p.bot&&!['low','mid','high'].includes(p.bot.level)))throw Error('Bot 難度無效。');
  if(players.some(p=>p.destinyId&&!destinyById(p.destinyId)))throw Error('天命卡無效。');
  const names=players.map(p=>String(p.name||'').trim());
  if(names.some(n=>!n)||new Set(names).size!==names.length)throw Error('玩家名稱不得空白或重複。');
  const n=Number(seed),limit=Number(maxRounds);
  if(!Number.isInteger(n)||!Number.isInteger(limit)||limit<4||limit>60)throw Error('種子或回合上限無效。');
  const state={version:4,game:'life',variant,round:1,maxRounds:limit,turnIndex:0,phase:'roll',rng:n|0||1,seed:n,players:[],
    economy:{...ECONOMY,priceLevel:1,housePrice:1000,carPrice:variant==='roles'?CAR.rolesPrice:CAR.price,prevStock:ECONOMY.stock},
    marketActive:[],marketThisRound:null,economyHistory:[],decisions:[],lastRateChangeRound:null,
    log:[],dice:null,reels:null,lastMove:null,queue:[],drawSeq:0,lastDraw:null,pendingChoice:null,pendingResponse:null,lastResult:null,skipReason:null,status:'playing',winnerIds:[],winReason:null};
  delete state.economy.noise;
  // 小種子的 xorshift 前幾個數字偏小，先暖機避免開局抽牌偏向固定結果。
  for(let k=0;k<12;k++)nextRandom(state);
  // 天命卡：先發指定的，其餘從牌堆隨機發（不重複）。
  const pool=DESTINIES.map(d=>d.id).filter(id=>!players.some(p=>p.destinyId===id));
  for(let i=pool.length-1;i>0;i--){const j=Math.floor(nextRandom(state)*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]]}
  state.destinyDeck=pool;state.destinySeq=0;state.lastDestiny=null;state.destinyOffer=null;state.awakenSeq=0;state.lastAwaken=null;state.turnCards=[];state.lottery={pool:LOTTERY.start,sold:0,jackpots:0};state.handSeq=0;state.autoDice=!!autoDice;state.pendingRoll=null;state.lastRoll=null;state.rollSeq=0;
  state.players=players.map((p,i)=>newPlayer(p,names[i],i,variant));
  say(state,variant==='roles'?'對局開始，每個人扮演自己選的角色。':'對局開始，所有人都從基本工作與學貸起步。');
  // dealDestinies：直接隨機發（模擬、測試用）；否則開局每人輪流 3 選 1。
  for(const [i,p] of state.players.entries()){const id=players[i].destinyId||(dealDestinies?pool.shift():null);if(id)assignDestiny(state,p,id)}
  const first=state.players.findIndex(p=>!p.destinyId);
  if(first>=0){state.phase='destiny';state.turnIndex=first;offerDestinies(state)}
  else beginTurn(state,0);
  return state;
}
function assignDestiny(state,p,id,verb='選了'){
  p.destinyId=id;
  applyDestinyStart(state,p,id);
  p.initialDebt=totalDebt(p);
  say(state,`${p.name}${verb}天命卡「${destinyById(id).name}」。`);
}
// 輪到的玩家從天命牌堆翻開 DESTINY_OFFER 張（牌不夠就少翻）。
function offerDestinies(state){
  const p=current(state);
  state.destinyOffer={playerId:p.id,options:state.destinyDeck.splice(0,DESTINY_OFFER)};
  return state.destinyOffer;
}
export function destinyOffer(state){
  if(state.phase!=='destiny')return null;
  const p=current(state);
  if(!state.destinyOffer||state.destinyOffer.playerId!==p.id)offerDestinies(state);
  return state.destinyOffer;
}
// 開局：目前玩家從翻開的 3 張裡選 1 張（沒給 pickId 就選第一張），沒選的放回牌堆底；
// 接著輪到下一位還沒有天命的玩家；全部選完後開始第一季。
// 測試可以指定還在牌堆裡的卡。
export function drawDestiny(state,pickId){
  if(state.status!=='playing'||state.phase!=='destiny')throw Error('現在不是選天命卡的時候。');
  const p=current(state),offer=destinyOffer(state).options;
  const id=pickId??offer[0];
  if(!offer.includes(id)){
    if(!destinyById(id)||!state.destinyDeck.includes(id))throw Error('天命卡無效。');
    state.destinyDeck=state.destinyDeck.filter(x=>x!==id);
  }
  state.destinyDeck.push(...offer.filter(x=>x!==id));state.destinyOffer=null;
  assignDestiny(state,p,id);
  state.destinySeq++;state.lastDestiny={playerId:p.id,destinyId:id,seq:state.destinySeq,offered:[...offer]};
  const next=state.players.findIndex(x=>!x.destinyId);
  if(next>=0){state.turnIndex=next;offerDestinies(state)}
  else {say(state,'天命卡都選好了，第 1 季開始！');beginTurn(state,0)}
  return id;
}
function newPlayer({bot,roleId},name,i,variant){
  const r=variant==='roles'?roleById(roleId):null;
  const debts=(r?r.debts:START.debts).map((d,k)=>({id:`${d.type}-${k}`,...d}));
  return {id:`player-${i+1}`,name,variant,bot:bot?{level:bot.level,...(bot.style?{style:bot.style}:{})}:null,color:i,destinyId:null,jobId:null,roleId:r?r.id:BASE_JOB.tier,
    track:'main',position:0,cash:r?r.cash:START.cash,debts,initialDebt:debts.reduce((s,d)=>s+d.balance,0),salaryFactor:1,fatigue:0,overtime:0,insured:false,investments:[],assets:[],effects:[],flatIncomes:[],pendingSalary:[],delayedCash:[],
    unemployedRounds:0,waitTurns:0,waitReason:null,training:null,streak:0,bestStreak:0,feuds:[],stealImmuneUntil:0,lastIncome:null,lastNet:null,lastBreakdown:null,
    owns:{car:false,house:false},carValue:0,useHighway:true,bankrupt:false,history:[],stats:{flights:0,homePasses:0,jobs:[],lotteryBought:0,lotteryWon:0,handUsed:{}},
    hand:[],extraDestinies:[],destinyState:{},luckBonus:0,freeTickets:0};
}

/* ---------- 計算工具 ---------- */
export const totalDebt=p=>round2(p.debts.reduce((s,d)=>s+d.balance,0));
export const netWorth=p=>round2(p.cash+p.investments.reduce((s,x)=>s+(x.value||0),0)+(p.assets??[]).reduce((s,x)=>s+(x.value||0),0)+(p.carValue||0)-totalDebt(p));
export function debtRate(state,d){
  if(d.type==='mortgage'&&d.variable)return round2(state.economy.rate+.6);
  if(d.type==='credit')return round2(state.economy.rate+CREDIT.spread);
  return d.rate;
}
// 每筆負債本季要繳多少：至少繳清利息（利率上升時月付金不夠付利息，差額也要付），最多繳到還清。
// 預估（computeQuarter）與季結算都用這一個函式，避免「畫面扣的錢」和「實際扣的錢」不一樣。
export function debtDue(state,d){const interest=round2(d.balance*debtRate(state,d)/400);return {interest,pay:round2(Math.min(d.balance+interest,Math.max(d.payment,interest)))}}
export function quarterlyPayments(state,p){return round2(p.debts.reduce((s,d)=>s+debtDue(state,d).pay,0))}
export const baseSalary=p=>round2(jobOf(p).salary*p.salaryFactor);
export function creditLimit(p){return round2(jobOf(p).salary*CREDIT.limitQuarters)}
export function creditUsed(p){return round2(p.debts.filter(d=>d.type==='credit').reduce((s,d)=>s+d.balance,0))}
function annuity(principal,annualRate,quarters){const r=annualRate/400;return r===0?principal/quarters:principal*r/(1-(1+r)**-quarters)}
export function marketPct(state,tier,key){
  return state.marketActive.reduce((s,a)=>{const e=cardById(a.eventId),age=state.round-a.startedRound;return s+(age>=0&&age<e.duration?(e.roles?.[tier]?.[key]||0)*e.decay[age]:0)},0);
}
// 疲勞：增加的部分在「鐵人體質」下減半。
function addFatigue(p,n){
  let x=n;
  if(hasDestiny(p,'D04')){if(n>0)x=n*DR.D04.fatigue;else if(!awakened(p,'D04'))x=n*DR.D04.recovery}
  p.fatigue=round2(clamp(p.fatigue+x,0,100));
}
// 等待回合：「學習天才」少等一回合。回傳實際等待回合數。
function addWait(p,n,reason,training=false){const w=Math.max(0,n-(hasDestiny(p,'D02')&&!training?DR.D02.waitCut:0));if(w>0){p.waitTurns+=w;p.waitReason=reason}return w}

/* ---------- 投資類機會卡（資產） ---------- */
// 行情係數：市場卡改動後的景氣成長率越高越好賺；敏感度 sens 越高，起伏越大。
export function assetFactor(state,card){
  if(typeof card==='string')card=cardById(card);
  return round2(clamp(1+(card?.sens||0)*(state.economy.growth-ECONOMY.growth),.3,1.8));
}
// B 角色版沒有老闆選項（當老闆、頂店）與工作方案。
export const planAvailable=(variant,plan)=>variant==='jobs'||(plan.key!=='owner'&&plan.type!=='job');
export const assetPlan=(cardId,key)=>cardById(cardId)?.plans?.find(x=>x.key===key)??null;
export const playerAssets=p=>p.assets??(p.assets=[]);
// 老闆的事業（type job）：同一時間只會有一個，就是目前的工作。
export const ownedBusiness=p=>(p.assets??[]).find(a=>a.type==='job')||null;
// 每季收入（不含當老闆的薪資，那部分在薪資裡算）。
export function assetIncome(state,a){
  const f=assetFactor(state,a.cardId),plan=assetPlan(a.cardId,a.key),add=(plan?.expand?.add||0)*(a.level||0);
  if(a.type==='share')return round2(a.income*f);
  if(a.type==='shop')return round2((a.income+add)*f);
  if(a.type==='rent')return a.vacantRound===state.round?0:round2(a.income*f);
  if(a.type==='angel')return a.opened==='run'?round2((a.face??a.cost)*plan.keep*f):0;
  return 0;
}
// 帳面價值（計入淨資產；出售時拿回這個金額）。
export function assetValue(state,a){
  const f=assetFactor(state,a.cardId);
  if(a.type==='job')return round2((a.spent||0)*.5*f);
  if(a.type==='shop')return round2((a.cost+(a.spent||0))*f);
  if(a.type==='share')return round2(a.cost*f);
  if(a.type==='rent')return a.houseAt?round2(a.cost*state.economy.housePrice/a.houseAt):a.cost;
  if(a.type==='angel')return a.opened==='run'?round2(a.cost*f):a.cost;
  if(a.type==='etf')return round2(a.units*a.nav);
  return 0;
}
const refreshAssets=(state,p)=>{for(const a of playerAssets(p))a.value=assetValue(state,a)};
// 擴張：滿 after 季後，每季可以擲一次骰子；現金夠擴張費用才能擲，擲成功才付錢。
export function expandInfo(state,p,a){
  const plan=assetPlan(a.cardId,a.key),x=plan?.expand;
  if(!x)return null;
  const ready=a.since+x.after,info={...x,level:a.level||0,ready,reason:''};
  if(info.level>=x.max)info.reason='已經擴張到上限';
  else if(state.round<ready)info.reason=`第 ${ready} 季起才能${x.label}`;
  else if(a.lastTry===state.round)info.reason='這一季已經擲過了';
  else if(p.cash<x.cost)info.reason=`現金不足 ${money(x.cost)}`;
  return info;
}
// 選項說明文字：卡牌圖鑑與選擇畫面共用。
export function assetPlanText(card,plan){
  const x=plan.expand,ex=x?`滿 ${x.after} 季後每季可擲骰 ≥ ${x.dice}「${x.label}」（費用 ${x.cost} 萬，收入 +${x.add} 萬${x.max>1?`，最多 ${x.max} 次`:''}）。`:'';
  if(plan.type==='job')return `成為「${plan.job.name}」：每季收入 ${plan.job.salary} 萬 × 行情、生活費 ${plan.job.living} 萬${plan.job.fatigue?`、每季疲勞 +${plan.job.fatigue}`:''}${plan.job.flightCut?`；其他玩家每次搭機出國抽成 ${plan.job.flightCut} 萬`:''}。${ex}`;
  if(plan.type==='shop')return `保留原本的工作，每季收入 ${plan.income} 萬 × 行情${plan.fatigue?`、疲勞 +${plan.fatigue}`:''}。${ex}`;
  if(plan.type==='share')return `每季分紅 ${plan.income} 萬 × 行情${plan.flightCut?`；其他玩家每次搭機出國抽成 ${plan.flightCut} 萬`:''}。隨時可以照行情賣回。`;
  if(plan.type==='rent')return `每季租金 ${plan.income} 萬 × 行情；每季擲兩顆骰子，≤ ${plan.vacancyRoll} 就空租沒有租金。${plan.house?'房子價值跟著房價漲跌。':''}`;
  if(plan.type==='angel')return `${plan.after} 季後開獎：擲骰 1–${plan.fail} 倒閉歸零、${plan.fail+1}–5 繼續經營（每季 ${round2(plan.stake*plan.keep)} 萬 × 行情）、6 被併購拿回 ${plan.winX} 倍。開獎前不能賣。`;
  if(plan.type==='etf')return `每季自動扣 ${plan.amount} 萬買進，價值跟著股價指數漲跌，長期每季約 +${plan.drift*100}%。隨時可以賣掉停扣。`;
  if(plan.type==='flat')return `未來 ${plan.rounds} 季每季固定 +${plan.amount} 萬。`;
  return '';
}
// 其他玩家搭機出國：民宿老闆與民宿股東抽成。
// 出國一次：統計次數、旅行家的覺醒進度。
function noteFlight(state,p){p.stats.flights++}
function flightCuts(state,flyer){
  for(const q of state.players.filter(x=>x!==flyer&&!x.bankrupt)){
    const cut=round2(playerAssets(q).reduce((s,a)=>{const plan=assetPlan(a.cardId,a.key);return s+(a.type==='job'?plan?.job.flightCut||0:a.type==='share'?plan?.flightCut||0:0)},0));
    if(cut>0){q.cash=round2(q.cash+cut);say(state,`${flyer.name}搭機出國，${q.name}的民宿抽成 ${money(cut)}。`)}
  }
}
// 頂讓目前的老闆事業：拿回擴張費用的一半（× 行情）。換工作或出售時呼叫。
function closeBusiness(state,p){
  const b=ownedBusiness(p);if(!b)return 0;
  const refund=assetValue(state,b);
  p.cash=round2(p.cash+refund);p.assets=p.assets.filter(a=>a!==b);
  if(refund>0)say(state,`${p.name}把「${cardById(b.cardId).name}」頂讓出去，拿回 ${money(refund)}。`);
  return refund;
}
// paid：實際付的出資額（斜槓創業魂打折）。帳面價值（出售拿回的錢）以實付為準，避免「打折買、原價賣」套利；
// 天使投資的分紅與併購獎金仍照原本的出資額（face）算，打折才有意義。
function addAsset(state,p,cardId,key,paid=null){
  const card=cardById(cardId),plan=assetPlan(cardId,key),r=state.round,cost=paid??plan.stake;
  if(plan.type==='flat'){p.flatIncomes.push({amount:plan.amount,until:r+plan.rounds-1,label:`${card.name}·${plan.label.replace(/（.*$/,'')}`});return}
  if(plan.type==='job'){setJob(state,p,`${cardId}-${key}`)}
  const a={id:`as-${r}-${(p.stats.assetSeq=(p.stats.assetSeq||0)+1)}`,cardId,key,type:plan.type,cost,face:plan.stake,income:plan.income||0,since:r,level:0,spent:0,lastTry:null};
  if(plan.type==='rent'&&plan.house)a.houseAt=state.economy.housePrice;
  if(plan.type==='angel'){a.openAt=r+plan.after-1;a.opened=null}   // 第 openAt 季結算時開獎（滿 after 次季結算）
  if(plan.type==='etf'){a.nav=1;a.units=cost;a.amount=plan.amount}
  a.value=assetValue(state,a);
  playerAssets(p).push(a);(p.stats.assetCards??=[]).push(`${cardId}-${key}`);
  bumpDestiny(state,p,'D12',{set:p.assets.filter(x=>x.type!=='job').length});
}
export function expandAsset(state,playerId,assetId,forced){
  const p=requireManage(state,playerId),a=playerAssets(p).find(x=>x.id===assetId);
  if(!a)throw Error('找不到這項資產。');
  const info=expandInfo(state,p,a);
  if(!info)throw Error('這項資產不能擴張。');
  if(info.reason)throw Error(info.reason);
  const face=forced??d6(state),luck=(forced?0:useLuck(p))+(hasDestiny(p,'D11')?DR.D11.dice:0),roll=face+luck,ok=roll>=info.dice,card=cardById(a.cardId);
  a.lastTry=state.round;
  if(ok){p.cash=round2(p.cash-info.cost);a.level=(a.level||0)+1;a.spent=round2((a.spent||0)+info.cost);a.value=assetValue(state,a)}
  state.lastExpand={assetId,cardId:a.cardId,roll,need:info.dice,ok,label:info.label};
  say(state,`${p.name}為「${card.name}」${info.label}，擲出 ${roll}（需 ≥ ${info.dice}）：${ok?`成功！付 ${money(info.cost)}，每季收入 +${money(info.add)}`:'沒成功，下一季再試'}。`);
  noteRoll(state,p,'expand',`「${card.name}」${info.label}：擲骰 ≥ ${info.dice}`,[face],luck,ok?`成功！付 ${money(info.cost)}，每季收入 +${money(info.add)}`:'沒成功，下一季再試。');
  checkGoal(state,p);
  return state.lastExpand;
}
export function sellAsset(state,playerId,assetId){
  const p=requireManage(state,playerId),a=playerAssets(p).find(x=>x.id===assetId);
  if(!a)throw Error('找不到這項資產。');
  if(a.type==='angel'&&a.opened!=='run')throw Error('還沒開獎，不能賣。');
  const card=cardById(a.cardId);
  if(a.type==='job'){
    closeBusiness(state,p);p.jobId=null;p.roleId=BASE_JOB.tier;
    say(state,`${p.name}不再經營「${card.name}」，回到基本工作。`);
  } else {
    const value=assetValue(state,a);
    p.cash=round2(p.cash+value);p.assets=p.assets.filter(x=>x!==a);
    say(state,`${p.name}賣掉「${card.name}」，拿回 ${money(value)}。`);
  }
  checkGoal(state,p);
}

// 預估或實際計算一季收支。random=null 時浮動收入取期望值（供介面預覽）。
export function computeQuarter(state,p,{random=null}={}){
  const job=jobOf(p),tier=p.roleId,e=state.economy,round=state.round;
  const lines=[];
  let salary=baseSalary(p);
  // 投資類機會卡的老闆：收入＝（薪資＋擴張）× 行情，不走自由業的隨機浮動。
  if(job.asset){const b=ownedBusiness(p),x=assetPlan(job.asset,job.plan)?.expand;salary=round2((job.salary+(b?.level||0)*(x?.add||0))*p.salaryFactor*assetFactor(state,job.asset))}
  else if(job.tier==='free'){
    const [lo,span]=job.vol??[.35,1.3],u=random??.5;
    salary=round2(salary*(lo+span*u)*(1+.06*(e.growth-2)));
  }
  let pct=marketPct(state,tier,'income')+p.effects.filter(x=>x.until>=round).reduce((s,x)=>s+(x.income||0),0);
  // 過勞（疲勞 ≥ 70）時效率很差：收入 −20%，加班也沒有額外收入。
  if(p.overtime&&p.fatigue<burnoutOf(p))pct+=OVERTIME[p.overtime].income;
  if(p.fatigue>=burnoutOf(p))pct+=FATIGUE.burnoutIncome;
  // 天命：斜槓創業魂手上有資產時本業分心；旅行家人在國外。
  if(hasDestiny(p,'D07')&&p.track==='abroad')pct+=awakened(p,'D07')?DR.D07.awakenedIncome:DR.D07.abroadIncome;
  let earned=round2(salary*Math.max(.1,1+clamp(pct,-80,150)/100));
  if(p.unemployedRounds>0){
    earned=['low','office'].includes(tier)?round2(baseSalary(p)*.6):0;
    lines.push({label:tier==='free'?'案源斷炊':'失業中',amount:earned});
  } else lines.push({label:job.asset?`經營·${job.name}`:job.tier==='free'?'接案收入':job.role?'薪資':`薪資·${job.name}`,amount:earned});
  if(job.bonusMonths&&round%4===0&&p.unemployedRounds===0){
    const bonus=round2(job.salary/3*job.bonusMonths*p.salaryFactor*clamp(1+.15*(e.growth-2),.3,1.8)*(1+marketPct(state,tier,'income')/100));
    earned+=bonus;lines.push({label:'年終獎金',amount:bonus});
  }
  const flats=new Map();
  for(const x of p.flatIncomes.filter(x=>x.until>=round)){const k=x.label||'長期合約';flats.set(k,round2((flats.get(k)||0)+x.amount))}
  for(const [label,amount] of flats){earned+=amount;lines.push({label,amount})}
  const dividends=round2(p.investments.filter(x=>x.income>0).reduce((s,x)=>s+x.income,0));
  if(dividends){earned+=dividends;lines.push({label:'投資分紅',amount:dividends})}
  const assetGain=round2((p.assets??[]).reduce((s,a)=>s+assetIncome(state,a),0)*(hasDestiny(p,'D12')?1+(awakened(p,'D12')?DR.D12.awakenedBonus:DR.D12.assetBonus)/100:1));
  if(assetGain){earned+=assetGain;lines.push({label:'資產收益',amount:assetGain})}
  earned=round2(earned);
  const living=round2(job.living*e.priceLevel*(1+marketPct(state,tier,'living')/100)*livingFactor(p));
  lines.push({label:'生活費',amount:-living});
  // 天命的固定開銷：車迷養車、學霸孝親費。
  let destinyCost=0;
  if(hasDestiny(p,'D08')&&p.owns.car){const c=round2(DR.D08.upkeep*baseSalary(p));destinyCost+=c;lines.push({label:'養車費（車迷）',amount:-c})}
  if(hasDestiny(p,'D09')){const c=round2(DR.D09.filial*baseSalary(p));destinyCost+=c;lines.push({label:'孝親費（學霸）',amount:-c})}
  destinyCost=round2(destinyCost);
  const premium=p.insured?INSURANCE.premium:0;
  if(premium)lines.push({label:'保險費',amount:-premium});
  const contributions=round2(p.investments.filter(x=>x.income<0).reduce((s,x)=>s-x.income,0));
  if(contributions)lines.push({label:'互助會會款',amount:-contributions});
  const etf=round2((p.assets??[]).filter(a=>a.type==='etf').reduce((s,a)=>s+a.amount,0));
  if(etf)lines.push({label:'ETF 定期定額',amount:-etf});
  const debt=quarterlyPayments(state,p);
  if(debt)lines.push({label:'還款',amount:-debt});
  const savings=p.cash>0?round2(p.cash*Math.max(0,e.rate-.4)/400):0;
  if(savings)lines.push({label:'存款利息',amount:savings});
  const net=round2(earned+savings-living-premium-contributions-etf-debt-destinyCost);
  return {earned,living,premium,contributions,etf,debt,savings,destinyCost,net,lines};
}

/* ---------- 擲骰與移動 ---------- */
// 有車（且不在國外）時，每個轉輪的 1／2／3 視為 4／5／6；在國外只用第一個轉輪。
export function effectiveReels(p,reels){
  if(p.track==='abroad')return [reels[0],0];
  return p.owns.car?reels.map(v=>CAR.boost[v]??v):[...reels];
}
export function rollDice(state,forced){
  if(state.status!=='playing'||state.phase!=='roll')throw Error('現在無法啟動拉霸。');
  const p=current(state);
  const reels=forced??[0,0].map(()=>Math.floor(nextRandom(state)*7));
  if(reels.length!==2||reels.some(n=>!Number.isInteger(n)||n<0||n>6))throw Error('拉霸須有兩個 0–6 的數字。');
  const eff=effectiveReels(p,reels),boost=awakened(p,'D08')&&p.owns.car&&p.track==='main'?DR.D08.boost:0,dice=eff[0]+eff[1]+boost;
  state.reels=[...reels];state.effReels=eff;
  const boosted=eff.some((v,k)=>v!==reels[k])&&p.track!=='abroad';
  say(state,`${p.name}拉出 ${reels.join(' + ')}${boosted?`（有車加成為 ${eff.join(' + ')}）`:p.track==='abroad'?'（國外只算第一個轉輪）':''}${boost?`，車神再 +${boost}`:''}，${dice?`前進 ${dice} 格`:'停留原地'}。`);
  return moveBy(state,p,dice,{reels,eff});
}
// 前進 dice 格並把途中與終點的事件排進佇列（拉霸與 GPS 導航共用）。
function moveBy(state,p,dice,extra={}){
  const from={t:p.track,i:p.position},path=movementPath(p,dice);
  state.dice=dice;state.lastDraw=null;state.lastResult=null;state.queue=[];
  let homePasses=0,tolls=0,lottery=false,highway=0,prev=from;
  for(const n of path){
    if(n.t==='highway'&&prev.t!=='highway')highway++;
    prev=n;
    if(n.t==='main'&&n.i===0)homePasses++;
    if(n.t==='main'&&n.i===LOTTERY.tile)lottery=true;
    if(n.t==='highway'&&HIGHWAY.tiles[n.i].type==='toll')tolls++;
  }
  const end=path.at(-1)??from;
  p.track=end.t;p.position=end.i;
  state.lastMove={playerId:p.id,from,path,returned:false};
  if(tolls){const fee=HIGHWAY.toll*tolls;p.cash=round2(p.cash-fee);say(state,`${p.name}通過高速公路收費站，付 ${money(fee)}。`)}
  if(dice){
    const tile=tileAt(p.track,p.position,state),type=tile.type;
    if(type==='return'){p.track='main';p.position=ABROAD.airport;state.lastMove.returned=true;say(state,`${p.name}走完國外行程，搭機回到機場。`);
      bumpDestiny(state,p,'D07')}
    else if(['fortune','market','chance','loss','abroad'].includes(type))state.queue.push({kind:type,...(tile.flipped?{flipped:true}:{})});
    else if(type==='airport'&&p.track==='main')state.queue.push({kind:'airport'});
    else if(type==='home'){addFatigue(p,FATIGUE.restStop);say(state,`${p.name}回到家鄉休息，疲勞 ${FATIGUE.restStop}。`)}
    if(type!=='return')say(state,`${p.name}停在「${tileLabel(p.track,p.position,state)}」。`);
  }
  for(let k=0;k<homePasses;k++){
    p.stats.homePasses++;state.queue.push({kind:'chance',source:'home'});
    // 人脈王：每次回家鄉都要跑紅白帖（覺醒後取消）。
    if(hasDestiny(p,'D05')&&!awakened(p,'D05')){const c=round2(DR.D05.gift*baseSalary(p));p.cash=round2(p.cash-c);say(state,`${p.name}回家鄉跑紅白帖，包了 ${money(c)}。`)}
    bumpDestiny(state,p,'D05');
  }
  for(let k=0;k<highway;k++)bumpDestiny(state,p,'D08');
  if(homePasses)say(state,`${p.name}經過家鄉，可以抽 ${homePasses} 張機會卡。`);
  // 彩券行：路過或停下都能買，排在這一步所有事件的最前面。
  if(lottery)state.queue.unshift({kind:'lottery'});
  // 家人後援：每經過一次家鄉擲一顆骰子，擲完才繼續處理這一步的事件。
  if(homePasses&&hasDestiny(p,'D10')){requestRoll(state,{kind:'family',playerId:p.id,dice:1,label:`家人後援：擲骰，${DR.D10.troubleRoll} 點家裡出事，其他點數家人塞錢`,ctx:{left:homePasses}});return {dice,...extra,path,from}}
  advanceQueue(state);
  return {dice,...extra,path,from};
}
// 依佇列決定下一步：還有卡要抽就進入 draw；機場直接進入選擇；都處理完進入 manage。
function advanceQueue(state){
  if(state.status!=='playing')return;
  const p=current(state);
  if(!state.queue.length){state.phase='manage';return}
  if(state.queue[0].kind==='airport'){
    state.queue.shift();
    state.pendingChoice={kind:'airport',playerId:p.id};state.phase='choice';
    return;
  }
  if(state.queue[0].kind==='lottery'){
    state.queue.shift();
    // 彩券兌換券：路過彩券行時自動使用。
    const k=p.hand.findIndex(x=>cardById(x.cardId)?.use==='lottery');
    if(k>=0){const c=cardById(p.hand[k].cardId);p.hand.splice(k,1);p.freeTickets=(p.freeTickets||0)+c.tickets;countUse(p,c.id,state);say(state,`${p.name}拿出「${c.name}」，免費多拿 ${c.tickets} 張彩券。`)}
    state.pendingChoice={kind:'lottery',playerId:p.id};state.phase='choice';
    return;
  }
  state.phase='draw';
}

/* ---------- 抽卡 ---------- */
export const heldJobIds=state=>state.players.flatMap(p=>[p.jobId,p.training?.jobId]).filter(Boolean);
// 機會牌堆：工作卡版混入還沒被人拿走的工作卡；角色版只有機會卡。
export function chanceDeck(state){
  if(state.variant==='roles')return [...CHANCE_CARDS,...ASSET_CARDS.filter(c=>!c.jobsOnly)];
  const held=new Set(heldJobIds(state));return [...CHANCE_CARDS,...JOBS.filter(j=>!held.has(j.id)),...ASSET_CARDS];
}
const drawChanceCard=state=>{const deck=chanceDeck(state);return deck[Math.floor(nextRandom(state)*deck.length)]};
export function drawEvent(state,forcedId){
  if(state.status!=='playing'||state.phase!=='draw')throw Error('現在不需要抽卡。');
  const p=current(state),head=state.queue.shift()||{kind:tileAt(p.track,p.position,state).type};
  let type=head.kind,note=head.source==='home'?'經過家鄉的獎勵':head.flipped?'景氣衰退，這格市場格變成災難格':null;
  // 每季最多一張市場事件，避免人數越多事件越密集。
  if(type==='market'&&state.marketThisRound&&!(forcedId&&forcedId.startsWith('M'))){type='chance';note='本季已發生市場事件，改抽機會卡'}
  // 天命的「抽 N 選 1」：人脈王（經過家鄉的機會卡）、消息靈通（好運卡）、旅行家（國外卡）。
  const pickN=forcedId?0:pickCount(p,type,head);
  if(pickN>1){
    const ids=drawCandidates(state,type,pickN);
    if(ids.length>1){
      state.pendingChoice={kind:'pick',drawKind:type,options:ids,playerId:p.id,source:head.source??null,flipped:!!head.flipped,note};
      state.lastDraw=null;state.lastResult=null;state.phase='choice';
      say(state,`${p.name}${type==='fortune'?'抽好運卡':type==='abroad'?'抽國外卡':'抽機會卡'}：翻 ${ids.length} 張選 1 張。`);
      return null;
    }
  }
  if(head.picked)note=[note,`從 ${head.picked} 張裡挑的`].filter(Boolean).join('；');
  const forced=forcedId?cardById(forcedId):null;
  state.drawSeq=(state.drawSeq||0)+1;
  const keep=x=>{(state.turnCards??=[]).push(x.id);return x};
  if(type==='fortune'){
    // 消息靈通：停在好運格多抽一張（排在這張後面）。
    if(hasDestiny(p,'D13')&&!head.extra)for(let k=0;k<DR.D13.extraFortune;k++)state.queue.unshift({kind:'fortune',extra:true});
    // 蓋牌：只有抽卡的人看得到，做完決定才公布（收進手牌的卡用掉之前都不公開）。
    const card=forced??weightedPick(state,FORTUNE_CARDS);
    state.lastDraw={type,cardId:card.id,note,seq:state.drawSeq,hidden:true};
    state.pendingChoice={kind:'fortune',cardId:card.id,playerId:p.id};
    say(state,`${p.name}抽到一張好運卡。`);
    state.phase='choice';
    return state.lastDraw;
  } else if(type==='market'){
    const card=keep(forced??MARKET_EVENTS[Math.floor(nextRandom(state)*MARKET_EVENTS.length)]);
    applyMarket(state,card);
    state.lastDraw={type,cardId:card.id,note,seq:state.drawSeq};
  } else if(type==='chance'){
    const card=keep(forced??drawChanceCard(state));
    state.lastDraw={type:'chance',cardId:card.id,note,seq:state.drawSeq};
    state.pendingChoice={kind:isJobCard(card)?'job':'chance',cardId:card.id,playerId:p.id};
    say(state,`${p.name}${note?`（${note}）`:''}抽到${isJobCard(card)?'工作卡':'機會卡'}「${card.name}」。`);
    state.phase='choice';
    return state.lastDraw;
  } else if(type==='loss'){
    const card=keep(forced??LOSS_CARDS[Math.floor(nextRandom(state)*LOSS_CARDS.length)]);
    state.lastDraw={type,cardId:card.id,note,seq:state.drawSeq};
    // 平安符：先看到災難內容，再決定要不要燒掉平安符抵銷。
    if(p.hand.some(x=>cardById(x.cardId)?.use==='loss')){
      state.pendingChoice={kind:'ward',cardId:card.id,playerId:p.id};state.phase='choice';
      say(state,`${p.name}抽到災難卡「${card.name}」。`);
      return state.lastDraw;
    }
    applyLoss(state,p,card);
  } else if(type==='abroad'){
    const card=keep(forced??weightedPick(state,ABROAD_CARDS));
    applyAbroad(state,p,card);
    state.lastDraw={type,cardId:card.id,note,seq:state.drawSeq};
  } else throw Error('目前停格沒有事件卡。');
  checkGoal(state,p);
  advanceQueue(state);
  return state.lastDraw;
}
function pickCount(p,type,head){
  if(type==='abroad'&&hasDestiny(p,'D07'))return DR.D07.pick;
  return 0;
}
function drawCandidates(state,type,n){
  const draw=type==='fortune'?()=>weightedPick(state,FORTUNE_CARDS):type==='abroad'?()=>weightedPick(state,ABROAD_CARDS):()=>drawChanceCard(state);
  const ids=[];
  for(let k=0;k<n*8&&ids.length<n;k++){const c=draw(state);if(!ids.includes(c.id))ids.push(c.id)}
  return ids;
}
function applyMarket(state,card){
  state.marketThisRound=card.id;
  state.marketActive.push({eventId:card.id,startedRound:state.round});
  const e=state.economy,parts=[];
  if(card.rateShock){e.rate=round2(clamp(e.rate+card.rateShock,...RATE_BOUNDS));parts.push(`政策利率 ${card.rateShock>0?'+':''}${card.rateShock}`)}
  if(card.prices?.house){e.housePrice=round2(e.housePrice*(1+card.prices.house/100));parts.push(`房價 ${card.prices.house>0?'+':''}${card.prices.house}%`)}
  if(card.prices?.car){e.carPrice=round2(e.carPrice*(1+card.prices.car/100));parts.push(`車價 ${card.prices.car>0?'+':''}${card.prices.car}%`)}
  for(const p of state.players.filter(x=>!x.bankrupt)){
    const c=val(card.cash,p.roleId);if(c)p.cash=round2(p.cash+c);
    const s=card.permanent?.[p.roleId]?.salary;if(s)p.salaryFactor=round2(p.salaryFactor*(1+s/100)*10000)/10000;
  }
  say(state,`市場事件「${card.name}」${parts.length?`：${parts.join('、')}`:''}。`);
}
// 合作期間：現金損失（保險理賠後）由夥伴分擔 20%。回傳夥伴分擔的金額。
function shareLoss(state,p,cashLost,notes){
  const ally=activeAlliance(state,p),partner=ally&&playerById(state,ally.partnerId);
  if(!(cashLost>0)||!partner||partner.bankrupt)return 0;
  const share=round2(cashLost*INTERACT.alliance.share);
  partner.cash=round2(partner.cash-share);p.cash=round2(p.cash+share);
  notes.push(`${partner.name}分擔 ${money(share)}`);
  return share;
}
function applyLoss(state,p,card){
  let lost=0,cashLost=0;const notes=[];
  const wipeable=a=>['share','rent','angel'].includes(a.type);
  if(card.wipeInvestments&&(p.investments.length||(p.assets??[]).some(wipeable))){
    lost+=p.investments.reduce((s,x)=>s+(x.value||0),0)+p.assets.filter(wipeable).reduce((s,x)=>s+(x.value||0),0);
    p.investments=[];p.assets=p.assets.filter(a=>!wipeable(a));notes.push('所有投資歸零')}
  else if(card.cost){let c=val(card.cost,p.roleId);if(card.insurable&&p.insured){c=round2(c*(1-INSURANCE.coverage));notes.push('保險理賠八成')}p.cash=round2(p.cash-c);lost+=c;cashLost+=c}
  if(card.cashPct&&p.cash>0){const c=round2(Math.min(card.cap??Infinity,p.cash*card.cashPct/100));p.cash=round2(p.cash-c);lost+=c;cashLost+=c}
  lost=round2(lost-shareLoss(state,p,round2(cashLost),notes));
  if(card.income)p.effects.push({source:card.id,income:card.income,until:state.round});
  if(card.unemployed){p.unemployedRounds+=val(card.unemployed,p.roleId);notes.push(`失去收入 ${val(card.unemployed,p.roleId)} 季`)}
  if(card.skip){const w=addWait(p,1,'車禍休養');notes.push(w?'下一回合無法行動':'學習天才：不用休養')}
  state.lastResult={text:[lost?`損失 ${money(lost)}`:'',...notes].filter(Boolean).join('，'),cash:-lost};
  say(state,`${p.name}遭遇「${card.name}」：${state.lastResult.text||'無直接損失'}。`);
}
function applyAbroad(state,p,card){
  const before=p.cash,notes=[];let cashLost=0;
  if(card.cash)p.cash=round2(p.cash+card.cash);
  if(card.flatIncome){p.flatIncomes.push({amount:card.flatIncome.amount,until:state.round+card.flatIncome.rounds-1,label:'海外客戶'});notes.push(`未來 ${card.flatIncome.rounds} 季每季 +${money(card.flatIncome.amount)}`)}
  if(card.salary){p.salaryFactor=round2(p.salaryFactor*(1+card.salary/100)*10000)/10000;notes.push(`薪水永久 +${card.salary}%`)}
  if(card.cost){let c=card.cost;if(card.insurable&&p.insured){c=round2(c*(1-INSURANCE.coverage));notes.push('保險理賠八成')}p.cash=round2(p.cash-c);cashLost+=c}
  if(card.cashPct&&p.cash>0){const c=Math.min(card.cap??Infinity,p.cash*card.cashPct/100);p.cash=round2(p.cash-c);cashLost+=c}
  shareLoss(state,p,round2(cashLost),notes);
  if(card.wait){const w=addWait(p,card.wait,'受困國外');notes.push(w?`受困 ${w} 回合`:'學習天才：馬上脫困')}
  if(card.fatigue){addFatigue(p,card.fatigue);notes.push(`疲勞 +${hasDestiny(p,'D04')?card.fatigue/2:card.fatigue}`)}
  const delta=round2(p.cash-before);
  state.lastResult={text:[delta?`現金 ${delta>0?'+':'−'}${money(Math.abs(delta))}`:'',...notes].filter(Boolean).join('，'),cash:delta};
  say(state,`${p.name}在國外遇到「${card.name}」：${state.lastResult.text}。`);
}

/* ---------- 互動卡：合作與搶案 ---------- */
export function activeAlliance(state,p){return p.effects.find(x=>x.source==='C13'&&x.until>=state.round)||null}
const allied=(state,a,b)=>activeAlliance(state,a)?.partnerId===b.id;
const beingRobbed=(state,t)=>t.flatIncomes.some(x=>x.label==='被搶走的案子'&&x.until>=state.round);
// 搶案成功率：自己的平均薪資 ÷（自己＋對方），限制在 20%～80%；
// 天命卡「人脈王」再 +15 個百分點。
// 搶案：擲兩顆骰子 ≥ 門檻才搶到。門檻依雙方薪水換算（自己的薪水佔比越高，門檻越低，4～10）；
// 天命卡「人脈王」門檻 −1；對方反制時門檻提高到成功率約減半。
const nearestTarget=(chance,lo,hi)=>{let best=lo;for(let t=lo;t<=hi;t++)if(Math.abs(diceOdds(2,t,12)-chance)<Math.abs(diceOdds(2,best,12)-chance))best=t;return best};
export function stealTarget(p,t){const S=INTERACT.steal,ratio=baseSalary(p)/(baseSalary(p)+baseSalary(t));return nearestTarget(ratio,S.minTarget,S.maxTarget)-(hasDestiny(p,'D05')?DR.D05.stealCut:0)}
export const counterTarget=target=>nearestTarget(diceOdds(2,target,12)/2,target+1,12);
export function stealChance(p,t){return round2(diceOdds(2,stealTarget(p,t),12))}
export const stealAmount=t=>round2(Math.min(INTERACT.steal.cap,baseSalary(t)*INTERACT.steal.share));
function inviteBlock(state,p,t,declined){
  if(declined.includes(t.id))return '已經拒絕過你';
  if((p.feuds??[]).includes(t.id))return '你們之間有過背叛，不能再合作';
  if(activeAlliance(state,t))return '已經有合作對象';
  return '';
}
function stealBlock(state,t){
  if(t.unemployedRounds>0)return '失業中，沒有案子可搶';
  if(beingRobbed(state,t))return '案子正在被別人搶';
  if((t.stealImmuneUntil??0)>=state.round)return `剛被搶過，第 ${t.stealImmuneUntil+1} 季後才能再選`;
  return '';
}
// 等誰回覆：合作邀請由被邀請的人回答；搶案由被搶的人決定要不要反制。
export const responder=state=>state.phase==='respond'&&state.pendingResponse?playerById(state,state.pendingResponse.targetId):null;
export function respondOptions(state){
  const r=state.pendingResponse;if(!r)return null;
  const from=playerById(state,r.fromId),t=playerById(state,r.targetId),A=INTERACT.alliance,S=INTERACT.steal;
  if(r.type==='alliance')return {type:r.type,from:from.name,to:t.name,
    question:`${from.name}邀請你合作，要答應嗎？`,
    yes:{label:'答應合作',detail:`擲兩顆骰子 ≥ ${A.acceptRoll}（${Math.round(A.accept*100)}%）合作順利：雙方收入 +${A.pct}%，持續 ${A.rounds} 季，期間災難損失互相分擔 ${Math.round(A.share*100)}%；≤ ${A.acceptRoll-1} 鬧翻：雙方收入 ${A.falloutPct}%，持續 ${A.falloutRounds} 季。`},
    no:{label:'拒絕',detail:state.players.filter(x=>!x.bankrupt).length>2?`如果${from.name}之後邀到別人合作成功，你收入 ${A.declinePct}%，持續 ${A.declineRounds} 季。`:'兩人局拒絕沒有風險。'}};
  const betray=allied(state,from,t),amount=stealAmount(t),target=r.target??stealTarget(from,t),ct=counterTarget(target);
  return {type:r.type,from:from.name,to:t.name,
    question:`${from.name}要搶你的案子${betray?'（你們正在合作，這是背叛）':''}，要花 ${money(S.counterFee)} 反制嗎？`,
    yes:{label:`反制（${money(S.counterFee)}）`,detail:`對方要擲兩顆骰子 ≥ ${target}（${Math.round(diceOdds(2,target,12)*100)}%），反制後提高到 ≥ ${ct}（${Math.round(diceOdds(2,ct,12)*100)}%）；對方沒搶到的話，投標費 ${money(S.fee)} 歸你。`,affordable:t.cash>=S.counterFee},
    no:{label:'不反制',detail:`對方擲兩顆骰子 ≥ ${target}（${Math.round(diceOdds(2,target,12)*100)}%）就搶到，2 季內每季轉走你 ${money(amount)}。`}};
}
export function respond(state,playerId,yes){
  const r=state.pendingResponse,t=responder(state);
  if(state.status!=='playing'||!t||t.id!==playerId)throw Error('現在不需要你回覆。');
  const p=playerById(state,r.fromId),A=INTERACT.alliance,S=INTERACT.steal;
  state.pendingResponse=null;
  if(r.type==='alliance'){
    if(yes){
      say(state,`${t.name}答應了${p.name}的合作邀請。`);
      requestRoll(state,{kind:'alliance',playerId:p.id,dice:2,label:`和 ${t.name} 合作：兩顆骰 ≥ ${A.acceptRoll} 順利`,ctx:{fromId:p.id,targetId:t.id,declined:r.declined}});
    } else {
      const declined=[...r.declined,t.id];
      say(state,`${t.name}拒絕了${p.name}的合作邀請。`);
      const card=cardById(r.cardId),again=r.invites<A.maxInvites&&!activeAlliance(state,p);
      state.pendingChoice={kind:'chance',cardId:r.cardId,playerId:p.id,declined,invites:r.invites};
      if(again&&chanceOptions(state,p,card).some(o=>o.kind==='invite'&&o.affordable)){state.phase='choice';state.lastResult={text:`${t.name}拒絕了，可以再邀另一位。`,cash:0,option:`邀請 ${t.name} 合作`}}
      else {state.pendingChoice=null;state.lastResult={text:`${t.name}拒絕了，這次沒找到合作夥伴。`,cash:0,option:`邀請 ${t.name} 合作`};advanceQueue(state)}
    }
    return state.lastResult;
  }
  // 搶案：被搶的人決定要不要反制
  let countered=false;
  if(yes){
    if(t.cash<S.counterFee)throw Error(`現金不足，反制需要 ${money(S.counterFee)}。`);
    t.cash=round2(t.cash-S.counterFee);countered=true;
  }
  resolveSteal(state,p,t,{countered,target:r.target});
  return state.lastResult;
}
function resolveSteal(state,p,t,{countered,target}){
  target??=stealTarget(p,t);
  const need=countered?counterTarget(target):target;
  state.pendingResponse=null;
  return requestRoll(state,{kind:'steal',playerId:p.id,dice:2,label:`搶 ${t.name} 的案子：兩顆骰 ≥ ${need}`,ctx:{fromId:p.id,targetId:t.id,countered,need}});
}

/* ---------- 選擇：機會卡、工作卡、機場 ---------- */
export function ticketPrice(state,p){
  const job=jobOf(p);
  if(job.perk==='flyFree'||hasDestiny(p,'D07'))return 0;
  return round2(ABROAD.ticket*state.economy.priceLevel*(job.perk==='flyHalf'?.5:1));
}
export function jobConditionText(job){
  const c=job.cond||{},bits=[];
  if(c.car)bits.push('需要有車');
  if(c.cost)bits.push(`付 ${c.cost} 萬學費`);
  if(c.wait)bits.push(`停留 ${c.wait} 回合後擲骰 ≥ ${c.dice}`);
  else if(c.dice)bits.push(`當場擲骰 ≥ ${c.dice}`);
  return bits.length?bits.join('、'):'無條件';
}
// 選項清單。互動卡的選項會依其他（未破產的）玩家展開成多個；不能選的對象會附上原因。
export function chanceOptions(state,p,card){
  const pk=state.pendingChoice?.kind;
  if(pk==='lottery')return lotteryOptions(state,p);
  if(pk==='gamble'){
    const stake=gambleStake(p),R=DR.D11,woke=awakened(p,'D11');
    const list=[{key:'big',label:`押大（${R.big}–12）· ${money(stake)}`},{key:'small',label:`押小（2–${R.small}）· ${money(stake)}`}];
    if(woke)list.push({key:'skip',label:'今天不賭'});
    return list.map((o,index)=>({index,stake:0,outcomes:[],reason:'',affordable:true,gamble:stake,...o}));
  }
  if(pk==='pick'){
    return state.pendingChoice.options.map((id,index)=>{const c=cardById(id);return {index,key:'pick',cardId:id,label:`${c.icon?`${c.icon} `:''}${c.name}`,detail:c.desc??'',stake:0,outcomes:[],reason:'',affordable:true}});
  }
  if(pk==='fortune')return fortuneOptions(state,p,card);
  if(pk==='ward'){
    const ward=cardById(p.hand.find(x=>cardById(x.cardId)?.use==='loss')?.cardId);
    return [{index:0,key:'ward',label:`燒掉「${ward?.name??'平安符'}」抵銷這張災難`,stake:0,affordable:true,outcomes:[],reason:''},
      {index:1,key:'accept',label:'不用，自己承受',stake:0,affordable:true,outcomes:[],reason:''}];
  }
  if(pk==='airport'&&!card){
    const price=ticketPrice(state,p);
    return [{index:0,key:'fly',label:price?`買機票出國（${money(price)}）`:'免費出國',stake:price,affordable:price<=0||p.cash>=price,outcomes:[],reason:''},
      {index:1,key:'stay',label:'不出國',stake:0,affordable:true,outcomes:[],reason:''}];
  }
  if(isJobCard(card)){
    const c=card.cond||{},stake=c.cost||0,reason=c.car&&!p.owns.car?'需要有車':stake>0&&p.cash<stake?'現金不足':'';
    const opts=[{index:0,key:'take',label:`${p.jobId?'換工作':'應徵'}（${jobConditionText(card)}）`,stake,affordable:!reason,outcomes:[],reason},
      {index:1,key:'pass',label:'不要',stake:0,affordable:true,outcomes:[],reason:''}];
    if(p.jobId)opts.push({index:2,key:'redraw',label:'洗回牌堆，重抽一張',stake:0,affordable:true,outcomes:[],reason:''});
    return opts;
  }
  if(isAssetCard(card)){
    const f=assetFactor(state,card),list=[];
    for(const plan of card.plans){
      if(!planAvailable(state.variant,plan))continue;
      const own=plan.type==='job'&&p.jobId===`${card.id}-${plan.key}`;
      const stake=hasDestiny(p,'D12')&&plan.type!=='job'&&plan.type!=='flat'?round2(plan.stake*DR.D12.discount):plan.stake;
      list.push({key:plan.key,kind:'asset',type:plan.type,label:stake!==plan.stake?`${plan.label}｜創業魂 ${DR.D12.discount*10} 折：${money(stake)}`:plan.label,stake,reason:own?'你已經在做這份工作':'',
        detail:`${assetPlanText(card,plan)}${card.sens?`目前行情 ×${f}。`:''}`,
        outcomes:[{p:1,asset:{cardId:card.id,key:plan.key},text:plan.type==='job'?`成為「${plan.job.name}」。`:plan.type==='angel'?`投資完成，第 ${state.round+plan.after-1} 季結算時開獎。`:'投資完成。'}]});
    }
    list.push({key:'pass',kind:'asset',label:'不要',stake:0,reason:'',outcomes:[{p:1,text:'你沒有出手。'}]});
    return list.map((o,index)=>({...o,index,affordable:!o.reason&&(o.stake<=0||p.cash>=o.stake)}));
  }
  const list=[],S=INTERACT.steal,pc=state.pendingChoice;
  const declined=pc?.cardId===card.id?pc.declined??[]:[],invites=pc?.cardId===card.id?pc.invites??0:0;
  const others=state.players.filter(x=>x.id!==p.id&&!x.bankrupt);
  for(const o of card.options){
    const base={key:'option',dice:o.dice||0,hideRoll:!!o.hideRoll,label:val(o.label,p.roleId),stake:val(o.stake,p.roleId),outcomes:Array.isArray(o.outcomes)?o.outcomes:o.outcomes[p.roleId]??o.outcomes.default};
    if(o.invite){
      const own=activeAlliance(state,p);
      for(const t of others)list.push({...base,kind:'invite',label:`${invites?'改邀':'邀請'} ${t.name} 合作`,targetId:t.id,reason:own?'你已經有合作對象':inviteBlock(state,p,t,declined)});
    } else if(o.steal){
      for(const t of others){
        const target=stealTarget(p,t),chance=stealChance(p,t),amount=stealAmount(t),betray=allied(state,p,t);
        list.push({...base,kind:'steal',label:`搶 ${t.name} 的案子${betray?'（背叛合作）':''}`,targetId:t.id,target,chance,amount,betray,reason:stealBlock(state,t),
          outcomes:[{p:chance,rollText:`兩顆骰 ≥ ${target}`,text:`搶到：2 季內每季轉走 ${money(amount)}${betray?`；但這是背叛，合作立刻結束，對方擲兩顆骰子 ≥ ${INTERACT.lawsuit.winRoll} 就告贏求償`:''}`},{p:round2(1-chance),rollText:`兩顆骰 ≤ ${target-1}`,text:`沒搶到，投標費 ${money(S.fee)} 拿不回來${betray?'；背叛照樣成立':''}`}]});
      }
    } else list.push({...base,label:invites&&card.id==='C13'?'不找了，自己來':base.label});
  }
  return list.map((o,index)=>({...o,index,reason:o.reason||'',affordable:!o.reason&&(o.stake<=0||p.cash>=o.stake)}));
}
export function examTarget(p,job){return {need:job.cond.dice,bonus:(hasDestiny(p,'D11')?DR.D11.dice:0)}}
function setJob(state,p,jobId){
  const job=jobById(jobId);
  closeBusiness(state,p);
  p.jobId=jobId;p.roleId=job.tier;p.stats.jobs.push(jobId);
  say(state,`${p.name}成為「${job.name}」，每季薪水 ${money(job.salary)}。`);
}
export function resolveChoice(state,playerId,index){
  const p=current(state),pc=state.pendingChoice;
  if(state.status!=='playing'||state.phase!=='choice'||p.id!==playerId||!pc)throw Error('現在沒有需要決定的卡片。');
  const card=pc.cardId?cardById(pc.cardId):null,opt=chanceOptions(state,p,card)[index];
  if(!opt)throw Error('請選擇一個選項。');
  if(opt.reason)throw Error(opt.reason);
  if(!opt.affordable)throw Error(`現金不足，需要 ${money(opt.stake)}。`);
  let text='',cash=0;
  if(pc.kind==='gamble'){
    state.pendingChoice=null;
    if(opt.key==='skip'){say(state,`${p.name}忍住了，這回合不賭。`);state.lastResult={text:'這回合不賭。',cash:0,option:'不賭'};continueTurn(state);return {key:'skip'}}
    const stake=gambleStake(p);
    return requestRoll(state,{kind:'gamble',playerId:p.id,dice:2,label:`🎲 賭癮發作：押${opt.key==='big'?'大':'小'} ${money(stake)}（7 莊家通殺）`,ctx:{pick:opt.key,stake}});
  }
  if(pc.kind==='pick'){
    state.pendingChoice=null;
    state.queue.unshift({kind:pc.drawKind,source:pc.source,flipped:pc.flipped,picked:pc.options.length});state.phase='draw';
    say(state,`${p.name}從 ${pc.options.length} 張裡挑了一張。`);
    const draw=drawEvent(state,opt.cardId);
    return {key:'pick',cardId:opt.cardId,draw};
  }
  if(pc.kind==='lottery'){state.pendingChoice=null;const r=buyLottery(state,p,opt.tickets);if(r.rolled)return r;text=r.text;cash=r.cash}
  else if(pc.kind==='fortune'){
    const r=resolveFortune(state,p,card,opt);
    text=r.text;cash=r.cash;
    if(r.secret){
      state.lastResult={text:r.publicText,cash:0,option:'',privateText:text,playerId:p.id};
      state.pendingChoice=null;advanceQueue(state);return {key:opt.key};
    }
  }
  else if(pc.kind==='ward'){
    if(opt.key==='ward'){
      const k=p.hand.findIndex(x=>cardById(x.cardId)?.use==='loss'),w=cardById(p.hand[k].cardId);
      p.hand.splice(k,1);countUse(p,w.id,state);text=`燒掉「${w.name}」，「${card.name}」被抵銷了，沒有任何損失。`;
      say(state,`${p.name}拿出「${w.name}」，抵銷了災難「${card.name}」。`);
    } else {
      state.pendingChoice=null;applyLoss(state,p,card);
      checkGoal(state,p);advanceQueue(state);return {key:opt.key};
    }
  }
  else if(pc.kind==='airport'){
    if(opt.key==='fly'){p.cash=round2(p.cash-opt.stake);p.track='abroad';p.position=0;noteFlight(state,p);flightCuts(state,p);text=`${opt.stake?`付了 ${money(opt.stake)} 機票，`:''}飛到國外！之後在國外只用一個轉輪移動。`;cash=-opt.stake}
    else text='留在國內。';
    say(state,`${p.name}在機場：${text}`);
  } else if(pc.kind==='job'){
    if(opt.key==='redraw'){
      const next=drawChanceCard(state);(state.turnCards??=[]).push(next.id);
      state.drawSeq=(state.drawSeq||0)+1;
      state.lastDraw={type:'chance',cardId:next.id,note:`把「${card.name}」洗回牌堆後重抽`,seq:state.drawSeq};
      state.pendingChoice={kind:isJobCard(next)?'job':'chance',cardId:next.id,playerId:p.id};
      say(state,`${p.name}把工作卡「${card.name}」洗回牌堆，重抽到「${next.name}」。`);
      return {redraw:next.id};
    }
    if(opt.key==='take'){
      const c=card.cond||{};
      if(c.cost){p.cash=round2(p.cash-c.cost);cash-=c.cost}
      if(c.wait){
        p.training={jobId:card.id,need:c.dice};
        const w=addWait(p,c.wait,`準備「${card.name}」`,true);
        text=w?`開始受訓，停留 ${w} 回合後擲骰應考（需 ≥ ${c.dice}）。`:`學習天才不用等，下回合直接應考（需 ≥ ${c.dice}）。`;
      } else if(c.dice){
        const {need,bonus}=examTarget(p,card);
        state.pendingChoice=null;
        return requestRoll(state,{kind:'job',playerId:p.id,dice:1,luck:true,label:`應徵「${card.name}」：擲骰${bonus?`＋${bonus}`:''} ≥ ${need} 錄取`,ctx:{jobId:card.id,cost:c.cost||0,label:opt.label}});
      } else {setJob(state,p,card.id);text='直接上工！'}
    } else text='你沒有接下這份工作。';
    say(state,`${p.name}對「${card.name}」：${text}`);
  } else {
    const t=opt.targetId?playerById(state,opt.targetId):null;
    if(opt.kind==='invite'){
      state.pendingResponse={type:'alliance',fromId:p.id,targetId:t.id,cardId:card.id,declined:pc.declined??[],invites:(pc.invites??0)+1};
      state.pendingChoice=null;state.phase='respond';state.lastResult=null;
      say(state,`${p.name}邀請${t.name}合作，等待回覆。`);
      return {pending:true};
    }
    if(opt.kind==='steal'){
      p.cash=round2(p.cash-opt.stake);state.pendingChoice=null;
      say(state,`${p.name}付了投標費，要搶${t.name}的案子${opt.betray?'（對方是合作夥伴）':''}。`);
      if(t.cash<INTERACT.steal.counterFee){resolveSteal(state,p,t,{countered:false,target:opt.target});return {done:true}}
      state.pendingResponse={type:'counter',fromId:p.id,targetId:t.id,cardId:card.id,chance:opt.chance,target:opt.target};
      state.phase='respond';state.lastResult=null;
      return {pending:true};
    }
    p.cash=round2(p.cash-opt.stake);
    // 有骰子的選項：玩家自己擲 opt.dice 顆骰子，看點數落在哪個結果的範圍（互助會這種暗中擲骰的除外）。
    if(opt.dice&&opt.outcomes.some(x=>x.roll)&&!opt.hideRoll){
      state.pendingChoice=null;
      return requestRoll(state,{kind:'chance',playerId:p.id,dice:opt.dice,luck:true,label:`${card.name}·${opt.label}`,ctx:{cardId:card.id,label:opt.label,stake:opt.stake,outcomes:opt.outcomes.map(x=>({...x})),hideRoll:false}});
    }
    let roll=null,o;
    if(opt.dice&&opt.outcomes.some(x=>x.roll)){roll=clamp(rollN(state,opt.dice)+useLuck(p)+rollMod(state,p,{kind:'chance',ctx:{cardId:card.id}}),opt.dice,6*opt.dice);o=opt.outcomes.find(x=>roll>=x.roll[0]&&roll<=x.roll[1])}
    else o=pickOutcome(state,opt.outcomes);
    const before=p.cash;
    applyEffects(state,p,o,opt.stake);
    cash=round2(p.cash-before-opt.stake);text=roll!==null&&!opt.hideRoll?`擲出 ${roll}：${o.text}`:o.text;
    say(state,`${p.name}選擇「${opt.label}」：${text}`);
  }
  state.lastResult={text,cash,option:opt.label};
  state.pendingChoice=null;
  checkGoal(state,p);
  advanceQueue(state);
  return {key:opt.key};
}
function applyEffects(state,p,o,stake){
  const r=state.round,v=x=>val(x,p.roleId);
  if(o.cash)p.cash=round2(p.cash+v(o.cash));
  if(o.stakeX)p.cash=round2(p.cash+stake*o.stakeX);
  if(o.salary)p.salaryFactor=round2(p.salaryFactor*(1+v(o.salary)/100)*10000)/10000;
  // 學習天才：進修的加薪立刻生效。
  if(o.delayedSalary){if(hasDestiny(p,'D02'))p.salaryFactor=round2(p.salaryFactor*(1+v(o.delayedSalary.pct)/100)*10000)/10000;else p.pendingSalary.push({at:r+o.delayedSalary.after,pct:v(o.delayedSalary.pct)})}
  if(o.flatIncome)p.flatIncomes.push({amount:o.flatIncome.amount,until:r+o.flatIncome.rounds-1,label:o.flatIncome.label});
  if(o.fatigue)addFatigue(p,o.fatigue);
  if(o.unemployed)p.unemployedRounds+=o.unemployed;
  if(o.investment){const x=o.investment;p.investments.push({id:`inv-${r}-${p.investments.length}`,name:x.name,value:x.value||0,income:x.income||0,maturity:x.maturity?r+x.maturity:null,payout:x.payout??0,collapse:!!x.collapse})}
  if(o.insurance)p.insured=true;
  if(o.asset)addAsset(state,p,o.asset.cardId,o.asset.key,stake);
  if(o.skip)addWait(p,1,'休養');
  if(o.delayedCash)p.delayedCash.push({at:r+o.delayedCash.after,amount:o.delayedCash.amount});
}
// 受訓結束後的應考：擲一顆骰子。
export function takeExam(state,forced){
  if(state.status!=='playing'||state.phase!=='exam')throw Error('現在不需要應考。');
  const p=current(state),job=jobById(p.training.jobId),{need,bonus}=examTarget(p,job);
  const face=forced??d6(state),luck=forced?0:useLuck(p),roll=face+luck,ok=roll+bonus>=need;
  state.lastExam={jobId:job.id,roll,bonus,need,ok};
  noteRoll(state,p,'exam',`應考「${job.name}」：擲骰${bonus?`＋${bonus}`:''} ≥ ${need} 錄取`,[face],luck+bonus,ok?'錄取！':'沒有通過，工作卡洗回牌堆。');
  p.training=null;
  if(ok)setJob(state,p,job.id);
  else say(state,`${p.name}應考「${job.name}」擲出 ${roll}${bonus?`＋${bonus}`:''}（需 ≥ ${need}），沒有通過，工作卡洗回牌堆。`);
  state.phase='roll';
  return state.lastExam;
}

/* ---------- 彩券行 ---------- */
export function lotteryOptions(state,p){
  const free=p.freeTickets||0,L=LOTTERY,list=[];
  for(let n=0;n<=L.max;n++){
    const stake=n*L.price,label=n?`買 ${n} 張（${money(stake)}）${free?`＋免費 ${free} 張`:''}`:free?`只用免費的 ${free} 張`:'不買';
    list.push({index:n,key:n?'buy':'skip',tickets:n,label,stake,outcomes:[],reason:'',affordable:stake<=0||p.cash>=stake});
  }
  return list;
}
function buyLottery(state,p,n){
  const L=LOTTERY,free=p.freeTickets||0,cost=round2(n*L.price),lo=state.lottery??=({pool:L.start,sold:0,jackpots:0});
  if(cost>0&&cost>p.cash)throw Error(`現金不足，需要 ${money(cost)}。`);
  p.cash=round2(p.cash-cost);p.freeTickets=0;
  lo.pool=round2(lo.pool+n*L.add);lo.sold+=n;p.stats.lotteryBought=(p.stats.lotteryBought||0)+n;
  state.lastLottery={playerId:p.id,tickets:[],pool:lo.pool,seq:(state.lastLottery?.seq||0)+1};
  const total=n+free;
  if(!total){say(state,`${p.name}經過彩券行，沒有買彩券。`);return {text:'沒有買彩券。',cash:0}}
  say(state,`${p.name}在彩券行${n?`花 ${money(cost)} 買了 ${n} 張彩券`:''}${free?`${n?'，':''}拿出兌換券換了 ${free} 張免費彩券`:''}。`);
  // 每張彩券都由玩家自己擲三顆骰子。
  return requestRoll(state,{kind:'lottery',playerId:p.id,dice:3,label:`彩券第 1／${total} 張`,ctx:{left:total,total,cost}});
}

/* ---------- 好運卡與手牌 ---------- */
const countUse=(p,id,state)=>{const u=(p.stats.handUsed??={});u[id]=(u[id]||0)+1;if(state)bumpDestiny(state,p,'D13')};
const fortuneCash=(state,card,p)=>round2(val(card.cash,p.roleId)*(economyRegime(state)==='boom'?ECON_TILES.boom.fortuneMultiplier:1));
export function fortuneOptions(state,p,card){
  const list=[];
  if(card.kind==='hold'){
    if(p.hand.length<handLimit(p))list.push({key:'keep',label:openHand(p)?'收進手牌（大嘴巴：明牌）':'收進手牌（蓋著）'});
    else {
      for(const [k,x] of p.hand.entries())list.push({key:'swap',handId:x.id,label:`丟掉「${cardById(x.cardId)?.name??x.cardId}」，改收這張`,swap:k});
      list.push({key:'pass',label:'手牌已滿，不要這張'});
    }
  } else if(card.id==='F09'){
    for(const t of state.players.filter(x=>x.id!==p.id&&!x.bankrupt)){
      const d=destinyById(t.destinyId);
      list.push({key:'swap-destiny',targetId:t.id,label:`和 ${t.name} 交換天命（${d?`${d.icon} ${d.name}`:'對方沒有天命卡'}）`,reason:!d?'對方沒有天命卡':!p.destinyId?'你沒有天命卡可以交換':''});
    }
    list.push({key:'pass',label:'不換'});
  } else {
    const cash=card.cash?fortuneCash(state,card,p):0;
    // 天命加持：翻開天命牌堆最上面 3 張選 1 張（也可以不要，改拿現金）。
    if(card.id==='F02')for(const id of state.destinyDeck.slice(0,DESTINY_OFFER)){const d=destinyById(id);list.push({key:'destiny',destinyId:id,label:`${d.icon} ${d.name}`,detail:d.desc})}
    list.push({key:'take',label:card.id==='F02'?(state.destinyDeck.length?`都不要，改拿 ${money(card.fallback)}`:`天命牌堆已空，改拿 ${money(card.fallback)}`):card.id==='F03'?`所有人 +${money(card.cashAll)}`:`領取 ${money(cash)}${economyRegime(state)==='boom'?`（景氣過熱 ×${ECON_TILES.boom.fortuneMultiplier}）`:''}`});
  }
  return list.map((o,index)=>({stake:0,outcomes:[],reason:'',...o,index,affordable:!o.reason}));
}
function addHand(state,p,cardId){
  const x={id:`h-${(state.handSeq=(state.handSeq||0)+1)}`,cardId};
  p.hand.push(x);return x;
}
function resolveFortune(state,p,card,opt){
  const reveal=()=>{state.lastDraw={...state.lastDraw,hidden:false};(state.turnCards??=[]).push(card.id)};
  let text='',cash=0;
  if(opt.key==='keep'||opt.key==='swap'){
    if(opt.key==='swap')p.hand=p.hand.filter(x=>x.id!==opt.handId);
    addHand(state,p,card.id);
    text=`把「${card.name}」收進手牌${opt.key==='swap'?'（丟掉了一張舊的）':''}。`;
    if(openHand(p)){reveal();say(state,`${p.name}把「${card.name}」收進手牌（大嘴巴：明牌）${opt.key==='swap'?'，並丟掉一張舊的':''}。`);return {text,cash,secret:true,publicText:`${p.name}把「${card.name}」收進手牌（明牌）。`}}
    say(state,`${p.name}把一張好運卡收進手牌${opt.key==='swap'?'，並丟掉一張舊的':''}。`);
    return {text,cash,secret:true,publicText:`${p.name}把一張好運卡收進手牌。`};
  }
  if(opt.key==='pass'){
    if(card.id==='F09'){reveal();text='決定不交換天命。';say(state,`${p.name}抽到「${card.name}」，但決定不換。`);return {text,cash}}
    text=`放棄了「${card.name}」。`;say(state,`${p.name}放棄了一張好運卡。`);
    return {text,cash,secret:true,publicText:`${p.name}放棄了一張好運卡。`};
  }
  reveal();
  if(card.id==='F02'){
    const id=opt.key==='destiny'?opt.destinyId:null;
    if(id){
      const shown=state.destinyDeck.slice(0,DESTINY_OFFER);
      state.destinyDeck=[...state.destinyDeck.slice(shown.length),...shown.filter(x=>x!==id)];
      (p.extraDestinies??=[]).push(id);
      applyDestinyStart(state,p,id);
      const d=destinyById(id);text=`多選了天命卡「${d.icon} ${d.name}」，兩張天命都有效（代價也是）！`;
      state.destinySeq=(state.destinySeq||0)+1;state.lastDestiny={playerId:p.id,destinyId:id,seq:state.destinySeq,extra:true};
    } else {p.cash=round2(p.cash+card.fallback);cash=card.fallback;text=state.destinyDeck.length?`不要新的天命，改拿 ${money(card.fallback)}。`:`天命牌堆已經抽完，改拿 ${money(card.fallback)}。`}
  } else if(card.id==='F03'){
    for(const x of state.players.filter(x=>!x.bankrupt))x.cash=round2(x.cash+card.cashAll);
    state.marketActive.push({eventId:card.id,startedRound:state.round});
    cash=card.cashAll;text=`所有人現金 +${money(card.cashAll)}；通膨 +${card.macro.inflation} 個百分點，4 季內逐季消退。`;
    for(const x of state.players)checkGoal(state,x);
  } else if(card.id==='F09'){
    const t=playerById(state,opt.targetId),a=p.destinyId,b=t.destinyId;
    p.destinyId=b;t.destinyId=a;
    // 覺醒進度跟著卡走；學霸要還的那筆債換成新主人的。
    const sa=p.destinyState?.[a],sb=t.destinyState?.[b];
    p.destinyState={...p.destinyState};t.destinyState={...t.destinyState};
    delete p.destinyState[a];delete t.destinyState[b];
    if(sb)p.destinyState[b]=sb;if(sa)t.destinyState[a]=sa;
    for(const [x,id] of [[p,b],[t,a]])if(id==='D09'&&!awakened(x,'D09'))destinyState(x,'D09').debtId=smallestDebt(x)?.id??null;
    text=`和 ${t.name} 交換天命：你拿到「${destinyById(b).name}」，${t.name}拿到「${destinyById(a).name}」。`;
  } else if(card.cash){
    cash=fortuneCash(state,card,p);p.cash=round2(p.cash+cash);
    text=`現金 +${money(cash)}${economyRegime(state)==='boom'?`（景氣過熱 ×${ECON_TILES.boom.fortuneMultiplier}）`:''}。`;
  }
  say(state,`${p.name}抽到好運卡「${card.name}」：${text}`);
  return {text,cash};
}
// 手牌現在能不能用；不能用時回傳原因。
export function handCardBlock(state,p,x){
  const c=cardById(x.cardId);
  if(!c)return '未知的卡片';
  if(state.status!=='playing'||current(state)!==p)return '只能在自己的回合使用';
  if(c.use==='loss')return '抽到災難卡時才能用';
  if(c.use==='lottery')return '路過彩券行時自動使用';
  if(c.use==='roll'&&state.phase!=='roll')return '只能在拉霸前使用';
  if(c.use==='turn'&&!['roll','manage'].includes(state.phase))return '只能在拉霸前或理財時使用';
  if(c.id==='F04'){
    if(x.leg==='return')return p.track==='abroad'?'':'回程票要在國外才能用';
    return p.track==='abroad'?'你已經在國外了':'';
  }
  if(c.id==='F01'&&!state.players.some(t=>t!==p&&!t.bankrupt))return '沒有可以下手的對象';
  if(c.id==='F08'&&p.luckBonus)return '幸運符已經啟用了';
  if(c.id==='F10'&&!(p.fatigue>0))return '現在不累';
  return '';
}
export function useHandCard(state,playerId,handId,arg={}){
  const p=playerById(state,playerId);
  if(!p)throw Error('找不到玩家。');
  const k=p.hand.findIndex(x=>x.id===handId);
  if(k<0)throw Error('手牌裡沒有這張卡。');
  const x=p.hand[k],c=cardById(x.cardId),block=handCardBlock(state,p,x);
  if(block)throw Error(block);
  const done=()=>{p.hand.splice(p.hand.indexOf(x),1);countUse(p,c.id,state)};
  let text='',publicText=null;
  if(c.id==='F01'){
    const t=playerById(state,arg.targetId);
    if(!t||t===p||t.bankrupt)throw Error('請選擇要下手的玩家。');
    done();
    if(t.hand.length){
      // 消息靈通（大嘴巴）：手牌是明牌，一次被偷走 2 張。
      const n=Math.min(t.hand.length,openHand(t)?DR.D13.stolen:1),got=[];
      for(let k=0;k<n;k++){const j=Math.floor(nextRandom(state)*t.hand.length);got.push(...t.hand.splice(j,1))}
      p.hand.push(...got);
      const names=got.map(g=>`「${cardById(g.cardId)?.name}」`).join('、');
      text=`從 ${t.name} 手上偷走 ${n} 張手牌：${names}。`;publicText=openHand(t)?text:`從 ${t.name} 手上偷走 ${n} 張手牌。`;
      say(state,`${p.name}用了「${c.name}」，從${t.name}手上偷走 ${n} 張手牌${openHand(t)?`：${names}`:''}。`);
      state.lastSteal={thiefId:p.id,victimId:t.id,cardId:got[0].cardId,cardIds:got.map(g=>g.cardId)};
    } else {
      const got=round2(Math.max(0,Math.min(c.take,t.cash)));
      t.cash=round2(t.cash-got);p.cash=round2(p.cash+got);
      text=`${t.name} 沒有手牌，改拿走他 ${money(got)}。`;
      say(state,`${p.name}用了「${c.name}」：${t.name}沒有手牌，被拿走 ${money(got)}。`);
    }
    checkGoal(state,p);
  } else if(c.id==='F04'){
    if(x.leg==='return'){
      done();p.track='main';p.position=ABROAD.airport;bumpDestiny(state,p,'D07');
      text='用回程票直接飛回機場。';
    } else {
      x.leg='return';countUse(p,c.id,state);
      p.track='abroad';p.position=0;noteFlight(state,p);flightCuts(state,p);
      text='用去程票直接飛到國外入境！回程票留在手牌，在國外拉霸前可以用。';
    }
    say(state,`${p.name}用了「${c.name}」：${text}`);
    state.dice=null;state.reels=null;state.effReels=null;state.lastDraw=null;state.queue=[];
    state.lastMove=null;
    state.phase='manage';
  } else if(c.id==='F06'){
    const max=p.track==='abroad'?c.maxAbroad:c.maxMain,steps=Number(arg.steps);
    if(!Number.isInteger(steps)||steps<1||steps>max)throw Error(`請指定 1–${max} 格。`);
    done();
    say(state,`${p.name}用了「${c.name}」，指定前進 ${steps} 格。`);
    state.reels=null;state.effReels=null;
    const r=moveBy(state,p,steps,{gps:true});
    text=`GPS 導航：指定前進 ${steps} 格。`;
    state.lastHand={playerId:p.id,cardId:c.id,text,privateText:text,seq:(state.lastHand?.seq||0)+1};
    return {text,...r};
  } else if(c.id==='F08'){
    done();p.luckBonus=c.bonus;
    text=`幸運符啟用：下一次擲骰點數 +${c.bonus}。`;
    say(state,`${p.name}用了「${c.name}」。`);
  } else if(c.id==='F10'){
    done();const before=p.fatigue;addFatigue(p,c.fatigue);
    text=`疲勞 ${before} → ${p.fatigue}。`;
    say(state,`${p.name}用了「${c.name}」，${text}`);
  } else throw Error('這張卡不能主動使用。');
  state.lastHand={playerId:p.id,cardId:c.id,text:publicText??text,privateText:text,victimId:c.id==='F01'?arg.targetId:null,seq:(state.lastHand?.seq||0)+1};
  return {text};
}

/* ---------- 經營動作 ---------- */
function requireManage(state,playerId){const p=current(state);if(state.status!=='playing'||state.phase!=='manage'||p.id!==playerId)throw Error('只能在自己的經營階段操作。');return p}
export function setOvertime(state,playerId,level){const p=requireManage(state,playerId);if(![0,1,2].includes(level))throw Error('加班程度無效。');p.overtime=level}
export function setHighway(state,playerId,on){const p=playerById(state,playerId);if(!p)throw Error('找不到玩家。');p.useHighway=!!on}
export function repayDebt(state,playerId,debtId,amount){
  const p=requireManage(state,playerId),d=p.debts.find(x=>x.id===debtId);
  if(!d)throw Error('找不到這筆負債。');
  amount=round2(Math.min(amount,d.balance));
  if(!(amount>0))throw Error('請輸入還款金額。');
  if(amount>p.cash)throw Error('現金不足。');
  p.cash=round2(p.cash-amount);d.balance=round2(d.balance-amount);
  if(d.balance<=0.001)p.debts=p.debts.filter(x=>x!==d);
  say(state,`${p.name}提前償還${d.name} ${money(amount)}。`);
  checkDebtAwaken(state,p);
  checkGoal(state,p);
}
export function borrow(state,playerId,amount){
  const p=requireManage(state,playerId);
  const room=round2(creditLimit(p)-creditUsed(p));
  if(!(amount>0)||amount>room)throw Error(`信用貸款額度剩 ${money(Math.max(0,room))}。`);
  addCredit(p,amount);p.cash=round2(p.cash+amount);
  say(state,`${p.name}申請信用貸款 ${money(amount)}。`);
}
function addCredit(p,amount){
  let d=p.debts.find(x=>x.type==='credit');
  if(!d){d={id:'credit-0',type:'credit',name:'信用貸款',balance:0,rate:0,payment:0,variable:true};p.debts.push(d)}
  d.balance=round2(d.balance+amount);d.payment=round2(Math.max(1,d.balance/8+d.balance*.03));
}
// 買車：全額付清，或頭期 20% 加車貸（明牌）。車貸需通過銀行審核：所有每季還款 ≤ 薪水 50%。
// 角色版的上班族全額付清買車＝達成目標。
export function carOffer(state,p){
  const price=round2(state.economy.carPrice*(hasDestiny(p,'D08')?DR.D08.discount:1)),down=round2(price*CAR.downPct/100),loan=round2(price-down);
  const payment=round2(annuity(loan,CAR.rate,CAR.quarters)),dsr=round2(100*(quarterlyPayments(state,p)+payment)/Math.max(1,baseSalary(p)));
  return {price,down,loan,payment,dsr,cashOk:!p.owns.car&&p.cash>=price,loanOk:!p.owns.car&&p.cash>=down&&dsr<=50};
}
export function buyCar(state,playerId,mode){
  const p=requireManage(state,playerId),o=carOffer(state,p);
  if(p.owns.car)throw Error('你已經有車了。');
  if(mode==='cash'){
    if(!o.cashOk)throw Error('現金不足以全額付清。');
    p.cash=round2(p.cash-o.price);
    say(state,`${p.name}全額付清，買下 ${money(o.price)} 的車！`);
  } else if(mode==='loan'){
    if(p.cash<o.down)throw Error('頭期款不足。');
    if(o.dsr>50)throw Error(`銀行不核貸：每季還款會占薪水 ${o.dsr}%（上限 50%）。`);
    p.cash=round2(p.cash-o.down);
    p.debts.push({id:`auto-${state.round}`,type:'auto',name:'車貸',balance:o.loan,rate:CAR.rate,payment:o.payment,public:true});
    say(state,`${p.name}付頭期款 ${money(o.down)}，貸款 ${money(o.loan)} 買車（每季繳 ${money(o.payment)}）。`);
  } else throw Error('付款方式無效。');
  p.owns.car=true;p.carValue=round2(o.price*(hasDestiny(p,'D08')?1:CAR.resale));
  if(p.variant==='roles'&&roleById(p.roleId).goal.type==='car'&&mode==='cash'){p.owns.goalCar=true;win(state,[p],'goal');say(state,`${p.name}達成目標：${roleById(p.roleId).goal.text}！`);return}
  checkGoal(state,p);
}
// 角色版的高管：買房（頭期 30%，銀行核貸條件：所有每季還款 ≤ 薪水 50%）。
export function housePlan(state,p){
  const price=state.economy.housePrice,down=round2(price*.3),loan=round2(price-down);
  const newPayment=round2(annuity(loan,state.economy.rate+.6,120));
  const dsr=round2(100*(quarterlyPayments(state,p)+newPayment)/Math.max(1,baseSalary(p)));
  return {price,down,loan,newPayment,dsr,ok:p.cash>=down&&dsr<=roleById('exec').goal.dsr};
}
export function canBuyHouse(state,p){return p.variant==='roles'&&roleById(p.roleId)?.goal.type==='house'?housePlan(state,p):{ok:false}}
export function buyHouse(state,playerId){
  const p=requireManage(state,playerId),h=canBuyHouse(state,p);
  if(!h.ok)throw Error('頭期款不足，或銀行核貸條件（月付 ≤ 收入 50%）未達成。');
  p.cash=round2(p.cash-h.down);p.owns.house=true;
  p.debts.push({id:'mortgage-new',type:'mortgage',name:'新屋房貸',balance:h.loan,rate:0,payment:h.newPayment,variable:true});
  say(state,`${p.name}付了頭期款 ${money(h.down)}，買下 ${money(h.price)} 的房子！`);
  win(state,[p],'goal');
}

/* ---------- 勝利判定 ---------- */
export function goalText(p){return p.variant==='roles'?roleById(p.roleId).goal.text:GOAL.text}
export function goalProgress(state,p){
  if(p.variant!=='roles')return round2(clamp(netWorth(p)/GOAL.netWorth,0,1));
  const r=roleById(p.roleId);
  if(r.goal.type==='debtFree'){const a=p.initialDebt?1-clamp(totalDebt(p)/p.initialDebt,0,1):1,b=clamp(p.cash/r.goal.amount,0,1);return round2(.5*a+.5*b)}
  if(r.goal.type==='car')return p.owns.goalCar?1:round2(clamp(p.cash/carOffer(state,p).price,0,1));
  if(r.goal.type==='house'){if(p.owns.house)return 1;const h=housePlan(state,p);const a=clamp(p.cash/h.down,0,1),b=h.dsr<=r.goal.dsr?1:clamp(r.goal.dsr/h.dsr,0,1);return round2(.75*a+.25*b)}
  if(r.goal.type==='streak')return round2(clamp(Math.max(p.streak,p.bestStreak*.6)/r.goal.rounds,0,1));
  return 0;
}
function goalReached(state,p){
  if(p.variant!=='roles')return netWorth(p)>=GOAL.netWorth;
  const g=roleById(p.roleId).goal;
  return g.type==='debtFree'?totalDebt(p)===0&&p.cash>=g.amount:g.type==='streak'?p.streak>=g.rounds:false;
}
function checkGoal(state,p){
  if(state.status!=='playing'||p.bankrupt)return false;
  if(goalReached(state,p)){win(state,[p],'goal');say(state,`${p.name}達成目標：${goalText(p)}！`);return true}
  return false;
}
function win(state,winners,reason){state.status='finished';state.phase='finished';state.winnerIds=winners.map(p=>p.id);state.winReason=reason;state.pendingResponse=null}
// 季數用完時的排名分數：工作卡版比淨資產，角色版比目標進度。
const finalScore=(state,p)=>p.variant==='roles'?goalProgress(state,p):netWorth(p);

export function endTurn(state){
  if(state.status!=='playing'||!['manage','skip'].includes(state.phase))throw Error('請先完成本回合。');
  checkGoal(state,current(state));
  if(state.status!=='playing')return {finished:true};
  return advance(state);
}
function advance(state){
  let i=state.turnIndex;
  while(true){
    i++;
    if(i>=state.players.length)return startSettlement(state);
    if(!state.players[i].bankrupt)break;
  }
  return beginTurn(state,i);
}
// 季結算要擲的骰子：自由業收入、收租空租、天使投資開獎，每一顆都由該玩家自己擲。
function settlementRolls(state){
  const list=[],round=state.round;
  for(const p of state.players.filter(x=>!x.bankrupt)){
    for(const a of (p.assets??[]).filter(a=>a.type==='rent'))list.push({kind:'rent',playerId:p.id,dice:2,label:`第 ${round} 季結算 · 「${cardById(a.cardId).name}」收租：兩顆骰 ≤ ${assetPlan(a.cardId,a.key).vacancyRoll} 空租`,ctx:{key:`rent:${a.id}`,cardId:a.cardId,planKey:a.key}});
    const jq=jobOf(p);
    if(jq.tier==='free'&&!jq.asset&&!p.unemployedRounds){const [lo,span]=jq.vol??[.35,1.3];list.push({kind:'income',playerId:p.id,dice:1,label:`第 ${round} 季結算 · ${jq.name}收入：1 點 ×${round2(lo)}～6 點 ×${round2(lo+span)}`,ctx:{key:`income:${p.id}`}})}
    for(const a of (p.assets??[]).filter(a=>a.type==='angel'&&!a.opened&&round>=a.openAt)){const plan=assetPlan(a.cardId,a.key);list.push({kind:'angel',playerId:p.id,dice:1,label:`第 ${round} 季結算 · 「${cardById(a.cardId).name}」開獎：1–${plan.fail} 倒閉、6 併購`,ctx:{key:`angel:${a.id}`,cardId:a.cardId,planKey:a.key}})}
  }
  return list;
}
function startSettlement(state){
  state.settleDice={};state.settleQueue=settlementRolls(state);
  return nextSettleRoll(state);
}
function nextSettleRoll(state){
  const q=state.settleQueue?.shift();
  if(q)return requestRoll(state,q);
  state.settleQueue=null;
  const r=settleRound(state);state.settleDice=null;
  if(state.status!=='playing')return {...r,finished:true};
  const i=state.players.findIndex(p=>!p.bankrupt);
  return beginTurn(state,i);
}
function beginTurn(state,i){
  state.turnIndex=i;state.dice=null;state.reels=null;state.effReels=null;state.lastDraw=null;state.lastResult=null;state.lastMove=null;state.lastExam=null;state.queue=[];state.skipReason=null;state.turnCards=[];state.lastLottery=null;state.lastHand=null;
  const p=current(state);
  // 賭徒狂熱：每回合一開始先賭一把（覺醒後可以不賭）。
  if(hasDestiny(p,'D11')&&!p.bankrupt){state.pendingChoice={kind:'gamble',playerId:p.id};state.phase='choice';return null}
  return continueTurn(state);
}
function continueTurn(state){
  const p=current(state),job=jobOf(p);
  if(p.waitTurns>0){p.waitTurns--;state.phase='skip';state.skipReason=p.waitReason||'暫停';say(state,`${p.name}本回合無法移動（${state.skipReason}）。`);if(!p.waitTurns)p.waitReason=null}
  else if(p.training)state.phase='exam';
  else if(job.skipRoll&&p.track==='main'){requestRoll(state,{kind:'sea',playerId:p.id,dice:1,label:`${job.name}：擲到 1–${job.skipRoll} 這回合出海`});return null}
  else state.phase='roll';
  return null;
}

/* ---------- 季結算 ---------- */
// 有人破產：合作直接結束（另一方不用替他負責），他搶來或被搶的案子也一併結束。
function endTiesWith(state,p){
  for(const x of state.players){
    x.effects=x.effects.filter(e=>!(e.source==='C13'&&e.partnerId===p.id));
    x.flatIncomes=x.flatIncomes.filter(f=>f.victimId!==p.id&&f.byId!==p.id);
  }
  p.effects=p.effects.filter(e=>e.source!=='C13');
}
export function settleRound(state){
  const round=state.round,e=state.economy;
  for(const p of state.players.filter(x=>!x.bankrupt)){
    for(const s of p.pendingSalary.filter(x=>x.at<=round))p.salaryFactor=round2(p.salaryFactor*(1+s.pct/100)*10000)/10000;
    p.pendingSalary=p.pendingSalary.filter(x=>x.at>round);
    // 收租：每間各自擲空租。
    for(const a of (p.assets??[]).filter(a=>a.type==='rent')){const plan=assetPlan(a.cardId,a.key);const vr=state.settleDice?.[`rent:${a.id}`]??rollN(state,2);if(vr<=plan.vacancyRoll){a.vacantRound=round;say(state,`${p.name}的「${cardById(a.cardId).name}」擲出 ${vr}，這季遇到空租，沒有租金。`)}}
    // 自由業（含直播網紅）每季擲一顆骰子決定收入倍數：倍數＝最低 + 幅度 ×（點數 − 1）÷ 5。
    const jq=jobOf(p),needIncome=jq.tier==='free'&&!jq.asset&&!p.unemployedRounds;
    const incomeRoll=needIncome?state.settleDice?.[`income:${p.id}`]??d6(state):null;
    if(needIncome){const [lo,span]=jq.vol??[.35,1.3];say(state,`${p.name}的收入擲出 ${incomeRoll}：本季收入 ×${round2(lo+span*(incomeRoll-1)/5)}。`)}
    const q=computeQuarter(state,p,{random:incomeRoll===null?null:(incomeRoll-1)/5});
    // 還款：先算利息，再攤還本金。
    for(const d of p.debts){const {interest,pay}=debtDue(state,d);d.balance=round2(d.balance-(pay-interest))}
    p.debts=p.debts.filter(d=>d.balance>0.001);
    checkDebtAwaken(state,p);
    let extra=0;
    for(const x of p.investments.filter(x=>x.maturity&&x.maturity<=round)){extra+=x.payout;say(state,x.collapse?`${p.name}的${x.name}會頭倒會，會款全部拿不回來。`:`${p.name}的${x.name}到期，拿回 ${money(x.payout)}。`)}
    p.investments=p.investments.filter(x=>!(x.maturity&&x.maturity<=round));
    for(const x of p.delayedCash.filter(x=>x.at<=round)){extra+=x.amount;say(state,`${p.name}收回借款 ${money(x.amount)}。`)}
    p.delayedCash=p.delayedCash.filter(x=>x.at>round);
    // 人脈王：每季有人介紹案子（不算工作收入）。
    if(hasDestiny(p,'D05')){const g=awakened(p,'D05')?DR.D05.awakenedReferral:DR.D05.referral;extra+=g}
    // 富爸爸：收入比上一季高就補貼一部分；比上一季低就收回一部分（覺醒後只補不扣）。
    if(hasDestiny(p,'D01')&&p.lastIncome!==null){
      const diff=round2(q.earned-p.lastIncome),R=DR.D01;
      if(diff>.001){const g=round2(Math.max(R.min,diff*R.share));extra+=g;say(state,`${p.name}收入增加，富爸爸補貼 ${money(g)}。`);bumpDestiny(state,p,'D01')}
      else if(diff<-.001){bumpDestiny(state,p,'D01',{reset:true});if(!awakened(p,'D01')){const t=round2(Math.max(R.min,-diff*R.share));extra-=t;say(state,`${p.name}收入變少，富爸爸念了一頓，收回 ${money(t)}。`)}}
    }
    p.cash=round2(p.cash+q.net+extra);
    settleAssets(state,p);
    if(p.unemployedRounds>0)p.unemployedRounds--;
    addFatigue(p,p.overtime===2?FATIGUE.overtime2:p.overtime===1?FATIGUE.overtime1:FATIGUE.none);
    if(p.overtime)bumpDestiny(state,p,'D04');
    if(hasDestiny(p,'D06')&&!awakened(p,'D06'))addFatigue(p,DR.D06.fatigue);
    if(hasDestiny(p,'D12')&&!awakened(p,'D12')){const n=(p.assets??[]).filter(a=>a.type!=='job').length;if(n)addFatigue(p,DR.D12.fatigue*n)}
    if(hasDestiny(p,'D02')&&round%4===0)p.salaryFactor=round2(p.salaryFactor*(1+DR.D02.yearly/100)*10000)/10000;
    if(jobOf(p).fatigue)addFatigue(p,jobOf(p).fatigue);
    p.overtime=0;
    if(p.variant==='roles'){const g=roleById('free').goal;p.streak=q.earned>=g.amount?p.streak+1:0;p.bestStreak=Math.max(p.bestStreak,p.streak)}
    p.lastIncome=q.earned;p.lastNet=round2(q.net+extra);p.lastBreakdown=q.lines;
    if(round%4===0&&p.unemployedRounds===0){
      if(p.roleId==='office')p.salaryFactor=round2(p.salaryFactor*(1+Math.max(0,(e.growth+e.inflation)/2)/100)*10000)/10000;
      if(p.roleId==='low')p.salaryFactor=round2(p.salaryFactor*(1+Math.max(0,e.inflation/2)/100)*10000)/10000;
    }
    if(p.cash<0){
      const room=round2(creditLimit(p)-creditUsed(p)),need=round2(-p.cash);
      if(need<=room){addCredit(p,need);p.cash=0;say(state,`${p.name}現金不足，自動動用信用貸款 ${money(need)}。`)}
      else {p.bankrupt=true;say(state,`${p.name}現金與信用額度都用盡，宣告破產。`);endTiesWith(state,p)}
    }
    // 勤儉持家：現金連續增加的季數。
    if(hasDestiny(p,'D06')&&!p.bankrupt){const st=destinyState(p,'D06');if(st.lastCash!==undefined&&st.lastCash!==null)bumpDestiny(state,p,'D06',p.cash>st.lastCash+.001?{}:{reset:true});st.lastCash=p.cash}
    p.effects=p.effects.filter(x=>x.until>round);p.flatIncomes=p.flatIncomes.filter(x=>x.until>round);
    p.history.push({round,income:q.earned,net:p.lastNet,cash:p.cash,debt:totalDebt(p),netWorth:netWorth(p),progress:goalProgress(state,p)});
  }
  updateEconomy(state);
  // 景氣更新後，ETF 跟著股價指數漲跌，所有資產重新估價。
  const e2=state.economy;
  for(const p of state.players.filter(x=>!x.bankrupt)){
    for(const a of (p.assets??[]).filter(a=>a.type==='etf'))a.nav=round2(a.nav*(e2.prevStock?e2.stock/e2.prevStock:1)*(1+assetPlan(a.cardId,a.key).drift)*10000)/10000;
    refreshAssets(state,p);
  }
  const alive=state.players.filter(p=>!p.bankrupt);
  const reached=alive.filter(p=>goalReached(state,p));
  if(reached.length){const best=Math.max(...reached.map(p=>finalScore(state,p)));win(state,reached.filter(p=>finalScore(state,p)===best),'goal');say(state,`季結算後${reached.map(p=>p.name).join('、')}達成目標。`);return {round}}
  if(alive.length===1&&state.players.length>1){win(state,alive,'survivor');say(state,`其他玩家都破產了，${alive[0].name}獲勝。`);return {round}}
  if(!alive.length){win(state,[],'bankruptcy');return {round}}
  if(round>=state.maxRounds){
    const best=Math.max(...alive.map(p=>finalScore(state,p)));
    win(state,alive.filter(p=>finalScore(state,p)===best),'progress');
    say(state,state.variant==='roles'?'季數上限到了，目標進度最高的玩家獲勝。':'季數上限到了，淨資產最高的玩家獲勝。');
    return {round};
  }
  state.round++;state.marketThisRound=null;
  state.marketActive=state.marketActive.filter(a=>state.round-a.startedRound<cardById(a.eventId).duration);
  return {round};
}

// 季結算時的資產處理：ETF 扣款買進、天使投資開獎、洗衣店修機器的疲勞。
function settleAssets(state,p){
  const round=state.round;
  for(const a of [...(p.assets??[])]){
    const plan=assetPlan(a.cardId,a.key),card=cardById(a.cardId);
    if(a.type==='etf'){a.units=round2((a.units+a.amount/a.nav)*10000)/10000}
    if(a.type==='shop'&&plan.fatigue)addFatigue(p,plan.fatigue);
    if(a.type==='angel'&&!a.opened&&round>=a.openAt){
      const roll=state.settleDice?.[`angel:${a.id}`]??d6(state);
      if(roll<=plan.fail){p.assets=p.assets.filter(x=>x!==a);say(state,`${p.name}投資的「${card.name}」開獎擲出 ${roll}：公司倒閉，${money(a.cost)} 歸零。`)}
      else if(roll>=6){const got=round2((a.face??a.cost)*plan.winX);p.cash=round2(p.cash+got);p.assets=p.assets.filter(x=>x!==a);say(state,`${p.name}投資的「${card.name}」開獎擲出 6：被大公司併購，拿回 ${money(got)}！`)}
      else {a.opened='run';say(state,`${p.name}投資的「${card.name}」開獎擲出 ${roll}：公司繼續經營，之後每季有分紅。`)}
    }
  }
}

/* ---------- 景氣與 AI 央行 ---------- */
function shock(state,key){return state.marketActive.reduce((s,a)=>{const e=cardById(a.eventId),age=state.round-a.startedRound;return s+(age>=0&&age<e.duration?(e.macro?.[key]||0)*e.decay[age]:0)},0)}
export function evaluateCentralBank(state,snap){
  const facts={inflation:snap.inflation,growth:snap.growth,unemployment:snap.unemployment,rate:snap.rate,stockDrop:snap.prevStock?100*(1-snap.stock/snap.prevStock):0};
  // 條件可以用 && 串接，例如 'rate>=2.5&&inflation<=2.5'；value 顯示第一個條件的數值。
  const items=CENTRAL_BANK_RULES.map(r=>{
    const conds=r.test.split('&&').map(c=>{const [k,op,v]=c.trim().match(/(\w+)(>=|<=)(-?[\d.]+)/).slice(1);const x=facts[k];return {x,ok:op==='>='?x>=Number(v):x<=Number(v)}});
    return {...r,value:round2(conds[0].x),matched:conds.every(c=>c.ok)};
  });
  const chosen=items.find(x=>x.matched)||null;
  const cooling=state.lastRateChangeRound!==null&&state.round-state.lastRateChangeRound<2;
  return {items,chosen,cooling};
}
function updateEconomy(state){
  const e=state.economy,noise=()=>(nextRandom(state)*2-1)*ECONOMY.noise;
  e.prevStock=e.stock;
  e.growth=round2(ECONOMY.growth+shock(state,'growth')+noise());
  e.inflation=round2(ECONOMY.inflation+shock(state,'inflation')+noise()/2);
  e.unemployment=round2(clamp(ECONOMY.unemployment+shock(state,'unemployment')-.25*(e.growth-ECONOMY.growth),1.5,15));
  e.stock=round2(Math.max(20,ECONOMY.stock*(1+shock(state,'stock')/100)*(1+.03*(e.growth-ECONOMY.growth))));
  e.priceLevel=round2(e.priceLevel*(1+e.inflation/400)*10000)/10000;
  e.housePrice=round2(e.housePrice*(1+(e.growth+e.inflation)/400));
  e.carPrice=round2(e.carPrice*(1+e.inflation/800));
  const snap={round:state.round,...e};
  const cb=evaluateCentralBank(state,snap);
  let decision={round:state.round,ruleId:null,action:'維持利率',delta:0};
  if(cb.chosen){
    if(cb.cooling)decision={round:state.round,ruleId:cb.chosen.id,action:'冷卻中，維持利率',delta:0};
    else {const before=e.rate;e.rate=round2(clamp(e.rate+cb.chosen.action,...RATE_BOUNDS));decision={round:state.round,ruleId:cb.chosen.id,action:`${cb.chosen.action>0?'升息':'降息'} ${Math.abs(cb.chosen.action)} 個百分點`,delta:round2(e.rate-before)};if(decision.delta)state.lastRateChangeRound=state.round}
  }
  state.decisions.push({...decision,items:cb.items});
  state.economyHistory.push({...snap,rate:e.rate});
  say(state,`季結算完成｜成長 ${e.growth}%、通膨 ${e.inflation}%、失業 ${e.unemployment}%，AI 央行：${decision.action}（利率 ${e.rate}%）。`);
}

export function exportGame(state){return JSON.stringify(state,null,2)}
// 舊存檔相容：投資類機會卡原本的卡號是 I01–I08，現在是 C15–C22（含 C15-owner 這類工作 id）。
const migrateIds=json=>json.replace(/"I0([1-8])(-[a-z]+)?"/g,(m,n,k)=>`"C${14+Number(n)}${k||''}"`);
// 天命卡 D03 幸運星已刪除：舊存檔裡的 D03 改成沒有天命卡；沒有手牌欄位、天命狀態的舊存檔補上預設值。
function migrateState(s){
  s.lottery??={pool:LOTTERY.start,sold:0,jackpots:0};s.handSeq??=0;s.rollSeq??=0;s.pendingRoll??=null;s.lastRoll??=null;
  s.destinyDeck=(s.destinyDeck??[]).filter(id=>destinyById(id));
  for(const p of s.players){
    if(p.destinyId&&!destinyById(p.destinyId))p.destinyId=null;
    p.hand??=[];p.extraDestinies=(p.extraDestinies??[]).filter(id=>destinyById(id));p.destinyState??={};p.luckBonus??=0;p.freeTickets??=0;
    p.stats.lotteryBought??=0;p.stats.lotteryWon??=0;p.stats.handUsed??={};
  }
  // 舊的好運卡卡號（純現金）已經不存在：還在等待中的抽卡紀錄直接清掉，避免畫面查不到卡。
  if(s.lastDraw?.type==='fortune'&&!cardById(s.lastDraw.cardId))s.lastDraw=null;
  s.destinyOffer??=null;s.awakenSeq??=0;s.lastAwaken??=null;
  if(s.phase==='destiny'&&s.players.every(p=>p.destinyId||!s.destinyDeck.length)){s.phase='roll'}
  return s;
}
export function importGame(json){const s=JSON.parse(migrateIds(json));if(s.version!==4||s.game!=='life'||!VARIANTS[s.variant]||!Array.isArray(s.players)||!s.economy)throw Error('存檔格式不正確（舊版存檔請開新遊戲）。');return migrateState(s)}
