
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,financials,companyPosition,rollDice,endTurn,issueLoan,repayLoan,settleSeason,exportGame,importGame,drawEvent,resolveChoice} from './engine.js';
import {financeAssets,financeCashPreview,financeLoanQuote,financeMarket,projectPreview,buyFinanceProject,buyFinanceService,tradeFinanceAsset} from './finance.js';
const make=()=>createGame({players:[{name:'甲',roleId:'auto'},{name:'乙',roleId:'technology'}],seed:42,financeLearning:true,targetWealth:100000});
const manage=s=>{s.phase='manage';s.dice=0;s.reels=[0,0]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<.02,`${a} != ${b}`);

test('賒銷、收款與還本使淨利和現金流不同，應收列入淨資產',()=>{
  const s=make();manage(s);issueLoan(s,s.players[0].id,200,'floating');
  const f=financials(s,'auto'),preview=financeCashPreview(s,'auto',f);
  near(f.finance.loanInterest,3);
  near(preview.newReceivables,f.revenue*.3);
  const before=companyPosition(s,'auto').netWorth;
  settleSeason(s);
  near(s.companies.auto.cash,preview.closingCash);
  near(s.companies.auto.debt,150);
  near(companyPosition(s,'auto').netWorth,before+f.netProfit);
  assert.equal(s.financeHistory.length,10);
  const next=financials(s,'auto');
  near(financeCashPreview(s,'auto',next).collections,preview.newReceivables);
  assert.deepEqual(importGame(exportGame(s)).financeHistory,s.financeHistory);
});
test('固定與浮動利息按年利率換算季度，提前還款同步減少本金',()=>{
  const fixed=make(),floating=make();manage(fixed);manage(floating);
  issueLoan(fixed,fixed.players[0].id,200,'fixed');issueLoan(floating,floating.players[0].id,200,'floating');
  fixed.fedRatePercent=floating.fedRatePercent=8;
  near(financials(fixed,'auto').finance.loanInterest,3.5);
  near(financials(floating,'auto').finance.loanInterest,5);
  near(financeLoanQuote(floating,'auto',200,'floating').totalInterest,12.5);
  repayLoan(floating,floating.players[0].id,80);
  near(floating.companies.auto.finance.loans[0].balance,120);
  near(financials(floating,'auto').finance.loanInterest,3);
});
test('設備下一季開始，折舊與節省費用在利潤和現金中正確處理',()=>{
  const s=make();manage(s);
  const before=companyPosition(s,'auto').netWorth;
  buyFinanceProject(s,s.players[0].id,'automation');
  near(companyPosition(s,'auto').netWorth,before);
  assert.equal(financials(s,'auto').finance.savings,0);
  settleSeason(s);
  const f=financials(s,'auto');
  assert.equal(f.finance.savings,100);
  assert.equal(f.finance.depreciation,125);
  const originalCash=s.companies.auto.cash;
  const preview=financeCashPreview(s,'auto',f);
  settleSeason(s);
  near(s.companies.auto.cash,preview.closingCash);
  near(financeAssets(s,'auto').equipment,375);
  assert.notEqual(s.companies.auto.cash-originalCash,f.netProfit);
  s.round=11;s.maxRounds=12;
  assert.ok(projectPreview(s,'auto','automation').npv<0);
});
test('證券交易不直接創造淨資產，未實現與出售損益不重複計入',()=>{
  const s=make();manage(s);const initial=companyPosition(s,'auto').netWorth;
  tradeFinanceAsset(s,s.players[0].id,'stocks',200,'buy');
  near(companyPosition(s,'auto').netWorth,initial);
  s.activeEvents=[{instanceId:1,eventId:'E02',scope:'global',startedRound:1}];
  assert.equal(financeMarket(s).stocks,65);
  near(financials(s,'auto').finance.noncashGain,-70);
  const cash=s.companies.auto.cash;
  tradeFinanceAsset(s,s.players[0].id,'stocks',130,'sell');
  near(s.companies.auto.cash,cash+130);
  near(financials(s,'auto').finance.noncashGain,-70);
  assert.throws(()=>tradeFinanceAsset(s,s.players[0].id,'stocks',1,'sell'));
});
test('數位收款減少應收並收手續費，外匯避險鎖定指定期間',()=>{
  const s=make();manage(s);buyFinanceService(s,s.players[0].id,'digital');
  const f=financials(s,'auto');
  near(financeCashPreview(s,'auto',f).newReceivables,f.revenue*.1);
  buyFinanceService(s,s.players[0].id,'fx');
  const locked=financials(s,'auto').revenue;
  s.activeEvents=[{instanceId:1,eventId:'E04',scope:'global',startedRound:1}];
  const hedged=financials(s,'auto').revenue;
  delete s.companies.auto.finance.services.fx;
  assert.ok(financials(s,'auto').revenue>hedged);
  assert.ok(locked>hedged);
});
test('保險按自負額和總上限理賠，資安備援免除拒付後停擺',()=>{
  const s=make();manage(s);
  buyFinanceService(s,s.players[0].id,'insurance');
  const cash=s.companies.auto.cash;s.phase='draw';s.dice=2;s.players[0].position=2;
  drawEvent(s,'P15');near(s.companies.auto.cash,cash-150);assert.equal(s.companies.auto.finance.claimsPaid,200);
  manage(s);buyFinanceService(s,s.players[0].id,'cyber');
  s.phase='draw';s.dice=2;drawEvent(s,'P13');resolveChoice(s,s.players[0].id,'refuse');
  assert.equal(s.players[0].stallNext,false);
});
test('金融模式關閉時維持舊流程，新模式資金不足會結束',()=>{
  const old=createGame({players:[{name:'甲',roleId:'auto'},{name:'乙',roleId:'technology'}],seed:42});
  assert.equal(old.financeLearning,false);assert.equal(old.companies.auto.finance,undefined);
  const s=make();s.companies.auto.cash=0;s.struckPlayerIds=[s.players[0].id];
  settleSeason(s);assert.equal(s.status,'bankruptcy');
});
