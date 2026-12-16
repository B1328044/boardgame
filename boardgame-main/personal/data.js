// 人生棋局：所有金額單位為「萬元」，一回合代表一季（3 個月）。
// 所有人從相同的基本工作與學貸開始，靠工作卡、天命卡與理財決策拉開差距。
// 改動數值後請重跑 simulate.mjs 並產出試算表報告。

export const UNIT='萬';

/* ---------- 收入階層 ---------- */
// 市場事件、部分卡片的金額依「階層」而定；玩家的階層由手上的工作卡決定（沒有工作卡＝基層的基本工作）。
export const TIERS=[
  {id:'low',name:'基層',icon:'🧹'},
  {id:'office',name:'上班族',icon:'💼'},
  {id:'exec',name:'高薪專業',icon:'🏙️'},
  {id:'free',name:'自由業',icon:'🎨'}
];

/* ---------- 角色（B 角色版用） ---------- */
// 角色版：開局選角色，各有收入、負債與勝利目標（組員校準的數值）。工作卡版不使用。
// salary：每季稅後收入；living：每季生活費（隨物價指數上升）；debts：起始負債。
// rate 為年利率（%），payment 為每季應繳；variable=true 代表跟著央行利率浮動。
export const ROLES=[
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
export const START={cash:5,debts:[{type:'student',name:'學貸',balance:36,rate:1.5,payment:1.5,public:true}]};
// 勝利：淨資產（現金＋投資＋車子殘值－負債）先達標者獲勝；季數用完時淨資產最高者獲勝。
export const GOAL={netWorth:300,text:'淨資產達到 300 萬'};

/* ---------- 工作卡（混在機會卡牌堆中） ---------- */
// salary／living：每季收入與生活費；tier：收入階層；cond：取得條件
//   wait：先停留 N 回合受訓，之後擲一顆骰子 ≥ dice 才錄取；dice：當場擲骰；cost：先付學費；car：需要有車
// perk：flyFree 搭機免費、flyHalf 機票半價；fatigue：每季額外疲勞；skipRoll：每回合擲一顆骰子，≤ 這個點數就無法移動
// vol：自由業收入浮動範圍 [最低倍數, 幅度]；每季擲一顆骰子，倍數＝最低 + 幅度 ×（點數 − 1）÷ 5
export const BASE_JOB={id:'J00',name:'基本工作',icon:'🧾',tier:'low',salary:9,living:4.4,desc:'沒有工作卡時的工作：時薪打工、門市、臨時工。'};
export const JOBS=[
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
export const DESTINY_OFFER=3;
export const DESTINY_RULES={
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
export const DESTINIES=DESTINY_LIST.map(d=>({...d,desc:`${d.perk}\n代價：${d.cost}\n覺醒「${d.awaken.name}」（${d.awaken.goal}）：${d.awaken.effect}`}));

/* ---------- 棋盤 ---------- */
export const TILE_TYPES={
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
export const BOARD=[{type:'home'},...LAYOUT.map(type=>({type}))];
// 高速公路：有車的玩家經過第 12 格交流道時改走這條，從中央斜穿 7 格到第 28 格出口（略過 13–27 格）；每經過一個收費站付 toll。
export const HIGHWAY={from:12,to:28,tiles:['fortune','chance','toll','chance','fortune','toll','chance'].map(type=>({type})),toll:1};
// 國外（右上角的浮空島，4×4 小環 12 格）：剛好停在機場時可買機票飛過去；在國外只用一個轉輪移動；走到「回國」自動回到機場。
export const ABROAD={tiles:['arrival',...Array(10).fill('abroad'),'return'].map(type=>({type})),ticket:8,airport:9};
// 等角棋盤的格子座標（畫面用）：主地圖是 n×n 外圈、高速公路在 x=m 這一列、國外島是 k×k 小環。
export const MAP=(()=>{
  const ring=n=>{const r=[];for(let y=n-1;y>=1;y--)r.push([n-1,y]);for(let x=n-1;x>=1;x--)r.push([x,0]);for(let y=0;y<=n-2;y++)r.push([0,y]);for(let x=0;x<=n-2;x++)r.push([x,n-1]);return r};
  const n=9,m=4,k=4;
  return {n,m,k,main:ring(n),highway:Array.from({length:n-2},(_,i)=>[m,i+1]),abroad:ring(k)};
})();
// 車子：有車的玩家，每個轉輪的 1／2／3 視為 4／5／6；可全額付清或貸款（頭期 20%，固定年息 3.5%，20 季攤還，明牌）。
export const CAR={price:60,rolesPrice:100,downPct:20,rate:3.5,quarters:20,resale:.8,boost:{1:4,2:5,3:6}};

/* ---------- Fortune：好運卡 ---------- */
// 抽到時只有本人看得到（蓋牌），做完決定才公布。weight 為抽中權重。
// kind：instant 抽到就結算；hold 收進手牌（每人最多 HAND_LIMIT 張，蓋著），之後在對的時機才用。
// use（手牌的使用時機）：turn 自己回合拉霸前或理財時；roll 只能在拉霸前；loss 抽到災難卡時；lottery 路過彩券行時自動使用。
export const HAND_LIMIT=3;
export const FORTUNE_CARDS=[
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
export const LOTTERY={tile:6,price:2,max:1,start:50,add:1,second:10,third:2};
export function lotteryPrize(dice){
  const d=[...dice].sort((a,b)=>a-b);
  if(d[0]===d[2])return d[0]===6?'jackpot':'second';
  if(d[1]===d[0]+1&&d[2]===d[1]+1)return 'third';
  return null;
}

/* ---------- Market：影響整個市場 ---------- */
// macro：對成長率、通膨、失業率、股市的衝擊（依 decay 逐季衰減）；rateShock：直接調整政策利率。
// roles：各階層的收入／生活費百分比變動（持續 duration 季）；permanent：永久薪資或物價變動；cash：一次性給付。
export const MARKET_EVENTS=[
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
export const CHANCE_CARDS=[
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
export const INTERACT={
  alliance:{acceptRoll:6,pct:15,rounds:3,falloutPct:-10,falloutRounds:2,share:.2,declinePct:-5,declineRounds:2,maxInvites:2},
  steal:{fee:1,minTarget:4,maxTarget:10,share:.1,cap:3,rounds:2,counterFee:1,immunity:2},
  lawsuit:{winRoll:6,pct:15}   // 背叛：被背叛方擲兩顆骰子 ≥ 6 勝訴，賠償＝合作剩餘季數 × 15% × 被背叛方平均薪資，案子也要還回來
};

/* ---------- 骰子 ---------- */
// n 顆骰子點數和落在 [lo, hi] 的機率。
export function diceOdds(n,lo,hi){let c=0;const t=6**n;for(let i=0;i<t;i++){let sum=0,x=i;for(let k=0;k<n;k++){sum+=x%6+1;x=Math.floor(x/6)}if(sum>=lo&&sum<=hi)c++}return c/t}
export const rollText=(n,lo,hi)=>`${n===2?'兩顆骰':'擲'} ${lo===hi?lo:hi===6*n?`≥ ${lo}`:lo===n?`≤ ${hi}`:`${lo}–${hi}`}`;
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
export const ASSET_CARDS=[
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
export const ASSET_JOBS=ASSET_CARDS.flatMap(c=>c.plans.filter(x=>x.type==='job').map(x=>({id:`${c.id}-${x.key}`,icon:c.icon,cond:{},asset:c.id,plan:x.key,
  desc:`來自機會卡「${c.name}」：收入隨行情浮動。`,...x.job})));

/* ---------- Loss：毀滅性打擊 ---------- */
// insured：有保險時的實際損失比例（理賠八成 → 0.2）。
export const LOSS_CARDS=[
  {id:'L01',name:'重病住院',cost:20,insurable:true,income:-50,desc:'住院開刀，醫藥費 20 萬，本季收入減半。'},
  {id:'L02',name:'被裁員／案源斷炊',unemployed:{low:2,office:2,exec:1,free:2},desc:'失去收入。基層與上班族可領失業給付（六成薪），高薪專業人士一季內就找到新工作，自由業沒有任何保障。'},
  {id:'L03',name:'遇到詐騙集團',cashPct:30,cap:100,desc:'假投資、真詐騙，存款被騙走三成（最多 100 萬）。'},
  {id:'L04',name:'嚴重車禍',cost:15,insurable:true,skip:true,desc:'修車加醫藥費 15 萬，下一回合無法行動。'},
  {id:'L05',name:'住處火災',cost:{low:10,office:15,exec:25,free:10},insurable:true,desc:'家具家電全毀，住得越好、損失越大。'},
  {id:'L06',name:'投資標的被掏空',wipeInvestments:true,cost:5,desc:'所有投資歸零；沒有投資的人也賠了 5 萬手續費與違約金。'}
];

/* ---------- 經濟與 AI 央行 ---------- */
export const ECONOMY={growth:2,inflation:2,unemployment:4,rate:2,stock:100,noise:.6};
export const INSURANCE={premium:.6,coverage:.8};
export const FATIGUE={none:-20,overtime1:10,overtime2:25,burnout:70,burnoutIncome:-20,restStop:-20};
export const OVERTIME={1:{income:15,label:'加班'},2:{income:30,label:'爆肝'}};
export const CREDIT={spread:8,limitQuarters:2};
// 規則依優先序檢查，採用第一條符合的；利率調整後冷卻 2 季。
// 謠言類機會卡（C01、C02、C07）期望值刻意設為負：跟風消息長期來看會賠錢。
export const CENTRAL_BANK_RULES=[
  {id:'R1',name:'通膨失控',test:'inflation>=4',action:+.5,text:'通膨 ≥ 4% → 升息 0.5 個百分點'},
  {id:'R2',name:'經濟衰退',test:'growth<=-2',action:-.5,text:'成長率 ≤ −2% → 降息 0.5 個百分點'},
  {id:'R3',name:'通膨偏高',test:'inflation>=3',action:+.25,text:'通膨 ≥ 3% → 升息 0.25 個百分點'},
  {id:'R4',name:'失業偏高',test:'unemployment>=6',action:-.25,text:'失業率 ≥ 6% → 降息 0.25 個百分點'},
  {id:'R5',name:'股市崩跌',test:'stockDrop>=20',action:-.25,text:'股市單季跌 ≥ 20% → 降息 0.25 個百分點'},
  {id:'R6',name:'景氣過熱',test:'growth>=4',action:+.25,text:'成長率 ≥ 4% → 升息 0.25 個百分點'},
  {id:'R7',name:'回歸中性',test:'rate>=2.5&&inflation<=2.5',action:-.25,text:'利率 ≥ 2.5% 且通膨 ≤ 2.5% → 降息 0.25 個百分點（通膨退燒後把利率慢慢降回中性的 2%）'}
];
export const RATE_BOUNDS=[.125,6];

/* ---------- 預留功能 ---------- */
export const PLANNED={
  stock:['個股與 ETF 買賣，價格跟著景氣指數與市場事件波動','股利與除權息','融資融券（槓桿風險）'],
  shop:['保險方案（醫療、意外、產險）','進修課程與證照','代步工具、家電等消費品（影響疲勞或生活費）','理財顧問服務']
};

/* ---------- 國外卡（只在國外路線抽） ---------- */
// 好處比主地圖多，但也有少量更糟的懲罰。cost 為損失；insurable 可用保險減輕；wait 為受困回合。
export const ABROAD_CARDS=[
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
export const ECON_TILES={
  recession:{label:'衰退',growth:-1.5,flip:[3,21],to:'loss',text:'景氣衰退：第 3、21 格的市場格變成災難格'},
  boom:{label:'過熱',growth:3.5,fortuneMultiplier:1.5,text:'景氣過熱：好運卡的現金（退稅、遺產）×1.5'}
};
