import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,rollDice,drawEvent,resolveChoice,rollPending,roller,endTurn,respond,takeExam,expandAsset,chanceOptions,cardById} from './engine.js';

// 真實對局（autoDice 關閉）：每次擲骰都進入 dice 階段，等該玩家自己按。
const game=(n=2,extra={})=>createGame({players:Array.from({length:n},(_,i)=>({name:`P${i+1}`,destinyId:['D01','D06','D04'][i]})),seed:5,...extra});
const draw=(s,kind,id)=>{s.turnIndex=0;s.queue=[{kind}];s.phase='draw';return drawEvent(s,id)};

test('機會卡有骰子的選項：選完先進入擲骰，按下後才結算；只有本人能擲',()=>{
  const s=game(),p=s.players[0];p.cash=50;
  draw(s,'chance','C02');resolveChoice(s,p.id,0);
  assert.equal(s.phase,'dice');assert.equal(roller(s).id,p.id);assert.equal(s.pendingRoll.dice,1);assert.equal(s.lastResult,null);
  assert.throws(()=>rollPending(s,'player-2'),/不是你/);
  const r=rollPending(s,p.id,[6]);
  assert.deepEqual(r.dice,[6]);assert.match(s.lastResult.text,/擲出 6：併購成真/);assert.notEqual(s.phase,'dice');
});
test('彩券：買 1 張＋兌換券 3 張，要按 4 次，每次擲三顆骰子',()=>{
  const s=game(),p=s.players[0];p.cash=10;p.hand=[{id:'h1',cardId:'F07'}];
  rollDice(s,[3,4]);resolveChoice(s,p.id,1);
  for(let k=1;k<=4;k++){assert.equal(s.phase,'dice');assert.match(s.pendingRoll.label,new RegExp(`第 ${k}／4 張`));rollPending(s,p.id,[1,2,4])}
  assert.equal(s.lastLottery.tickets.length,4);assert.equal(p.cash,8);assert.equal(s.phase,'draw');
});
test('工作卡當場擲骰：選應徵後由自己擲；受訓應考與開分店按下按鈕時也記錄骰子讓畫面播動畫',()=>{
  const s=game(),p=s.players[0];
  draw(s,'chance','J05');resolveChoice(s,p.id,0);
  assert.equal(s.pendingRoll.kind,'job');rollPending(s,p.id,[5]);assert.equal(p.jobId,'J05');assert.equal(s.lastRoll.kind,'job');
  p.training={jobId:'J09',need:3};s.phase='exam';takeExam(s,2);
  assert.equal(s.lastRoll.kind,'exam');assert.deepEqual(s.lastRoll.dice,[2]);
});
test('合作與背叛官司：答應合作後由邀請的人擲骰；背叛時由被背叛的人擲官司骰',()=>{
  const s=game(),p=s.players[0],t=s.players[1];
  draw(s,'chance','C13');const i=chanceOptions(s,p,cardById('C13')).find(o=>o.kind==='invite').index;resolveChoice(s,p.id,i);
  respond(s,t.id,true);
  assert.equal(s.phase,'dice');assert.equal(roller(s).id,p.id);rollPending(s,p.id,[6,6]);
  assert.ok(p.effects.some(e=>e.source==='C13'));
  s.phase='manage';s.turnIndex=0;t.cash=0;p.cash=10;
  draw(s,'chance','C14');const j=chanceOptions(s,p,cardById('C14')).find(o=>o.kind==='steal').index;resolveChoice(s,p.id,j);
  assert.equal(roller(s).id,p.id);rollPending(s,p.id,[6,6]);
  assert.equal(roller(s).id,t.id,'官司由被背叛的人擲');assert.match(s.pendingRoll.label,/告/);
  rollPending(s,t.id,[1,1]);assert.match(s.lastResult.text,/敗訴/);
});
test('遠洋漁船：輪到時先擲骰決定是否出海',()=>{
  const s=game(),p=s.players[1];p.jobId='J12';p.roleId='office';
  s.turnIndex=0;s.phase='manage';endTurn(s);
  assert.equal(s.phase,'dice');assert.equal(roller(s).id,p.id);
  rollPending(s,p.id,[1]);assert.equal(s.phase,'skip');
});
test('季結算：自由業收入、收租、天使投資開獎都由各自的玩家擲，擲完才結算',()=>{
  const s=game(),a=s.players[0],b=s.players[1];a.jobId='J13';a.roleId='free';
  b.assets=[{id:'as-x',cardId:'C17',key:'small',type:'rent',cost:2,income:.2,since:1,level:0,spent:0,value:2}];
  s.turnIndex=1;s.phase='manage';const round=s.round;endTurn(s);
  assert.equal(s.round,round,'還沒結算');
  const order=[];
  while(s.phase==='dice'){const r=roller(s);order.push(`${r.name}:${s.pendingRoll.kind}`);rollPending(s,r.id,s.pendingRoll.dice===2?[1,1]:[6])}
  assert.deepEqual(order,['P1:income','P2:rent']);
  assert.equal(s.round,round+1);assert.equal(s.phase,'roll');
  assert.ok(s.log.some(x=>/收入擲出 6/.test(x)));assert.ok(s.log.some(x=>/擲出 2，這季遇到空租/.test(x)));
});
test('開分店：按下按鈕就擲，結果記成 lastRoll',()=>{
  const s=game(),p=s.players[0];p.cash=200;
  draw(s,'chance','C15');resolveChoice(s,p.id,chanceOptions(s,p,cardById('C15')).find(o=>o.key==='owner').index);
  s.round+=6;s.phase='manage';s.turnIndex=0;
  expandAsset(s,p.id,p.assets[0].id,4);assert.equal(s.lastRoll.kind,'expand');assert.deepEqual(s.lastRoll.dice,[4]);
});
