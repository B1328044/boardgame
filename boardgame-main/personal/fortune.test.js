import test from 'node:test';
import assert from 'node:assert/strict';
import {FORTUNE_CARDS,LOTTERY,HAND_LIMIT,lotteryPrize,DESTINIES} from './data.js';
import {createGame,rollDice,drawEvent,resolveChoice,chanceOptions,cardById,useHandCard,handCardBlock,hasDestiny,endTurn,settleRound,exportGame,importGame,takeExam,expandAsset} from './engine.js';
import {botChoice,botRollStep,botManageStep} from './bot.js';

const game=(n=2,extra={})=>createGame({players:Array.from({length:n},(_,i)=>({name:`P${i+1}`,destinyId:['D01','D06','D04','D10'][i]})),seed:5,autoDice:true,...extra});
const draw=(s,kind,cardId)=>{s.turnIndex=0;s.queue=[{kind}];s.phase='draw';return drawEvent(s,cardId)};
const give=(s,p,cardId)=>{const x={id:`h-t${p.hand.length}-${cardId}`,cardId};p.hand.push(x);return x};
// 讓接下來的擲骰依序符合條件（每個條件是一次擲 dice 顆骰子的每一顆點數）。
function forceDice(s,preds,dice=1){
  for(let seed=1;seed<3e6;seed++){
    let x=seed|0,ok=true;
    const next=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;x|=0;return (x>>>0)/4294967296};
    for(const f of preds){const d=[];for(let k=0;k<dice;k++)d.push(1+Math.floor(next()*6));if(!f(d)){ok=false;break}}
    if(ok){s.rng=seed;return}
  }
  throw Error('找不到符合的骰子');
}

/* ---------- 彩券行 ---------- */
test('彩券開獎：三個 6 頭獎、其他三顆一樣二獎、順子三獎；機率 1/216、5/216、24/216',()=>{
  assert.equal(lotteryPrize([6,6,6]),'jackpot');assert.equal(lotteryPrize([2,2,2]),'second');
  assert.equal(lotteryPrize([5,3,4]),'third');assert.equal(lotteryPrize([1,2,4]),null);
  const n={jackpot:0,second:0,third:0};
  for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)for(let c=1;c<=6;c++){const r=lotteryPrize([a,b,c]);if(r)n[r]++}
  assert.deepEqual(n,{jackpot:1,second:5,third:24});
});
test('路過第 6 格彩券行會先問要不要買，再處理停下來那格；每次最多買 1 張（2 萬），只能用現金',()=>{
  const s=game(),p=s.players[0];p.cash=3;
  rollDice(s,[3,4]);   // 0 → 7，經過第 6 格
  assert.equal(s.phase,'choice');assert.equal(s.pendingChoice.kind,'lottery');
  const opts=chanceOptions(s,p,null);
  assert.deepEqual(opts.map(o=>o.label),['不買','買 1 張（2 萬）']);
  p.cash=1;assert.equal(chanceOptions(s,p,null)[1].affordable,false);p.cash=3;
  forceDice(s,[d=>!lotteryPrize(d)],3);
  resolveChoice(s,p.id,1);
  assert.equal(p.cash,1);assert.equal(s.lottery.pool,LOTTERY.start+1);assert.equal(s.lastLottery.tickets.length,1);
  assert.equal(s.phase,'draw','接著處理第 7 格的事件');
});
test('彩券中頭獎拿走累積彩金，彩金重設；二獎、三獎照表（兌換券的免費彩券一起開）',()=>{
  const s=game(),p=s.players[0];p.cash=20;s.lottery.pool=80;p.freeTickets=2;
  rollDice(s,[3,3]);
  forceDice(s,[d=>d.every(x=>x===6),d=>lotteryPrize(d)==='second',d=>lotteryPrize(d)==='third'],3);
  resolveChoice(s,p.id,1);
  assert.equal(p.cash,20-2+81+LOTTERY.second+LOTTERY.third);
  assert.equal(s.lottery.pool,LOTTERY.start);assert.equal(s.lottery.jackpots,1);
  assert.match(s.lastResult.text,/3 張彩券/);assert.equal(p.stats.lotteryBought,1);
});
test('彩券兌換券：路過彩券行時自動使用，免費多 3 張，不買也會開獎',()=>{
  const s=game(),p=s.players[0];give(s,p,'F07');
  rollDice(s,[3,3]);
  assert.equal(p.hand.length,0);assert.equal(p.freeTickets,3);
  assert.equal(chanceOptions(s,p,null)[0].label,'只用免費的 3 張');
  resolveChoice(s,p.id,0);
  assert.equal(s.lastLottery.tickets.length,3);assert.equal(p.freeTickets,0);assert.equal(s.lottery.pool,LOTTERY.start,'免費的不加彩金');
});

