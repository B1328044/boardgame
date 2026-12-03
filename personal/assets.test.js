import test from 'node:test';
import assert from 'node:assert/strict';
import {ASSET_CARDS,ECONOMY} from './data.js';
import {createGame,drawEvent,resolveChoice,chanceOptions,chanceDeck,cardById,computeQuarter,settleRound,netWorth,jobOf,assetFactor,expandAsset,expandInfo,sellAsset,ticketPrice} from './engine.js';
import {botChoice,botManageStep} from './bot.js';

// 天命固定成不影響資產與擲骰的車迷、旅行家，數字才好驗證。
const game=(variant='jobs',n=2)=>createGame({players:Array.from({length:n},(_,i)=>({name:`P${i+1}`,destinyId:['D08','D07','D02','D09'][i],...(variant==='roles'?{roleId:'office'}:{})})),seed:7,dealDestinies:true,variant});
const pick=(s,cardId,key)=>{
  s.turnIndex=0;s.queue=[{kind:'chance'}];s.phase='draw';drawEvent(s,cardId);
  const p=s.players[0],o=chanceOptions(s,p,cardById(cardId)).find(x=>x.key===key);
  resolveChoice(s,p.id,o.index);return p;
};
const manage=s=>{s.turnIndex=0;s.phase='manage'};

