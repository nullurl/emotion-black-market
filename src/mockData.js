export const bannedWords = ["药", "烟", "酒", "枪", "刀", "博彩", "处方", "证券", "彩票", "贷款", "代孕"];
export const tones = { green: "#18a873", red: "#cf4c63", blue: "#2f619d", gold: "#c7903a", violet: "#7652ad" };
export const palettes = [["#12100d", "#c7903a"], ["#2f619d", "#cf4c63"], ["#18a873", "#efc15f"], ["#7652ad", "#9caf71"], ["#6a5140", "#cf4c63"], ["#2f619d", "#9daf65"]];
export const STORAGE_KEY = "emotion-black-market-state-v3";

export const seedItems = [
  { id: 1, name: "读完的海边小说", owner: "夜航摊主", want: "旧书 / 安静夜晚", ask: 22, note: "可换手写明信片、小摆件或安静夜晚情绪点", exchangeType: "物品 / 情绪", memeType: "normal", valueGap: "low", absurdScore: 31, riskLevel: "safe", tradeIntent: "serious", art: 0 },
  { id: 2, name: "桌面机械键盘", owner: "加班撤退者", want: "咖啡器具 / 松弛感", ask: 38, note: "想换咖啡器具、植物或一次桌面整理", exchangeType: "物品 / 服务", memeType: "normal", valueGap: "low", absurdScore: 36, riskLevel: "safe", tradeIntent: "serious", art: 1 },
  { id: 3, name: "陶土香插", owner: "慢手作", want: "旧书 / 被理解", ask: 28, note: "接受书、香、手作交换，也可补情绪点", exchangeType: "物品 / 情绪", memeType: "normal", valueGap: "low", absurdScore: 29, riskLevel: "safe", tradeIntent: "serious", art: 2 },
  { id: 4, name: "露营折叠灯", owner: "周末逃跑员", want: "户外小物 / 一点勇气", ask: 31, note: "想换工具、户外小物或路线攻略", exchangeType: "物品 / 服务", memeType: "normal", valueGap: "low", absurdScore: 34, riskLevel: "safe", tradeIntent: "serious", art: 3 },
  { id: 5, name: "胶片相机背带", owner: "暗房门口", want: "旧书唱片 / 安静夜晚", ask: 18, note: "可换旧书、唱片、冲扫互助", exchangeType: "物品 / 服务", memeType: "normal", valueGap: "low", absurdScore: 27, riskLevel: "safe", tradeIntent: "serious", art: 4 },
  { id: 6, name: "手冲滤杯", owner: "清晨盘口", want: "茶具 / 松弛感", ask: 25, note: "想换茶具、咖啡豆或一次技能互助", exchangeType: "物品 / 服务", memeType: "normal", valueGap: "low", absurdScore: 33, riskLevel: "safe", tradeIntent: "serious", art: 5 },
  { id: 7, name: "一杯柠檬茶", owner: "许愿池散户", want: "MacBook Air / 被世界善待", ask: 18, note: "我知道不太可能，但想看看评论区能补出什么方案", exchangeType: "物品 / 情绪", memeType: "absurd", valueGap: "extreme", absurdScore: 96, riskLevel: "watch", tradeIntent: "meme", art: 0 },
  { id: 8, name: "四张 A4 纸", owner: "周一受害者", want: "一次无痛周一", ask: 12, note: "愿望型挂单，欢迎补价建议，不默认进入交付", exchangeType: "物品 / 情绪", memeType: "wish", valueGap: "extreme", absurdScore: 88, riskLevel: "safe", tradeIntent: "meme", art: 1 },
  { id: 9, name: "一包跳跳糖", owner: "勇气批发商", want: "30 点勇气", ask: 30, note: "轻量抽象报价，可以认真聊，也可以围观", exchangeType: "物品 / 情绪", memeType: "absurd", valueGap: "medium", absurdScore: 62, riskLevel: "safe", tradeIntent: "serious", art: 2 },
  { id: 10, name: "一个真诚比心", owner: "比心营业员", want: "桌面机械键盘", ask: 16, note: "服务和情绪混合报价，评论区请帮我加点筹码", exchangeType: "服务 / 情绪", memeType: "wish", valueGap: "medium", absurdScore: 74, riskLevel: "safe", tradeIntent: "meme", art: 3 }
];