/* ---------- 好運卡：蓋牌 ---------- */
test('好運卡共 12 張、權重加總 100；抽到時蓋牌，收進手牌後公開資訊不寫卡名',()=>{
  assert.equal(FORTUNE_CARDS.length,12);assert.equal(FORTUNE_CARDS.reduce((t,c)=>t+c.weight,0),100);
  const s=game(),p=s.players[0];
  const d=draw(s,'fortune','F01');
  assert.equal(d.hidden,true);assert.equal(s.phase,'choice');assert.match(s.log[0],/抽到一張好運卡/);assert.doesNotMatch(s.log[0],/順手牽羊/);
  resolveChoice(s,p.id,0);
  assert.equal(p.hand.length,1);assert.equal(p.hand[0].cardId,'F01');
  assert.doesNotMatch(s.lastResult.text,/順手牽羊/);assert.match(s.lastResult.privateText,/順手牽羊/);
  assert.ok(!s.log.some(x=>x.includes('順手牽羊')));assert.equal(s.lastDraw.hidden,true);
});
test('手牌最多 3 張：滿了可以丟一張舊的換新的，或不要',()=>{
  const s=game(),p=s.players[0];for(const id of ['F05','F06','F10'])give(s,p,id);
  draw(s,'fortune','F04');
  const opts=chanceOptions(s,p,cardById('F04'));
  assert.equal(opts.length,HAND_LIMIT+1);assert.match(opts[1].label,/丟掉「GPS 導航」/);
  resolveChoice(s,p.id,1);
  assert.deepEqual(p.hand.map(x=>x.cardId),['F05','F10','F04']);
});

/* ---------- 立即卡 ---------- */
test('天命加持：再抽一張天命，兩張都有效；牌堆空了改拿 5 萬',()=>{
  const s=game(),p=s.players[0];
  s.destinyDeck=['D02',...s.destinyDeck.filter(x=>x!=='D02')];
  draw(s,'fortune','F02');resolveChoice(s,p.id,0);
  assert.deepEqual(p.extraDestinies,['D02']);assert.ok(hasDestiny(p,'D01')&&hasDestiny(p,'D02'));
  assert.equal(s.lastDraw.hidden,false);assert.ok(s.turnCards.includes('F02'));
  s.destinyDeck=[];const c=p.cash;draw(s,'fortune','F02');resolveChoice(s,p.id,0);assert.equal(p.cash,c+5);
});
test('普發現金：所有人 +10 萬，通膨 +1 個百分點（季結算時反映）',()=>{
  const s=game(),a=s.players[0],b=s.players[1],ca=a.cash,cb=b.cash;
  draw(s,'fortune','F03');resolveChoice(s,a.id,0);
  assert.equal(a.cash,ca+10);assert.equal(b.cash,cb+10);
  const t=game();t.rng=s.rng;s.players.forEach(p=>p.bankrupt=false);
  settleRound(s);settleRound(t);
  assert.ok(Math.abs(s.economy.inflation-t.economy.inflation-1)<1e-9);
});
test('交換人生：可以和別人交換天命，也可以不換',()=>{
  const s=game(3),p=s.players[0];
  draw(s,'fortune','F09');
  const opts=chanceOptions(s,p,cardById('F09'));
  assert.deepEqual(opts.map(o=>o.key),['swap-destiny','swap-destiny','pass']);
  resolveChoice(s,p.id,1);
  assert.equal(p.destinyId,'D04');assert.equal(s.players[2].destinyId,'D01');
  draw(s,'fortune','F09');resolveChoice(s,p.id,2);assert.equal(p.destinyId,'D04');
});

