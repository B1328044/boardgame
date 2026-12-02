import test from 'node:test';
import assert from 'node:assert/strict';
import {CHANCE_CARDS,diceOdds} from './data.js';
import {createGame,drawEvent,resolveChoice,chanceOptions,cardById,endTurn,settleRound,computeQuarter,exportGame,importGame} from './engine.js';

const game=()=>createGame({players:[{name:'P1'},{name:'P2'}],seed:9,dealDestinies:true,autoDice:true});
// 讓接下來的擲骰依序符合條件（每個條件是一次擲 dice 顆骰子的點數和）。
function forceDice(s,preds,dice=1){
  for(let seed=1;seed<2e6;seed++){
    let x=seed|0,ok=true;
    const next=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;x|=0;return (x>>>0)/4294967296};
    for(const f of preds){let sum=0;for(let k=0;k<dice;k++)sum+=1+Math.floor(next()*6);if(!f(sum)){ok=false;break}}
    if(ok){s.rng=seed;return}
  }
  throw Error('找不到符合的骰子');
}
const land=(s,id)=>{s.turnIndex=0;s.queue=[{kind:'chance'}];s.phase='draw';drawEvent(s,id)};

test('骰子機率：一顆 1–6 平均、兩顆點數和的分布',()=>{
  assert.equal(diceOdds(1,5,6),2/6);assert.equal(diceOdds(2,11,12),3/36);assert.equal(diceOdds(2,7,12),21/36);assert.equal(diceOdds(2,2,12),1);
});
test('有骰子的機會卡：每個選項的點數範圍剛好涵蓋所有點數，機率加總為 1',()=>{
  for(const c of CHANCE_CARDS)for(const o of c.options){
    const lists=Array.isArray(o.outcomes)?[o.outcomes]:Object.values(o.outcomes);
    for(const list of lists){
      if(!list.some(x=>x.roll))continue;
      for(let r=o.dice;r<=6*o.dice;r++)assert.equal(list.filter(x=>r>=x.roll[0]&&r<=x.roll[1]).length,1,`${c.id} ${r}`);
      assert.ok(Math.abs(list.reduce((t,x)=>t+x.p,0)-1)<1e-9,c.id);
    }
  }
});
test('機會卡依點數決定結果，結果文字寫出擲到的點數',()=>{
  const s=game(),p=s.players[0];p.cash=50;
  land(s,'C02');forceDice(s,[r=>r>=5]);resolveChoice(s,p.id,0);
  assert.match(s.lastResult.text,/擲出 [56]：併購成真/);assert.equal(p.cash,50-10+20);
  land(s,'C02');forceDice(s,[r=>r<=4]);resolveChoice(s,p.id,0);
  assert.match(s.lastResult.text,/擲出 [1-4]：只是謠言/);
  land(s,'C06');forceDice(s,[r=>r>=11],2);const c=p.cash;resolveChoice(s,p.id,0);
  assert.equal(p.cash,c-6+24);
  const o=chanceOptions(s,p,cardById('C06'))[0];assert.equal(o.outcomes[0].rollText,'兩顆骰 ≥ 11');
});
test('互助會：加入時暗中擲骰，不顯示點數；擲到 1 到期才發現倒會',()=>{
  const s=game(),p=s.players[0];
  land(s,'C10');forceDice(s,[r=>r===1]);resolveChoice(s,p.id,0);
  assert.equal(s.lastResult.text,'你加入了互助會。');assert.equal(p.investments[0].collapse,true);
});
test('遠洋漁船船員：每回合擲一顆骰子，1–2 出海無法移動',()=>{
  const s=game(),p=s.players[1];p.jobId='J12';p.roleId='office';
  s.turnIndex=0;s.phase='manage';forceDice(s,[r=>r<=2]);endTurn(s);
  assert.equal(s.phase,'skip');assert.match(s.skipReason,/出海作業中（擲出 [12]）/);
  s.turnIndex=0;s.phase='manage';forceDice(s,[r=>r>=3]);endTurn(s);
  assert.equal(s.phase,'roll');
});
test('自由業收入：每季擲一顆骰子，倍數＝最低 + 幅度 ×（點數 − 1）÷ 5；直播網紅 1 點 0 倍、6 點 2 倍',()=>{
  const s=game(),p=s.players[0];p.jobId='J13';p.roleId='free';s.players[1].bankrupt=true;
  const pay=computeQuarter(s,p,{random:1}).earned;
  assert.equal(computeQuarter(s,p,{random:0}).lines[0].amount,0);
  forceDice(s,[r=>r===6]);settleRound(s);
  assert.match(s.log.find(x=>x.includes('收入擲出')),/擲出 6：本季收入 ×2/);
  assert.equal(p.lastIncome,pay);
});
test('小套房：每季擲兩顆骰子，≤ 3 空租沒有租金',()=>{
  const s=game(),p=s.players[0];p.cash=40;s.players[1].bankrupt=true;
  land(s,'C17');resolveChoice(s,p.id,0);
  forceDice(s,[r=>r<=3],2);settleRound(s);
  assert.ok(s.log.some(x=>/擲出 [23]，這季遇到空租/.test(x)));
});
test('舊存檔相容：投資類機會卡舊卡號 I01–I08 讀檔時自動換成 C15–C22',()=>{
  const s=game(),p=s.players[0];p.cash=60;
  land(s,'C15');resolveChoice(s,p.id,0);
  const old=exportGame(s).replace(/"C(1[5-9]|2[0-2])(-[a-z]+)?"/g,(m,n,k)=>`"I0${Number(n)-14}${k||''}"`);
  assert.match(old,/"I01-owner"/);
  const t=importGame(old);
  assert.equal(t.players[0].jobId,'C15-owner');assert.equal(t.players[0].assets[0].cardId,'C15');
  assert.ok(computeQuarter(t,t.players[0]).earned>0);
});
