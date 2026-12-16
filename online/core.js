// 由 ../personal/data.js、../personal/engine.js、../personal/bot.js、../personal/iso.js、./room.mjs 產生，請勿直接修改；改完原始檔後執行 node online/build.mjs。
'use strict';
// 人生棋局：所有金額單位為「萬元」，一回合代表一季（3 個月）。
// 所有人從相同的基本工作與學貸開始，靠工作卡、天命卡與理財決策拉開差距。
// 改動數值後請重跑 simulate.mjs 並產出試算表報告。

const UNIT='萬';

/* ---------- 收入階層 ---------- */
// 市場事件、部分卡片的金額依「階層」而定；玩家的階層由手上的工作卡決定（沒有工作卡＝基層的基本工作）。
const TIERS=[
  {id:'low',name:'基層',icon:'🧹'},
  {id:'office',name:'上班族',icon:'💼'},
  {id:'exec',name:'高薪專業',icon:'🏙️'},
  {id:'free',name:'自由業',icon:'🎨'}
];

/* ---------- 角色（B 角色版用） ---------- */
// 角色版：開局選角色，各有收入、負債與勝利目標（組員校準的數值）。工作卡版不使用。
// salary：每季稅後收入；living：每季生活費（隨物價指數上升）；debts：起始負債。
// rate 為年利率（%），payment 為每季應繳；variable=true 代表跟著央行利率浮動。
const ROLES=[
  {id:'low',name:'底層',title:'基層服務業',icon:'🧹',incomeType:'salary',salary:9,living:4.1,cash:5,
    debts:[{type:'student',name:'學貸',balance:36,rate:1.5,payment:1.5,public:true}],
    goal:{type:'debtFree',amount:50,text:'清空所有負債，且存款至少 50 萬'},
    story:'月薪三萬出頭，每個月先繳學貸再算生活費。沒有房貸壓力，但也沒有太多犯錯空間。',
    traits:['收入最低、最穩定','基本工資調漲時直接受惠','被裁員時有失業給付']},
  {id:'office',name:'上班族',title:'一般企業職員',icon:'💼',incomeType:'salary',salary:16.5,living:10.8,cash:15,
    debts:[{type:'student',name:'學貸',balance:20,rate:1.5,payment:1.2,public:true},{type:'card',name:'信用卡分期',balance:8,rate:15,payment:1.5}],
    goal:{type:'car',amount:100,text:'一次付清買下一台 100 萬的車'},
    story:'朝九晚五，年資慢慢墊高薪水。手上還有學貸和一筆信用卡分期，存夠錢就想換一台好車。',
    traits:['每年依景氣調薪','車價會隨物價與車市事件變動','信用卡分期利率高，先還划算']},
  {id:'exec',name:'公司高管',title:'企業高階主管',icon:'🏙️',incomeType:'salary',salary:45,living:20,cash:100,bonusMonths:2,
    debts:[{type:'mortgage',name:'房貸',balance:900,rate:2.6,payment:10.8,variable:true},{type:'auto',name:'車貸',balance:60,rate:3,payment:4.5,public:true}],
    goal:{type:'house',amount:1000,downPct:30,dsr:50,text:'買下一棟 1,000 萬的房子（頭期款 30%，銀行核貸）'},
    story:'收入最高，負債也最大。每季先付房貸車貸，年終獎金看景氣。想換大房子，銀行還得點頭。',
    traits:['年終獎金隨景氣浮動','房貸利率跟著央行走','買房需頭期款且月付不超過收入 50%']},
  {id:'free',name:'自由業',title:'接案工作者',icon:'🎨',incomeType:'freelance',salary:17.4,living:8,cash:20,
    debts:[{type:'card',name:'信用卡循環',balance:12,rate:15,payment:2}],
    goal:{type:'streak',amount:18,rounds:5,text:'連續 5 季收入都超過 18 萬（月入 6 萬）'},
    story:'案子多的時候月入破十萬，沒案子的時候只能吃老本。收入完全看景氣和自己的拼勁。',
    traits:['每季收入隨機浮動','景氣好壞影響最大','加班接案能拉高收入，但會累積疲勞']}
];

/* ---------- 開局：所有人相同（A 工作卡版） ---------- */
// 學貸是明牌（public），所有人都看得到。
const START={cash:5,debts:[{type:'student',name:'學貸',balance:36,rate:1.5,payment:1.5,public:true}]};
// 勝利：淨資產（現金＋投資＋車子殘值－負債）先達標者獲勝；季數用完時淨資產最高者獲勝。
const GOAL={netWorth:300,text:'淨資產達到 300 萬'};

/* ---------- 工作卡（混在機會卡牌堆中） ---------- */
// salary／living：每季收入與生活費；tier：收入階層；cond：取得條件
//   wait：先停留 N 回合受訓，之後擲一顆骰子 ≥ dice 才錄取；dice：當場擲骰；cost：先付學費；car：需要有車
// perk：flyFree 搭機免費、flyHalf 機票半價；fatigue：每季額外疲勞；skipRoll：每回合擲一顆骰子，≤ 這個點數就無法移動
// vol：自由業收入浮動範圍 [最低倍數, 幅度]；每季擲一顆骰子，倍數＝最低 + 幅度 ×（點數 − 1）÷ 5
const BASE_JOB={id:'J00',name:'基本工作',icon:'🧾',tier:'low',salary:9,living:4.4,desc:'沒有工作卡時的工作：時薪打工、門市、臨時工。'};
const JOBS=[
  {id:'J01',name:'基本文書處理人員',icon:'🗂️',tier:'low',salary:11,living:4.4,cond:{},desc:'無條件錄取，薪水比基本工作高一點。'},
  {id:'J02',name:'外送員',icon:'🛵',tier:'free',salary:13,living:4.6,cond:{},desc:'無條件。跑越多賺越多，收入每季浮動。'},
  {id:'J03',name:'業務專員',icon:'🤝',tier:'office',salary:16,living:8,cond:{car:true},desc:'需要有車才能跑客戶。每年依景氣調薪。'},
  {id:'J04',name:'軟體工程師',icon:'💻',tier:'office',salary:21,living:9,cond:{cost:10,dice:3},desc:'先付 10 萬上程式訓練營，當場擲骰 ≥ 3 錄取；失敗學費不退。'},
  {id:'J05',name:'空服員',icon:'🛫',tier:'office',salary:15,living:7,cond:{dice:3},perk:'flyFree',desc:'面試當場擲骰 ≥ 3 錄取。搭飛機出國免費。'},
  {id:'J06',name:'旅行社領隊',icon:'🧳',tier:'low',salary:12,living:5,cond:{},perk:'flyHalf',desc:'無條件。出國機票半價。'},
  {id:'J07',name:'自由接案設計師',icon:'🎨',tier:'free',salary:17,living:6,cond:{},desc:'無條件。收入每季浮動，景氣影響大。'},
  {id:'J08',name:'律師',icon:'⚖️',tier:'exec',salary:32,living:13,cond:{wait:1,dice:4},desc:'停留 1 回合準備國考，之後擲骰 ≥ 4 才考上。'},
  {id:'J09',name:'醫生',icon:'🩺',tier:'exec',salary:40,living:15,cond:{wait:2,dice:3},desc:'停留 2 回合實習，之後擲骰 ≥ 3 取得執照。收入很高。'},
  {id:'J10',name:'機師',icon:'👨‍✈️',tier:'exec',salary:38,living:14,cond:{wait:2,dice:4},perk:'flyFree',desc:'停留 2 回合受訓，之後擲骰 ≥ 4 通過考核。搭飛機出國免費。'},
  {id:'J11',name:'新創公司技術長',icon:'🚀',tier:'exec',salary:36,living:12,cond:{},fatigue:30,desc:'無條件，高薪但爆肝：每季疲勞額外 +30，很快就會過勞。'},
  {id:'J12',name:'遠洋漁船船員',icon:'🚢',tier:'office',salary:22,living:6,cond:{},skipRoll:2,desc:'無條件，薪水高、花費少，但每回合擲一顆骰子，擲到 1–2 就出海無法移動。'},
  {id:'J13',name:'直播網紅',icon:'📱',tier:'free',salary:20,living:8,cond:{},vol:[0,2],desc:'無條件。平均收入不錯，但每季擲骰決定收入：1 點 0 倍、每多 1 點 +0.4 倍、6 點 2 倍。'}
];

/* ---------- 天命卡（開局每人抽 3 選 1，明牌） ---------- */
// 每張天命都是「強項＋代價＋覺醒」：強項決定套路，代價讓選擇有取捨，達成覺醒條件後升級（通常是代價解除或強項變強）。
// 金額用 S＝自己的季薪（baseSalary）計算，A、B 兩版高低收入的角色才公平。數值都在 DESTINY_RULES，調平衡只改這裡。
const DESTINY_OFFER=3;
const DESTINY_RULES={
  D01:{share:.3,min:1,streak:3,lump:1},
  D02:{waitCut:1,yearly:2.5,speculative:['C01','C02','C06','C07','C12'],dice:-1,fails:1,awakenedDice:1},
  D04:{fatigue:.5,recovery:.75,overtimeQuarters:6,burnout:85},
  D05:{referral:1,stealCut:1,gift:.08,passes:4,awakenedReferral:2},
  D06:{living:-7,fatigue:5,streak:4,awakenedLiving:-20},
  D07:{abroadIncome:-10,pick:2,trips:1,awakenedIncome:10},
  D08:{discount:.8,upkeep:.03,highway:3,boost:2},
  D09:{scholarship:.2,filial:.05,salary:8},
  D10:{gift:.28,trouble:.56,troubleRoll:1,gifts:4},
  D11:{dice:1,base:.12,raise:.08,cap:2,big:8,small:6,wins:3},
  D12:{discount:.7,assetBonus:30,fatigue:2,assets:2,awakenedBonus:50},
  D13:{extraFortune:1,hand:1,stolen:2,uses:4,awakenedHand:2}
};
const DRULE=DESTINY_RULES;
const DESTINY_LIST=[
  {id:'D01',name:'看好你的富爸爸',icon:'👨‍👦',flavor:'爸爸的愛很多，但都寫在帳本上。',
    perk:`季收入比上一季多：爸爸補貼增加額的 ${DRULE.D01.share*100}%（至少 ${DRULE.D01.min} 萬）。`,
    cost:`季收入比上一季少：爸爸念你越做越差，收回減少額的 ${DRULE.D01.share*100}%（至少 ${DRULE.D01.min} 萬）。`,
    awaken:{name:'接班',goal:`收入連續成長 ${DRULE.D01.streak} 季`,need:DRULE.D01.streak,effect:`爸爸一次給你 ${DRULE.D01.lump} 季薪的創業金，之後收入減少不再被扣。`}},
  {id:'D02',name:'學習天才',icon:'🧠',flavor:'課本讀一遍就懂，股票看十年還是不懂。',
    perk:`學得快升得快：每年（第 4、8、12… 季結算）薪水永久 +${DRULE.D02.yearly}%；車禍休養、國外受困少等 ${DRULE.D02.waitCut} 回合；「進修機會」的加薪立刻生效。`,
    cost:`理財白痴：報明牌、併購消息、直銷、加密貨幣、預售屋的擲骰 ${DRULE.D02.dice}。`,
    awaken:{name:'學乖了',goal:`投機失敗 ${DRULE.D02.fails} 次`,need:DRULE.D02.fails,effect:`投機類機會卡的擲骰改成 +${DRULE.D02.awakenedDice}。`}},
  {id:'D04',name:'鐵人體質',icon:'💪',flavor:'連續加班三個月也不會倒，只是也不太會休息。',
    perk:`所有增加的疲勞減半。`,
    cost:`不懂休息：疲勞恢復只有 ${DRULE.D04.recovery*100}%（回家鄉、不加班、特休假）。`,
    awaken:{name:'鋼鐵人',goal:`累計加班 ${DRULE.D04.overtimeQuarters} 季`,need:DRULE.D04.overtimeQuarters,effect:`疲勞恢復回到正常，過勞門檻從 70 提高到 ${DRULE.D04.burnout}。`}},
  {id:'D05',name:'人脈王',icon:'📇',flavor:'婚禮坐主桌，喪禮也坐主桌。',
    perk:`朋友介紹案子：每季結算多拿 ${DRULE.D05.referral} 萬介紹費（不算工作收入）；搶別人案子的門檻 −${DRULE.D05.stealCut}。`,
    cost:`紅白帖：每次經過家鄉要包 ${DRULE.D05.gift} 季薪的紅包。`,
    awaken:{name:'地方頭人',goal:`經過家鄉 ${DRULE.D05.passes} 次`,need:DRULE.D05.passes,effect:`介紹費提高到每季 ${DRULE.D05.awakenedReferral} 萬，紅白帖取消。`}},
  {id:'D06',name:'勤儉持家',icon:'🐷',flavor:'衛生紙用兩面，外送費比餐點貴就自己走去買。',
    perk:`生活費 ${DRULE.D06.living}%。`,
    cost:`省錢靠自己：每季疲勞 +${DRULE.D06.fatigue}。`,
    awaken:{name:'存錢達人',goal:`現金連續 ${DRULE.D06.streak} 季增加`,need:DRULE.D06.streak,effect:`生活費改成 ${DRULE.D06.awakenedLiving}%，疲勞代價取消。`}},
  {id:'D07',name:'旅行家',icon:'🌏',flavor:'護照的章比存摺的數字還多。',
    perk:`出國免機票；國外卡抽 ${DRULE.D07.pick} 張選 1 張。`,
    cost:`心在遠方：人在國外的那幾季，收入 ${DRULE.D07.abroadIncome}%。`,
    awaken:{name:'數位遊牧',goal:`走完 ${DRULE.D07.trips} 趟國外行程（回到機場）`,need:DRULE.D07.trips,effect:`人在國外時收入改成 +${DRULE.D07.awakenedIncome}%。`}},
  {id:'D08',name:'車迷',icon:'🚗',flavor:'車子可以不開，但輪框一定要換。',
    perk:`買車打 ${DRULE.D08.discount*10} 折，車子不折舊（淨資產算全價）。`,
    cost:`改裝魂：有車時每季養車 ${DRULE.D08.upkeep} 季薪。`,
    awaken:{name:'車神',goal:`開上高速公路 ${DRULE.D08.highway} 次`,need:DRULE.D08.highway,effect:`有車時，國內拉霸前進 +${DRULE.D08.boost} 格。`}},
  {id:'D09',name:'學霸',icon:'🎓',flavor:'從小被說「你看人家」的那個人家。',
    perk:`拿到獎學金：開局學貸減半；沒有學貸的人改拿 ${DRULE.D09.scholarship} 季薪現金。`,
    cost:`孝親費：每季寄 ${DRULE.D09.filial} 季薪回家。`,
    awaken:{name:'青年才俊',goal:'還清開局金額最小的那筆債',need:1,effect:`薪水永久 +${DRULE.D09.salary}%。`}},
  {id:'D10',name:'家人後援',icon:'🏠',flavor:'冰箱永遠有菜，電話永遠有事。',
    perk:`每次經過家鄉擲一顆骰子：${DRULE.D10.troubleRoll+1}–6 家人塞給你 ${DRULE.D10.gift} 季薪。`,
    cost:`擲到 ${DRULE.D10.troubleRoll} 家裡出事，你要拿出 ${DRULE.D10.trouble} 季薪。`,
    awaken:{name:'孝順回報',goal:`家人塞錢 ${DRULE.D10.gifts} 次`,need:DRULE.D10.gifts,effect:`擲到 ${DRULE.D10.troubleRoll} 也不用出錢，改成家人塞錢。`}},
  {id:'D11',name:'賭徒狂熱',icon:'🎲',flavor:'「下一把一定會贏回來。」',
    perk:`手氣：所有比點數大小的擲骰 +${DRULE.D11.dice}（機會卡、應徵應考、開分店、搶案、合作、打官司、收租、天使開獎、家人後援），成功範圍往下擴大一格。`,
    cost:`賭癮：每回合開始強制賭一把，擲兩顆骰子押大（${DRULE.D11.big}–12）或小（2–${DRULE.D11.small}），7 莊家通殺。賭注從 ${DRULE.D11.base} 季薪起：輸了下一把加倍（最多 ${DRULE.D11.cap} 季薪），贏了胃口變大，底注永久 +${DRULE.D11.raise} 季薪。現金不夠照扣，季結算自動借信貸，借不到就破產。`,
    awaken:{name:'見好就收',goal:`強制賭博連贏 ${DRULE.D11.wins} 把`,need:DRULE.D11.wins,effect:'賭癮解除：之後每回合自己決定賭不賭，賭注固定為底注，手氣照樣保留。'}},
  {id:'D12',name:'斜槓創業魂',icon:'💡',flavor:'白天上班，晚上當老闆，半夜回客人訊息。',
    perk:`資產卡（滷味、網拍、套房、民宿、天使投資、ETF、洗衣店…）出資打 ${DRULE.D12.discount*10} 折（帳面價值照實付計算）；資產收益 +${DRULE.D12.assetBonus}%。`,
    cost:`蠟燭兩頭燒：手上每有一項資產，每季疲勞 +${DRULE.D12.fatigue}。`,
    awaken:{name:'老闆上身',goal:`同時持有 ${DRULE.D12.assets} 項資產`,need:DRULE.D12.assets,effect:`請到人幫忙，疲勞代價取消，資產收益改成 +${DRULE.D12.awakenedBonus}%。`}},
  {id:'D13',name:'消息靈通',icon:'📢',flavor:'全巷子的八卦都先經過你，你的秘密也是。',
    perk:`停在好運格多抽 ${DRULE.D13.extraFortune} 張好運卡；手牌上限 +${DRULE.D13.hand}。`,
    cost:`大嘴巴：你的手牌是明牌，所有人都看得到；別人對你用「順手牽羊」一次偷走 ${DRULE.D13.stolen} 張。`,
    awaken:{name:'情報頭子',goal:`用掉 ${DRULE.D13.uses} 張手牌`,need:DRULE.D13.uses,effect:`手牌恢復蓋著，順手牽羊只偷 1 張，手牌上限改成 +${DRULE.D13.awakenedHand}。`}}
];
// desc：給只顯示一段文字的地方（卡庫、懸浮提示）。
const DESTINIES=DESTINY_LIST.map(d=>({...d,desc:`${d.perk}\n代價：${d.cost}\n覺醒「${d.awaken.name}」（${d.awaken.goal}）：${d.awaken.effect}`}));

/* ---------- 棋盤 ---------- */
const TILE_TYPES={
  home:{label:'家鄉',short:'Home'},
  fortune:{label:'好運',short:'Fortune'},
  lottery:{label:'彩券行',short:'Lottery'},
  market:{label:'市場',short:'Market'},
  chance:{label:'機會',short:'Chance'},
  loss:{label:'災難',short:'Loss'},
  airport:{label:'機場',short:'Airport'},
  ramp:{label:'交流道',short:'Ramp'},
  toll:{label:'收費站',short:'Toll'},
  arrival:{label:'入境',short:'Arrival'},
  abroad:{label:'國外',short:'Abroad'},
  return:{label:'回國',short:'Return'},
  exit:{label:'出口',short:'Exit'}
};
// 主地圖 32 格（9×9 外圈，等角棋盤）：0 為家鄉（每次經過抽一張機會卡），6 為彩券行（路過就能買），9 為機場，12 為高速公路交流道，28 為高速公路出口。
// 走向：家鄉在畫面最下面的角，先沿右下邊往右角，再沿右上邊往頂角，繞過左角回家鄉。
const LAYOUT=['chance','fortune','market','chance','loss','lottery','chance','market','airport','chance','fortune','ramp','chance','loss','market','fortune','chance','fortune','loss','chance','market','chance','fortune','chance','fortune','chance','loss','exit','market','chance','fortune'];
const BOARD=[{type:'home'},...LAYOUT.map(type=>({type}))];
// 高速公路：有車的玩家經過第 12 格交流道時改走這條，從中央斜穿 7 格到第 28 格出口（略過 13–27 格）；每經過一個收費站付 toll。
const HIGHWAY={from:12,to:28,tiles:['fortune','chance','toll','chance','fortune','toll','chance'].map(type=>({type})),toll:1};
// 國外（右上角的浮空島，4×4 小環 12 格）：剛好停在機場時可買機票飛過去；在國外只用一個轉輪移動；走到「回國」自動回到機場。
const ABROAD={tiles:['arrival',...Array(10).fill('abroad'),'return'].map(type=>({type})),ticket:8,airport:9};
// 等角棋盤的格子座標（畫面用）：主地圖是 n×n 外圈、高速公路在 x=m 這一列、國外島是 k×k 小環。
const MAP=(()=>{
  const ring=n=>{const r=[];for(let y=n-1;y>=1;y--)r.push([n-1,y]);for(let x=n-1;x>=1;x--)r.push([x,0]);for(let y=0;y<=n-2;y++)r.push([0,y]);for(let x=0;x<=n-2;x++)r.push([x,n-1]);return r};
  const n=9,m=4,k=4;
  return {n,m,k,main:ring(n),highway:Array.from({length:n-2},(_,i)=>[m,i+1]),abroad:ring(k)};
})();
// 車子：有車的玩家，每個轉輪的 1／2／3 視為 4／5／6；可全額付清或貸款（頭期 20%，固定年息 3.5%，20 季攤還，明牌）。
const CAR={price:60,rolesPrice:100,downPct:20,rate:3.5,quarters:20,resale:.8,boost:{1:4,2:5,3:6}};

