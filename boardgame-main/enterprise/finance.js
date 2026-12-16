
import {ROLES,ALL_EVENTS} from './data.js';

export const FINANCE_PROJECTS = [
  {id:'automation',name:'AI 自動化設備',cost:500,saving:160,metric:'fixed',life:4,description:'本季付款，下一季起減少固定營運支出，設備分四季折舊。'},
  {id:'efficiency',name:'節能設備',cost:300,saving:95,metric:'energy',life:4,description:'本季付款，下一季起節省能源費，節省額以實際能源支出為上限。'}
];
export const FINANCE_SERVICES = [
  {id:'digital',name:'數位收款',cost:120,life:4,description:'本季起四季，賒銷比例從 30% 降至 10%，每季支付營收 1% 手續費。'},
  {id:'cyber',name:'資安與備援服務',cost:180,life:4,description:'本季起四季，勒索付款降至 75；拒付時可從備援恢復，免除下回合停擺。'},
  {id:'insurance',name:'營運風險保險',cost:60,life:4,description:'保障產品召回處理費與勒索付款，自負額 80，四季內合計最多賠付 200。'},
  {id:'fx',name:'遠期外匯避險',cost:40,life:3,description:'本季起三季，鎖定當前匯率換算出口營收與進口原料，漲跌皆按鎖定價。'}
];
const roundMoney = value => Math.round((value + Number.EPSILON) * 100) / 100;
const financeRole = id => ROLES.find(item => item.id === id);
const exportingRoles = ['auto','electronics','energy','logistics','agriculture'];
const fxShocks = {E01:.04,E02:.06,E03:.05,E04:.08,E05:-.04,E06:.06,E07:.03,E08:-.02,E09:-.03,E10:.05};

