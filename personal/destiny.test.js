// 天命卡：開局三選一、強項＋代價＋覺醒。數值都從 DESTINY_RULES 讀，調平衡時測試不用跟著改。
import test from 'node:test';
import assert from 'node:assert/strict';
import {DESTINIES,DESTINY_RULES as DR,DESTINY_OFFER,START,FATIGUE,CAR} from './data.js';
import {createGame,drawDestiny,destinyOffer,rollDice,rollPending,drawEvent,resolveChoice,chanceOptions,cardById,computeQuarter,settleRound,endTurn,baseSalary,
  destinyStatus,awakened,hasDestiny,burnoutOf,handLimit,openHand,gambleStake,useHandCard,repayDebt,buyCar,carOffer,netWorth,exportGame,importGame,examTarget} from './engine.js';
import {botChoice,botDestinyPick} from './bot.js';

const game=(ids,extra={})=>createGame({players:ids.map((d,i)=>({name:`P${i+1}`,destinyId:d})),seed:5,autoDice:true,...extra});
const r2=n=>Math.round(n*100)/100;
const draw=(s,kind,cardId,head={})=>{s.queue=[{kind,...head}];s.phase='draw';return drawEvent(s,cardId)};
const at=(s,i,track='main')=>{const p=s.players[s.turnIndex];p.track=track;p.position=i;return p};

test('12 張天命卡：每張都有強項、代價、覺醒條件與效果，id 不重複',()=>{
  assert.equal(DESTINIES.length,12);
  assert.equal(new Set(DESTINIES.map(d=>d.id)).size,12);
  for(const d of DESTINIES){
    assert.ok(d.perk&&d.cost&&d.flavor,d.id);
    assert.ok(d.awaken.name&&d.awaken.goal&&d.awaken.effect&&d.awaken.need>=1,d.id);
    assert.ok(d.desc.includes(d.perk)&&d.desc.includes(d.awaken.name),d.id);
    assert.ok(DR[d.id],`${d.id} 有數值設定`);
  }
});

test('開局三選一：翻開 3 張，選 1 張，沒選的放回牌堆底；下一位接著翻；全部選完才開始',()=>{
  const s=createGame({players:[{name:'A'},{name:'B'},{name:'C'}],seed:3});
  assert.equal(s.phase,'destiny');
  const o=destinyOffer(s).options;assert.equal(o.length,DESTINY_OFFER);
  assert.ok(o.every(id=>!s.destinyDeck.includes(id)),'翻開的牌離開牌堆');
  const pick=o.find(id=>id!=='D11');drawDestiny(s,pick);
  assert.equal(s.players[0].destinyId,pick);assert.deepEqual(s.lastDestiny.offered,o);
  assert.deepEqual(s.destinyDeck.slice(-2),o.filter(x=>x!==pick),'沒選的放回牌堆底');
  assert.equal(s.turnIndex,1);assert.equal(destinyOffer(s).playerId,'player-2');
  assert.throws(()=>drawDestiny(s,pick),/無效/,'別人選走的不能再選');
  drawDestiny(s,destinyOffer(s).options.find(id=>id!=='D11'));
  drawDestiny(s,destinyOffer(s).options.find(id=>id!=='D11'));
  assert.equal(new Set(s.players.map(p=>p.destinyId)).size,3);
  assert.equal(s.phase,'roll');assert.equal(s.turnIndex,0);
});

test('Bot 三選一：賭徒派的 Bot 會選賭徒狂熱，保守派不會',()=>{
  const s=createGame({players:[{name:'A',bot:{level:'low',style:'gambler'}},{name:'B'}],seed:3});
  s.destinyOffer={playerId:'player-1',options:['D11','D06','D04']};s.destinyDeck=s.destinyDeck.filter(x=>!['D11','D06','D04'].includes(x));
  assert.equal(botDestinyPick(s,s.players[0],()=>.5),'D11');
  s.players[0].bot={level:'low',style:'cautious'};assert.notEqual(botDestinyPick(s,s.players[0],()=>.5),'D11');
});