/* ---------- Fortune：好運卡 ---------- */
// 抽到時只有本人看得到（蓋牌），做完決定才公布。weight 為抽中權重。
// kind：instant 抽到就結算；hold 收進手牌（每人最多 HAND_LIMIT 張，蓋著），之後在對的時機才用。
// use（手牌的使用時機）：turn 自己回合拉霸前或理財時；roll 只能在拉霸前；loss 抽到災難卡時；lottery 路過彩券行時自動使用。
const HAND_LIMIT=3;
const FORTUNE_CARDS=[
  {id:'F01',name:'順手牽羊',icon:'🧤',weight:10,kind:'hold',use:'turn',take:3,desc:'自己回合使用：指定一位玩家，隨機偷走他一張手牌（只有你看得到偷到什麼）；對方沒有手牌時，改成拿走他 3 萬現金（不夠就拿光）。'},
  {id:'F02',name:'天命加持',icon:'🔮',weight:6,kind:'instant',fallback:5,desc:'從剩下的天命牌堆再抽一張，兩張天命都有效；牌堆已經抽完的話改成現金 +5 萬。'},
  {id:'F03',name:'普發現金',icon:'💸',weight:6,kind:'instant',cashAll:10,duration:4,decay:[1,.75,.5,.25],macro:{inflation:1},desc:'政府發錢！所有人現金 +10 萬，但錢變多、物價跟著漲：通膨 +1 個百分點，4 季內逐季消退。'},
  {id:'F04',name:'單人來回機票',icon:'✈️',weight:10,kind:'hold',use:'roll',desc:'拉霸前使用：不用在機場、不用付機票錢，直接飛到國外入境。之後在國外拉霸前可以再用一次回程，直接飛回機場。去程、回程各用一次後才丟掉。'},
  {id:'F05',name:'平安符',icon:'🧧',weight:12,kind:'hold',use:'loss',desc:'抽到災難卡時，先看到災難內容，再決定要不要燒掉平安符抵銷這張災難。'},
  {id:'F06',name:'GPS 導航',icon:'🧭',weight:10,kind:'hold',use:'roll',maxMain:12,maxAbroad:6,desc:'拉霸前使用：這回合不拉霸，自己指定前進幾格（國內 1–12 格、國外 1–6 格），可以精準停在機場、彩券行，或避開災難格。'},
  {id:'F07',name:'彩券兌換券',icon:'🎟️',weight:12,kind:'hold',use:'lottery',tickets:3,desc:'下次路過彩券行時自動使用，免費多拿 3 張彩券。'},
  {id:'F08',name:'幸運符',icon:'🍀',weight:10,kind:'hold',use:'turn',bonus:2,desc:'自己回合啟用：下一次擲骰點數 +2（工作錄取、受訓應考、開分店、機會卡擲骰都算；拉霸與彩券不算）。'},
  {id:'F09',name:'交換人生',icon:'🔄',weight:6,kind:'instant',desc:'可以指定一位玩家，和他交換天命卡；不想換也可以不換。'},
  {id:'F10',name:'特休假',icon:'🏖️',weight:8,kind:'hold',use:'turn',fatigue:-40,desc:'自己回合使用：疲勞 −40，不用停一回合。'},
  {id:'F11',name:'退稅入帳',icon:'🧾',weight:8,kind:'instant',cash:{low:.5,office:1.5,exec:5,free:2},desc:'今年報稅多扣了，國稅局退錢（依收入階層）。'},
  {id:'F12',name:'繼承遠房親戚遺產',icon:'📜',weight:2,kind:'instant',cash:{low:15,office:25,exec:60,free:25},desc:'從沒見過面的叔公留了一筆錢給你。金額約一季半的收入，足夠改善生活，但不會讓人一夕達標。'}
];
// 彩券行（主地圖第 6 格）：路過或停下都能買，每張固定 price 萬，每次最多 max 張（兌換券的免費彩券另計），只能用現金。
// 每張擲三顆骰子：三個 6 頭獎拿走累積彩金；其他三顆一樣二獎；順子（如 3-4-5）三獎；其他沒中。
// 累積彩金從 start 萬起跳，每賣出一張 +add 萬，有人中頭獎後重設。
const LOTTERY={tile:6,price:2,max:1,start:50,add:1,second:10,third:2};
function lotteryPrize(dice){
  const d=[...dice].sort((a,b)=>a-b);
  if(d[0]===d[2])return d[0]===6?'jackpot':'second';
  if(d[1]===d[0]+1&&d[2]===d[1]+1)return 'third';
  return null;
}

/* ---------- Market：影響整個市場 ---------- */
// macro：對成長率、通膨、失業率、股市的衝擊（依 decay 逐季衰減）；rateShock：直接調整政策利率。
// roles：各階層的收入／生活費百分比變動（持續 duration 季）；permanent：永久薪資或物價變動；cash：一次性給付。
const MARKET_EVENTS=[
  {id:'M01',name:'區域戰爭爆發',duration:4,decay:[1,.75,.5,.25],macro:{growth:-3,inflation:3,stock:-25},
    roles:{low:{living:8},office:{living:8},exec:{living:8},free:{living:8,income:-20}},desc:'能源與原物料大漲，景氣急凍。所有人的生活費都變貴，接案市場最先受傷。'},
  {id:'M02',name:'政府調漲基本工資',duration:4,decay:[1,1,1,1],macro:{inflation:.5},permanent:{low:{salary:8}},
    roles:{exec:{income:-6}},desc:'基本工資調漲 8%。基層工作直接加薪；企業人事成本上升，高薪專業人士的獎金縮水。'},
  {id:'M03',name:'AI 科技熱潮',duration:4,decay:[1,.8,.6,.4],macro:{growth:2,stock:20},
    roles:{free:{income:25},office:{income:5},exec:{income:8},low:{income:-6}},desc:'企業大舉投資 AI。接案需求暴增，但基層工作開始被自動化取代。'},
  {id:'M04',name:'房市狂飆',duration:4,decay:[1,1,1,1],macro:{inflation:.5},prices:{house:12},
    roles:{low:{living:6},office:{living:6},exec:{living:6},free:{living:6}},desc:'房價一年漲一成，房東跟著漲房租，所有人的生活費都變高。'},
  {id:'M05',name:'全球疫情爆發',duration:3,decay:[1,.6,.3],macro:{growth:-4,unemployment:2,stock:-20},
    roles:{free:{income:-35},low:{income:-15},exec:{income:-5}},desc:'服務業停擺。基層被減班，接案工作者案源斷炊，坐辦公室的影響最小。'},
  {id:'M06',name:'央行意外升息',duration:1,decay:[1],rateShock:.5,macro:{},desc:'為了壓通膨，央行一次升息半碼以上。信用貸款馬上變貴，存款利息則變多。'},
  {id:'M07',name:'景氣復甦',duration:3,decay:[1,.7,.4],macro:{growth:2,unemployment:-1,stock:10},
    roles:{low:{income:5},office:{income:5},exec:{income:5},free:{income:15}},desc:'訂單回流，各行各業都比較好賺。'},
  {id:'M08',name:'物價飆漲',duration:3,decay:[1,.7,.4],macro:{inflation:4},
    roles:{low:{living:6},office:{living:5},exec:{living:4},free:{living:5}},desc:'菜價、油價、房租一起漲，收入越低感受越深。'},
  {id:'M09',name:'車廠降價促銷',duration:1,decay:[1],prices:{car:-10},macro:{},desc:'各大車廠祭出優惠，新車便宜一成。'},
  {id:'M10',name:'政府普發現金',duration:1,decay:[1],cash:{low:.6,office:.6,exec:.6,free:.6},macro:{inflation:.2},desc:'全民普發 6,000 元。'},
  {id:'M11',name:'減稅方案上路',duration:1,decay:[1],cash:{low:.5,office:1.2,exec:4,free:1},macro:{growth:.5},desc:'所得稅級距調整，收入越高省越多。'},
  {id:'M12',name:'產業外移裁員潮',duration:3,decay:[1,.7,.4],macro:{growth:-1.5,unemployment:2.5},
    roles:{low:{income:-20},office:{income:-10},exec:{income:-10},free:{income:-10}},desc:'工廠外移，基層首當其衝，其他人的加薪和獎金也縮水。'}
];

/* ---------- Chance：唯一需要玩家決定的格子 ---------- */
// stake：選擇後立即支付的金額（可依收入階層不同）；outcomes 依機率擇一。
// 效果欄位：cash（現金）、stakeX（拿回本金的倍數）、salary（永久薪資 %）、delayedSalary、income（暫時收入 %）、
// flatIncome（每季固定額外收入）、fatigue（疲勞）、unemployed（失業季數）、investment、insurance、skip、delayedCash。
const CHANCE_CARDS=[
  {id:'C01',name:'朋友報明牌',desc:'朋友說某檔股票下個月一定漲，問你要不要跟。',options:[
    {label:'投入 5 萬',stake:5,dice:1,outcomes:[{roll:[5,6],stakeX:1.8,text:'真的漲了！賺了八成。'},{roll:[1,4],stakeX:.5,text:'消息是假的，認賠一半出場。'}]},
    {label:'投入 20 萬',stake:20,dice:1,outcomes:[{roll:[4,6],stakeX:1.8,text:'真的漲了！賺了八成。'},{roll:[1,3],stakeX:.5,text:'消息是假的，認賠一半出場。'}]},
    {label:'不跟',stake:0,outcomes:[{p:1,text:'你沒有跟。'}]}]},
  {id:'C02',name:'聽到併購小道消息',desc:'聽說某家公司要被收購，股價會大漲。',options:[
    {label:'買進 10 萬',stake:10,dice:1,outcomes:[{roll:[5,6],stakeX:2,text:'併購成真，股價翻倍。'},{roll:[1,4],stakeX:.5,text:'只是謠言，股價跌回一半。'}]},
    {label:'不相信',stake:0,outcomes:[{p:1,text:'你決定不碰。'}]}]},
  {id:'C03',name:'朋友邀你合夥開店',desc:'朋友想開手搖飲料店，缺一位出資股東。',options:[
    {label:'投資 30 萬',stake:30,dice:1,outcomes:[{roll:[3,6],investment:{name:'飲料店股份',value:30,income:3},text:'生意不錯，每季分紅 3 萬。'},{roll:[1,2],text:'開幕半年就收了，本金全虧。'}]},
    {label:'婉拒',stake:0,outcomes:[{p:1,text:'你婉拒了。'}]}]},
  {id:'C04',name:'進修機會',desc:'報名課程提升能力，短期花錢、長期加薪。',options:[
    {label:{low:'考證照（8 萬）',office:'在職碩士（15 萬）',exec:'EMBA（40 萬）',free:'線上專業課（6 萬）'},stake:{low:8,office:15,exec:40,free:6},
      outcomes:[{p:1,delayedSalary:{after:2,pct:{low:12,office:10,exec:8,free:10}},text:'兩季後完成課程，收入永久提升。'}]},
    {label:'這次先不要',stake:0,outcomes:[{p:1,text:'你決定先不進修。'}]}]},
  {id:'C05',name:'獵頭挖角',desc:'有公司開出更好的條件。自由業則是收到長期合約邀請。',options:[
    {label:{low:'跳槽',office:'跳槽',exec:'跳槽',free:'簽長期合約'},stake:0,dice:1,
      outcomes:{default:[{roll:[3,6],salary:15,text:'新工作順利，薪水永久提高 15%。'},{roll:[1,2],unemployed:1,text:'試用期沒過，失業一季。'}],
        free:[{p:1,flatIncome:{amount:6,rounds:4},text:'未來 4 季每季多 6 萬固定收入。'}]}},
    {label:'留在原地',stake:0,outcomes:[{p:1,text:'你決定不動。'}]}]},
  {id:'C06',name:'直銷說明會',desc:'老同學邀你加入「穩賺不賠」的事業。',options:[
    {label:'加入（6 萬）',stake:6,dice:2,outcomes:[{roll:[11,12],stakeX:4,text:'你是少數真的賺到錢的人。'},{roll:[2,10],text:'貨賣不出去，6 萬全賠。'}]},
    {label:'拒絕',stake:0,outcomes:[{p:1,text:'你看穿了這是老鼠會。'}]}]},
  {id:'C07',name:'加密貨幣暴漲傳聞',desc:'網路上都在說某個幣要上天了。',options:[
    {label:'投入 10 萬',stake:10,dice:2,outcomes:[{roll:[9,12],stakeX:3,text:'真的漲了三倍！'},{roll:[2,8],stakeX:.2,text:'幣價崩盤，只剩兩成。'}]},
    {label:'投入 30 萬',stake:30,dice:2,outcomes:[{roll:[9,12],stakeX:3,text:'真的漲了三倍！'},{roll:[2,8],stakeX:.25,text:'幣價崩盤，只剩兩成五。'}]},
    {label:'不碰',stake:0,outcomes:[{p:1,text:'你沒有跟風。'}]}]},
  {id:'C08',name:'保險業務推銷',desc:'投保後每季繳保費，遇到重病、車禍、火災或在國外就醫時理賠八成。',options:[
    {label:'投保（每季 0.6 萬）',stake:0,outcomes:[{p:1,insurance:true,text:'保單生效。'}]},
    {label:'不需要',stake:0,outcomes:[{p:1,text:'你決定自己承擔風險。'}]}]},
  {id:'C09',name:'急件找上門',desc:'有人臨時需要人手，報酬不錯但很累。',options:[
    {label:'接下來',stake:0,outcomes:[{p:1,cash:{low:2,office:3,exec:8,free:6},fatigue:25,text:'忙了一整季，多賺一筆，但也累壞了。'}]},
    {label:'推掉',stake:0,outcomes:[{p:1,text:'你選擇休息。'}]}]},
  {id:'C10',name:'參加互助會（標會）',desc:'每季繳 3 萬，6 季後一次拿回 22 萬。但會頭可能倒會（加入時暗中擲一顆骰子，擲到 1 就會倒會）。',options:[
    {label:'參加',stake:0,dice:1,hideRoll:true,outcomes:[{roll:[2,6],investment:{name:'互助會',value:0,income:-3,maturity:6,payout:22},text:'你加入了互助會。'},{roll:[1,1],investment:{name:'互助會',value:0,income:-3,maturity:6,payout:0,collapse:true},text:'你加入了互助會。'}]},
    {label:'不參加',stake:0,outcomes:[{p:1,text:'你決定不參加。'}]}]},
  {id:'C11',name:'好友開口借錢',desc:'多年好友急需 10 萬周轉，說半年內一定還。',options:[
    {label:'借他 10 萬',stake:10,dice:1,outcomes:[{roll:[3,6],delayedCash:{after:2,amount:11},text:'朋友半年後還了 11 萬。'},{roll:[1,2],text:'朋友從此聯絡不上。'}]},
    {label:'婉拒',stake:0,outcomes:[{p:1,text:'你婉拒了。'}]}]},
  {id:'C12',name:'預售屋投資',desc:'建商推出預售屋，訂金 50 萬，完工前可轉手。',options:[
    {label:'下訂（50 萬）',stake:50,dice:2,outcomes:[{roll:[7,12],stakeX:1.4,text:'房價上漲，轉手賺四成。'},{roll:[2,6],stakeX:.8,text:'房市冷卻，認賠兩成轉手。'}]},
    {label:'不買',stake:0,outcomes:[{p:1,text:'你沒有出手。'}]}]},
  // 互動卡（移植自企業版 P10 策略聯盟、P14 搶下對手大客戶）：指定對象的選項會依其他玩家展開，對方要回應。
  // 實際規則與數值在下方 INTERACT；這裡的 outcomes 只用來在介面上說明機率。
  {id:'C13',name:'找人合作',interactive:true,desc:'邀請一位玩家合作，對方可以拒絕。答應後擲兩顆骰子，≥ 6 合作順利：雙方收入 +15%，持續 3 季，期間任一方的災難損失由另一方分擔 20%；≤ 5 鬧翻：雙方收入 −10%，持續 2 季。被拒絕可以再邀另一位一次，邀到人的話，拒絕你的人收入 −5%，持續 2 季。',options:[
    {label:'邀請一位玩家合作',invite:true,stake:0,dice:2,outcomes:[{roll:[6,12],text:'對方答應後：合作順利，雙方收入 +15%，持續 3 季。'},{roll:[2,5],text:'對方答應後：鬧翻，雙方收入 −10%，持續 2 季。'}]},
    {label:'自己來',stake:0,outcomes:[{p:1,text:'你決定自己做。'}]}]},
  {id:'C14',name:'搶下對方的大案子',interactive:true,desc:'付 1 萬投標費，搶另一位玩家的案子。擲兩顆骰子，門檻看雙方薪水（4～10），對方可以花 1 萬反制提高門檻；反制後你沒搶到，投標費歸對方。搶到的話 2 季內每季轉走對方薪資的 10%（最多 3 萬）。失業的人沒有案子可搶。搶自己的合作夥伴算背叛：合作立刻結束，對方擲兩顆骰子 ≥ 6 就告贏求償。',options:[
    {label:'指定一位玩家搶案子',steal:true,stake:1,outcomes:[{p:.5,text:'搶到案子。'},{p:.5,text:'沒搶到，投標費拿不回來。'}]},
    {label:'不跟人搶',stake:0,outcomes:[{p:1,text:'你決定不跟人搶。'}]}]}
];

// 互動卡規則。合作：同一時間只能有一個；背叛過的兩人不能再合作。搶案：同一人一次只能被搶一件，結束後 2 季內不能再被選。
const INTERACT={
  alliance:{acceptRoll:6,pct:15,rounds:3,falloutPct:-10,falloutRounds:2,share:.2,declinePct:-5,declineRounds:2,maxInvites:2},
  steal:{fee:1,minTarget:4,maxTarget:10,share:.1,cap:3,rounds:2,counterFee:1,immunity:2},
  lawsuit:{winRoll:6,pct:15}   // 背叛：被背叛方擲兩顆骰子 ≥ 6 勝訴，賠償＝合作剩餘季數 × 15% × 被背叛方平均薪資，案子也要還回來
};

/* ---------- 骰子 ---------- */
// n 顆骰子點數和落在 [lo, hi] 的機率。
function diceOdds(n,lo,hi){let c=0;const t=6**n;for(let i=0;i<t;i++){let sum=0,x=i;for(let k=0;k<n;k++){sum+=x%6+1;x=Math.floor(x/6)}if(sum>=lo&&sum<=hi)c++}return c/t}
const rollText=(n,lo,hi)=>`${n===2?'兩顆骰':'擲'} ${lo===hi?lo:hi===6*n?`≥ ${lo}`:lo===n?`≤ ${hi}`:`${lo}–${hi}`}`;
// 機會卡的結果用 roll:[lo,hi] 標點數範圍；這裡自動補上機率 p 與說明文字，介面與 Bot 照常使用 p。
for(const c of CHANCE_CARDS)for(const o of c.options){
  const lists=Array.isArray(o.outcomes)?[o.outcomes]:Object.values(o.outcomes);
  for(const list of lists)for(const x of list)if(x.roll){x.p=diceOdds(o.dice,...x.roll);x.rollText=rollText(o.dice,...x.roll)}
}
INTERACT.alliance.accept=diceOdds(2,INTERACT.alliance.acceptRoll,12);
INTERACT.lawsuit.win=diceOdds(2,INTERACT.lawsuit.winRoll,12);