/* ---------- 手牌 ---------- */
test('順手牽羊：隨機偷走對方一張手牌；對方沒手牌改拿 3 萬（不夠就拿光）',()=>{
  const s=game(3),p=s.players[0],b=s.players[1],c=s.players[2];
  const x=give(s,p,'F01'),y=give(s,p,'F01');give(s,b,'F05');
  assert.equal(handCardBlock(s,p,x),'');
  useHandCard(s,p.id,x.id,{targetId:b.id});
  assert.equal(b.hand.length,0);assert.deepEqual(p.hand.map(h=>h.cardId),['F01','F05']);
  assert.doesNotMatch(s.lastHand.text,/平安符/);assert.match(s.lastHand.privateText,/平安符/);
  c.cash=1.5;const before=p.cash;useHandCard(s,p.id,y.id,{targetId:c.id});
  assert.equal(c.cash,0);assert.equal(p.cash,before+1.5);
});
test('來回機票：拉霸前直接飛到國外（免費），回程票在國外拉霸前用，直接回機場',()=>{
  const s=game(),p=s.players[0],x=give(s,p,'F04');const cash=p.cash;
  s.phase='manage';assert.match(handCardBlock(s,p,x),/拉霸前/);
  s.phase='roll';useHandCard(s,p.id,x.id);
  assert.equal(p.track,'abroad');assert.equal(p.position,0);assert.equal(p.cash,cash);assert.equal(s.phase,'manage');
  assert.equal(p.hand[0].leg,'return');
  s.phase='roll';useHandCard(s,p.id,x.id);
  assert.equal(p.track,'main');assert.equal(p.position,9);assert.equal(p.hand.length,0);
});
test('GPS 導航：拉霸前指定前進格數（國內 1–12）',()=>{
  const s=game(),p=s.players[0],x=give(s,p,'F06');
  assert.throws(()=>useHandCard(s,p.id,x.id,{steps:13}),/1–12/);
  useHandCard(s,p.id,x.id,{steps:9});
  assert.equal(p.position,9);assert.equal(s.pendingChoice.kind,'lottery','經過彩券行');
  resolveChoice(s,p.id,0);assert.equal(s.pendingChoice.kind,'airport');
});
test('平安符：抽到災難卡時先看到內容，再決定要不要抵銷',()=>{
  const s=game(),p=s.players[0];give(s,p,'F05');p.cash=50;
  draw(s,'loss','L01');
  assert.equal(s.phase,'choice');assert.equal(s.pendingChoice.kind,'ward');assert.equal(s.lastDraw.cardId,'L01');
  resolveChoice(s,p.id,0);
  assert.equal(p.cash,50);assert.equal(p.hand.length,0);assert.match(s.lastResult.text,/抵銷/);
  give(s,p,'F05');draw(s,'loss','L01');resolveChoice(s,p.id,1);
  assert.equal(p.cash,30);assert.equal(p.hand.length,1,'不用就留著');
});
test('幸運符：啟用後下一次擲骰 +2（工作應考），用掉就沒了；特休假疲勞 −40',()=>{
  const s=game(),p=s.players[0],x=give(s,p,'F08'),y=give(s,p,'F10');
  s.phase='manage';useHandCard(s,p.id,x.id);assert.equal(p.luckBonus,2);
  p.training={jobId:'J09',need:3};s.phase='exam';
  forceDice(s,[d=>d[0]===1]);takeExam(s);
  assert.equal(s.lastExam.roll,3);assert.equal(s.lastExam.ok,true);assert.equal(p.luckBonus,0);
  p.fatigue=50;s.phase='manage';useHandCard(s,p.id,y.id);assert.equal(p.fatigue,10);
});

/* ---------- Bot 與存檔 ---------- */
test('Bot：高難度在彩金低時不買彩券、手牌有空就收；會燒平安符擋大災難',()=>{
  const s=game(),p=s.players[0];p.bot={level:'high'};p.cash=50;
  rollDice(s,[3,3]);assert.equal(botChoice(s,p,()=>.5),0);
  s.lottery.pool=600;assert.ok(botChoice(s,p,()=>.5)>0);
  draw(s,'fortune','F05');assert.equal(chanceOptions(s,p,cardById('F05'))[botChoice(s,p,()=>.5)].key,'keep');
  resolveChoice(s,p.id,0);
  draw(s,'loss','L03');assert.equal(botChoice(s,p,()=>.5),0,'詐騙會被騙走三成，燒平安符');
});
test('Bot：理財時會用幸運符與順手牽羊；拉霸前會用來回機票',()=>{
  const s=game(),p=s.players[0],q=s.players[1];p.bot={level:'high'};
  give(s,p,'F08');give(s,q,'F05');const t=give(s,p,'F01');
  s.phase='manage';
  const a=botManageStep(s,p,{},()=>.5);assert.equal(a.type,'hand');useHandCard(s,p.id,a.handId,a.arg);
  const b=botManageStep(s,p,{hand:[p.hand[0]?.id].filter(x=>x!==t.id)},()=>.5);
  assert.equal(b.handId,t.id);assert.equal(b.arg.targetId,q.id);
  const u=game(),r=u.players[0];r.bot={level:'high'};const f=give(u,r,'F04');
  assert.equal(botRollStep(u,r,{},()=>.5)?.handId,f.id);
});
test('舊存檔：D03 幸運星改成沒有天命；沒有手牌欄位的存檔補上預設值；舊好運卡號不會讓畫面當掉',()=>{
  assert.ok(!DESTINIES.some(d=>d.id==='D03'));
  const s=game();const raw=JSON.parse(exportGame(s));
  raw.players[0].destinyId='D03';delete raw.players[0].hand;delete raw.lottery;
  raw.lastDraw={type:'fortune',cardId:'F99',seq:1};
  const t=importGame(JSON.stringify(raw));
  assert.equal(t.players[0].destinyId,null);assert.deepEqual(t.players[0].hand,[]);assert.equal(t.lottery.pool,LOTTERY.start);assert.equal(t.lastDraw,null);
  t.phase='manage';endTurn(t);
});