test('賭徒狂熱：每回合先賭一把；7 莊家通殺；輸了加倍（有上限），贏了底注變大；連贏 3 把覺醒後可以不賭',()=>{
  const s=game(['D11','D06'],{autoDice:false}),p=s.players[0],S=baseSalary(p),R=DR.D11;
  assert.equal(s.phase,'choice');assert.equal(s.pendingChoice.kind,'gamble');
  const opts=chanceOptions(s,p,null);assert.deepEqual(opts.map(o=>o.key),['big','small'],'被迫賭，沒有不賭');
  assert.equal(gambleStake(p),r2(R.base*S));
  const bet=(key,dice)=>{s.turnIndex=0;s.phase='choice';s.pendingChoice={kind:'gamble',playerId:p.id};const k=chanceOptions(s,p,null).findIndex(o=>o.key===key);resolveChoice(s,p.id,k);rollPending(s,p.id,dice)};
  let cash=p.cash;
  bet('big',[3,4]);assert.equal(p.cash,r2(cash-R.base*S),'7 莊家通殺');assert.equal(s.phase,'roll','賭完照常拉霸');
  assert.equal(gambleStake(p),r2(R.base*2*S),'輸了加倍');
  for(let k=0;k<6;k++)bet('small',[6,6]);
  assert.equal(gambleStake(p),r2(R.cap*S),`最多押到 ${R.cap} 季薪`);
  cash=p.cash;bet('small',[1,2]);assert.equal(p.cash,r2(cash+R.cap*S));
  assert.equal(gambleStake(p),r2((R.base+R.raise)*S),'贏了回到底注，但底注永久變大');
  bet('big',[6,5]);assert.equal(destinyStatus(p,'D11').progress,2);
  bet('big',[4,4]);assert.ok(awakened(p,'D11'),'連贏 3 把覺醒');
  assert.equal(s.lastAwaken.destinyId,'D11');
  s.turnIndex=0;s.phase='choice';s.pendingChoice={kind:'gamble',playerId:p.id};
  assert.deepEqual(chanceOptions(s,p,null).map(o=>o.key),['big','small','skip']);
  resolveChoice(s,p.id,2);assert.equal(s.phase,'roll');
});

test('賭徒狂熱：輸到現金變負也照扣，季結算自動借信貸；借不到就破產',()=>{
  const lose=(mult,cash=0)=>{
    const s=game(['D11','D06'],{autoDice:false}),p=s.players[0];p.cash=cash;p.destinyState.D11.mult=mult;
    resolveChoice(s,p.id,0);rollPending(s,p.id,[1,1]);assert.ok(p.cash<0);
    s.turnIndex=1;s.phase='manage';endTurn(s);
    return p;
  };
  const a=lose(1);assert.ok(a.cash>=0&&a.debts.some(d=>d.type==='credit'),'動用信用貸款');
  const b=lose(DR.D11.cap,-8);assert.ok(b.bankrupt,'已經欠錢又輸大的，信用額度不夠就破產');
});

test('賭徒狂熱的手氣：機會卡、搶案、應考擲骰 +1',()=>{
  const s=game(['D11','D06'],{autoDice:false}),p=s.players[0];
  resolveChoice(s,p.id,0);rollPending(s,p.id,[2,2]);p.cash=50;
  at(s,1);s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C02');
  resolveChoice(s,p.id,0);rollPending(s,p.id,[4]);
  assert.equal(s.lastRoll.bonus,1);assert.equal(s.lastRoll.sum,5);assert.match(s.lastResult.text,/擲出 5/);
  assert.equal(examTarget(p,cardById('J08')).bonus,1);
});

test('看好你的富爸爸：收入增加補一半、減少收回一半；連漲 3 季覺醒拿一筆錢，之後只補不扣',()=>{
  const s=game(['D01','D06']),p=s.players[0],R=DR.D01;
  settleRound(s);let cash=p.cash;
  p.salaryFactor=1.2;const before=computeQuarter(s,p).earned;settleRound(s);
  assert.ok(s.log.some(x=>/富爸爸補貼/.test(x)));
  p.salaryFactor=1;settleRound(s);assert.ok(s.log.some(x=>/收回/.test(x)));
  assert.equal(destinyStatus(p,'D01').progress,0,'收入減少，連漲中斷');
  for(const f of [1.1,1.2,1.3]){p.salaryFactor=f;settleRound(s)}
  assert.ok(awakened(p,'D01'));
  p.salaryFactor=1;cash=p.cash;const q=computeQuarter(s,p);settleRound(s);
  assert.ok(!s.log[0].includes('收回')&&!s.log.slice(0,3).some(x=>/收回/.test(x)),'覺醒後不扣');
  assert.ok(before>0&&cash>0);
});