export function createInitialState() {
  return {
    margin: 180,
    swaps: 2,
    matched: 18,
    spot: 37.8,
    activeAppRole: null,
    hasEnteredApp: false,
    autoTicker: true,
    tickCount: 0,
    volatility: 62,
    depth: 126,
    moodTrend: "松弛偏多",
    buyerProfile: {
      mbti: "INFP",
      dimensions: { relax: 3, anxiety: 3, pain: 2, courage: 4, trust: 3 },
      currency: { total: 180, relax: 54, anxiety: 38, pain: 18, courage: 42, trust: 28 }
    },
    marketFilter: "all",
    marketSearch: "",
    orderFilter: "all",
    orderSearch: "",
    pending: null,
    selectedTradeId: null,
    authMode: "login",
    activeRole: "all",
    user: null,
    roles: { buyer: 128, seller: 46, platform: 3 },
    candles: [
      [32, 18, "green"], [50, 30, "green"], [58, 22, "red"], [66, 36, "green"],
      [52, 24, "red"], [78, 42, "green"], [70, 30, "red"], [90, 44, "green"],
      [82, 38, "green"], [102, 50, "red"], [76, 34, "green"], [96, 46, "green"],
      [84, 36, "red"], [106, 48, "green"], [92, 40, "green"], [116, 54, "red"]
    ],
    listings: seedItems.map((item) => ({ ...item, sellerId: item.owner, status: "active", reviewStatus: "approved", views: 30 + item.id * 7, likes: 6 + item.id * 3, createdAt: Date.now() - item.id * 3600000 })),
    orders: [],
    trades: [
      { id: 9001, mode: "swap", listingId: 3, title: "陶土香插", buyerId: "诗集收藏者", sellerId: "慢手作", status: "completed", price: 28, offeredItems: "一本诗集", requestedItems: "陶土香插", delivery: "同城自提", createdAt: Date.now() - 7200000, updatedAt: Date.now() - 5400000 }
    ],
    positions: [],
    messages: [{ id: 1, tradeId: 9001, author: "慢手作", text: "已完成交换，香插换到一本诗集。", createdAt: Date.now() - 5400000 }],
    communityPosts: [
      { id: 1, type: "求换", author: "周末逃跑员", text: "露营折叠灯想换一点勇气，也接受户外小工具。", linkedListingId: 4, likes: 18, comments: 4, createdAt: Date.now() - 4200000 },
      { id: 2, type: "晒单", author: "慢手作", text: "陶土香插换到诗集，今晚的被理解指数上涨。", linkedListingId: 3, likes: 31, comments: 8, createdAt: Date.now() - 2600000 },
      { id: 3, type: "行情讨论", author: "清晨盘口", text: "松弛感溢价持续上升，咖啡器具挂单明显变热。", linkedListingId: 6, likes: 12, comments: 2, createdAt: Date.now() - 1200000 }
    ],
    reviewQueue: [
      { id: 1, listingId: 2, title: "降噪耳机", owner: "我的匿名摊位", meta: "想换旧书 / 松弛感 / 参考溢价 26" },
      { id: 2, listingId: 4, title: "露营折叠灯", owner: "周末逃跑员", meta: "想换户外小物 / 一点勇气 / 参考溢价 31" }
    ],
    riskQueue: [
      { id: 1, title: "禁售词命中", meta: "已拦截 4 次高风险挂单" },
      { id: 2, title: "异常溢价", meta: "3 个委托单超过情绪溢价阈值" }
    ],
    disputeQueue: [],
    reportQueue: [{ id: 1, title: "社区帖子举报", meta: "1 条避坑帖等待平台复核" }],
    opsQueue: [
      { id: 1, title: "今日撮合率", meta: "42% / 较昨日 +8%" },
      { id: 2, title: "活跃情绪", meta: "松弛感、被理解、安静夜晚" }
    ],
    feedEvents: [
      { id: 1, title: "CALL 成交", copy: "有人买入松弛看涨，换物优先级+1", time: "刚刚", tone: "green", type: "contract" },
      { id: 2, title: "以物易物", copy: "陶土香插换到一本诗集", time: "1分钟前", tone: "violet", type: "trade" },
      { id: 3, title: "PUT 成交", copy: "焦虑回落合约触发止盈", time: "2分钟前", tone: "red", type: "contract" },
      { id: 4, title: "合规拦截", copy: "受限商品未进入黑市盘口", time: "3分钟前", tone: "gold", type: "risk" }
    ]
  };
}