test('資產卡混在機會牌堆；B 版沒有老闆選項，也沒有只能當工作的便利商店',()=>{
  const a=game();assert.equal(chanceDeck(a).filter(c=>c.asset).length,ASSET_CARDS.length);
  const b=game('roles');
  assert.ok(!chanceDeck(b).some(c=>c.id==='C18'));
  const p=b.players[0];p.cash=100;
  b.queue=[{kind:'chance'}];b.phase='draw';drawEvent(b,'C15');
  const keys=chanceOptions(b,p,cardById('C15')).map(o=>o.key);
  assert.deepEqual(keys,['partner','small','pass']);
  b.queue=[{kind:'chance'}];b.phase='draw';drawEvent(b,'C22');
  assert.deepEqual(chanceOptions(b,p,cardById('C22')).map(o=>o.key),['partner','small','pass'],'B 版也不能頂下洗衣店');
});
test('行情係數＝1＋敏感度×（成長率−2），限制在 0.3～1.8',()=>{
  const s=game();
  s.economy.growth=ECONOMY.growth;assert.equal(assetFactor(s,'C19'),1);
  s.economy.growth=-2;assert.equal(assetFactor(s,'C19'),.6);assert.equal(assetFactor(s,'C22'),.92);
  s.economy.growth=-20;assert.equal(assetFactor(s,'C20'),.3);
});
test('每張卡都有開局付得起的方案（≤ 3 萬或免費）',()=>{
  for(const c of ASSET_CARDS)assert.ok(c.plans.some(x=>x.stake<=3),c.id);
});
test('健康滷味：拜師當攤主，收入隨行情；滿 5 季後擲骰開分店；頂讓回到基本工作',()=>{
  const s=game(),p=s.players[0];p.cash=40;
  pick(s,'C15','owner');
  assert.equal(p.cash,37);assert.equal(jobOf(p).name,'滷味攤攤主');
  s.economy.growth=ECONOMY.growth;assert.equal(computeQuarter(s,p).lines[0].amount,12);
  s.economy.growth=-3;assert.equal(computeQuarter(s,p).lines[0].amount,9.6);
  s.economy.growth=ECONOMY.growth;
  const biz=p.assets[0];manage(s);
  assert.match(expandInfo(s,p,biz).reason,/第 6 季/);
  s.round=6;p.cash=40;
  expandAsset(s,p.id,biz.id,3);assert.equal(biz.level,0);assert.equal(p.cash,40,'失敗不付錢');
  assert.throws(()=>expandAsset(s,p.id,biz.id,6),/擲過/);
  s.round=7;expandAsset(s,p.id,biz.id,4);assert.equal(biz.level,1);assert.equal(p.cash,25);
  assert.equal(computeQuarter(s,p).lines[0].amount,17);
  sellAsset(s,p.id,biz.id);
  assert.equal(p.jobId,null);assert.equal(p.cash,32.5,'拿回擴張費用的一半');assert.equal(p.assets.length,0);
});
test('出資與小額方案：每季分紅計入收入，帳面價值計入淨資產，可以照行情賣回',()=>{
  const s=game(),p=s.players[0];p.cash=20;
  pick(s,'C15','partner');pick(s,'C15','small');
  assert.equal(p.cash,5);
  assert.equal(computeQuarter(s,p).lines.find(l=>l.label==='資產收益').amount,1.2);
  assert.equal(netWorth(p),5+15-p.debts[0].balance);
  manage(s);s.economy.growth=-3;sellAsset(s,p.id,p.assets[0].id);
  assert.equal(p.cash,14.6);
});
test('換工作會頂讓原本的老闆事業；C18 小額方案是免費的大夜班工作',()=>{
  const s=game(),p=s.players[0];p.cash=10;
  pick(s,'C18','small');assert.equal(jobOf(p).name,'超商大夜班店員');assert.equal(p.cash,10);
  assert.ok(chanceOptions(s,p,cardById('C18')).find(o=>o.key==='small').reason);
  pick(s,'C16','owner');assert.equal(jobOf(p).name,'網拍賣家');assert.equal(p.assets.filter(a=>a.type==='job').length,1);
});
test('洗衣店：保留原本的工作，每季收入與疲勞',()=>{
  const s=game(),p=s.players[0];p.cash=20;
  pick(s,'C22','owner');assert.equal(p.jobId,null);
  assert.equal(computeQuarter(s,p).lines.find(l=>l.label==='資產收益').amount,2.4);
  const f=p.fatigue;settleRound(s);assert.ok(p.fatigue>=Math.max(0,f-20+5)-.001);
});
test('民宿：其他玩家搭機出國時抽成',()=>{
  const s=game(),p=s.players[0],q=s.players[1];p.cash=30;
  pick(s,'C19','owner');pick(s,'C19','partner');
  s.turnIndex=1;q.cash=50;q.track='main';q.position=9;s.pendingChoice={kind:'airport',playerId:q.id};s.phase='choice';
  const before=p.cash;resolveChoice(s,q.id,0);
  assert.equal(p.cash,before+1.5);assert.equal(q.cash,50-ticketPrice(s,q));
});
test('天使投資：4 季後開獎（倒閉／繼續經營／併購），開獎前不能賣',()=>{
  const s=game(),p=s.players[0];p.cash=30;
  pick(s,'C20','partner');manage(s);
  assert.throws(()=>sellAsset(s,p.id,p.assets[0].id),/開獎/);
  for(let k=0;k<4;k++)settleRound(s);
  const log=s.log.find(x=>x.includes('開獎擲出'));assert.ok(log);
  if(/倒閉/.test(log))assert.equal(p.assets.length,0);
  else if(/併購/.test(log))assert.equal(p.assets.length,0);
  else {assert.equal(p.assets[0].opened,'run');assert.ok(computeQuarter(s,p).lines.some(l=>l.label==='資產收益'))}
});
test('ETF：每季扣款買進，價值跟著股價指數；賣掉就停扣',()=>{
  const s=game(),p=s.players[0];p.cash=30;
  pick(s,'C21','partner');assert.equal(p.cash,28);
  assert.equal(computeQuarter(s,p).lines.find(l=>l.label==='ETF 定期定額').amount,-2);
  settleRound(s);const a=p.assets[0];
  assert.ok(a.units>2);assert.ok(a.value>3.5&&a.value<4.6,String(a.value));
  manage(s);sellAsset(s,p.id,a.id);assert.ok(!computeQuarter(s,p).lines.some(l=>l.label==='ETF 定期定額'));
});
test('小套房：帳面價值跟著房價；投資標的被掏空會讓股份與房產歸零，但不影響老闆事業與 ETF',()=>{
  const s=game(),p=s.players[0];p.cash=100;
  pick(s,'C17','partner');pick(s,'C15','owner');pick(s,'C21','small');
  s.economy.housePrice*=1.1;settleRound(s);
  const rent=p.assets.find(a=>a.type==='rent');assert.ok(rent.value>30);
  s.turnIndex=0;s.queue=[{kind:'loss'}];s.phase='draw';drawEvent(s,'L06');
  assert.deepEqual(p.assets.map(a=>a.type).sort(),['etf','job']);
});
test('Bot 會選資產卡並自己開分店，整局能跑完',()=>{
  const s=createGame({players:[{name:'A',bot:{level:'high'}},{name:'B',bot:{level:'low',style:'gambler'}}],seed:3,dealDestinies:true});
  const p=s.players[0];p.cash=60;
  s.queue=[{kind:'chance'}];s.phase='draw';drawEvent(s,'C15');
  const i=botChoice(s,p,()=>.5);assert.notEqual(chanceOptions(s,p,cardById('C15'))[i].key,'pass');
  resolveChoice(s,p.id,i);
  const owned=p.assets.find(a=>a.type==='job');
  if(owned){s.round=owned.since+5;p.cash=80;manage(s);const step=botManageStep(s,p,{overtime:true,house:true,car:true},()=>.5);assert.equal(step?.type,'expand')}
});