/* ---------- 投資類機會卡（C15–C22，和其他機會卡混在同一個牌堆） ---------- */
// 行情：直接用市場卡改動後的景氣成長率，行情係數＝clamp(1 + sens ×（成長率 − 2）, 0.3, 1.8)。
// plans：抽到時可以選的方案（另外都有「不要」）。每種 type 的意思：
//   job   當老闆／換成這份工作（只有 A 工作卡版），收入＝薪資 × 行情；expand：滿 after 季後每季可擲骰 ≥ dice 擴張（現金夠 cost 才能擲，成功才付；收入 +add，最多 max 次）
//   shop  自己的店但不用顧，保留原本工作；income 為每季收入；也可以擴張
//   share 出資入股，每季分紅 income × 行情；flightCut：其他玩家每次搭機出國時抽成
//   rent  收租，每季租金 income × 行情；每季擲兩顆骰子 ≤ vacancyRoll 就空租；house：帳面價值跟著房價走
//   angel 天使投資，滿 after 季後開獎：擲骰 ≤ fail 倒閉、= 6 被併購拿回 winX 倍、其餘繼續經營（每季 keep × 本金 × 行情）
//   etf   定期定額，每季自動扣 amount，價值跟著股價指數漲跌，每季另有 drift 的長期報酬（遊戲的股價指數會回到 100 附近）
//   flat  一次付清，未來 rounds 季每季固定 amount
// 帳面價值計入淨資產；理財階段可以出售（拿回帳面價值）。L06「投資標的被掏空」會讓 share／rent／angel 歸零。
const ASSET_CARDS=[
  {id:'C15',name:'健康滷味',icon:'🍢',asset:true,sens:.04,desc:'巷口的健康滷味排隊排到轉角。你可以拜師學藝自己擺攤，也可以出資當合夥人。小吃生意不太受景氣影響。',plans:[
    {key:'owner',type:'job',label:'拜師學藝，自己擺攤（3 萬）',stake:3,job:{name:'滷味攤攤主',tier:'free',salary:12,living:4.6},expand:{label:'開分店',after:5,dice:4,cost:15,add:5,max:2}},
    {key:'partner',type:'share',label:'出資合夥（12 萬）',stake:12,income:1},
    {key:'small',type:'share',label:'當小股東（3 萬）',stake:3,income:.2}]},
  {id:'C16',name:'網拍賣家',icon:'📦',asset:true,sens:.08,desc:'網購越來越普及。你可以自己囤貨開賣場，也可以入股別人的團隊。電商跟著景氣起伏。',plans:[
    {key:'owner',type:'job',label:'囤貨自己開賣場（5 萬）',stake:5,job:{name:'網拍賣家',tier:'free',salary:11,living:4.4},expand:{label:'做自有品牌',after:4,dice:5,cost:10,add:8,max:1}},
    {key:'partner',type:'share',label:'入股網拍團隊（10 萬）',stake:10,income:.9},
    {key:'small',type:'flat',label:'幫忙代銷（1 萬）',stake:1,amount:.35,rounds:4}]},
  {id:'C17',name:'小套房收租',icon:'🏢',asset:true,sens:.03,desc:'車站旁的小套房要賣。當房東每季收租，房子還會跟著房價增值；但偶爾會遇到奧客或空租。',plans:[
    {key:'partner',type:'rent',label:'付頭期買下來收租（30 萬）',stake:30,income:2.4,vacancyRoll:3,house:true},
    {key:'small',type:'rent',label:'當二房東轉租（2 萬）',stake:2,income:.2,vacancyRoll:3}]},
  {id:'C18',name:'便利商店加盟',icon:'🏪',asset:true,sens:.02,jobsOnly:true,desc:'連鎖便利商店招募加盟主。收入最穩，但 24 小時營業很累人；沒有資金的話，也可以先去上大夜班。',plans:[
    {key:'owner',type:'job',label:'付加盟金當店長（20 萬）',stake:20,job:{name:'加盟店長',tier:'office',salary:18,living:6,fatigue:10}},
    {key:'small',type:'job',label:'去上大夜班（免費）',stake:0,job:{name:'超商大夜班店員',tier:'low',salary:10,living:4.4,fatigue:5}}]},
  {id:'C19',name:'海島民宿',icon:'🏕️',asset:true,sens:.10,desc:'離島觀光正夯。開民宿或入股，都能從旅客身上賺錢：每次有其他玩家搭飛機出國，你就能抽成。觀光最怕景氣不好。',plans:[
    {key:'owner',type:'job',label:'自己開民宿（8 萬）',stake:8,job:{name:'民宿老闆',tier:'free',salary:10,living:4.6,flightCut:1},expand:{label:'加蓋客房',after:5,dice:4,cost:12,add:6,max:1}},
    {key:'partner',type:'share',label:'出資入股（10 萬）',stake:10,income:1,flightCut:.5},
    {key:'small',type:'share',label:'小額入股（2 萬）',stake:2,income:.2}]},
  {id:'C20',name:'天使投資新創',icon:'💡',asset:true,sens:.12,desc:'學長的新創公司在找天使投資人。投資後 4 季開獎：可能倒閉，也可能被大公司併購。開獎前不能賣，也沒有收入。',plans:[
    {key:'partner',type:'angel',label:'天使投資（10 萬）',stake:10,after:4,fail:2,winX:5,keep:.06},
    {key:'small',type:'angel',label:'參加群眾募資（2 萬）',stake:2,after:4,fail:2,winX:3,keep:.06}]},
  {id:'C21',name:'ETF 定期定額',icon:'📈',asset:true,sens:0,desc:'理專推薦你定期定額買 ETF：每季自動扣款，價值跟著股價指數漲跌，長期每季約 1.5% 報酬。隨時可以賣掉停扣。',plans:[
    {key:'partner',type:'etf',label:'每季扣 2 萬（現在先扣第一筆）',stake:2,amount:2,drift:.015},
    {key:'small',type:'etf',label:'每季扣 0.5 萬（現在先扣第一筆）',stake:.5,amount:.5,drift:.015}]},
  {id:'C22',name:'自助洗衣店',icon:'🧺',asset:true,sens:.02,desc:'社區的自助洗衣店要頂讓。不用顧店，可以保留原本的工作，每季穩穩收錢，只是偶爾要去修機器。',plans:[
    {key:'owner',type:'shop',label:'頂下整間店（15 萬）',stake:15,income:2.4,fatigue:5,expand:{label:'開第二家',after:6,dice:3,cost:15,add:2.4,max:1}},
    {key:'partner',type:'share',label:'出資合夥（15 萬）',stake:15,income:1.1},
    {key:'small',type:'share',label:'合買一台機器（3 萬）',stake:3,income:.25}]}
];
// 投資類機會卡的工作方案，給 jobById 查詢（id：卡號-方案，例如 C15-owner）。
const ASSET_JOBS=ASSET_CARDS.flatMap(c=>c.plans.filter(x=>x.type==='job').map(x=>({id:`${c.id}-${x.key}`,icon:c.icon,cond:{},asset:c.id,plan:x.key,
  desc:`來自機會卡「${c.name}」：收入隨行情浮動。`,...x.job})));

/* ---------- Loss：毀滅性打擊 ---------- */
// insured：有保險時的實際損失比例（理賠八成 → 0.2）。
const LOSS_CARDS=[
  {id:'L01',name:'重病住院',cost:20,insurable:true,income:-50,desc:'住院開刀，醫藥費 20 萬，本季收入減半。'},
  {id:'L02',name:'被裁員／案源斷炊',unemployed:{low:2,office:2,exec:1,free:2},desc:'失去收入。基層與上班族可領失業給付（六成薪），高薪專業人士一季內就找到新工作，自由業沒有任何保障。'},
  {id:'L03',name:'遇到詐騙集團',cashPct:30,cap:100,desc:'假投資、真詐騙，存款被騙走三成（最多 100 萬）。'},
  {id:'L04',name:'嚴重車禍',cost:15,insurable:true,skip:true,desc:'修車加醫藥費 15 萬，下一回合無法行動。'},
  {id:'L05',name:'住處火災',cost:{low:10,office:15,exec:25,free:10},insurable:true,desc:'家具家電全毀，住得越好、損失越大。'},
  {id:'L06',name:'投資標的被掏空',wipeInvestments:true,cost:5,desc:'所有投資歸零；沒有投資的人也賠了 5 萬手續費與違約金。'}
];

/* ---------- 經濟與 AI 央行 ---------- */
const ECONOMY={growth:2,inflation:2,unemployment:4,rate:2,stock:100,noise:.6};
const INSURANCE={premium:.6,coverage:.8};
const FATIGUE={none:-20,overtime1:10,overtime2:25,burnout:70,burnoutIncome:-20,restStop:-20};
const OVERTIME={1:{income:15,label:'加班'},2:{income:30,label:'爆肝'}};
const CREDIT={spread:8,limitQuarters:2};
// 規則依優先序檢查，採用第一條符合的；利率調整後冷卻 2 季。
// 謠言類機會卡（C01、C02、C07）期望值刻意設為負：跟風消息長期來看會賠錢。
const CENTRAL_BANK_RULES=[
  {id:'R1',name:'通膨失控',test:'inflation>=4',action:+.5,text:'通膨 ≥ 4% → 升息 0.5 個百分點'},
  {id:'R2',name:'經濟衰退',test:'growth<=-2',action:-.5,text:'成長率 ≤ −2% → 降息 0.5 個百分點'},
  {id:'R3',name:'通膨偏高',test:'inflation>=3',action:+.25,text:'通膨 ≥ 3% → 升息 0.25 個百分點'},
  {id:'R4',name:'失業偏高',test:'unemployment>=6',action:-.25,text:'失業率 ≥ 6% → 降息 0.25 個百分點'},
  {id:'R5',name:'股市崩跌',test:'stockDrop>=20',action:-.25,text:'股市單季跌 ≥ 20% → 降息 0.25 個百分點'},
  {id:'R6',name:'景氣過熱',test:'growth>=4',action:+.25,text:'成長率 ≥ 4% → 升息 0.25 個百分點'},
  {id:'R7',name:'回歸中性',test:'rate>=2.5&&inflation<=2.5',action:-.25,text:'利率 ≥ 2.5% 且通膨 ≤ 2.5% → 降息 0.25 個百分點（通膨退燒後把利率慢慢降回中性的 2%）'}
];
const RATE_BOUNDS=[.125,6];

/* ---------- 預留功能 ---------- */
const PLANNED={
  stock:['個股與 ETF 買賣，價格跟著景氣指數與市場事件波動','股利與除權息','融資融券（槓桿風險）'],
  shop:['保險方案（醫療、意外、產險）','進修課程與證照','代步工具、家電等消費品（影響疲勞或生活費）','理財顧問服務']
};

/* ---------- 國外卡（只在國外路線抽） ---------- */
// 好處比主地圖多，但也有少量更糟的懲罰。cost 為損失；insurable 可用保險減輕；wait 為受困回合。
const ABROAD_CARDS=[
  {id:'A01',name:'海外打工度假',weight:18,cash:8,desc:'在澳洲農場打工一季，存下一筆錢。'},
  {id:'A02',name:'代購賺價差',weight:18,cash:5,desc:'幫朋友代購限定商品，賺了價差。'},
  {id:'A03',name:'簽下海外客戶',weight:12,flatIncome:{amount:4,rounds:4},desc:'談成一個海外長期客戶，未來 4 季每季多 4 萬。'},
  {id:'A04',name:'匯率大好',weight:12,cash:6,desc:'換匯時機剛好，多賺一筆。'},
  {id:'A05',name:'國際研討會被挖角',weight:8,salary:8,desc:'在研討會認識的主管開出加薪條件，薪水永久 +8%。'},
  {id:'A06',name:'海外語言進修',weight:8,salary:5,desc:'語言能力大進步，薪水永久 +5%。'},
  {id:'A07',name:'免稅店失心瘋',weight:6,cost:4,desc:'一不小心刷了 4 萬。'},
  {id:'A08',name:'護照錢包被偷',weight:8,cost:6,desc:'補辦證件加上損失的現金，共 6 萬。'},
  {id:'A09',name:'海外就醫沒有健保',weight:6,cost:20,insurable:true,desc:'急診加住院 20 萬，有保險理賠八成。'},
  {id:'A10',name:'誤入詐騙園區',weight:2,cashPct:50,cap:150,wait:1,desc:'被高薪工作騙去，存款被騙走一半（最多 150 萬），還受困 1 回合。'},
  {id:'A11',name:'班機大延誤',weight:2,fatigue:20,desc:'在機場睡了兩晚，疲勞 +20。'}
];

/* ---------- 景氣改變棋盤 ---------- */
// 依上一季結算的成長率決定景氣狀態：衰退時部分市場格變成災難格；過熱時好運格獎金加成。
const ECON_TILES={
  recession:{label:'衰退',growth:-1.5,flip:[3,21],to:'loss',text:'景氣衰退：第 3、21 格的市場格變成災難格'},
  boom:{label:'過熱',growth:3.5,fortuneMultiplier:1.5,text:'景氣過熱：好運卡的現金（退稅、遺產）×1.5'}
};