export function ensureFinanceState(state) {
  if (!state.financeLearning) return;
  state.financeHistory ??= [];
  for (const company of Object.values(state.companies)) {
    company.finance ??= {
      loans:[],projects:[],services:{},receivables:0,
      stocks:0,bonds:0,portfolioBasis:0,realizedGain:0,
      paidExpenses:0,openingCash:company.cash,claimsPaid:0,latePayments:0
    };
  }
}
function companyFinance(state,roleId) {
  return state.companies[roleId].finance;
}
export function financeMarket(state,round=state.round) {
  let stockShock=0,fxShock=0;
  for (const active of state.activeEvents) {
    if (active.scope!=='global') continue;
    const event=ALL_EVENTS.find(item=>item.id===active.eventId);
    const age=round-active.startedRound;
    if (!event || age<0 || age>=event.duration) continue;
    stockShock+=event.effects.filter(effect=>effect.metric==='asset_value').reduce((total,effect)=>total+effect.pct*event.decay[age],0);
    fxShock+=(fxShocks[event.id]??0)*event.decay[age];
  }
  const program=state.monetaryProgram;
  if (program && round>=program.startRound && round<program.startRound+2) stockShock+=program.type==='QE'?5:-5;
  return {
    stocks:roundMoney(100*(1+Math.max(-60,Math.min(100,stockShock))/100)),
    bonds:roundMoney(100*(1-(state.fedRatePercent-4)*.02)),
    fx:roundMoney(Math.max(.7,Math.min(1.3,1+fxShock)))
  };
}
export function financeServiceActive(state,roleId,id,round=state.round) {
  const service=companyFinance(state,roleId)?.services[id];
  return Boolean(service && round>=service.startedRound && round<=service.until);
}
export function financeAssets(state,roleId,round=state.round) {
  const finance=companyFinance(state,roleId);
  if (!state.financeLearning || !finance) return {receivables:0,equipment:0,securities:0,total:0};
  const market=financeMarket(state,round);
  const equipment=finance.projects.reduce((total,project)=>total+project.bookValue,0);
  const securities=roundMoney(finance.stocks*market.stocks+finance.bonds*market.bonds);
  return {receivables:finance.receivables,equipment:roundMoney(equipment),securities,total:roundMoney(finance.receivables+equipment+securities)};
}
export function creditProfile(state,roleId) {
  const company=state.companies[roleId];
  const assets=Math.max(1,company.cash+company.assetReferenceValue+financeAssets(state,roleId).total);
  const leverage=Math.max(0,company.debt)/assets;
  const latePayments=company.finance?.latePayments??0;
  const rating=latePayments || company.cash<0 || leverage>.65?'C':leverage>.35?'B':'A';
  const spread={A:2,B:4,C:7}[rating];
  return {rating,leverage,spread,floatingRate:roundMoney(state.fedRatePercent+spread),fixedRate:roundMoney(state.fedRatePercent+spread+1)};
}
export function financeLoanQuote(state,roleId,amount,type='floating') {
  const credit=creditProfile(state,roleId);
  const annualRate=type==='fixed'?credit.fixedRate:credit.floatingRate;
  const balance=Math.max(0,Number(amount)||0);
  const principal=roundMoney(balance/4);
  const firstInterest=roundMoney(balance*annualRate/400);
  const totalInterest=roundMoney([1,.75,.5,.25].reduce((sum,factor)=>sum+balance*factor*annualRate/400,0));
  return {annualRate,principal,firstInterest,totalInterest,totalPayment:roundMoney(balance+totalInterest),credit};
}
function requireFinanceTurn(state,playerId) {
  const player=state.players[state.turnIndex];
  if (!state.financeLearning || state.status!=='playing' || state.phase!=='manage' || player?.id!==playerId) throw Error('金融決策只能在自己的經營階段進行。');
  ensureFinanceState(state);
  return player;
}
function payExpense(state,player,cost,label) {
  const company=state.companies[player.roleId];
  if (company.cash<cost) throw Error('現金不足，請先評估融資或縮減投資。');
  company.cash=roundMoney(company.cash-cost);
  company.finance.paidExpenses=roundMoney(company.finance.paidExpenses+cost);
  state.log.unshift(`${player.name}支付 ${label} ${cost}。`);
}
export function projectPreview(state,roleId,projectId) {
  const project=FINANCE_PROJECTS.find(item=>item.id===projectId);
  if (!project) throw Error('未知的設備投資。');
  const discount=creditProfile(state,roleId).floatingRate/400;
  const saving=Math.min(project.saving,Math.abs(financeRole(roleId).base[project.metric]));
  const usableSeasons=Math.max(0,Math.min(project.life,state.maxRounds-state.round));
  const presentValue=Array.from({length:usableSeasons},(_,i)=>saving/(1+discount)**(i+1)).reduce((sum,value)=>sum+value,0);
  return {project,saving,usableSeasons,annualDiscountRate:roundMoney(discount*400),npv:roundMoney(presentValue-project.cost),payback:saving?roundMoney(project.cost/saving):null};
}
export function buyFinanceProject(state,playerId,projectId) {
  const player=requireFinanceTurn(state,playerId);
  const company=state.companies[player.roleId],finance=company.finance;
  const {project,saving}=projectPreview(state,player.roleId,projectId);
  if (!saving) throw Error('此企業沒有可節省的成本。');
  if (finance.projects.some(item=>item.id===projectId && item.bookValue>0)) throw Error('已有同類設備，請等使用期結束。');
  if (company.cash<project.cost) throw Error('現金不足以購置設備。');
  company.cash=roundMoney(company.cash-project.cost);
  finance.projects.push({...project,saving,startedRound:state.round+1,bookValue:project.cost});
  state.log.unshift(`${player.name}投資 ${project.name} ${project.cost}，第 ${state.round+1} 季開始使用。`);
}
export function buyFinanceService(state,playerId,serviceId) {
  const player=requireFinanceTurn(state,playerId);
  const finance=companyFinance(state,player.roleId);
  const service=FINANCE_SERVICES.find(item=>item.id===serviceId);
  if (!service) throw Error('未知的金融服務。');
  if (financeServiceActive(state,player.roleId,serviceId)) throw Error('這項服務仍在有效期內。');
  if (serviceId==='fx' && !exportingRoles.includes(player.roleId)) throw Error('此企業沒有本模式的外幣出口曝險。');
  payExpense(state,player,service.cost,service.name);
  finance.services[serviceId]={startedRound:state.round,until:state.round+service.life-1,rate:financeMarket(state).fx};
  if (serviceId==='insurance') finance.claimsPaid=0;
}
export function financeClaim(state,roleId,loss) {
  const finance=companyFinance(state,roleId);
  if (!state.financeLearning || !financeServiceActive(state,roleId,'insurance')) return 0;
  const payout=roundMoney(Math.max(0,Math.min(loss-80,200-finance.claimsPaid)));
  finance.claimsPaid=roundMoney(finance.claimsPaid+payout);
  return payout;
}
export function tradeFinanceAsset(state,playerId,asset,amount,side) {
  const player=requireFinanceTurn(state,playerId);
  if (!['stocks','bonds'].includes(asset) || !['buy','sell'].includes(side) || !Number.isInteger(amount) || amount<=0) throw Error('請選擇股票或債券，並輸入正整數金額。');
  const company=state.companies[player.roleId],finance=company.finance;
  const market=financeMarket(state),value=finance[asset]*market[asset];
  if (side==='buy') {
    if (company.cash<amount) throw Error('現金不足，請保留營運資金。');
    company.cash=roundMoney(company.cash-amount);
    finance[asset]+=amount/market[asset];
    finance.portfolioBasis=roundMoney(finance.portfolioBasis+amount);
  } else {
    if (amount>value+.005) throw Error('出售金額超過持有市值。');
    const totalValue=financeAssets(state,player.roleId).securities;
    const removedBasis=roundMoney(finance.portfolioBasis*amount/totalValue);
    finance[asset]=Math.max(0,finance[asset]-amount/market[asset]);
    finance.portfolioBasis=roundMoney(finance.portfolioBasis-removedBasis);
    finance.realizedGain=roundMoney(finance.realizedGain+amount-removedBasis);
    company.cash=roundMoney(company.cash+amount);
  }
  state.log.unshift(`${player.name}${side==='buy'?'買入':'出售'}${asset==='stocks'?'股票 ETF':'債券'} ${amount}。`);
}
export function financeLoanCosts(state,roleId) {
  const finance=companyFinance(state,roleId);
  if (!finance) return {interest:0,principal:0};
  return finance.loans.reduce((result,loan)=>{
    const rate=loan.type==='fixed'?loan.annualRate:state.fedRatePercent+loan.spread;
    result.interest+=loan.balance*rate/400;
    result.principal+=Math.min(loan.balance,loan.installment);
    return result;
  },{interest:0,principal:0});
}
export function applyFinanceFlows(state,roleId,flows,round) {
  if (!state.financeLearning) return {depreciation:0,noncashGain:0,loanInterest:0,principalDue:0,savings:0};
  ensureFinanceState(state);
  const finance=companyFinance(state,roleId);
  const market=financeMarket(state,round);
  const fx=financeServiceActive(state,roleId,'fx',round)?finance.services.fx.rate:market.fx;
  if (exportingRoles.includes(roleId)) {
    flows.revenue=roundMoney(flows.revenue*(.7+.3*fx));
    flows.material=roundMoney(flows.material*(.7+.3*fx));
  }
  let depreciation=0,savings=0;
  for (const project of finance.projects) {
    if (round<project.startedRound || round>=project.startedRound+project.life || !project.bookValue) continue;
    const saved=Math.min(project.saving,Math.max(0,-flows[project.metric]));
    flows[project.metric]=roundMoney(flows[project.metric]+saved);
    savings+=saved;
    depreciation+=Math.min(project.bookValue,project.cost/project.life);
  }
  const costs=financeLoanCosts(state,roleId);
  flows.interest=roundMoney(flows.interest-costs.interest);
  if (roleId==='bank') flows.interest=roundMoney(flows.interest+Object.keys(state.companies).reduce((total,id)=>total+financeLoanCosts(state,id).interest,0));
  if (financeServiceActive(state,roleId,'digital',round)) flows.fixed=roundMoney(flows.fixed-Math.max(0,flows.revenue)*.01);
  const securities=financeAssets(state,roleId,round).securities;
  const noncashGain=roundMoney(securities-finance.portfolioBasis+finance.realizedGain);
  flows.investment=roundMoney(flows.investment+noncashGain+finance.bonds);
  flows.fixed=roundMoney(flows.fixed-depreciation-finance.paidExpenses);
  return {depreciation:roundMoney(depreciation),noncashGain,loanInterest:roundMoney(costs.interest),principalDue:roundMoney(costs.principal),savings:roundMoney(savings)};
}
export function financeCashPreview(state,roleId,financials) {
  if (!state.financeLearning) return null;
  const finance=companyFinance(state,roleId);
  const delay=financeServiceActive(state,roleId,'digital') ? .1 : .3;
  const newReceivables=roundMoney(Math.max(0,financials.revenue)*delay);
  const collections=finance.receivables;
  const operatingCash=roundMoney(financials.netProfit+financials.finance.depreciation-financials.finance.noncashGain+finance.paidExpenses+collections-newReceivables);
  return {newReceivables,collections,operatingCash,principalDue:financials.finance.principalDue,closingCash:roundMoney(state.companies[roleId].cash+operatingCash-financials.finance.principalDue)};
}
export function settleFinanceCompany(state,roleId,financials) {
  const company=state.companies[roleId],finance=company.finance;
  const cash=financeCashPreview(state,roleId,financials);
  company.cash=roundMoney(company.cash+cash.operatingCash);
  let principalPaid=0;
  for (const loan of finance.loans) {
    const due=Math.min(loan.balance,loan.installment);
    const payment=roundMoney(Math.min(due,Math.max(0,company.cash)));
    if (payment<due) finance.latePayments+=1;
    company.cash=roundMoney(company.cash-payment);
    loan.balance=roundMoney(loan.balance-payment);
    principalPaid+=payment;
  }
  finance.loans=finance.loans.filter(loan=>loan.balance>0);
  company.debt=roundMoney(company.debt-principalPaid);
  state.bank.liquidAssets=roundMoney(state.bank.liquidAssets+principalPaid);
  state.bank.totalLoans=roundMoney(state.bank.totalLoans-principalPaid);
  finance.receivables=cash.newReceivables;
  for (const project of finance.projects) {
    if (state.round>=project.startedRound && state.round<project.startedRound+project.life) project.bookValue=roundMoney(Math.max(0,project.bookValue-project.cost/project.life));
  }
  finance.portfolioBasis=financeAssets(state,roleId).securities;
  const record={
    round:state.round,roleId,profit:financials.netProfit,operatingCash:cash.operatingCash,
    closingCash:company.cash,cashChange:roundMoney(company.cash-finance.openingCash),
    newReceivables:cash.newReceivables,collections:cash.collections,
    interest:financials.finance.loanInterest,principalPaid,depreciation:financials.finance.depreciation,
    savings:financials.finance.savings,portfolioGain:financials.finance.noncashGain
  };
  state.financeHistory.push(record);
  finance.openingCash=company.cash;
  finance.paidExpenses=0;
  finance.realizedGain=0;
  return record;
}