test('學習天才：每年加薪、少等一回合、進修立刻加薪；投機擲骰 −1，失敗 2 次覺醒後改成 +1',()=>{
  const s=game(['D02','D06'],{autoDice:false}),p=s.players[0];
  s.round=4;settleRound(s);assert.ok(Math.abs(p.salaryFactor-s.players[1].salaryFactor*(1+DR.D02.yearly/100))<.001);
  at(s,1);s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C02');p.cash=50;
  resolveChoice(s,p.id,0);assert.equal(s.pendingRoll.ctx.cardId,'C02');rollPending(s,p.id,[5]);
  assert.equal(s.lastRoll.sum,4,'理財白痴 −1');assert.equal(destinyStatus(p,'D02').progress,1);
  for(let k=0;k<1;k++){s.turnIndex=0;s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C02');resolveChoice(s,p.id,0);rollPending(s,p.id,[1])}
  assert.ok(awakened(p,'D02'));
  s.turnIndex=0;s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C02');resolveChoice(s,p.id,0);rollPending(s,p.id,[4]);
  assert.equal(s.lastRoll.sum,5,'學乖了 +1');
  const t=game(['D02','D06']),q=t.players[0];t.phase='draw';t.queue=[{kind:'chance'}];drawEvent(t,'C04');q.cash=50;
  const f=q.salaryFactor;resolveChoice(t,q.id,0);assert.ok(q.salaryFactor>f,'進修立刻加薪');assert.equal(q.pendingSalary.length,0);
});

test('鐵人體質：疲勞增加減半、恢復也打折；加班 6 季覺醒後恢復正常、過勞門檻提高',()=>{
  const s=game(['D04','D06']),p=s.players[0];
  p.fatigue=50;settleRound(s);const f1=50+FATIGUE.none*DR.D04.recovery;assert.equal(p.fatigue,f1,'不加班的恢復打折');
  p.overtime=2;settleRound(s);assert.equal(p.fatigue,f1+FATIGUE.overtime2*DR.D04.fatigue,'加班的疲勞減半');
  assert.equal(burnoutOf(p),FATIGUE.burnout);
  for(let k=0;k<DR.D04.overtimeQuarters;k++){p.overtime=1;settleRound(s)}
  assert.ok(awakened(p,'D04'));assert.equal(burnoutOf(p),DR.D04.burnout);
  p.fatigue=50;settleRound(s);assert.equal(p.fatigue,50+FATIGUE.none,'恢復回到正常');
});

test('人脈王：每季多拿介紹費、搶案門檻 −1；經過家鄉要包紅包；經過家鄉 4 次覺醒後介紹費提高、不用包',()=>{
  const s=game(['D05','D08']),[p,q]=s.players,cash=p.cash;
  at(s,31);rollDice(s,[1,0]);
  assert.equal(p.cash,r2(cash-DR.D05.gift*baseSalary(p)),'紅白帖');
  const c0=p.cash,c1=q.cash;settleRound(s);
  assert.equal(r2((p.cash-c0)-(q.cash-c1)),DR.D05.referral,'介紹費入帳');
  assert.ok(examTarget(p,cardById('J08')).bonus===0);
  assert.ok(s.log.some(x=>/紅白帖/.test(x)));
  p.destinyState.D05.progress=DR.D05.passes-1;s.turnIndex=0;s.phase='roll';at(s,31);rollDice(s,[1,0]);
  assert.ok(awakened(p,'D05'));
});

test('勤儉持家：生活費打折但每季多累；現金連續 4 季增加覺醒',()=>{
  const s=game(['D06','D01']),[p,q]=s.players;
  assert.ok(Math.abs(computeQuarter(s,p).living-computeQuarter(s,q).living*(1+DR.D06.living/100))<.02);
  p.fatigue=40;settleRound(s);assert.equal(p.fatigue,40+FATIGUE.none+DR.D06.fatigue);
  p.cash=100;for(let k=0;k<DR.D06.streak+1;k++){p.cash+=5;settleRound(s)}
  assert.ok(awakened(p,'D06'));
  assert.ok(Math.abs(computeQuarter(s,p).living-computeQuarter(s,q).living*(1+DR.D06.awakenedLiving/100))<.02);
});

test('旅行家：免機票、國外卡 2 選 1、人在國外收入 −15%；走完一趟覺醒',()=>{
  const s=game(['D07','D06']),p=s.players[0];
  assert.equal(chanceOptions((s.pendingChoice={kind:'airport',playerId:p.id},s),p,null)[0].stake,0,'免機票');s.pendingChoice=null;
  const t=game(['D07','D06']),q=t.players[0];q.track='abroad';q.position=3;
  const base=computeQuarter(t,q).earned;q.track='main';
  assert.equal(base,r2(computeQuarter(t,q).earned*(1+DR.D07.abroadIncome/100)));
  q.track='abroad';q.position=1;t.queue=[{kind:'abroad'}];t.phase='draw';drawEvent(t);
  assert.equal(t.pendingChoice.kind,'pick');resolveChoice(t,q.id,0);
  q.position=10;t.turnIndex=0;t.phase='roll';rollDice(t,[1,0]);
  assert.equal(q.track,'main');assert.ok(awakened(q,'D07'));
});

test('車迷：買車打折、車子不折舊、有車每季養車；開上高速公路 3 次覺醒，國內拉霸 +2',()=>{
  const s=game(['D08','D06']),[p,q]=s.players;s.phase='manage';p.cash=200;
  assert.equal(carOffer(s,p).price,r2(carOffer(s,q).price*DR.D08.discount));
  const nw=netWorth(p);buyCar(s,p.id,'cash');assert.equal(netWorth(p),nw);
  assert.ok(computeQuarter(s,p).lines.some(l=>/養車費/.test(l.label)));
  for(let k=0;k<DR.D08.highway;k++){s.turnIndex=0;s.phase='roll';at(s,11);rollDice(s,[1,0])}
  assert.ok(awakened(p,'D08'));
  s.turnIndex=0;s.phase='roll';at(s,1);const r=rollDice(s,[0,0]);assert.equal(r.dice,DR.D08.boost);
});

test('學霸：學貸減半（沒學貸改拿獎學金）、每季孝親費；還清開局最小的債覺醒，薪水 +8%',()=>{
  const s=game(['D09','D06']),p=s.players[0];
  assert.equal(p.debts[0].balance,START.debts[0].balance/2);
  assert.ok(computeQuarter(s,p).lines.some(l=>/孝親費/.test(l.label)));
  s.phase='manage';p.cash=100;repayDebt(s,p.id,p.debts[0].id,p.debts[0].balance);
  assert.ok(awakened(p,'D09'));assert.equal(p.salaryFactor,1+DR.D09.salary/100);
  const t=createGame({players:[{name:'A',roleId:'exec',destinyId:'D09'},{name:'B',roleId:'low',destinyId:'D06'}],seed:5,variant:'roles',autoDice:true});
  const e=t.players[0];assert.equal(e.cash,r2(100+DR.D09.scholarship*baseSalary(e)),'高管沒有學貸，拿獎學金');
});

test('家人後援：塞錢 4 次覺醒後，擲到 1 也不用出錢',()=>{
  const s=game(['D10','D06'],{autoDice:false}),p=s.players[0];
  p.destinyState.D10.progress=DR.D10.gifts-1;at(s,31);rollDice(s,[1,0]);rollPending(s,p.id,[3]);
  assert.ok(awakened(p,'D10'));
  s.turnIndex=0;s.phase='roll';at(s,31);const cash=p.cash;rollDice(s,[1,0]);rollPending(s,p.id,[1]);
  assert.equal(p.cash,r2(cash+DR.D10.gift*baseSalary(p)));
});

test('斜槓創業魂：資產出資打折、收益加成；每項資產每季多累；同時 2 項資產覺醒',()=>{
  const s=game(['D12','D06']),p=s.players[0];p.cash=100;
  s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C22');
  const opts=chanceOptions(s,p,cardById('C22')),o=opts.find(x=>x.key!=='pass'&&x.type!=='job'&&x.type!=='flat');
  const plan=cardById('C22').plans.find(x=>x.key===o.key);
  assert.equal(o.stake,r2(plan.stake*DR.D12.discount));
  const before=netWorth(p);resolveChoice(s,p.id,o.index);assert.equal(p.assets.length,1);
  assert.ok(netWorth(p)<=before+.01,'打折買到的資產照實付計價，不能原價賣掉套利');
  p.fatigue=30;settleRound(s);assert.equal(p.fatigue,30+FATIGUE.none+DR.D12.fatigue+(cardById('C22').plans.find(x=>x.key===o.key).fatigue??0));
  s.turnIndex=0;s.phase='draw';s.queue=[{kind:'chance'}];drawEvent(s,'C21');
  resolveChoice(s,p.id,chanceOptions(s,p,cardById('C21')).find(x=>x.key!=='pass').index);
  assert.ok(awakened(p,'D12'));
});

test('消息靈通：停在好運格多抽一張；手牌上限 +1 而且是明牌；被順手牽羊一次偷 2 張；用掉 4 張覺醒',()=>{
  const s=game(['D13','D06']),[p,q]=s.players;
  assert.equal(handLimit(p),handLimit(q)+DR.D13.hand);assert.ok(openHand(p));
  s.queue=[{kind:'fortune'}];s.phase='draw';drawEvent(s,'F05');assert.equal(s.queue[0]?.kind,'fortune','多抽一張排在後面');
  p.hand=[{id:'h1',cardId:'F05'},{id:'h2',cardId:'F07'},{id:'h3',cardId:'F10'}];
  q.hand=[{id:'h9',cardId:'F01'}];s.turnIndex=1;s.phase='manage';useHandCard(s,q.id,'h9',{targetId:p.id});
  assert.equal(p.hand.length,1);assert.equal(q.hand.length,2);
  p.destinyState.D13.progress=DR.D13.uses-1;p.hand=[{id:'h5',cardId:'F08'}];s.turnIndex=0;s.phase='manage';useHandCard(s,p.id,'h5');
  assert.ok(awakened(p,'D13'));assert.ok(!openHand(p));assert.equal(handLimit(p),handLimit(q)+DR.D13.awakenedHand);
});

test('好運卡「天命加持」：翻 3 張天命選 1 張（代價一起拿），也可以不要改拿現金',()=>{
  const s=game(['D06','D04']),p=s.players[0];
  s.queue=[{kind:'fortune'}];s.phase='draw';drawEvent(s,'F02');
  const opts=chanceOptions(s,p,cardById('F02')),ds=opts.filter(o=>o.key==='destiny');
  assert.equal(ds.length,3);assert.ok(opts.some(o=>o.key==='take'));
  const pick=ds.find(o=>o.destinyId!=='D11');resolveChoice(s,p.id,pick.index);
  assert.ok(hasDestiny(p,pick.destinyId));assert.deepEqual(p.extraDestinies,[pick.destinyId]);
  assert.ok(!s.destinyDeck.slice(0,1).includes(pick.destinyId));
});

test('好運卡「交換人生」：覺醒進度跟著卡一起換',()=>{
  const s=game(['D04','D06']),[p,q]=s.players;
  p.destinyState.D04={progress:4,awakened:false};q.destinyState.D06={progress:0,awakened:true};
  s.queue=[{kind:'fortune'}];s.phase='draw';drawEvent(s,'F09');
  resolveChoice(s,p.id,chanceOptions(s,p,cardById('F09')).findIndex(o=>o.targetId===q.id));
  assert.equal(p.destinyId,'D06');assert.ok(awakened(p,'D06'));
  assert.equal(q.destinyId,'D04');assert.equal(destinyStatus(q,'D04').progress,4);
});

test('Bot 會處理強制賭博與 2 選 1；存檔可以帶著覺醒狀態匯出匯入',()=>{
  const s=game(['D11','D05'],{autoDice:false}),p=s.players[0];
  const k=botChoice(s,p,()=>.3);assert.ok(['big','small'].includes(chanceOptions(s,p,null)[k].key));
  p.destinyState.D11.awakened=true;assert.equal(chanceOptions(s,p,null)[botChoice(s,p,()=>.3)].key,'skip');
  const t=importGame(exportGame(s));assert.ok(awakened(t.players[0],'D11'));
});