// 兩種玩法共用同一套引擎：
//   jobs（A 工作卡版）：所有人從基本工作與學貸開始，靠工作卡換工作，淨資產先到目標者獲勝。
//   roles（B 角色版）：開局選四種角色之一，各有收入、負債與勝利目標，沒有工作卡。
// 天命卡、家鄉、買車與高速公路、機場與國外、合作／搶案子、景氣改變棋盤兩版都有。
const VARIANTS={jobs:{label:'工作卡版',short:'A'},roles:{label:'角色版',short:'B'}};
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const round2=n=>Math.round((n+Number.EPSILON)*100)/100;
const tierById=id=>TIERS.find(r=>r.id===id);
const roleById=id=>ROLES.find(r=>r.id===id);
const jobById=id=>id?JOBS.find(j=>j.id===id)??ASSET_JOBS.find(j=>j.id===id):BASE_JOB;
// 角色版沒有工作卡：把角色當成一份固定的「工作」，收入、生活費與階層都來自角色。
const roleJob=r=>({id:`R-${r.id}`,name:r.title,icon:r.icon,tier:r.id,salary:r.salary,living:r.living,bonusMonths:r.bonusMonths,desc:r.story,role:true});
const jobOf=p=>p.variant==='roles'?roleJob(roleById(p.roleId)):jobById(p.jobId);
const destinyById=id=>DESTINIES.find(d=>d.id===id);
// 天命卡：開局那張（destinyId）加上好運卡「天命加持」多抽的（extraDestinies）都有效。
const hasDestiny=(p,id)=>p.destinyId===id||!!p.extraDestinies?.includes(id);
const destinyIds=p=>[p.destinyId,...(p.extraDestinies??[])].filter(Boolean);
const DR=DESTINY_RULES;
// 天命的覺醒進度與狀態跟著卡片存在玩家身上（交換人生時一起交換）。
const destinyState=(p,id)=>((p.destinyState??={})[id]??={progress:0,awakened:false});
const awakened=(p,id)=>hasDestiny(p,id)&&!!p.destinyState?.[id]?.awakened;
function destinyStatus(p,id){const d=destinyById(id),st=p.destinyState?.[id]??{};return {need:d.awaken.need,progress:Math.min(st.progress||0,d.awaken.need),awakened:!!st.awakened}}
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
const burnoutOf=p=>awakened(p,'D04')?DR.D04.burnout:FATIGUE.burnout;
// 手牌上限：消息靈通 +1（覺醒後 +2）。
const handLimit=p=>HAND_LIMIT+(hasDestiny(p,'D13')?awakened(p,'D13')?DR.D13.awakenedHand:DR.D13.hand:0);
// 手牌是不是明牌（消息靈通還沒覺醒）。
const openHand=p=>hasDestiny(p,'D13')&&!awakened(p,'D13');
// 生活費倍數：勤儉持家打折、人脈王紅白帖。
function livingFactor(p){
  let pct=0;
  if(hasDestiny(p,'D06'))pct+=awakened(p,'D06')?DR.D06.awakenedLiving:DR.D06.living;
  return 1+pct/100;
}
// 賭徒狂熱：這一把要押多少。
function gambleStake(p){const st=destinyState(p,'D11');return round2((awakened(p,'D11')?st.base:st.mult??DR.D11.base)*baseSalary(p))}
const cardById=id=>[...FORTUNE_CARDS,...MARKET_EVENTS,...CHANCE_CARDS,...LOSS_CARDS,...JOBS,...ABROAD_CARDS,...ASSET_CARDS].find(c=>c.id===id);
const isAssetCard=card=>!!card?.asset;
const isJobCard=card=>!!card&&card.id.startsWith('J');
// 階層相關數值：可以是數字，或 {low:..,office:..,exec:..,free:..,default:..}
const val=(x,tier)=>x!==null&&typeof x==='object'&&!Array.isArray(x)?(x[tier]??x.default??0):x??0;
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
const money=n=>`${round2(n).toLocaleString('zh-TW',{maximumFractionDigits:2})} 萬`;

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
const roller=state=>state.phase==='dice'&&state.pendingRoll?playerById(state,state.pendingRoll.playerId):null;
function rollPending(state,playerId,forced){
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
function economyRegime(state){
  const g=state.economy.growth;
  return g<=ECON_TILES.recession.growth?'recession':g>=ECON_TILES.boom.growth?'boom':'normal';
}

/* ---------- 地圖 ---------- */
const TRACKS={main:BOARD,highway:HIGHWAY.tiles,abroad:ABROAD.tiles};
// 這一格目前實際的類型（主地圖衰退時，部分市場格會變成災難格）。
function tileAt(track,i,state){
  const tile=TRACKS[track][i];
  if(state&&track==='main'&&tile.type==='market'&&economyRegime(state)==='recession'&&ECON_TILES.recession.flip.includes(i))return {...tile,type:ECON_TILES.recession.to,flipped:true};
  return tile;
}
const tileType=(state,i,track='main')=>tileAt(track,i,state).type;
const tileFlipped=(state,i,track='main')=>!!tileAt(track,i,state).flipped;
const nodeKey=n=>`${n.t}-${n.i}`;
const TILE_NAMES={home:'家鄉',fortune:'好運',lottery:'彩券行',market:'市場',chance:'機會',loss:'災難',airport:'機場',ramp:'交流道',toll:'收費站',arrival:'入境',abroad:'國外',return:'回國',exit:'出口'};
function tileLabel(track,i,state){if(typeof track==='number'){state=i;i=track;track='main'}const t=tileAt(track,i,state).type;return `${track==='highway'?'高速公路·':track==='abroad'?'國外·':''}${TILE_NAMES[t]}`}
function nextNode(n,p){
  if(n.t==='main'){if(n.i===HIGHWAY.from&&p.owns.car&&p.useHighway)return {t:'highway',i:0};return {t:'main',i:(n.i+1)%BOARD.length}}
  if(n.t==='highway')return n.i<HIGHWAY.tiles.length-1?{t:'highway',i:n.i+1}:{t:'main',i:HIGHWAY.to};
  return {t:'abroad',i:Math.min(n.i+1,ABROAD.tiles.length-1)};
}
// 從玩家目前位置走 steps 步的路徑（不含起點）；在國外走到「回國」就停。
function movementPath(p,steps){
  const path=[];let n={t:p.track,i:p.position};
  for(let k=0;k<steps;k++){n=nextNode(n,p);path.push(n);if(n.t==='abroad'&&tileAt('abroad',n.i).type==='return')break}
  return path;
}

/* ---------- 建立對局 ---------- */
// variant：'jobs'（A 工作卡版）或 'roles'（B 角色版，每位玩家要給 roleId）。
// dealDestinies=true 時直接發完天命卡（模擬與測試用）；否則對局從「抽天命卡」階段開始，每位玩家輪流自己抽。
// autoDice=true 時擲骰直接結算（模擬與測試用）；否則每次擲骰都進入 dice 階段，等玩家自己按。
function createGame({players,seed=Date.now(),maxRounds=24,dealDestinies=false,variant='jobs',autoDice=false}){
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
function destinyOffer(state){
  if(state.phase!=='destiny')return null;
  const p=current(state);
  if(!state.destinyOffer||state.destinyOffer.playerId!==p.id)offerDestinies(state);
  return state.destinyOffer;
}
// 開局：目前玩家從翻開的 3 張裡選 1 張（沒給 pickId 就選第一張），沒選的放回牌堆底；
// 接著輪到下一位還沒有天命的玩家；全部選完後開始第一季。
// 測試可以指定還在牌堆裡的卡。
function drawDestiny(state,pickId){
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
const totalDebt=p=>round2(p.debts.reduce((s,d)=>s+d.balance,0));
const netWorth=p=>round2(p.cash+p.investments.reduce((s,x)=>s+(x.value||0),0)+(p.assets??[]).reduce((s,x)=>s+(x.value||0),0)+(p.carValue||0)-totalDebt(p));
function debtRate(state,d){
  if(d.type==='mortgage'&&d.variable)return round2(state.economy.rate+.6);
  if(d.type==='credit')return round2(state.economy.rate+CREDIT.spread);
  return d.rate;
}
// 每筆負債本季要繳多少：至少繳清利息（利率上升時月付金不夠付利息，差額也要付），最多繳到還清。
// 預估（computeQuarter）與季結算都用這一個函式，避免「畫面扣的錢」和「實際扣的錢」不一樣。
function debtDue(state,d){const interest=round2(d.balance*debtRate(state,d)/400);return {interest,pay:round2(Math.min(d.balance+interest,Math.max(d.payment,interest)))}}
function quarterlyPayments(state,p){return round2(p.debts.reduce((s,d)=>s+debtDue(state,d).pay,0))}
const baseSalary=p=>round2(jobOf(p).salary*p.salaryFactor);
function creditLimit(p){return round2(jobOf(p).salary*CREDIT.limitQuarters)}
function creditUsed(p){return round2(p.debts.filter(d=>d.type==='credit').reduce((s,d)=>s+d.balance,0))}
function annuity(principal,annualRate,quarters){const r=annualRate/400;return r===0?principal/quarters:principal*r/(1-(1+r)**-quarters)}
function marketPct(state,tier,key){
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
function assetFactor(state,card){
  if(typeof card==='string')card=cardById(card);
  return round2(clamp(1+(card?.sens||0)*(state.economy.growth-ECONOMY.growth),.3,1.8));
}
// B 角色版沒有老闆選項（當老闆、頂店）與工作方案。
const planAvailable=(variant,plan)=>variant==='jobs'||(plan.key!=='owner'&&plan.type!=='job');
const assetPlan=(cardId,key)=>cardById(cardId)?.plans?.find(x=>x.key===key)??null;
const playerAssets=p=>p.assets??(p.assets=[]);
// 老闆的事業（type job）：同一時間只會有一個，就是目前的工作。
const ownedBusiness=p=>(p.assets??[]).find(a=>a.type==='job')||null;
// 每季收入（不含當老闆的薪資，那部分在薪資裡算）。
function assetIncome(state,a){
  const f=assetFactor(state,a.cardId),plan=assetPlan(a.cardId,a.key),add=(plan?.expand?.add||0)*(a.level||0);
  if(a.type==='share')return round2(a.income*f);
  if(a.type==='shop')return round2((a.income+add)*f);
  if(a.type==='rent')return a.vacantRound===state.round?0:round2(a.income*f);
  if(a.type==='angel')return a.opened==='run'?round2((a.face??a.cost)*plan.keep*f):0;
  return 0;
}
// 帳面價值（計入淨資產；出售時拿回這個金額）。
function assetValue(state,a){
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
function expandInfo(state,p,a){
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
function assetPlanText(card,plan){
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
function expandAsset(state,playerId,assetId,forced){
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
function sellAsset(state,playerId,assetId){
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
function computeQuarter(state,p,{random=null}={}){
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
function effectiveReels(p,reels){
  if(p.track==='abroad')return [reels[0],0];
  return p.owns.car?reels.map(v=>CAR.boost[v]??v):[...reels];
}
function rollDice(state,forced){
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
const heldJobIds=state=>state.players.flatMap(p=>[p.jobId,p.training?.jobId]).filter(Boolean);
// 機會牌堆：工作卡版混入還沒被人拿走的工作卡；角色版只有機會卡。
function chanceDeck(state){
  if(state.variant==='roles')return [...CHANCE_CARDS,...ASSET_CARDS.filter(c=>!c.jobsOnly)];
  const held=new Set(heldJobIds(state));return [...CHANCE_CARDS,...JOBS.filter(j=>!held.has(j.id)),...ASSET_CARDS];
}
const drawChanceCard=state=>{const deck=chanceDeck(state);return deck[Math.floor(nextRandom(state)*deck.length)]};
function drawEvent(state,forcedId){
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
function activeAlliance(state,p){return p.effects.find(x=>x.source==='C13'&&x.until>=state.round)||null}
const allied=(state,a,b)=>activeAlliance(state,a)?.partnerId===b.id;
const beingRobbed=(state,t)=>t.flatIncomes.some(x=>x.label==='被搶走的案子'&&x.until>=state.round);
// 搶案成功率：自己的平均薪資 ÷（自己＋對方），限制在 20%～80%；
// 天命卡「人脈王」再 +15 個百分點。
// 搶案：擲兩顆骰子 ≥ 門檻才搶到。門檻依雙方薪水換算（自己的薪水佔比越高，門檻越低，4～10）；
// 天命卡「人脈王」門檻 −1；對方反制時門檻提高到成功率約減半。
const nearestTarget=(chance,lo,hi)=>{let best=lo;for(let t=lo;t<=hi;t++)if(Math.abs(diceOdds(2,t,12)-chance)<Math.abs(diceOdds(2,best,12)-chance))best=t;return best};
function stealTarget(p,t){const S=INTERACT.steal,ratio=baseSalary(p)/(baseSalary(p)+baseSalary(t));return nearestTarget(ratio,S.minTarget,S.maxTarget)-(hasDestiny(p,'D05')?DR.D05.stealCut:0)}
const counterTarget=target=>nearestTarget(diceOdds(2,target,12)/2,target+1,12);
function stealChance(p,t){return round2(diceOdds(2,stealTarget(p,t),12))}
const stealAmount=t=>round2(Math.min(INTERACT.steal.cap,baseSalary(t)*INTERACT.steal.share));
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
const responder=state=>state.phase==='respond'&&state.pendingResponse?playerById(state,state.pendingResponse.targetId):null;
function respondOptions(state){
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
function respond(state,playerId,yes){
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
function ticketPrice(state,p){
  const job=jobOf(p);
  if(job.perk==='flyFree'||hasDestiny(p,'D07'))return 0;
  return round2(ABROAD.ticket*state.economy.priceLevel*(job.perk==='flyHalf'?.5:1));
}
function jobConditionText(job){
  const c=job.cond||{},bits=[];
  if(c.car)bits.push('需要有車');
  if(c.cost)bits.push(`付 ${c.cost} 萬學費`);
  if(c.wait)bits.push(`停留 ${c.wait} 回合後擲骰 ≥ ${c.dice}`);
  else if(c.dice)bits.push(`當場擲骰 ≥ ${c.dice}`);
  return bits.length?bits.join('、'):'無條件';
}
// 選項清單。互動卡的選項會依其他（未破產的）玩家展開成多個；不能選的對象會附上原因。
function chanceOptions(state,p,card){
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
function examTarget(p,job){return {need:job.cond.dice,bonus:(hasDestiny(p,'D11')?DR.D11.dice:0)}}
function setJob(state,p,jobId){
  const job=jobById(jobId);
  closeBusiness(state,p);
  p.jobId=jobId;p.roleId=job.tier;p.stats.jobs.push(jobId);
  say(state,`${p.name}成為「${job.name}」，每季薪水 ${money(job.salary)}。`);
}
function resolveChoice(state,playerId,index){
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
function takeExam(state,forced){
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
function lotteryOptions(state,p){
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
function fortuneOptions(state,p,card){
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
function handCardBlock(state,p,x){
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
function useHandCard(state,playerId,handId,arg={}){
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
function setOvertime(state,playerId,level){const p=requireManage(state,playerId);if(![0,1,2].includes(level))throw Error('加班程度無效。');p.overtime=level}
function setHighway(state,playerId,on){const p=playerById(state,playerId);if(!p)throw Error('找不到玩家。');p.useHighway=!!on}
function repayDebt(state,playerId,debtId,amount){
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
function borrow(state,playerId,amount){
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
function carOffer(state,p){
  const price=round2(state.economy.carPrice*(hasDestiny(p,'D08')?DR.D08.discount:1)),down=round2(price*CAR.downPct/100),loan=round2(price-down);
  const payment=round2(annuity(loan,CAR.rate,CAR.quarters)),dsr=round2(100*(quarterlyPayments(state,p)+payment)/Math.max(1,baseSalary(p)));
  return {price,down,loan,payment,dsr,cashOk:!p.owns.car&&p.cash>=price,loanOk:!p.owns.car&&p.cash>=down&&dsr<=50};
}
function buyCar(state,playerId,mode){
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
function housePlan(state,p){
  const price=state.economy.housePrice,down=round2(price*.3),loan=round2(price-down);
  const newPayment=round2(annuity(loan,state.economy.rate+.6,120));
  const dsr=round2(100*(quarterlyPayments(state,p)+newPayment)/Math.max(1,baseSalary(p)));
  return {price,down,loan,newPayment,dsr,ok:p.cash>=down&&dsr<=roleById('exec').goal.dsr};
}
function canBuyHouse(state,p){return p.variant==='roles'&&roleById(p.roleId)?.goal.type==='house'?housePlan(state,p):{ok:false}}
function buyHouse(state,playerId){
  const p=requireManage(state,playerId),h=canBuyHouse(state,p);
  if(!h.ok)throw Error('頭期款不足，或銀行核貸條件（月付 ≤ 收入 50%）未達成。');
  p.cash=round2(p.cash-h.down);p.owns.house=true;
  p.debts.push({id:'mortgage-new',type:'mortgage',name:'新屋房貸',balance:h.loan,rate:0,payment:h.newPayment,variable:true});
  say(state,`${p.name}付了頭期款 ${money(h.down)}，買下 ${money(h.price)} 的房子！`);
  win(state,[p],'goal');
}

/* ---------- 勝利判定 ---------- */
function goalText(p){return p.variant==='roles'?roleById(p.roleId).goal.text:GOAL.text}
function goalProgress(state,p){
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

function endTurn(state){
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
function settleRound(state){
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
function evaluateCentralBank(state,snap){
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

function exportGame(state){return JSON.stringify(state,null,2)}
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
function importGame(json){const s=JSON.parse(migrateIds(json));if(s.version!==4||s.game!=='life'||!VARIANTS[s.variant]||!Array.isArray(s.players)||!s.economy)throw Error('存檔格式不正確（舊版存檔請開新遊戲）。');return migrateState(s)}


// 電腦玩家（Bot）。介面、連線版與模擬共用同一套決策，兩種玩法（工作卡版／角色版）都適用。
// 低：幾乎隨機，或只偏好一種選擇（隨機派／賭徒／保守派）
// 中：想照最佳策略走，但估算有誤差、常常失誤
// 高：幾乎不失誤地執行最佳策略

const BOT_LEVELS={
  low:{label:'低',desc:'幾乎隨機，或只偏好一種選擇'},
  mid:{label:'中',desc:'想照最佳策略走，但經常失誤'},
  high:{label:'高',desc:'幾乎不失誤地執行最佳策略'}
};
const LOW_STYLES={
  random:{label:'隨機派',desc:'所有選擇都隨機'},
  gambler:{label:'賭徒',desc:'永遠押最大、天天爆肝、從不提前還款'},
  cautious:{label:'保守派',desc:'從不冒險、從不加班、有錢就還債'}
};
const MID={randomChoice:.3,evNoise:.6,overtimeSlip:.35,forgetRepay:.4,forgetBuy:.25};
const HIGH={slip:.03};
// 一回合不能移動，約等於少抽一次卡的價值（萬元，粗估）。
const TURN_VALUE=2.5;
// 估值的時間範圍：剩餘季數，但最多看 16 季（多數對局在那之前就分出勝負）。
const horizon=s=>Math.max(1,Math.min(16,s.maxRounds-s.round));
const role=p=>p.variant==='roles'?roleById(p.roleId):null;
// 角色版的自由業目標是「連續高收入」，所以收入成長的價值加倍。
const incomeWeight=p=>role(p)?.goal.type==='streak'?2:1;

function makeBot(level,rng=Math.random){
  if(!BOT_LEVELS[level])return null;
  if(level==='low'){const styles=Object.keys(LOW_STYLES);return {level,style:styles[Math.floor(rng()*styles.length)]}}
  return {level};
}
function botLabel(bot){if(!bot)return '';return `Bot·${BOT_LEVELS[bot.level].label}${bot.style?`（${LOW_STYLES[bot.style].label}）`:''}`}

/* ---------- 估值 ---------- */
function outcomeValue(s,p,o,stake){
  const left=horizon(s),v=x=>val(x,p.roleId),pay=baseSalary(p),w=incomeWeight(p);
  let x=0;
  if(o.cash)x+=v(o.cash);
  if(o.stakeX)x+=stake*o.stakeX;
  if(o.salary)x+=pay*v(o.salary)/100*left*w;
  if(o.delayedSalary)x+=pay*v(o.delayedSalary.pct)/100*Math.max(0,left-o.delayedSalary.after)*w;
  if(o.flatIncome)x+=o.flatIncome.amount*Math.min(left,o.flatIncome.rounds)*w;
  if(o.unemployed)x-=pay*o.unemployed*(w>1?3:1);
  if(o.fatigue)x-=p.fatigue+o.fatigue>=70?pay*.2:0;
  if(o.investment){const i=o.investment;x+=i.maturity?(i.payout+i.income*i.maturity):(i.income*left+i.value*.5)}
  if(o.insurance)x+=left*.2;
  if(o.delayedCash)x+=o.delayedCash.amount;
  if(o.asset)x+=assetPlanValue(s,p,o.asset);
  return x;
}
// 資產卡方案的價值（含拿回的帳面價值；optionEV 會再扣掉本金）。
const fatigueCost=(pay,f)=>f?pay*.15*f/30:0;
function assetPlanValue(s,p,{cardId,key}){
  const plan=assetPlan(cardId,key),f=assetFactor(s,cardId),left=horizon(s),w=incomeWeight(p),x=plan.expand;
  const expandV=x?.6*Math.max(0,x.add*f*(left-x.after-1)-x.cost*.5):0;
  if(plan.type==='job'){
    const nj=jobById(`${cardId}-${key}`),cur=jobOf(p),pay=nj.salary*p.salaryFactor*f;
    const curNet=jobNet(p,cur)*(cur.asset?assetFactor(s,cur.asset):1);
    const newNet=pay-nj.living-fatigueCost(pay,nj.fatigue);
    return (newNet-curNet)*left*w+expandV+(nj.flightCut||0)*left*.3;
  }
  if(plan.type==='shop')return plan.income*f*left*w-fatigueCost(baseSalary(p),plan.fatigue)*left+plan.stake*f*.9+expandV;
  if(plan.type==='share')return plan.income*f*left*w+plan.stake*f+(plan.flightCut||0)*left*.3;
  if(plan.type==='rent')return plan.income*f*(1-diceOdds(2,2,plan.vacancyRoll))*left*w+plan.stake;
  if(plan.type==='angel'){
    if(left<=plan.after)return plan.stake;
    const run=(5-plan.fail)/6;
    return run*(plan.stake*f+plan.stake*plan.keep*f*(left-plan.after))+plan.stake*plan.winX/6;
  }
  if(plan.type==='etf'){
    if(computeQuarter(s,p).net<plan.amount+1)return -1e6;   // 每季扣款會讓現金流變負，不參加
    return plan.stake*(1+plan.drift)**left+plan.amount*plan.drift*left*left/2;
  }
  if(plan.type==='flat')return plan.amount*Math.min(left,plan.rounds)*w;
  return 0;
}
// 合作的期望值（對自己）：答應機率 × [順利 × 收入加成 − 鬧翻 × 收入減少]。
function allianceValue(s,p,acceptP=.75){
  const A=INTERACT.alliance,left=horizon(s),pay=baseSalary(p);
  return acceptP*(A.accept*pay*A.pct/100*Math.min(left,A.rounds)-(1-A.accept)*pay*-A.falloutPct/100*Math.min(left,A.falloutRounds))*incomeWeight(p);
}
// 搶案的期望值：成功率（預估對方有一半機會反制）× 兩季收入 − 投標費；搶合作夥伴還要扣掉官司與失去的合作。
function stealValue(s,p,o){
  const S=INTERACT.steal,L=INTERACT.lawsuit,left=horizon(s),w=incomeWeight(p);
  const chance=o.chance*.75;
  let x=chance*o.amount*Math.min(left,S.rounds)*w-S.fee;
  if(o.betray){
    const t=s.players.find(q=>q.id===o.targetId),ally=activeAlliance(s,p),rest=Math.max(0,ally.until-s.round+1);
    x-=L.win*(rest*L.pct/100*baseSalary(t)+chance*o.amount*S.rounds)+baseSalary(p)*INTERACT.alliance.pct/100*rest*w;
  }
  return x;
}
const optionEV=(s,p,o)=>o.kind==='invite'?allianceValue(s,p):o.kind==='steal'?stealValue(s,p,o):o.outcomes.reduce((t,out)=>t+out.p*outcomeValue(s,p,out,o.stake),0)-o.stake;
// 每季淨收入（薪水－生活費）的估計，用來比較工作。
function jobNet(p,job){
  const pay=job.salary*p.salaryFactor;
  let net=pay-job.living;
  if(job.fatigue)net-=pay*.15;          // 爆肝：等於失去加班的空間
  if(job.skipRoll)net-=job.skipRoll/6*TURN_VALUE;
  return net;
}
function jobValue(s,p,job){
  const c=job.cond||{},{need,bonus}=c.dice?examTarget(p,job):{need:0,bonus:0};
  const prob=c.dice?Math.max(0,Math.min(1,(7-(need-bonus))/6)):1;
  const wait=c.wait||0;
  const gain=jobNet(p,job)-jobNet(p,jobOf(p));
  return prob*gain*Math.max(0,horizon(s)-wait-(c.wait?1:0))-(c.cost||0)-wait*TURN_VALUE;
}
// 國外一趟：約停 2 次國外格；扣掉不在主地圖的機會成本。
function abroadCardValue(s,p,card){
  const left=horizon(s),pay=baseSalary(p);
  let x=card.cash||0;
  if(card.flatIncome)x+=card.flatIncome.amount*Math.min(left,card.flatIncome.rounds);
  if(card.salary)x+=pay*card.salary/100*left;
  if(card.cost)x-=card.cost*(card.insurable&&p.insured?1-INSURANCE.coverage:1);
  if(card.cashPct)x-=Math.min(card.cap??Infinity,Math.max(0,p.cash)*card.cashPct/100);
  if(card.wait)x-=card.wait*TURN_VALUE;
  if(card.fatigue)x-=p.fatigue+card.fatigue>=70?pay*.2:0;
  return x;
}
function tripValue(s,p){
  const w=ABROAD_CARDS.reduce((t,c)=>t+c.weight,0);
  const ev=ABROAD_CARDS.reduce((t,c)=>t+c.weight*abroadCardValue(s,p,c),0)/w;
  return 2*ev-2*TURN_VALUE;
}
const risky=o=>o.outcomes.length>1||o.outcomes.some(x=>x.unemployed||x.fatigue);
const pick=(rng,items)=>items[Math.floor(rng()*items.length)];
const bufferOf=p=>jobOf(p).living*1.5;
const playerOf=(s,id)=>s.players.find(x=>x.id===id);

/* ---------- 選擇（機會卡、工作卡、機場） ---------- */
function botChoice(s,p,rng=Math.random){
  const bot=p.bot||{level:'high'},pc=s.pendingChoice,card=pc.cardId?cardById(pc.cardId):null;
  const all=chanceOptions(s,p,card),opts=all.filter(o=>o.affordable),key=k=>opts.find(o=>o.key===k);
  if(pc.kind==='lottery')return lotteryChoice(s,p,opts,bot,rng);
  if(pc.kind==='gamble'){
    // 賭徒狂熱：被迫時隨便押；覺醒後只有低難度的賭徒派還會繼續賭。
    const skip=key('skip');
    if(skip&&!(bot.level==='low'&&bot.style!=='cautious'&&rng()<.6))return skip.index;
    return (rng()<.5?key('big'):key('small')).index;
  }
  if(pc.kind==='pick')return pickChoice(s,p,opts,bot,rng);
  if(pc.kind==='fortune')return fortuneChoice(s,p,card,opts,bot,rng);
  if(pc.kind==='ward'){
    if(bot.level==='low')return (bot.style==='random'?pick(rng,opts):key(bot.style==='gambler'?'accept':'ward')).index;
    const loss=lossValue(s,p,card);
    return (loss>=(bot.level==='mid'?2+rng()*4:3)?key('ward'):key('accept')).index;
  }
  if(pc.kind==='airport'){
    const fly=key('fly');if(!fly)return key('stay').index;
    if(bot.level==='low')return bot.style==='gambler'?fly.index:bot.style==='cautious'?key('stay').index:pick(rng,opts).index;
    if(bot.level==='mid'&&rng()<MID.randomChoice)return pick(rng,opts).index;
    // 工作卡版還在找好工作時，出國會錯過家鄉的工作卡。
    if(p.variant!=='roles'&&jobOf(p).salary<20&&!p.training)return key('stay').index;
    let v=tripValue(s,p)-fly.stake;
    if(bot.level==='mid')v+=(rng()*2-1)*MID.evNoise*6;
    return v>0&&p.cash-fly.stake>=bufferOf(p)?fly.index:key('stay').index;
  }
  if(isJobCard(card)){
    const take=key('take'),redraw=key('redraw'),pass=key('pass');
    if(bot.level==='low'){
      if(bot.style==='gambler')return (take??redraw??pass).index;
      if(bot.style==='cautious')return (take&&!card.cond?.cost&&!card.cond?.wait&&card.salary>jobOf(p).salary?take:pass).index;
      return pick(rng,opts).index;
    }
    if(bot.level==='mid'&&rng()<MID.randomChoice)return pick(rng,opts).index;
    let v=take?jobValue(s,p,card):-Infinity;
    if(take&&card.cond?.cost&&p.cash-card.cond.cost<bufferOf(p)&&bot.level==='high')v=-Infinity;
    if(bot.level==='mid'&&Number.isFinite(v))v=v*(1+(rng()*2-1)*MID.evNoise);
    if(bot.level==='high'&&rng()<HIGH.slip)return pick(rng,opts).index;
    if(v>0)return take.index;
    return (redraw??pass).index;
  }
  if(bot.level==='low'){
    if(bot.style==='gambler')return [...opts].sort((a,b)=>b.stake-a.stake||Number(risky(b))-Number(risky(a))||a.index-b.index)[0].index;
    if(bot.style==='cautious')return [...opts].sort((a,b)=>a.stake-b.stake||Number(risky(a))-Number(risky(b))||Number(b.outcomes.some(x=>x.insurance))-Number(a.outcomes.some(x=>x.insurance)))[0].index;
    return pick(rng,opts).index;
  }
  if(bot.level==='mid'&&rng()<MID.randomChoice)return pick(rng,opts).index;
  const buffer=bufferOf(p);
  let best=null;
  for(const o of opts){
    if(bot.level==='high'&&o.stake>0&&p.cash-o.stake<buffer)continue;
    let ev=optionEV(s,p,o);
    // 合作找目標進度最低的人，避免幫到領先者；搶案優先搶領先者。
    if(o.kind==='invite')ev-=.01*goalProgress(s,playerOf(s,o.targetId));
    if(o.kind==='steal')ev+=.01*goalProgress(s,playerOf(s,o.targetId));
    if(bot.level==='mid')ev=ev*(1+(rng()*2-1)*MID.evNoise)+(rng()*2-1)*MID.evNoise*Math.max(2,o.stake);
    if(!best||ev>best.ev)best={o,ev};
  }
  if(bot.level==='high'&&rng()<HIGH.slip)return pick(rng,opts).index;
  return (best?.ev>0?best.o:opts.find(o=>o.stake===0)??opts.at(-1)).index;
}

// 抽 N 選 1（人脈王、消息靈通、旅行家）：估每張卡的價值挑最高的。
function pickValue(s,p,cardId){
  const card=cardById(cardId),kind=s.pendingChoice?.drawKind;
  if(kind==='abroad')return abroadCardValue(s,p,card);
  if(kind==='fortune'){
    if(card.kind==='hold')return handValue(s,p,card.id);
    if(card.cash)return val(card.cash,p.roleId);
    if(card.cashAll)return card.cashAll;
    if(card.id==='F02')return 4;
    return 1;
  }
  // 機會卡：暫時把待選的卡當成抽到的卡，算最好的選項期望值。
  const saved=s.pendingChoice;
  s.pendingChoice={kind:isJobCard(card)?'job':'chance',cardId,playerId:p.id};
  try{
    if(isJobCard(card))return Math.max(0,jobValue(s,p,card));
    // 用自己真的會選的那個選項估值（和平常抽到時的決策一致，不會專挑高風險的卡）。
    const opts=chanceOptions(s,p,card),i=botChoice(s,p,()=>.5),o=opts[i];
    return o?optionEV(s,p,o):0;
  } catch{return 0}
  finally{s.pendingChoice=saved}
}
function pickChoice(s,p,opts,bot,rng){
  if(bot.level==='low')return pick(rng,opts).index;
  let best=null;
  for(const o of opts){let v=pickValue(s,p,o.cardId);if(bot.level==='mid')v+=(rng()*2-1)*MID.evNoise*4;if(!best||v>best.v)best={o,v}}
  return best.o.index;
}
// 天命卡三選一：粗估每張的強弱，再看自己的處境加減分。
const DESTINY_PICK={D01:1,D02:1,D04:1,D05:1,D06:1.05,D07:.95,D08:1,D09:1,D10:1,D11:.95,D12:1,D13:1};
function destinyPickValue(s,p,id){
  let v=DESTINY_PICK[id]??1;
  const r=p.variant==='roles'?roleById(p.roleId):null;
  if(id==='D08'&&r?.goal.type==='car')v+=.15;
  if(id==='D09'&&!p.debts.some(d=>d.type==='student'))v-=.05;
  if(id==='D11'&&p.bot?.style==='gambler')v+=.5;
  if(id==='D11'&&p.bot?.style==='cautious')v-=.5;
  return v;
}
function botDestinyPick(s,p,rng=Math.random){
  const opts=destinyOffer(s)?.options??[];
  if(!opts.length)return undefined;
  const bot=p.bot||{level:'high'};
  if(bot.level==='low'&&bot.style==='random')return pick(rng,opts);
  let best=null;
  for(const id of opts){let v=destinyPickValue(s,p,id)+(bot.level==='high'?0:(rng()*2-1)*(bot.level==='mid'?.1:.3));if(!best||v>best.v)best={id,v}}
  return best.id;
}
/* ---------- 彩券、好運卡與手牌 ---------- */
// 每張彩券的期望獎金：頭獎 1/216 × 彩金＋二獎 5/216 ×＋三獎 24/216 ×。
const lotteryEV=s=>((s.lottery?.pool??LOTTERY.start)+5*LOTTERY.second+24*LOTTERY.third)/216;
function lotteryChoice(s,p,opts,bot,rng){
  const most=opts.at(-1),cash=p.cash,buffer=bufferOf(p);
  const upTo=n=>opts.filter(o=>o.tickets<=n).at(-1);
  if(bot.level==='low'){
    if(bot.style==='gambler')return upTo(Math.floor(Math.max(0,cash-1)/LOTTERY.price)).index;
    if(bot.style==='cautious')return opts[0].index;
    return rng()<.5?opts[0].index:pick(rng,opts).index;
  }
  // 中：偶爾手癢買一兩張；高：只有彩金高到期望值超過票價才買。
  if(bot.level==='mid'&&rng()<.25)return upTo(1+Math.floor(rng()*2)).index;
  if(lotteryEV(s)<=LOTTERY.price)return opts[0].index;
  return upTo(Math.floor(Math.max(0,cash-buffer*2)/LOTTERY.price)).index;
}
// 手牌的粗估價值（萬元），用來決定手牌滿時丟哪張。
function handValue(s,p,cardId){
  if(cardId==='F04')return Math.max(1,tripValue(s,p)+ticketPrice(s,p));
  if(cardId==='F05')return 6;
  if(cardId==='F06')return 3;
  if(cardId==='F01')return 3;
  if(cardId==='F07')return 3*lotteryEV(s);
  if(cardId==='F08')return 2;
  if(cardId==='F10')return p.fatigue>=40?4:2;
  return 1;
}
function fortuneChoice(s,p,card,opts,bot,rng){
  if(opts.length===1)return opts[0].index;
  if(bot.level==='low'&&bot.style==='random')return pick(rng,opts).index;
  if(card.id==='F09'){
    const dv=(x,id)=>id?destinyPickValue(s,p,id)+(x.destinyState?.[id]?.awakened?.1:0)-(id==='D09'?.1:0):0,mine=dv(p,p.destinyId);
    let best=opts.find(o=>o.key==='pass'),bv=mine+(bot.level==='mid'?(rng()*2-1)*.1:0);
    for(const o of opts.filter(o=>o.targetId)){const t=playerOf(s,o.targetId),v=dv(t,t.destinyId)+.02*goalProgress(s,t);if(v>bv+.05){best=o;bv=v}}
    return best.index;
  }
  if(card.id==='F02'){
    const ds=opts.filter(o=>o.key==='destiny');
    if(!ds.length||bot.level==='low')return (bot.level==='low'?pick(rng,opts):opts.find(o=>o.key==='take')).index;
    const best=[...ds].sort((a,b)=>destinyPickValue(s,p,b.destinyId)-destinyPickValue(s,p,a.destinyId))[0];
    return (destinyPickValue(s,p,best.destinyId)>=.95?best:opts.find(o=>o.key==='take')).index;
  }
  const keep=opts.find(o=>o.key==='keep');if(keep)return keep.index;
  // 手牌滿了：丟掉價值最低的那張（如果新卡比較好）。
  const nv=handValue(s,p,card.id);let best=opts.find(o=>o.key==='pass'),low=nv;
  for(const o of opts.filter(o=>o.key==='swap')){const x=p.hand.find(h=>h.id===o.handId),v=handValue(s,p,x.cardId);if(v<low){low=v;best=o}}
  return best.index;
}
// 災難卡對自己的粗估損失（萬元），決定要不要燒平安符。
function lossValue(s,p,card){
  const pay=baseSalary(p);let x=0;
  if(card.wipeInvestments){const inv=p.investments.reduce((t,i)=>t+(i.value||0),0)+(p.assets??[]).filter(a=>['share','rent','angel'].includes(a.type)).reduce((t,a)=>t+(a.value||0),0);x+=inv||val(card.cost,p.roleId)}
  else if(card.cost)x+=val(card.cost,p.roleId)*(card.insurable&&p.insured?1-INSURANCE.coverage:1);
  if(card.cashPct)x+=Math.min(card.cap??Infinity,Math.max(0,p.cash)*card.cashPct/100);
  if(card.income)x+=pay*-card.income/100;
  if(card.unemployed)x+=pay*val(card.unemployed,p.roleId)*(['low','office'].includes(p.roleId)?.4:1);
  if(card.skip)x+=TURN_VALUE;
  return x;
}
// 停在某一格的粗估價值（GPS 導航挑格子用）。
function landValue(s,p,path){
  let x=0;
  for(const n of path){if(n.t==='main'&&n.i===0)x+=3}
  const end=path.at(-1);if(!end)return x;
  const t=tileAt(end.t,end.i,s).type;
  if(t==='chance')x+=3;else if(t==='fortune')x+=3;else if(t==='abroad')x+=4;else if(t==='loss')x-=6;
  else if(t==='airport'&&end.t==='main'){const v=tripValue(s,p)-ticketPrice(s,p);if(v>0&&p.cash>=ticketPrice(s,p))x+=v}
  return x;
}
// 拉霸前：要不要先用手牌（機票、GPS）。回傳 {handId,arg} 或 null。
function botRollStep(s,p,memo,rng=Math.random){
  if(memo.rollHand)return null;
  memo.rollHand=true;
  const bot=p.bot||{level:'high'};
  for(const x of p.hand){
    if(handCardBlock(s,p,x))continue;
    if(x.cardId==='F04'){
      if(x.leg==='return'){if(tripValue(s,p)<0||bot.level==='low'&&rng()<.3)return {handId:x.id}}
      else if(bot.level==='low'?bot.style==='gambler'||rng()<.4:tripValue(s,p)>0)return {handId:x.id};
    }
    if(x.cardId==='F06'){
      const max=p.track==='abroad'?6:12;
      if(bot.level==='low'){if(rng()<.4)return {handId:x.id,arg:{steps:1+Math.floor(rng()*max)}};continue}
      // 和隨便拉霸的平均比較，好很多才用。
      let best=null,avg=0,n=0;
      const reel=p.owns.car&&p.track!=='abroad'?[0,4,5,6,4,5,6]:[0,1,2,3,4,5,6];
      for(const a of reel)for(const b of p.track==='abroad'?[0]:reel){avg+=landValue(s,p,movementPath(p,a+b));n++}
      avg/=n;
      for(let k=1;k<=max;k++){const v=landValue(s,p,movementPath(p,k));if(!best||v>best.v)best={k,v}}
      if(best.v-avg>(bot.level==='mid'?2+rng()*4:3))return {handId:x.id,arg:{steps:best.k}};
    }
  }
  return null;
}
// 理財時：順手牽羊、幸運符、特休假。
function handManageStep(s,p,memo,bot,rng){
  for(const x of p.hand){
    if(memo.hand?.includes(x.id)||handCardBlock(s,p,x))continue;
    (memo.hand??=[]).push(x.id);
    if(x.cardId==='F08')return {type:'hand',handId:x.id};
    if(x.cardId==='F10'&&(p.fatigue>=(bot.level==='low'?20:55)))return {type:'hand',handId:x.id};
    if(x.cardId==='F01'){
      const others=s.players.filter(t=>t!==p&&!t.bankrupt);
      const score=t=>t.hand.length*3+Math.min(3,Math.max(0,t.cash))+(bot.level==='high'?5*goalProgress(s,t):0);
      const t=bot.level==='low'?pick(rng,others):[...others].sort((a,b)=>score(b)-score(a))[0];
      if(t&&(t.hand.length||t.cash>0))return {type:'hand',handId:x.id,arg:{targetId:t.id}};
    }
  }
  return null;
}

/* ---------- 回應別人的合作邀請或搶案 ---------- */
// 回傳 true＝答應合作／反制，false＝拒絕／不反制。
function botRespond(s,p,rng=Math.random){
  const bot=p.bot||{level:'high'},r=s.pendingResponse,S=INTERACT.steal;
  const from=playerOf(s,r.fromId);
  if(r.type==='alliance'){
    if(bot.level==='low')return bot.style==='gambler'?true:bot.style==='cautious'?false:rng()<.5;
    if(bot.level==='mid'&&rng()<MID.randomChoice)return rng()<.5;
    // 不幫明顯領先的人；其餘情況合作的期望值是正的。
    const lead=goalProgress(s,from)-goalProgress(s,p);
    return allianceValue(s,p,1)>0&&lead<.25;
  }
  if(p.cash<S.counterFee)return false;
  if(bot.level==='low')return bot.style==='cautious'?true:bot.style==='gambler'?false:rng()<.5;
  if(bot.level==='mid'&&rng()<MID.randomChoice)return rng()<.5;
  // 反制的價值：少被搶的期望損失＋對方失敗時拿到的投標費，減掉反制費。
  const left=horizon(s),amount=Math.min(S.cap,baseSalary(p)*S.share);
  const gain=r.chance/2*amount*Math.min(left,S.rounds)+(1-r.chance/2)*S.fee;
  return gain>S.counterFee&&p.cash-S.counterFee>=jobOf(p).living;
}

/* ---------- 經營階段：一次回傳一個動作，null 代表結束 ---------- */
// memo 記住這回合已經考慮過的項目，避免重複操作。carPolicy 可在模擬中覆寫（'never'／'always'／'auto'）。
function botManageStep(s,p,memo,rng=Math.random,{carPolicy='auto'}={}){
  const bot=p.bot||{level:'high'},buffer=bufferOf(p);
  const hand=handManageStep(s,p,memo,bot,rng);
  if(hand)return hand;
  if(!memo.overtime){
    memo.overtime=true;
    const level=overtimeLevel(p,bot,rng);
    if(level!==p.overtime)return {type:'overtime',level};
  }
  const repayable=[...p.debts].filter(d=>d.balance>0&&!memo.debts?.includes(d.id)).sort((a,b)=>b.rate-a.rate);
  for(const d of repayable){
    (memo.debts??=[]).push(d.id);
    const amount=repayAmount(s,p,d,bot,buffer,rng);
    if(amount>=.01)return {type:'repay',debtId:d.id,amount};
  }
  if(!memo.house){
    memo.house=true;
    const wants=bot.level==='high'||bot.level==='mid'&&rng()>MID.forgetBuy||bot.level==='low'&&(bot.style!=='random'||rng()<.5);
    if(wants&&canBuyHouse(s,p).ok)return {type:'house'};
  }
  if(!memo.car&&!p.owns.car){
    memo.car=true;
    const mode=carMode(s,p,bot,buffer,rng,carPolicy);
    if(mode)return {type:'car',mode};
  }
  const assets=p.assets??[];
  // 現金流撐不住：先賣掉 ETF 停止扣款，還不夠再賣掉價值最高的資產。
  if(!memo.sold){
    const net=computeQuarter(s,p).net;
    if(p.cash+net<0){
      memo.sold=true;
      const etf=assets.find(a=>a.type==='etf');
      const pickA=etf??[...assets].filter(a=>a.type!=='job'&&!(a.type==='angel'&&a.opened!=='run')).sort((a,b)=>assetValue(s,b)-assetValue(s,a))[0];
      if(pickA)return {type:'sell',assetId:pickA.id};
    }
  }
  for(const a of assets){
    if(memo.expand?.includes(a.id))continue;
    const info=expandInfo(s,p,a);if(!info||info.reason)continue;
    (memo.expand??=[]).push(a.id);
    let wants;
    if(bot.level==='low')wants=bot.style==='gambler'||bot.style==='random'&&rng()<.5;
    else {
      const left=horizon(s),f=assetFactor(s,a.cardId);
      wants=p.cash-info.cost>=buffer*2&&info.add*f*left>info.cost*.8;
      if(bot.level==='mid'&&rng()<MID.forgetBuy)wants=false;
    }
    if(wants)return {type:'expand',assetId:a.id};
  }
  return null;
}
function carMode(s,p,bot,buffer,rng,policy){
  const o=carOffer(s,p),r=role(p);
  // 角色版的上班族：全額買車就是勝利目標，買得起就買。
  if(r?.goal.type==='car'){
    const wants=bot.level==='high'||bot.level==='mid'&&rng()>MID.forgetBuy||bot.level==='low'&&(bot.style!=='random'||rng()<.5);
    return wants&&o.cashOk?'cash':null;
  }
  if(policy==='never')return null;
  const net=computeQuarter(s,p).net;
  if(policy==='always')return o.cashOk&&p.cash-o.price>=buffer?'cash':o.loanOk&&p.cash-o.down>=buffer?'loan':null;
  if(bot.level==='low'){
    if(bot.style==='gambler')return o.loanOk?'loan':null;
    if(bot.style==='cautious')return o.cashOk&&p.cash-o.price>=buffer*4?'cash':null;
    return rng()<.15?(o.cashOk?'cash':o.loanOk?'loan':null):null;
  }
  if(bot.level==='mid'&&rng()<MID.forgetBuy)return null;
  // 角色版的其他人：車子只是代步，不要為了車拖慢自己的目標（存錢、還債、買房）。
  if(r)return r.goal.type==='streak'&&o.cashOk&&p.cash-o.price>=buffer*3?'cash':null;
  // 工作卡版：等收入夠穩再買：全額付清後仍留足緩衝，或貸款後每季仍有盈餘。
  if(o.cashOk&&p.cash-o.price>=buffer*3)return 'cash';
  if(o.loanOk&&p.cash-o.down>=buffer*2&&net-o.payment>=2&&jobOf(p).salary>=15)return 'loan';
  return null;
}
function overtimeLevel(p,bot,rng){
  if(p.unemployedRounds)return 0;
  const extra=jobOf(p).fatigue||0,best=p.fatigue+10+extra<70?1:0;
  if(bot.level==='low')return bot.style==='gambler'?2:bot.style==='cautious'?0:Math.floor(rng()*3);
  if(bot.level==='mid'&&rng()<MID.overtimeSlip)return Math.floor(rng()*3);
  return best;
}
function repayAmount(s,p,d,bot,buffer,rng){
  const floor2=x=>Math.floor(x*100)/100,r=role(p);
  if(d.type==='mortgage')return 0;
  if(bot.level==='low'){
    if(bot.style==='cautious')return floor2(Math.min(d.balance,p.cash-buffer));
    return 0;
  }
  if(bot.level==='mid'&&rng()<MID.forgetRepay)return 0;
  if(r?.goal.type==='debtFree'&&p.cash>=r.goal.amount+totalDebt(p))return d.balance;
  if(d.type==='card'||d.type==='credit')return floor2(Math.min(d.balance,p.cash-buffer));
  if(r?.goal.type==='house'&&d.type==='auto'){const h=housePlan(s,p);if(p.cash>=h.down+d.balance)return d.balance}
  if(r)return 0;
  // 工作卡版：存款利率約為政策利率－0.4%；負債利率比存款高才值得提前還。
  const deposit=Math.max(0,s.economy.rate-.4);
  if(d.rate>deposit&&p.cash-buffer*3>=d.balance)return d.balance;
  return 0;
}


// 等角（半 2D 俯視）棋盤：主島＋中央高速公路＋右上角的浮空島（國外），可拖曳、縮放。
// 單機版（app.js）與連線大螢幕（online/host.js）共用。地圖大小固定為「剛好看得到兩座島再往外一些」，
// 最小縮放就是全覽，放大後只能在這個範圍內拖曳。
// 用法：const board=createIsoBoard(); 把 board.el 放進畫面；每次狀態改變呼叫 board.render(model)。
//   board.follow(key,{y,s,ms})：鏡頭飛到某一格（連線大螢幕跟著目前玩家；單機版走路時跟著棋子）。
//   board.overview(ms)：鏡頭平滑回到全覽。
//   model.tiles：{main:[{type,flipped,boosted}], highway:['fortune',...], abroad:['arrival',...]}
//   model.pawns：[{id,key:'main-3',color:'#0f9688',icon:'🧾',name,current,moving}]
//   model.activeKey：要標亮的格子（走路動畫目前所在格）
// 桌面模式 createIsoBoard({table:true,onCard})（單機版全螢幕）：
//   棋盤放在一張等角桌子上；國外只留格子（沒有岩石、樹、雲）；沒有鏡頭按鈕（拖曳、滾輪、兩指、方向鍵照舊）；
//   全覽時也能拖去看桌緣。每位玩家面前的桌上固定 TABLE_SLOTS 張卡：
//   model.seats：[{pos:'bl'|'l'|'tl'|'t'|'tr'|'r'|'br'|'b', color, cards:[{face:'up'|'down'|'empty', icon, name, tone}]}]
//   點卡片呼叫 onCard(座位索引, 卡片索引)。

const TABLE_SLOTS=5;
// 其他地圖（企業版）：createIsoBoard({map,title,backMark})；map 沒有 highway／abroad 時不畫高速公路、國外島與機場裝飾。
//   model.tiles.main[i].label 可覆寫格子名稱；model.pawns[i].cls 可加額外 class（例如罷工幽靈 'ghost'）。
function createIsoBoard({table:tableMode=false,onCard=null,map=MAP,title='人生棋局棋盤',backMark='人生'}={}){
  const W=96,H=48,DEPTH=12,MARGIN=40,NS='http://www.w3.org/2000/svg';
  const LABEL={start:'出發',global:'全球',personal:'個人',sector:'產業',home:'家鄉',fortune:'好運',lottery:'彩券行',market:'市場',chance:'機會',loss:'災難',airport:'機場',ramp:'交流道',exit:'出口',toll:'收費站',arrival:'入境',abroad:'國外',return:'回國'};
  const ICON={start:'↗',global:'◎',personal:'◇',sector:'▦',home:'⌂',fortune:'✦',lottery:'❖',market:'◎',chance:'?',loss:'⚠',airport:'✈',ramp:'⇢',exit:'⇠',toll:'¤',arrival:'⇣',abroad:'◍',return:'⇡'};
  const iso=(x,y)=>({x:(x-y)*W/2,y:(x+y)*H/2});
  const unIso=p=>({gx:(p.x/(W/2)+p.y/(H/2))/2,gy:(p.y/(H/2)-p.x/(W/2))/2});
  const {n,k}=map,hasAbroad=map.abroad.length>0;
  // 浮空島放在右上邊外側（畫面右上角）。
  const edgeMid=iso((n-1)*.62,0),ic0=iso((k-1)/2,(k-1)/2);
  const islandOrigin={x:edgeMid.x+W*1.15-ic0.x,y:edgeMid.y-H*(k*.5+2.1)-ic0.y};
  const islandMid={x:islandOrigin.x+ic0.x,y:islandOrigin.y+ic0.y};
  const center=key=>{
    const [t,iStr]=key.split('-'),i=Number(iStr);
    const xy=t==='main'?map.main[i]:t==='highway'?map.highway[i]:map.abroad[i];
    if(!xy)return {x:0,y:0};
    const p=iso(xy[0],xy[1]);
    return t==='abroad'?{x:p.x+islandOrigin.x,y:p.y+islandOrigin.y}:p;
  };
  const allKeys=[...map.main.map((_,i)=>`main-${i}`),...map.highway.map((_,i)=>`highway-${i}`),...map.abroad.map((_,i)=>`abroad-${i}`)];
  // 固定的地圖範圍：所有格子、浮空島的岩石與上方的棋子空間，再往外留一點邊。
  // 桌面模式改由 layoutTable() 依座位重新計算（框住格子與桌上的卡），pan 是可拖曳的範圍（整張桌子）。
  let rect=(()=>{
    const pts=allKeys.map(center);
    const x0=Math.min(...pts.map(p=>p.x))-W/2,x1=Math.max(...pts.map(p=>p.x))+W/2;
    const y0=Math.min(...pts.map(p=>p.y))-H/2-56,y1=Math.max(hasAbroad?islandMid.y+k*H*1.05:-Infinity,...pts.map(p=>p.y+H/2+DEPTH+14));
    return {x:x0-MARGIN,y:y0-MARGIN,w:x1-x0+2*MARGIN,h:y1-y0+2*MARGIN};
  })();
  let pan=rect;

  /* ---------- 桌面模式：桌子與座位 ---------- */
  // 桌子是格子座標裡的正方形（等角投影後是菱形），四角在畫面的上、右、下、左；四條邊各面向畫面的一個角落。
  // 座位用桌子周長上的位置 t 表示：0 左角、1 上角、2 右角、3 下角（0→1 是左上邊，依此類推）。
  const TABLE_D=30,EDGE=2.6;
  const table=(()=>{
    const g=allKeys.map(kk=>unIso(center(kk)));
    const x0=Math.min(...g.map(p=>p.gx))-.5,x1=Math.max(...g.map(p=>p.gx))+.5,y0=Math.min(...g.map(p=>p.gy))-.5,y1=Math.max(...g.map(p=>p.gy))+.5;
    const cx=(x0+x1)/2,cy=(y0+y1)/2,half=Math.max(x1-x0,y1-y0)/2+EDGE;
    return {x0:cx-half,x1:cx+half,y0:cy-half,y1:cy+half,side:2*half};
  })();
  const tc=[iso(table.x0,table.y0),iso(table.x1,table.y0),iso(table.x1,table.y1),iso(table.x0,table.y1)];
  // 四條邊：起點、終點與往桌子中央的方向。
  const EDGES=[
    {a:[table.x0,table.y1],b:[table.x0,table.y0],v:[1,0]},   // 左上邊：左角 → 上角
    {a:[table.x0,table.y0],b:[table.x1,table.y0],v:[0,1]},   // 右上邊：上角 → 右角
    {a:[table.x1,table.y0],b:[table.x1,table.y1],v:[-1,0]},  // 右下邊：右角 → 下角
    {a:[table.x1,table.y1],b:[table.x0,table.y1],v:[0,-1]}   // 左下邊：下角 → 左角
  ];
  // 畫面位置 → 桌子周長位置。角落的玩家面對邊的中點；四邊中間的玩家面對桌角，卡片排在相鄰那條邊上。
  const SEAT_T={l:0,tl:.5,t:1,tr:1.5,r:2,br:2.5,b:3,bl:3.5};
  const PAIR={tl:'l',tr:'t',br:'r',bl:'b'};   // 和角落玩家共用同一條邊的「中間」座位
  let cardScale=1,seatRows=[];
  function seatT(pos,present){
    if(SEAT_T[pos]%1===0)return SEAT_T[pos]+.27;                 // 中間座位：排在桌角旁邊那條邊的前段
    return present.has(PAIR[pos])?SEAT_T[pos]+.23:SEAT_T[pos];    // 角落座位：同一條邊有人時讓到後段
  }
  const cardDims=()=>({w:1.0*cardScale,h:1.42*cardScale,gap:.22*cardScale,inset:1.2*cardScale});
  // 依座位算出每排卡片的位置（格子座標），並重新計算鏡頭範圍。
  function layoutTable(seats){
    const present=new Set(seats.map(s=>s.pos));
    cardScale=seats.length>4?.82:1;
    const C=cardDims(),total=TABLE_SLOTS*C.w+(TABLE_SLOTS-1)*C.gap;
    seatRows=seats.map(s=>{
      const t=seatT(s.pos,present),e=EDGES[Math.floor(t)%4],f=t-Math.floor(t);
      const ux=Math.sign(e.b[0]-e.a[0]),uy=Math.sign(e.b[1]-e.a[1]);
      return {ex:e.a[0]+(e.b[0]-e.a[0])*f,ey:e.a[1]+(e.b[1]-e.a[1])*f,u:[ux,uy],v:e.v,total};
    });
    const ps=allKeys.map(center).flatMap(c=>[[c.x-W/2,c.y-H/2-44],[c.x+W/2,c.y+H/2+DEPTH]]);
    for(const r of seatRows)for(const du of [-r.total/2,r.total/2])for(const dv of [.3,C.inset+C.h/2]){const p=iso(r.ex+r.u[0]*du+r.v[0]*dv,r.ey+r.u[1]*du+r.v[1]*dv);ps.push([p.x,p.y])}
    const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1]),M=30;
    const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    rect={x:x0-M,y:y0-M,w:x1-x0+2*M,h:y1-y0+2*M};
    const txs=tc.map(p=>p.x),tys=tc.map(p=>p.y);
    const px0=Math.min(...txs,rect.x),px1=Math.max(...txs,rect.x+rect.w),py0=Math.min(...tys,rect.y),py1=Math.max(Math.max(...tys)+TABLE_D,rect.y+rect.h);
    pan={x:px0-M,y:py0-M,w:px1-px0+2*M,h:py1-py0+2*M};
  }

  const el=document.createElement('div');el.className=`iso-board${tableMode?' table-mode':''}`;el.tabIndex=0;
  el.setAttribute('aria-label','等角棋盤：拖曳移動、滾輪或兩指縮放、方向鍵平移');
  el.innerHTML=`<svg class="iso-svg" role="img" aria-label="${title}">${tableMode?'<defs><radialGradient id="felt-grad" cx="50%" cy="45%" r="65%"><stop offset="0" stop-color="#357b78"/><stop offset="1" stop-color="#1c4a4c"/></radialGradient></defs>':''}<g class="iso-world"><g class="iso-table"></g><g class="iso-static"></g><g class="iso-cards"></g><g class="iso-pawns"></g></g></svg>
    ${tableMode?'':`<div class="iso-cam"><button type="button" data-iso="main">🏠 主島</button>${hasAbroad?'<button type="button" data-iso="island">🏝 國外島</button>':''}<button type="button" data-iso="all">⤢ 全覽</button><span class="iso-zoom"><button type="button" data-iso="in" aria-label="放大">＋</button><button type="button" data-iso="out" aria-label="縮小">－</button></span></div>`}`;
  const svg=el.querySelector('svg'),world=el.querySelector('.iso-world'),tableG=el.querySelector('.iso-table'),staticG=el.querySelector('.iso-static'),cardsG=el.querySelector('.iso-cards'),pawnsG=el.querySelector('.iso-pawns');
  const mk=(tag,attrs,parent)=>{const e=document.createElementNS(NS,tag);for(const [a,v] of Object.entries(attrs))e.setAttribute(a,v);if(parent)parent.appendChild(e);return e};
  const txt=(parent,attrs,text)=>{const e=mk('text',attrs,parent);e.textContent=text;return e};
  const pts=a=>a.map(q=>`${q[0]},${q[1]}`).join(' ');
  const P=(gx,gy)=>{const p=iso(gx,gy);return [p.x,p.y]};

  /* ---------- 桌子 ---------- */
  function drawTable(){
    tableG.textContent='';
    const c=tc.map(p=>[p.x,p.y]),down=q=>[q[0],q[1]+TABLE_D];
    // 看得到的兩個側面：左前（左角→下角）與右前（下角→右角）
    mk('polygon',{points:pts([c[3],c[2],down(c[2]),down(c[3])]),class:'tbl-side l'},tableG);
    mk('polygon',{points:pts([c[2],c[1],down(c[1]),down(c[2])]),class:'tbl-side r'},tableG);
    mk('polygon',{points:pts(c),class:'tbl-rim'},tableG);
    const r=.55,felt=[P(table.x0+r,table.y0+r),P(table.x1-r,table.y0+r),P(table.x1-r,table.y1-r),P(table.x0+r,table.y1-r)];
    mk('polygon',{points:pts(felt),class:'tbl-felt'},tableG);
    const r2=1,line=[P(table.x0+r2,table.y0+r2),P(table.x1-r2,table.y0+r2),P(table.x1-r2,table.y1-r2),P(table.x0+r2,table.y1-r2)];
    mk('polygon',{points:pts(line),class:'tbl-line'},tableG);
  }

  /* ---------- 格子 ---------- */
  function tile(g,key,type,{road=false,event=null,flipped=false,boosted=false,label=null}={}){
    const c=center(key),f=(W/2-3)/(W/2);
    const T=[[c.x,c.y-H/2],[c.x+W/2,c.y],[c.x,c.y+H/2],[c.x-W/2,c.y]].map(q=>[c.x+(q[0]-c.x)*f,c.y+(q[1]-c.y)*f]);
    const down=q=>[q[0],q[1]+DEPTH];
    const tg=mk('g',{class:`iso-tile t-${road?'road':type}${flipped?' flipped':''}`,'data-node':key},g);
    mk('polygon',{points:pts([T[3],T[2],down(T[2]),down(T[3])]),class:'iso-side l'},tg);
    mk('polygon',{points:pts([T[2],T[1],down(T[1]),down(T[2])]),class:'iso-side r'},tg);
    mk('polygon',{points:pts(T),class:'iso-top'},tg);
    if(road){
      mk('line',{x1:c.x+W/4-4,y1:c.y-H/4+2,x2:c.x-W/4+4,y2:c.y+H/4-2,class:'iso-roadline'},tg);
      if(event){mk('circle',{cx:c.x,cy:c.y-1,r:10,class:`iso-ev ev-${event}`},tg);txt(tg,{x:c.x,y:c.y+3,'text-anchor':'middle',class:`iso-evicon ev-${event}`},ICON[event])}
      return;
    }
    txt(tg,{x:c.x,y:c.y+2,'text-anchor':'middle',class:'iso-lbl'},`${ICON[type]} ${label||LABEL[type]}`);
    const [t,i]=key.split('-');
    txt(tg,{x:c.x,y:c.y+15,'text-anchor':'middle',class:'iso-num'},t==='main'?String(i).padStart(2,'0'):t==='abroad'?`A${Number(i)+1}`:`H${Number(i)+1}`);
    if(flipped||boosted){const w=34;mk('rect',{x:c.x-w/2,y:c.y-H/2+2,width:w,height:13,rx:6.5,class:flipped?'iso-tag bad':'iso-tag good'},tg);txt(tg,{x:c.x,y:c.y-H/2+11.5,'text-anchor':'middle',class:'iso-tagtext'},flipped?'衰退':'×1.5')}
  }
  // 等角方塊（房子、塔台）：以底面中心 (cx,cy) 為準，邊長 w（以格子為單位）、高 h（像素）。
  function block(g,cx,cy,w,d,h,cls){
    const hw=w*W/2,hh=w*H/2;
    const L=[cx-hw,cy],F=[cx,cy+hh],R=[cx+hw,cy],Bk=[cx,cy-hh];
    const up=q=>[q[0],q[1]-h];
    mk('polygon',{points:pts([L,F,up(F),up(L)]),class:`iso-block ${cls} l`},g);
    mk('polygon',{points:pts([F,R,up(R),up(F)]),class:`iso-block ${cls} r`},g);
    mk('polygon',{points:pts([up(L),up(F),up(R),up(Bk)]),class:`iso-roof ${cls}`},g);
  }
  function cloud(g,x,y,s){for(const [dx,dy,r] of [[0,0,22],[24,-8,18],[46,2,20],[20,8,20]])mk('ellipse',{cx:x+dx*s,cy:y+dy*s,rx:r*s*1.4,ry:r*s*.75,class:'iso-cloud'},g)}

  let tileSig='';
  function drawStatic(tiles){
    staticG.textContent='';
    const g=staticG;
    const isl=mk('g',{class:'iso-island'},g);
    if(!hasAbroad){}
    else if(tableMode){
      // 桌面模式：國外只留格子，直接放在桌上
      const ic=[iso(-.6,-.6),iso(k-.4,-.6),iso(k-.4,k-.4),iso(-.6,k-.4)].map(p=>[p.x+islandOrigin.x,p.y+islandOrigin.y+DEPTH+6]);
      mk('polygon',{points:pts(ic),class:'iso-shadow'},isl);
    }else{
      // 浮空島：岩石＋草地＋格子（畫在最底層，主島會蓋住垂下來的岩石）
      const ic=[iso(-.6,-.6),iso(k-.4,-.6),iso(k-.4,k-.4),iso(-.6,k-.4)].map(p=>[p.x+islandOrigin.x,p.y+islandOrigin.y]);
      const mid=[(ic[0][0]+ic[2][0])/2,(ic[0][1]+ic[2][1])/2],tip=[mid[0]+6,mid[1]+k*H*1.05],kink=[mid[0]-W*.4,ic[2][1]+H*1.2];
      mk('polygon',{points:pts([[ic[3][0],ic[3][1]+DEPTH],[ic[2][0],ic[2][1]+DEPTH],kink,tip]),class:'iso-rock l'},isl);
      mk('polygon',{points:pts([[ic[2][0],ic[2][1]+DEPTH],[ic[1][0],ic[1][1]+DEPTH],tip,kink]),class:'iso-rock r'},isl);
      mk('polygon',{points:pts(ic.map(p=>[p[0],p[1]+DEPTH])),class:'iso-grass'},isl);
    }
    map.abroad.map((xy,i)=>({xy,i})).sort((a,b)=>(a.xy[0]+a.xy[1])-(b.xy[0]+b.xy[1])||a.xy[0]-b.xy[0])
      .forEach(({i})=>tile(isl,`abroad-${i}`,tiles.abroad[i]||'abroad'));
    if(hasAbroad&&!tableMode)for(const [dx,dy] of [[-10,0],[12,6],[0,-10]]){const x=islandMid.x+dx,y=islandMid.y+dy;mk('rect',{x:x-2,y:y-12,width:4,height:12,class:'iso-trunk'},isl);mk('circle',{cx:x,cy:y-18,r:9,class:'iso-tree'},isl)}
    // 主島：陰影、中央草地、格子（依 x+y 由後往前畫）
    const cs=[iso(-.6,-.6),iso(n-.4,-.6),iso(n-.4,n-.4),iso(-.6,n-.4)];
    mk('polygon',{points:pts(cs.map(p=>[p.x,p.y+DEPTH+10])),class:'iso-shadow'},g);
    const inner=[iso(.6,.6),iso(n-1.6,.6),iso(n-1.6,n-1.6),iso(.6,n-1.6)];
    mk('polygon',{points:pts(inner.map(p=>[p.x,p.y])),class:'iso-grass inner'},g);
    const all=[...map.main.map((xy,i)=>({xy,key:`main-${i}`,t:tiles.main[i]})),...map.highway.map((xy,i)=>({xy,key:`highway-${i}`,road:true,ev:tiles.highway[i]}))]
      .sort((a,b)=>(a.xy[0]+a.xy[1])-(b.xy[0]+b.xy[1])||a.xy[0]-b.xy[0]);
    const tg=mk('g',{},g);
    for(const x of all){if(x.road)tile(tg,x.key,'road',{road:true,event:x.ev});else tile(tg,x.key,x.t.type,{flipped:x.t.flipped,boosted:x.t.boosted,label:x.t.label})}
    // 裝飾：家鄉的房子、機場塔台、交流道路牌
    const deco=mk('g',{},g),home=center('main-0');block(deco,home.x+36,home.y-2,.2,.2,18,'house');
    const ai=tiles.main.findIndex(t=>t.type==='airport'),air=center(`main-${ai}`);if(ai>=0)block(deco,air.x+36,air.y-2,.12,.12,32,'tower');
    const ri=tiles.main.findIndex(t=>t.type==='ramp'),rc=center(`main-${ri}`);
    if(ri>=0){
      mk('line',{x1:rc.x,y1:rc.y-34,x2:rc.x,y2:rc.y-8,class:'iso-pole'},deco);
      mk('rect',{x:rc.x-30,y:rc.y-52,width:60,height:18,rx:3,class:'iso-sign'},deco);txt(deco,{x:rc.x,y:rc.y-39,'text-anchor':'middle',class:'iso-signtext'},'↙ 高速公路');
    }
    if(ai<0||!hasAbroad)return;
    // 航線：機場 → 入境
    const a1=center('abroad-0'),ctrl={x:Math.min(air.x,a1.x)-150,y:(air.y+a1.y)/2-30};
    const d=`M${air.x},${air.y-30} Q${ctrl.x},${ctrl.y} ${a1.x},${a1.y-24}`;
    mk('path',{d,class:'iso-flight glow'},g);mk('path',{d,class:'iso-flight'},g);
    const tp=.55,mx=(1-tp)**2*air.x+2*(1-tp)*tp*ctrl.x+tp**2*a1.x,my=(1-tp)**2*(air.y-30)+2*(1-tp)*tp*ctrl.y+tp**2*(a1.y-24);
    txt(g,{x:mx,y:my+7,'text-anchor':'middle',class:'iso-plane'},'✈️');
    if(!tableMode){const sky=mk('g',{},g);cloud(sky,islandMid.x+W*1.6,islandMid.y+H*1.2,.8);cloud(sky,islandMid.x-W*1.4,islandMid.y-H*2.2,.6)}
  }

  /* ---------- 桌上的卡片（桌面模式） ---------- */
  function drawCards(seats){
    cardsG.textContent='';
    const C=cardDims();
    seats.forEach((seat,si)=>{
      const R=seatRows[si];if(!R)return;
      const {ex,ey,u:[ux,uy],v:[vx,vy],total}=R;
      const sg=mk('g',{class:'tbl-seat','data-seat':si},cardsG);
      // 座位色的桌邊標示
      const a=-total/2-.35*cardScale,b=total/2+.35*cardScale,d0=.35*cardScale,d1=d0+.12;
      mk('polygon',{points:pts([P(ex+ux*a+vx*d0,ey+uy*a+vy*d0),P(ex+ux*b+vx*d0,ey+uy*b+vy*d0),P(ex+ux*b+vx*d1,ey+uy*b+vy*d1),P(ex+ux*a+vx*d1,ey+uy*a+vy*d1)]),class:'tbl-seatline',style:`fill:${seat.color}`},sg);
      // 依畫面深度排序（後面的先畫）
      const slots=[...Array(TABLE_SLOTS)].map((_,i)=>{
        const off=-total/2+C.w/2+i*(C.w+C.gap);
        return {i,cx:ex+ux*off+vx*C.inset,cy:ey+uy*off+vy*C.inset,card:seat.cards[i]||{face:'empty'}};
      }).sort((p,q)=>(p.cx+p.cy)-(q.cx+q.cy));
      for(const s of slots){
        const hw=C.w/2,hh=C.h/2,c=s.card;
        const corner=(du,dv)=>P(s.cx+ux*du+vx*dv,s.cy+uy*du+vy*dv);
        const quad=[corner(-hw,-hh),corner(hw,-hh),corner(hw,hh),corner(-hw,hh)];
        const cg=mk('g',{class:`tbl-card ${c.face}${c.tone?` tone-${c.tone}`:''}`},sg);
        if(c.face!=='empty'){
          cg.setAttribute('data-card',`${si}:${s.i}`);cg.setAttribute('role','button');
          mk('title',{},cg).textContent=c.face==='down'?'蓋著的卡':(c.name||'');
          const th=3,dn=q=>[q[0],q[1]+th];
          const lowIdx=[0,1,2,3].sort((p,q)=>quad[q][1]-quad[p][1])[0];
          const l=quad[(lowIdx+3)%4],r=quad[(lowIdx+1)%4],lo=quad[lowIdx];
          mk('polygon',{points:pts([l,lo,dn(lo),dn(l)]),class:'tbl-card-edge'},cg);
          mk('polygon',{points:pts([lo,r,dn(r),dn(lo)]),class:'tbl-card-edge'},cg);
        }
        mk('polygon',{points:pts(quad),class:'tbl-card-face'},cg);
        const m=P(s.cx,s.cy),fs=cardScale;
        if(c.face==='up'){
          const ins=.09*fs,inner=[corner(-hw+ins,-hh+ins),corner(hw-ins,-hh+ins),corner(hw-ins,hh-ins),corner(-hw+ins,hh-ins)];
          mk('polygon',{points:pts(inner),class:'tbl-card-inner'},cg);
          txt(cg,{x:m[0],y:m[1]-2*fs,'text-anchor':'middle',class:'tbl-card-icon',style:`font-size:${20*fs}px`},c.icon||'');
          txt(cg,{x:m[0],y:m[1]+14*fs,'text-anchor':'middle',class:'tbl-card-name',style:`font-size:${10*fs}px`},(c.name||'').slice(0,5));
        }else if(c.face==='down'){
          const ins=.1*fs,inner=[corner(-hw+ins,-hh+ins),corner(hw-ins,-hh+ins),corner(hw-ins,hh-ins),corner(-hw+ins,hh-ins)];
          mk('polygon',{points:pts(inner),class:'tbl-card-back'},cg);
          txt(cg,{x:m[0],y:m[1]+5*fs,'text-anchor':'middle',class:'tbl-card-backmark',style:`font-size:${11*fs}px`},backMark);
        }else{
          txt(cg,{x:m[0],y:m[1]+4*fs,'text-anchor':'middle',class:'tbl-card-empty'},'＋');
        }
      }
    });
  }

  /* ---------- 棋子 ---------- */
  const pawnEls=new Map();
  function drawPawns(pawns,activeKey){
    staticG.querySelectorAll('.iso-tile.active').forEach(t=>t.classList.remove('active'));
    if(activeKey)staticG.querySelector(`[data-node="${activeKey}"]`)?.classList.add('active');
    const seen=new Set(),groups=new Map();
    for(const p of pawns){if(!groups.has(p.key))groups.set(p.key,[]);groups.get(p.key).push(p)}
    // 同一格多人時排成小圓圈；目前玩家畫在最上面。
    const order=[...pawns].sort((a,b)=>(a.current||a.moving)-(b.current||b.moving));
    for(const p of order){
      seen.add(p.id);
      const list=groups.get(p.key),idx=list.indexOf(p),cnt=list.length,c=center(p.key);
      const ang=cnt>1?idx/cnt*Math.PI*2:0,r=cnt>1?16:0,x=c.x+Math.cos(ang)*r,y=c.y+Math.sin(ang)*r*.5;
      let g=pawnEls.get(p.id);
      if(!g){
        g=mk('g',{class:'iso-pawn'},null);
        mk('ellipse',{cx:0,cy:2,rx:12,ry:6,class:'iso-pawn-shadow'},g);
        mk('line',{x1:0,y1:0,x2:0,y2:-18,class:'iso-pawn-stick'},g);
        mk('circle',{cx:0,cy:-26,r:13,class:'iso-pawn-head'},g);
        mk('text',{x:0,y:-21.5,'text-anchor':'middle',class:'iso-pawn-icon'},g);
        mk('title',{},g);
        pawnEls.set(p.id,g);
        g.style.transform=`translate(${x}px,${y}px)`;
      }
      g.querySelector('.iso-pawn-stick').style.stroke=p.color;g.querySelector('.iso-pawn-head').style.fill=p.color;
      g.querySelector('.iso-pawn-icon').textContent=p.icon||'';g.querySelector('title').textContent=p.name||'';
      g.classList.toggle('current',!!p.current);g.classList.toggle('moving',!!p.moving);
      if(p.cls!==g.dataset.cls){if(g.dataset.cls)g.classList.remove(g.dataset.cls);if(p.cls)g.classList.add(p.cls);g.dataset.cls=p.cls||''}
      g.style.transform=`translate(${x}px,${y}px)`;
      pawnsG.appendChild(g);
    }
    for(const [id,g] of pawnEls)if(!seen.has(id)){g.remove();pawnEls.delete(id)}
  }

  /* ---------- 鏡頭 ---------- */
  const cam={x:0,y:0,s:1};let userMoved=false,anim=null;
  const reduce=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
  const vw=()=>el.clientWidth,vh=()=>el.clientHeight;
  const minScale=()=>Math.min(vw()/rect.w,vh()/rect.h)||1;
  const maxScale=()=>Math.max(2.4,minScale()*3);
  function clamp(){
    if(!vw()||!vh())return;
    cam.s=Math.min(maxScale(),Math.max(minScale(),cam.s));
    // 可拖曳範圍（pan）比畫面小的方向置中；比畫面大的方向只能在範圍內移動。
    // 一般模式 pan＝地圖範圍；桌面模式 pan＝整張桌子，所以全覽時也能拖曳。
    const fitX=pan.w*cam.s<=vw()+.5,fitY=pan.h*cam.s<=vh()+.5;
    cam.x=fitX?(vw()-rect.w*cam.s)/2-rect.x*cam.s:Math.min(-pan.x*cam.s,Math.max(vw()-(pan.x+pan.w)*cam.s,cam.x));
    cam.y=fitY?(vh()-rect.h*cam.s)/2-rect.y*cam.s:Math.min(-pan.y*cam.s,Math.max(vh()-(pan.y+pan.h)*cam.s,cam.y));
  }
  const apply=()=>world.setAttribute('transform',`translate(${cam.x},${cam.y}) scale(${cam.s})`);
  const focus=(pt,s)=>({x:vw()/2-pt.x*s,y:vh()/2-pt.y*s,s});
  function flyTo(t,ms=600,free=false){
    cancelAnimationFrame(anim);
    const from={...cam};Object.assign(cam,t);if(!free)clamp();const to={...cam};Object.assign(cam,from);
    if(reduce()){Object.assign(cam,to);apply();return}
    const t0=performance.now(),ease=x=>x<.5?2*x*x:1-(-2*x+2)**2/2;
    const step=now=>{const q=Math.min(1,(now-t0)/ms),e=ease(q);for(const k2 of ['x','y','s'])cam[k2]=from[k2]+(to[k2]-from[k2])*e;apply();if(q<1)anim=requestAnimationFrame(step)};
    anim=requestAnimationFrame(step);
  }
  // 全覽：以地圖範圍（rect）置中。
  function fit(){userMoved=false;cam.s=minScale();cam.x=(vw()-rect.w*cam.s)/2-rect.x*cam.s;cam.y=(vh()-rect.h*cam.s)/2-rect.y*cam.s;clamp();apply()}
  const mainCenter=iso((n-1)/2,(n-1)/2);
  const views={
    all:()=>({...focus({x:rect.x+rect.w/2,y:rect.y+rect.h/2},minScale())}),
    main:()=>focus({x:mainCenter.x,y:mainCenter.y},Math.max(minScale(),Math.min(vw()/(n*W*1.05),vh()/(n*H*1.25+80)))),
    island:()=>focus({x:islandMid.x,y:islandMid.y+20},Math.max(minScale(),Math.min(vw()/(k*W*1.7),vh()/(k*H*3.2))))
  };
  function zoomAt(f,px=vw()/2,py=vh()/2){
    const s=Math.min(maxScale(),Math.max(minScale(),cam.s*f)),r=s/cam.s;
    cam.x=px-(px-cam.x)*r;cam.y=py-(py-cam.y)*r;cam.s=s;userMoved=true;clamp();apply();
  }
  el.addEventListener('click',e=>{const b=e.target.closest('[data-iso]');if(!b)return;const a=b.dataset.iso;
    if(a==='in')return zoomAt(1.25);if(a==='out')return zoomAt(1/1.25);
    userMoved=a!=='all';flyTo(views[a]())});
  const ptrs=new Map();let last=null,pinch=null,vel={x:0,y:0},lastT=0,down=null;
  el.addEventListener('pointerdown',e=>{
    if(e.target.closest('button'))return;
    // 記下按下的卡片：放開時幾乎沒移動就當作點擊（拖曳時會 setPointerCapture，click 事件拿不到卡片）
    down={x:e.clientX,y:e.clientY,card:e.target.closest('[data-card]')?.dataset.card||null};
    el.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});cancelAnimationFrame(anim);el.classList.add('dragging');
    if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch=Math.hypot(a.x-b.x,a.y-b.y)}
    last={x:e.clientX,y:e.clientY};lastT=performance.now();vel={x:0,y:0};
  });
  el.addEventListener('pointermove',e=>{
    if(!ptrs.has(e.pointerId))return;
    // 滑鼠其實沒按著（放開事件遺失）：不要把單純的移動當成拖曳。
    if(e.pointerType==='mouse'&&e.buttons===0){ptrs.delete(e.pointerId);pinch=null;down=null;el.classList.remove('dragging');return}
    ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(ptrs.size===2&&pinch){const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y),r=el.getBoundingClientRect();zoomAt(d/pinch,(a.x+b.x)/2-r.left,(a.y+b.y)/2-r.top);pinch=d;return}
    const now=performance.now(),dx=e.clientX-last.x,dy=e.clientY-last.y,dt=Math.max(1,now-lastT);
    if(Math.abs(dx)+Math.abs(dy)>0)userMoved=true;
    cam.x+=dx;cam.y+=dy;clamp();apply();vel={x:dx/dt,y:dy/dt};last={x:e.clientX,y:e.clientY};lastT=now;
  });
  const up=e=>{
    ptrs.delete(e.pointerId);if(ptrs.size<2)pinch=null;if(ptrs.size===1)last=[...ptrs.values()][0];
    if(ptrs.size)return;el.classList.remove('dragging');
    if(e.type==='pointerup'&&down?.card&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<6){const [si,ci]=down.card.split(':').map(Number);down=null;onCard?.(si,ci);return}
    down=null;
    if(!reduce()&&Math.hypot(vel.x,vel.y)>.2){const v={x:vel.x*16,y:vel.y*16};const glide=()=>{cam.x+=v.x;cam.y+=v.y;clamp();apply();v.x*=.9;v.y*=.9;if(Math.hypot(v.x,v.y)>.4)anim=requestAnimationFrame(glide)};anim=requestAnimationFrame(glide)}
  };
  el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  el.addEventListener('lostpointercapture',e=>{if(ptrs.has(e.pointerId))up(e)});
  el.addEventListener('wheel',e=>{e.preventDefault();const r=el.getBoundingClientRect();zoomAt(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)},{passive:false});
  el.addEventListener('keydown',e=>{const mv={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[e.key];if(mv){e.preventDefault();userMoved=true;cam.x+=mv[0];cam.y+=mv[1];clamp();apply()}if(e.key==='+'||e.key==='=')zoomAt(1.2);if(e.key==='-')zoomAt(1/1.2)});
  // 畫面大小改變（含第一次放進頁面）：還沒自己移動過就保持全覽，否則只重新限制範圍。
  new ResizeObserver(()=>{if(!vw())return;if(!userMoved)fit();else{clamp();apply()}}).observe(el);

  if(tableMode){drawTable();layoutTable([])}
  let seatSig='',cardSig='';
  return {
    el,fit,
    // 鏡頭跟著某一格：把那一格移到畫面的 (vw/2, y)，放大到 s（預設約可看見半個主島）。連線大螢幕用。
    follow(key,{y=null,s=null,ms=600}={}){
      if(!vw()||!vh())return;
      const c=center(key),scale=Math.min(maxScale(),Math.max(minScale(),s??vh()/700));
      // 不受地圖範圍限制：玩家走到地圖邊緣時也能放在畫面中間。
      userMoved=true;flyTo({x:vw()/2-c.x*scale,y:(y??vh()/2)-c.y*scale,s:scale},ms,true);
    },
    // 鏡頭平滑回到全覽（單機版棋子走完路後用），之後畫面大小改變也維持全覽。
    overview(ms=600){if(!vw()||!vh())return;userMoved=false;flyTo(views.all(),ms)},
    render({tiles,pawns=[],activeKey=null,seats=[]}){
      const sig=JSON.stringify(tiles);
      if(sig!==tileSig){tileSig=sig;drawStatic(tiles)}
      if(tableMode){
        // 座位改變（人數不同）才重算鏡頭範圍；卡片內容改變才重畫卡片。
        const ss=seats.map(s=>s.pos).join(',');
        if(ss!==seatSig){seatSig=ss;layoutTable(seats);cardSig='';if(vw()&&!userMoved)fit();else{clamp();apply()}}
        const cs=JSON.stringify(seats);if(cs!==cardSig){cardSig=cs;drawCards(seats)}
      }
      drawPawns(pawns,activeKey);
      if(vw()&&!world.getAttribute('transform'))fit();
    }
  };
}


// 連線版房間邏輯（不含網路）：座位、開局、動作驗證、Bot 自動操作，以及「每個人只看得到自己的資料」的視角過濾。
// 伺服器是唯一執行遊戲引擎的地方；手機與大螢幕只送出動作、接收過濾後的畫面資料。

const CODE_CHARS='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_SEATS=8;
// 瀏覽器與 Node 都有 crypto.getRandomValues，房號與玩家憑證用它產生。
const randomBytes=n=>globalThis.crypto.getRandomValues(new Uint8Array(n));
const newCode=()=>Array.from(randomBytes(4),b=>CODE_CHARS[b%CODE_CHARS.length]).join('');
const newToken=()=>Array.from(randomBytes(16),b=>b.toString(16).padStart(2,'0')).join('');
const round1=n=>Math.round(n*10)/10;
// 公開紀錄不顯示個人理財操作的金額。
const PRIVATE_LOG=/提前償還|申請信用貸款|自動動用信用貸款/;
const LOG_KEEP=60;
// 天命卡給畫面的資料：強項、代價、覺醒條件與進度（覺醒進度是明牌）。
function destinyCard(p,id){
  const d=destinyById(id);if(!d)return null;
  const st=p?destinyStatus(p,id):{need:d.awaken.need,progress:0,awakened:false};
  return {id:d.id,icon:d.icon,name:d.name,desc:d.desc,flavor:d.flavor,perk:d.perk,cost:d.cost,awaken:{name:d.awaken.name,goal:d.awaken.goal,effect:d.awaken.effect},progress:st.progress,need:st.need,awakened:st.awakened};
}   // 傳給畫面的最近動態則數；logCount 是公開動態的總數，用來判斷有幾則新的

class Room{
  // variant：'jobs'（A 工作卡版）或 'roles'（B 角色版，玩家要選角色）。
  constructor(code,{mode='personal',variant='jobs'}={}){
    if(!VARIANTS[variant])throw Error('玩法無效。');
    this.code=code;this.mode=mode;this.variant=variant;this.hostKey=newToken();
    this.seats=[];this.game=null;this.maxRounds=24;this.serial=0;
    this.botMemo={key:null,memo:{}};this.lastActiveAt=Date.now();
  }
  // 大螢幕重新整理時用來存檔與還原（不含連線資訊）。
  toJSON(){return {v:2,code:this.code,mode:this.mode,variant:this.variant,hostKey:this.hostKey,maxRounds:this.maxRounds,serial:this.serial,seats:this.seats.map(({conn,lastSeen,...s})=>s),game:this.game}}
  static fromJSON(data){
    if(data?.v!==2||!data.code||!Array.isArray(data.seats))throw Error('房間存檔格式不正確。');
    const r=new Room(data.code,{mode:data.mode,variant:data.variant});
    Object.assign(r,{hostKey:data.hostKey,maxRounds:data.maxRounds,serial:data.serial,game:data.game||null});
    r.seats=data.seats.map(s=>({...s,connected:!!s.bot}));
    return r;
  }
  seatByToken(token){return token?this.seats.find(s=>s.token===token):undefined}
  uniqueName(name,except){
    const base=String(name||'').trim().slice(0,16)||'玩家';
    let n=base,i=2;while(this.seats.some(s=>s!==except&&s.name===n))n=`${base} ${i++}`;
    return n;
  }
  // 工作卡版沒有角色：一律從基本工作開始，roleId 記成 null。
  checkRole(roleId){if(this.variant!=='roles')return null;if(!roleById(roleId))throw Error('角色無效。');return roleId}
  addHuman({name,roleId}){
    if(this.game)throw Error('遊戲已經開始，無法加入新玩家。');
    if(this.seats.length>=MAX_SEATS)throw Error('房間已滿（最多 8 人）。');
    const seat={seatId:`s${++this.serial}`,token:newToken(),name:'',roleId:this.checkRole(roleId||'low'),bot:null,connected:true,playerId:null};
    seat.name=this.uniqueName(name,seat);this.seats.push(seat);return seat;
  }
  addBot({level='mid',roleId='office'}={}){
    if(this.game)throw Error('遊戲已經開始。');
    if(this.seats.length>=MAX_SEATS)throw Error('房間已滿（最多 8 人）。');
    if(!BOT_LEVELS[level])throw Error('Bot 難度無效。');
    const seat={seatId:`s${++this.serial}`,token:null,name:'',roleId:this.checkRole(roleId),bot:makeBot(level),connected:true,playerId:null};
    seat.name=this.uniqueName(`Bot ${this.seats.filter(s=>s.bot).length+1}`,seat);this.seats.push(seat);return seat;
  }
  updateSeat(seat,{name,roleId}){
    if(this.game)throw Error('遊戲已經開始，無法更改。');
    if(roleId!==undefined&&this.variant==='roles')seat.roleId=this.checkRole(roleId);
    if(name!==undefined)seat.name=this.uniqueName(name,seat);
  }
  removeSeat(seatId){
    if(this.game)throw Error('遊戲已經開始。');
    this.seats=this.seats.filter(s=>s.seatId!==seatId);
  }
  start({maxRounds=this.maxRounds}={}){
    if(this.game&&this.game.status==='playing')throw Error('遊戲已經開始。');
    if(this.seats.length<2)throw Error('至少需要 2 位玩家（可以加入 Bot）。');
    this.maxRounds=Number(maxRounds)||24;
    this.game=createGame({players:this.seats.map(s=>({name:s.name,roleId:s.roleId,bot:s.bot})),maxRounds:this.maxRounds,variant:this.variant});
    this.seats.forEach((s,i)=>{s.playerId=this.game.players[i].id});
    this.botMemo={key:null,memo:{}};
  }
  backToLobby(){this.game=null;this.seats.forEach(s=>{s.playerId=null})}
  currentPlayer(){return this.game?.players[this.game.turnIndex]}
  // 現在該誰動作：平常是輪到的玩家；有人被邀請合作或被搶案子時，是要回覆的那個人。
  actor(){const g=this.game;return g?.phase==='respond'?responder(g):g?.phase==='dice'?roller(g):this.currentPlayer()}
  seatOf(p){return this.seats.find(s=>s.playerId===p?.id)}
  // 玩家送出的動作：只有該動作的那位玩家可以操作，其餘一律拒絕。
  act(token,action){
    const g=this.game,seat=this.seatByToken(token);
    if(!seat)throw Error('找不到你的座位，請重新加入。');
    if(!g||g.status!=='playing')throw Error('遊戲尚未開始或已經結束。');
    if(action?.type==='respond'){
      const r=responder(g);
      if(!r||r.id!==seat.playerId)throw Error('現在不需要你回覆。');
      return respond(g,r.id,!!action.yes);
    }
    // 擲骰：由該擲骰的人自己按（季結算時可能不是輪到的玩家）。
    if(action?.type==='rollDice'){
      const r=roller(g);
      if(!r||r.id!==seat.playerId)throw Error(r?`現在是 ${r.name} 擲骰。`:'現在不需要擲骰。');
      return rollPending(g,r.id);
    }
    const p=this.currentPlayer();
    if(g.phase==='respond')throw Error(`正在等 ${responder(g).name} 回覆。`);
    if(g.phase==='dice')throw Error(`正在等 ${roller(g).name} 擲骰。`);
    if(p.id!==seat.playerId)throw Error(`還沒輪到你，現在是 ${p.name} 的回合。`);
    const n=x=>{const v=Number(x);if(!Number.isFinite(v))throw Error('請輸入數字。');return v};
    switch(action?.type){
      case 'destiny':return drawDestiny(g,action.pick==null?undefined:String(action.pick));
      case 'exam':return takeExam(g);
      case 'highway':return setHighway(g,p.id,!!action.on);
      case 'roll':return rollDice(g);
      case 'draw':return drawEvent(g);
      case 'choose':return resolveChoice(g,p.id,n(action.index));
      case 'overtime':return setOvertime(g,p.id,n(action.level));
      case 'repay':return repayDebt(g,p.id,String(action.debtId),n(action.amount));
      case 'borrow':return borrow(g,p.id,n(action.amount));
      case 'car':return buyCar(g,p.id,action.mode==='loan'?'loan':'cash');
      case 'house':return buyHouse(g,p.id);
      case 'expand':return expandAsset(g,p.id,String(action.assetId));
      case 'sell':return sellAsset(g,p.id,String(action.assetId));
      case 'useCard':return useHandCard(g,p.id,String(action.handId),{targetId:action.targetId==null?undefined:String(action.targetId),steps:action.steps==null?undefined:n(action.steps)});
      case 'end':return endTurn(g);
      default:throw Error('未知的動作。');
    }
  }
  // 需要大螢幕自動處理：該動作的是 Bot；或要回覆的真人已經離線（自動拒絕／不反制，避免整局卡住）。
  needsBot(){
    const g=this.game;if(g?.status!=='playing')return false;
    const a=this.actor();if(!a)return false;
    if(a.bot)return true;
    return ['respond','dice'].includes(g.phase)&&this.seatOf(a)?.connected===false;
  }
  // Bot 一次走一步，讓大螢幕看得到過程。回傳 false 代表現在不需要自動處理。
  botStep(rng=Math.random){
    if(!this.needsBot())return false;
    const g=this.game,q=this.currentPlayer();
    if(g.phase==='respond'){const a=this.actor();respond(g,a.id,a.bot?botRespond(g,a,rng):false);return true}
    if(g.phase==='dice'){rollPending(g,this.actor().id);return true}
    if(g.phase==='destiny'){drawDestiny(g,botDestinyPick(g,q,rng));return true}
    if(g.phase==='exam'){takeExam(g);return true}
    if(g.phase==='roll'){
      const key=`r${g.round}:${g.turnIndex}`;
      if(this.botMemo.key!==key)this.botMemo={key,memo:{}};
      const st=botRollStep(g,q,this.botMemo.memo,rng);
      if(st)useHandCard(g,q.id,st.handId,st.arg);else rollDice(g);
      return true;
    }
    if(g.phase==='skip'){endTurn(g);return true}
    if(g.phase==='draw'){drawEvent(g);return true}
    if(g.phase==='choice'){resolveChoice(g,q.id,botChoice(g,q,rng));return true}
    if(g.phase==='manage'){
      const key=`${g.round}:${g.turnIndex}`;
      if(this.botMemo.key!==key)this.botMemo={key,memo:{}};
      const step=botManageStep(g,q,this.botMemo.memo,rng);
      if(!step){endTurn(g);return true}
      if(step.type==='overtime')setOvertime(g,q.id,step.level);
      else if(step.type==='repay')repayDebt(g,q.id,step.debtId,step.amount);
      else if(step.type==='car')buyCar(g,q.id,step.mode);
      else if(step.type==='house')buyHouse(g,q.id);
      else if(step.type==='expand')expandAsset(g,q.id,step.assetId);
      else if(step.type==='sell')sellAsset(g,q.id,step.assetId);
      else if(step.type==='hand')useHandCard(g,q.id,step.handId,step.arg);
      return true;
    }
    return false;
  }


  /* ---------- 視角過濾 ---------- */
  // 玩家的身分卡：角色版是角色，工作卡版是目前的工作（沒抽到工作卡就是基本工作）。兩者都是明牌。
  identity(p){
    if(p.variant==='roles'){const r=roleById(p.roleId);return {kind:'role',id:r.id,icon:r.icon,name:r.name,title:r.title}}
    const j=jobOf(p);return {kind:'job',id:j.id,icon:j.icon,name:j.name,title:`每季薪水 ${j.salary} 萬`}
  }
  // 排名（公開）：照目標進度排，只公開名次、不公開金額；同分同名次，破產的排最後。
  standings(){const g=this.game,sc=g.players.map(p=>p.bankrupt?-1:goalProgress(g,p));return sc.map(s=>1+sc.filter(x=>x>s).length)}
  // 大螢幕與所有人都看得到的資料：位置、身分卡、天命卡、車子、明牌負債、目標進度、事件與景氣。不含現金與非明牌的負債。
  publicView(){
    const g=this.game,variant=this.variant;
    const seats=this.seats.map(s=>({seatId:s.seatId,name:s.name,roleId:s.roleId,isBot:!!s.bot,botLabel:s.bot?botLabel(s.bot):'',connected:s.bot?true:s.connected}));
    const base={code:this.code,mode:this.mode,variant,variantLabel:VARIANTS[variant].label,variantShort:VARIANTS[variant].short,maxRounds:this.maxRounds,seats,
      goalText:variant==='roles'?'':GOAL.text,
      roles:variant==='roles'?ROLES.map(r=>({id:r.id,name:r.name,icon:r.icon,title:r.title,goal:r.goal.text})):[],
      botLevels:Object.entries(BOT_LEVELS).map(([id,v])=>({id,label:v.label,desc:v.desc}))};
    if(!g)return {...base,status:'lobby'};
    const cur=this.currentPlayer(),regime=economyRegime(g),last=g.decisions.at(-1),publicLog=g.log.filter(x=>!PRIVATE_LOG.test(x));
    const card=g.lastDraw?cardById(g.lastDraw.cardId):null,ld=g.lastDestiny?destinyById(g.lastDestiny.destinyId):null,ex=g.lastExam?jobById(g.lastExam.jobId):null;
    const pc=g.pendingChoice;
    return {...base,status:g.status,
      game:{round:g.round,maxRounds:g.maxRounds,turnIndex:g.turnIndex,phase:g.phase,dice:g.dice,reels:g.reels,effReels:g.effReels||null,winnerIds:g.winnerIds,winReason:g.winReason,
        currentId:cur?.id??null,skipReason:g.skipReason||'',
        economy:{growth:g.economy.growth,inflation:g.economy.inflation,unemployment:g.economy.unemployment,rate:g.economy.rate,carPrice:g.economy.carPrice,housePrice:g.economy.housePrice},
        regime,regimeText:regime==='normal'?'':ECON_TILES[regime].text,
        tiles:BOARD.map((t,i)=>{const x=tileAt('main',i,g);return {type:x.type,flipped:!!x.flipped,boosted:regime==='boom'&&x.type==='fortune'}}),
        highway:{from:HIGHWAY.from,to:HIGHWAY.to,toll:HIGHWAY.toll,tiles:HIGHWAY.tiles.map(t=>t.type)},
        abroad:{airport:ABROAD.airport,tiles:ABROAD.tiles.map(t=>t.type)},
        lastMove:g.lastMove?{playerId:g.lastMove.playerId,from:g.lastMove.from,path:g.lastMove.path,returned:!!g.lastMove.returned}:null,
        players:(rank=>g.players.map((p,i)=>{const d=p.destinyId?destinyById(p.destinyId):null,idn=this.identity(p);return {id:p.id,rank:rank[i],seatId:this.seats[i]?.seatId,name:p.name,
          identity:idn,icon:idn.icon,roleName:idn.name,roleId:p.roleId,goal:goalText(p),color:p.color,track:p.track,position:p.position,bankrupt:p.bankrupt,
          destiny:d?destinyCard(p,d.id):null,extraDestinies:(p.extraDestinies??[]).map(id=>destinyCard(p,id)),handCount:(p.hand??[]).length,
          openHand:openHand(p)?(p.hand??[]).map(x=>{const c=cardById(x.cardId);return {icon:c?.icon||'',name:c?.name||x.cardId}}):null,car:!!p.owns.car,house:!!p.owns.house,waitTurns:p.waitTurns,
          training:p.training?{name:jobById(p.training.jobId).name,need:p.training.need}:null,
          publicDebts:p.debts.filter(x=>x.public&&x.balance>0).map(x=>({name:x.name,balance:x.balance})),
          assets:(p.assets??[]).filter(a=>a.type!=='job').map(a=>{const c=cardById(a.cardId);return {id:c.id,icon:c.icon,name:c.name}}),
          isBot:!!p.bot,botLabel:p.bot?botLabel(p.bot):'',connected:this.seats[i]?.bot?true:!!this.seats[i]?.connected,progress:Math.round(goalProgress(g,p)*100)}}))(this.standings()),
        destinyReveal:ld?{playerId:g.lastDestiny.playerId,seq:g.lastDestiny.seq,extra:!!g.lastDestiny.extra,...destinyCard(g.players.find(x=>x.id===g.lastDestiny.playerId),ld.id)}:null,
        // 開局三選一：翻開的 3 張大家都看得到（選完就是明牌）。
        destinyOffer:g.phase==='destiny'&&cur?{playerId:cur.id,options:destinyOffer(g).options.map(id=>destinyCard(null,id))}:null,
        awaken:g.lastAwaken?(()=>{const a=g.lastAwaken,x=destinyById(a.destinyId),who=g.players.find(y=>y.id===a.playerId);return {seq:a.seq,playerId:a.playerId,name:who?.name||'',icon:x.icon,destiny:x.name,awaken:x.awaken.name,effect:x.awaken.effect}})():null,
        card:card?(g.lastDraw.hidden?{type:g.lastDraw.type,hidden:true,id:'',name:'好運卡（蓋牌）',desc:'只有抽到的人看得到，做完決定才公布。',note:g.lastDraw.note||'',seq:g.lastDraw.seq||0,isJob:false,isAsset:false,icon:'🂠'}
          :{type:g.lastDraw.type,id:card.id,name:card.name,desc:card.desc||'',note:g.lastDraw.note||'',seq:g.lastDraw.seq||0,isJob:isJobCard(card),isAsset:isAssetCard(card),icon:card.icon||'',
          ...(isJobCard(card)?{salary:card.salary,cond:jobConditionText(card)}:{})}):null,
        lottery:{pool:g.lottery?.pool??LOTTERY.start,price:LOTTERY.price,last:g.lastLottery?{playerId:g.lastLottery.playerId,seq:g.lastLottery.seq,tickets:g.lastLottery.tickets}:null},
        hand:g.lastHand?{playerId:g.lastHand.playerId,seq:g.lastHand.seq,name:cardById(g.lastHand.cardId)?.name||'',icon:cardById(g.lastHand.cardId)?.icon||'',text:g.lastHand.text}:null,
        // 機會卡的選項與機率只給輪到的玩家；大螢幕只看到「正在考慮」與結果。
        choiceKind:g.phase==='choice'&&pc?pc.kind:null,
        exam:g.lastExam?{name:ex.name,roll:g.lastExam.roll,bonus:g.lastExam.bonus,need:g.lastExam.need,ok:g.lastExam.ok}:null,
        result:g.lastResult?{text:g.lastResult.text,option:g.lastResult.option||''}:null,
        decision:last?{action:last.action,ruleId:last.ruleId}:null,
        pendingRoll:g.phase==='dice'&&g.pendingRoll?{playerId:g.pendingRoll.playerId,name:roller(g).name,kind:g.pendingRoll.kind,label:g.pendingRoll.label,dice:g.pendingRoll.dice}:null,
        lastRoll:g.lastRoll?{seq:g.lastRoll.seq,playerId:g.lastRoll.playerId,name:g.players.find(x=>x.id===g.lastRoll.playerId)?.name||'',kind:g.lastRoll.kind,label:g.lastRoll.label,dice:g.lastRoll.dice,bonus:g.lastRoll.bonus,sum:g.lastRoll.sum,text:g.lastRoll.text}:null,
        respond:g.phase==='respond'&&g.pendingResponse?{type:g.pendingResponse.type,fromId:g.pendingResponse.fromId,targetId:g.pendingResponse.targetId,to:responder(g).name}:null,
        log:publicLog.slice(0,LOG_KEEP),logCount:publicLog.length}};
  }
  // 只給本人的資料：現金、負債、收支預估、輪到自己時可以做的操作。
  privateView(token){
    const seat=this.seatByToken(token);if(!seat)return null;
    const g=this.game,base={seatId:seat.seatId,name:seat.name,roleId:seat.roleId,variant:this.variant};
    if(!g)return base;
    const p=g.players.find(x=>x.id===seat.playerId);if(!p)return base;
    const isMyTurn=g.status==='playing'&&this.currentPlayer()?.id===p.id,q=computeQuarter(g,p),job=jobOf(p),idn=this.identity(p);
    const pc=g.pendingChoice,choosing=g.phase==='choice'&&isMyTurn&&pc;
    const card=choosing&&pc.cardId?cardById(pc.cardId):null;
    const mustRespond=g.status==='playing'&&responder(g)?.id===p.id,mustRoll=g.status==='playing'&&roller(g)?.id===p.id;
    const car=carOffer(g,p),house=canBuyHouse(g,p),isRoles=p.variant==='roles',r=isRoles?roleById(p.roleId):null;
    const now=g.round,ally=p.effects.find(x=>x.source==='C13'&&x.until>=now),d=p.destinyId?destinyById(p.destinyId):null;
    let choice=null;
    if(choosing){
      const kind=pc.kind,opts=chanceOptions(g,p,card).map(o=>({index:o.index,key:o.key||'',label:o.label,stake:o.stake,affordable:o.affordable,reason:o.reason||'',detail:o.detail||'',odds:o.kind==='asset'?[]:(o.outcomes||[]).map(x=>({p:x.p,rollText:x.rollText||'',text:x.text}))}));
      choice=kind==='gamble'?{kind,id:'gamble',name:'賭癮發作',icon:'🎲',desc:`擲兩顆骰子押大（${8}–12）或小（2–6），7 莊家通殺。這把賭 ${gambleStake(p)} 萬。${destinyStatus(p,'D11').awakened?'你已經「見好就收」，可以不賭。':'輸了下一把加倍，贏了底注變大。'}`,notice:'',options:opts}
        :kind==='pick'?{kind,id:'pick',name:pc.drawKind==='abroad'?'國外卡：選一張':'機會卡：選一張',icon:pc.drawKind==='abroad'?'🌏':'📇',desc:`天命讓你翻開 ${pc.options.length} 張，挑一張來用。`,notice:'',options:opts}
        :kind==='lottery'?{kind,id:'lottery',name:'彩券行',icon:'🎰',desc:`每張 ${LOTTERY.price} 萬，擲三顆骰子：三個 6 頭獎拿走累積彩金（目前 ${g.lottery?.pool??LOTTERY.start} 萬）、其他三顆一樣 ${LOTTERY.second} 萬、順子 ${LOTTERY.third} 萬。${p.freeTickets?`你有 ${p.freeTickets} 張免費彩券。`:''}`,notice:'',options:opts}
        :kind==='airport'?{kind,id:'airport',name:'機場',icon:'✈️',desc:`剛好停在機場，可以買機票出國（${ticketPrice(g,p)?`${ticketPrice(g,p)} 萬`:'免費'}）。國外只用一個轉輪移動，走到終點自動回國。`,notice:'',options:opts}
        :{kind,id:card.id,name:card.name,icon:card.icon||'',desc:card.desc||'',
          ...(kind==='job'?{salary:card.salary,living:card.living,cond:jobConditionText(card),current:job.name}:{}),
          ...(isAssetCard(card)?{isAsset:true,market:card.sens?`目前行情 ×${assetFactor(g,card)}（成長率 ${g.economy.growth}%）`:`股價指數 ${g.economy.stock}`,current:job.name}:{}),
          notice:pc.declined?.length?g.lastResult?.text||'':'',options:opts};
    }
    const exam=isMyTurn&&g.phase==='exam'&&p.training?(()=>{const j=jobById(p.training.jobId),t=examTarget(p,j);return {name:j.name,need:t.need,bonus:t.bonus}})():null;
    return {...base,playerId:p.id,isMyTurn,phase:isMyTurn?g.phase:null,
      me:{cash:p.cash,totalDebt:totalDebt(p),netWorth:netWorth(p),progress:Math.round(goalProgress(g,p)*100),goal:goalText(p),goalType:isRoles?r.goal.type:'netWorth',goalAmount:isRoles?r.goal.amount??null:GOAL.netWorth,
        identity:idn,icon:idn.icon,roleName:idn.name,
        job:{name:job.name,icon:job.icon,salary:job.salary,living:job.living,desc:job.desc||''},
        destiny:d?destinyCard(p,d.id):null,
        destinyOffer:isMyTurn&&g.phase==='destiny'?destinyOffer(g).options.map(id=>destinyCard(p,id)):null,
        debts:p.debts.map(x=>({id:x.id,name:x.name,balance:x.balance,rate:debtRate(g,x),payment:x.payment,public:!!x.public})),
        fatigue:p.fatigue,burnout:burnoutOf(p),overtime:p.overtime,insured:p.insured,unemployedRounds:p.unemployedRounds,waitTurns:p.waitTurns,waitReason:p.waitReason||'',
        training:p.training?{name:jobById(p.training.jobId).name,need:p.training.need}:null,
        salaryFactor:p.salaryFactor,streak:p.streak,bestStreak:p.bestStreak,lastIncome:p.lastIncome,lastNet:p.lastNet,lastBreakdown:p.lastBreakdown,
        investments:p.investments.map(x=>({name:x.name,income:x.income,maturity:x.maturity})),
        assets:(p.assets??[]).map(a=>{const c=cardById(a.cardId),plan=assetPlan(a.cardId,a.key),x=expandInfo(g,p,a);
          return {id:a.id,icon:c.icon,name:c.name,plan:plan.label.replace(/（.*$/,''),type:a.type,value:assetValue(g,a),income:a.type==='job'?null:assetIncome(g,a),amount:a.amount||0,
            factor:c.sens?assetFactor(g,c):null,level:a.level||0,openAt:a.type==='angel'&&a.opened!=='run'?a.openAt:null,sellable:!(a.type==='angel'&&a.opened!=='run'),
            expand:x&&x.level<x.max?{label:x.label,cost:x.cost,dice:x.dice,add:x.add,reason:x.reason}:null}}),
        hand:(p.hand??[]).map(x=>{const c=cardById(x.cardId);return {id:x.id,cardId:x.cardId,icon:c?.icon||'',name:c?.name||x.cardId,desc:c?.desc||'',leg:x.leg||'',use:c?.use||'',block:handCardBlock(g,p,x),
          needs:c?.id==='F01'?'target':c?.id==='F06'?'steps':'',max:c?.id==='F06'?(p.track==='abroad'?c.maxAbroad:c.maxMain):0}}),handLimit:handLimit(p),openHand:openHand(p),
        luckBonus:p.luckBonus||0,freeTickets:p.freeTickets||0,
        extraDestinies:(p.extraDestinies??[]).map(id=>destinyCard(p,id)),
        targets:g.players.filter(x=>x.id!==p.id&&!x.bankrupt).map(x=>({id:x.id,name:x.name,handCount:x.hand.length})),
        lastHand:g.lastHand&&[g.lastHand.playerId,g.lastHand.victimId].includes(p.id)?{seq:g.lastHand.seq,text:g.lastHand.playerId===p.id?g.lastHand.privateText:g.lastHand.text}:null,
        lastSecret:g.lastResult?.privateText&&g.lastResult.playerId===p.id?g.lastResult.privateText:'',
        alliance:ally?{until:ally.until,partner:g.players.find(x=>x.id===ally.partnerId)?.name||''}:null,
        penalties:p.effects.filter(x=>x.until>=now&&['C13-fallout','C13-decline'].includes(x.source)).map(x=>({text:x.source==='C13-fallout'?'合作鬧翻':'拒絕合作',income:x.income,until:x.until})),
        caseIn:round1(p.flatIncomes.filter(x=>x.until>=now&&x.label==='搶下的案子').reduce((s,x)=>s+x.amount,0)),
        caseOut:round1(p.flatIncomes.filter(x=>x.until>=now&&x.label==='被搶走的案子').reduce((s,x)=>s+x.amount,0)),
        preview:{earned:q.earned,living:q.living,debt:q.debt,net:q.net},
        creditRoom:Math.max(0,creditLimit(p)-creditUsed(p)),creditRate:g.economy.rate+8,
        car:{owned:!!p.owns.car,useHighway:!!p.useHighway,price:car.price,down:car.down,loan:car.loan,payment:car.payment,dsr:car.dsr,cashOk:car.cashOk,loanOk:car.loanOk,isGoal:isRoles&&r.goal.type==='car'},
        house:isRoles&&r.goal.type==='house'?{owned:!!p.owns.house,ok:!!house.ok,price:house.price,down:house.down,dsr:house.dsr,dsrLimit:r.goal.dsr}:null,
        overtimeLevels:Object.entries(OVERTIME).map(([lv,o])=>({level:Number(lv),label:o.label,income:o.income,fatigue:FATIGUE[`overtime${lv}`]})),
        fatigueRules:{normal:FATIGUE.none,rest:FATIGUE.restStop,burnout:burnoutOf(p),penalty:FATIGUE.burnoutIncome}},
      choice,exam,roll:mustRoll?{kind:g.pendingRoll.kind,label:g.pendingRoll.label,dice:g.pendingRoll.dice}:null,
      respond:mustRespond?respondOptions(g):null};
  }
}
