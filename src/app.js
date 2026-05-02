import { createBackend } from "./backend.js";
import { bannedWords, createInitialState, palettes, seedItems, STORAGE_KEY, tones } from "./mockData.js";

const backend = createBackend({ storageKey: STORAGE_KEY });
const state = createInitialState();

const INITIAL_STATE = JSON.stringify(state);
const $ = (id) => document.getElementById(id);
const roleNames = { buyer: "买家", seller: "卖家", platform: "平台方" };
const memeLabels = { normal: "正常换物", absurd: "抽象换物", wish: "许愿换物", watch: "围观帖" };
const gapLabels = { low: "低反差", medium: "中反差", extreme: "极端反差" };
const intentLabels = { serious: "认真协商", meme: "玩梗围观" };
const statusText = { requested: "待回应", negotiating: "协商中", accepted: "已接受", delivering: "交付中", completed: "已完成", cancelled: "已取消", disputed: "平台介入", settled: "已结算" };
let tickerTimer = null;

function nowId() {
  return Date.now() + Math.floor(Math.random() * 1000);
}

function currentAlias() {
  return state.user ? state.user.alias : "我的匿名会员";
}

async function saveState() {
  try { await backend.saveState(state); } catch (error) { console.warn("无法保存应用状态", error); }
}

async function restoreState() {
  try {
    const saved = await backend.loadState();
    if (saved) Object.assign(state, saved);
    normalizeState();
  } catch (error) {
    console.warn("无法恢复应用状态", error);
    normalizeState();
  }
}

function normalizeState() {
  state.hasEnteredApp = false;
  state.activeAppRole = null;
  state.autoTicker = state.autoTicker !== false;
  state.buyerProfile ||= JSON.parse(INITIAL_STATE).buyerProfile;
  state.buyerProfile.dimensions ||= { relax: 3, anxiety: 3, pain: 2, courage: 4, trust: 3 };
  state.buyerProfile.currency ||= { total: state.margin || 180, relax: 54, anxiety: 38, pain: 18, courage: 42, trust: 28 };
  state.marketFilter ||= "all";
  state.marketSearch ||= "";
  state.orderFilter ||= "all";
  state.orderSearch ||= "";
  if (!Array.isArray(state.listings)) {
    const legacyItems = Array.isArray(state.items) ? state.items : seedItems;
    state.listings = legacyItems.map((item, index) => ({ ...item, status: "active", reviewStatus: "approved", views: 24 + index * 9, likes: 5 + index * 4, createdAt: Date.now() - index * 3600000 }));
  }
  seedItems.forEach((seed) => {
    if (!state.listings.some((item) => item.id === seed.id)) {
      state.listings.push({ ...seed, sellerId: seed.owner, status: "active", reviewStatus: seed.valueGap === "extreme" ? "watchOnly" : "approved", views: 30 + seed.id * 7, likes: 6 + seed.id * 3, createdAt: Date.now() - seed.id * 3600000 });
    }
  });
  state.listings.forEach((item) => {
    if (!item.exchangeType) item.exchangeType = inferExchangeType(`${item.want || ""} ${item.note || ""}`);
    item.memeType ||= inferMemeType(item);
    item.valueGap ||= inferValueGap(item);
    item.absurdScore = normalizeAbsurdScore(item);
    item.riskLevel ||= item.valueGap === "extreme" ? "watch" : "safe";
    item.tradeIntent ||= item.memeType === "normal" ? "serious" : "meme";
    if (item.reviewStatus === "approved" && item.tradeIntent === "meme" && item.valueGap === "extreme") item.reviewStatus = "watchOnly";
    item.bumpSuggestions ||= [];
  });
  state.items = state.listings;
  if (!Array.isArray(state.orders)) state.orders = [];
  if (!Array.isArray(state.trades)) state.trades = [];
  state.trades.forEach((trade) => { trade.tradeIntent ||= trade.mode === "watch" ? "meme" : "serious"; });
  if (!Array.isArray(state.positions)) state.positions = [];
  if (typeof state.positions === "number") state.positions = [];
  if (!Array.isArray(state.messages)) state.messages = [];
  if (!Array.isArray(state.communityPosts)) state.communityPosts = [];
  if (!Array.isArray(state.feedEvents)) {
    state.feedEvents = Array.isArray(state.feed) ? state.feed.map(([title, copy, time, tone], index) => ({ id: index + 1, title, copy, time, tone, type: "legacy" })) : [];
  }
  state.feed = state.feedEvents.map((event) => [event.title, event.copy, event.time || "刚刚", event.tone || "blue"]);
  state.reviewQueue ||= [];
  state.riskQueue ||= [];
  state.disputeQueue ||= [];
  state.reportQueue ||= [];
  state.opsQueue ||= [];
  state.selectedTradeId ||= state.trades[0]?.id || null;
}

function resetDemoState() {
  const fresh = JSON.parse(INITIAL_STATE);
  Object.keys(state).forEach((key) => delete state[key]);
  Object.assign(state, fresh);
  normalizeState();
  saveState();
  renderAll();
  syncTicker();
  showToast("演示数据已重置。");
}

function addFeed(title, copy, tone = "blue", type = "market") {
  const event = { id: nowId(), title, copy, time: "刚刚", tone, type, createdAt: Date.now() };
  state.feedEvents.unshift(event);
  state.feedEvents = state.feedEvents.slice(0, 40);
  state.feed = state.feedEvents.map((entry) => [entry.title, entry.copy, entry.time, entry.tone]);
  renderFeed();
}

function visibleListings() {
  const search = state.marketSearch.trim().toLowerCase();
  return state.listings.filter((item) => {
    const active = item.status === "active" && item.reviewStatus !== "rejected";
    const filterText = `${item.want}${item.exchangeType || ""}${item.note}${memeLabels[item.memeType] || ""}${item.memeType || ""}${item.valueGap || ""}`;
    const mood = state.marketFilter === "all" || filterText.includes(state.marketFilter) || item.memeType === state.marketFilter;
    const text = `${item.name}${item.owner}${item.want}${item.exchangeType || ""}${item.note}${memeLabels[item.memeType] || ""}`.toLowerCase().includes(search);
    return active && mood && (!search || text);
  });
}

function openPositions() {
  return state.positions.filter((position) => position.status === "open");
}

function activeTrades() {
  return state.trades.filter((trade) => !["completed", "cancelled", "settled"].includes(trade.status));
}

function inferExchangeType(text) {
  const serviceWords = ["技能", "互助", "整理", "攻略", "维修", "冲扫", "陪", "教程", "服务"];
  const emotionWords = ["松弛", "焦虑", "勇气", "理解", "安静", "情绪", "痛苦", "信任"];
  const hasService = serviceWords.some((word) => text.includes(word));
  const hasEmotion = emotionWords.some((word) => text.includes(word));
  if (hasService && hasEmotion) return "服务 / 情绪";
  if (hasService) return "物品 / 服务";
  if (hasEmotion) return "物品 / 情绪";
  return "物品 / 物品";
}

function inferMemeType(item) {
  const text = `${item.name || ""}${item.want || ""}${item.note || ""}`;
  if (["许愿", "不太可能", "无痛周一", "比心"].some((word) => text.includes(word))) return "wish";
  if (["MacBook", "抽象", "离谱", "跳跳糖"].some((word) => text.includes(word))) return "absurd";
  return "normal";
}

function inferValueGap(item) {
  const text = `${item.name || ""}${item.want || ""}${item.note || ""}`;
  if (["MacBook", "无痛周一", "保时捷", "埃尔法"].some((word) => text.includes(word))) return "extreme";
  if (["勇气", "机械键盘", "比心", "抽象"].some((word) => text.includes(word))) return "medium";
  return "low";
}

function normalizeAbsurdScore(item) {
  if (Number.isFinite(Number(item.absurdScore))) return Math.max(0, Math.min(99, Number(item.absurdScore)));
  const base = item.valueGap === "extreme" ? 86 : item.valueGap === "medium" ? 62 : 28;
  const heat = Math.min(12, Math.round(((item.likes || 0) + (item.views || 0) / 8) / 3));
  const memeBonus = item.memeType === "normal" ? 0 : item.memeType === "wish" ? 7 : 10;
  return Math.max(0, Math.min(99, base + heat + memeBonus));
}

function absurdHint(score) {
  if (score >= 86) return "建议围观，不建议认真成交";
  if (score >= 60) return "有点抽象，但可以聊";
  return "正常换物，可进入协商";
}

function createWatchPost(listing, source = "market") {
  const post = {
    id: nowId(),
    type: listing.memeType === "wish" ? "许愿换物" : "抽象换物",
    author: currentAlias(),
    text: `${listing.name} 想换 ${listing.want}。离谱指数 ${listing.absurdScore}，${absurdHint(listing.absurdScore)}。`,
    linkedListingId: listing.id,
    likes: 0,
    comments: 0,
    bumpCount: 0,
    memeType: listing.memeType,
    valueGap: listing.valueGap,
    tradeIntent: "meme",
    createdAt: Date.now()
  };
  state.communityPosts.unshift(post);
  listing.views += 1;
  listing.likes += 1;
  addFeed("围观许愿", `${listing.name} 被送进黑市许愿池`, "violet", source);
  renderAll();
  saveState();
  showToast("已进入社区围观，不占用正式交易交付流。良心建议：评论区先补价。");
}

function addBumpSuggestion(postId, text = "再加一包番茄酱，离成交近了 0.1%。") {
  const post = state.communityPosts.find((entry) => entry.id === postId);
  if (!post) return;
  post.comments += 1;
  post.bumpCount = (post.bumpCount || 0) + 1;
  state.messages.unshift({ id: nowId(), tradeId: null, postId, author: currentAlias(), text, kind: "bump", createdAt: Date.now() });
  addFeed("补价建议", `${currentAlias()} 给${post.type}补了一点筹码`, "gold", "community");
  renderCommunity();
  renderAdmin();
  saveState();
}

function memeRankings() {
  return [...state.listings]
    .filter((item) => item.riskLevel !== "restricted" && item.memeType !== "normal")
    .sort((a, b) => (b.absurdScore + b.likes) - (a.absurdScore + a.likes))
    .slice(0, 4);
}

function memeQueue() {
  return state.listings
    .filter((item) => item.memeType !== "normal" || item.tradeIntent === "meme" || item.reviewStatus === "watchOnly")
    .map((item) => ({
      id: item.id,
      title: item.name,
      owner: item.owner,
      meta: `${memeLabels[item.memeType]} / 离谱指数 ${item.absurdScore} / ${gapLabels[item.valueGap]} / ${item.reviewStatus === "watchOnly" ? "仅展示" : intentLabels[item.tradeIntent]}`
    }));
}

function renderStats() {
  $("margin").textContent = state.margin;
  $("positions").textContent = openPositions().length;
  $("swaps").textContent = state.swaps;
  $("matched").textContent = state.trades.filter((trade) => trade.status === "completed").length + state.matched;
  $("spot").textContent = state.spot.toFixed(1);
  $("callPremium").textContent = Math.max(10, Math.round(18 + (state.spot - 37) * .8));
  $("putPremium").textContent = Math.max(8, Math.round(14 + (37 - state.spot) * .7));
  renderTickerMeta();
}

function renderTickerMeta() {
  const callBid = Math.max(8, 18 + (state.spot - 37) * .82 + state.volatility * .018);
  const putAsk = Math.max(7, 14 + (37 - state.spot) * .72 + state.volatility * .015);
  $("volatilityValue").textContent = `${Math.round(state.volatility)}%`;
  $("moodTrend").textContent = state.moodTrend;
  $("depthValue").textContent = `${state.depth} 单`;
  $("callBid").textContent = callBid.toFixed(1);
  $("putAsk").textContent = putAsk.toFixed(1);
  $("tickerStatus").textContent = state.autoTicker ? "实时行情" : "行情暂停";
  $("tickerToggle").textContent = state.autoTicker ? "暂停行情" : "继续行情";
}

function renderAuth() {
  $("authName").textContent = state.user ? state.user.alias : "未登录";
  $("loginOpen").textContent = state.user ? "切换" : "登录";
  $("registerOpen").textContent = state.user ? "退出" : "注册";
}

function renderRoleShell() {
  const hasEntered = state.hasEnteredApp === true && state.activeAppRole;
  const portal = document.querySelector(".portal-poster");
  const switcher = document.querySelector(".role-switch");
  if (portal) portal.hidden = Boolean(hasEntered);
  if (switcher) switcher.hidden = !hasEntered;
  document.body.classList.toggle("is-at-portal", !hasEntered);
  document.body.classList.toggle("is-in-role", Boolean(hasEntered));
  document.querySelectorAll("[data-role-panel]").forEach((panel) => {
    panel.hidden = !hasEntered || panel.dataset.rolePanel !== state.activeAppRole;
  });
  document.querySelectorAll("[data-role-switch]").forEach((button) => {
    button.classList.toggle("active", button.dataset.roleSwitch === state.activeAppRole);
  });
}

function renderBuyerProfile() {
  const profile = state.buyerProfile;
  $("mbtiSelect").value = profile.mbti;
  Object.entries(profile.dimensions).forEach(([key, value]) => {
    const input = $(`q${key[0].toUpperCase()}${key.slice(1)}`);
    if (input) input.value = value;
  });
  const currency = profile.currency;
  $("currencyBreakdown").innerHTML = [
    ["情绪货币", currency.total], ["松弛储备", currency.relax], ["焦虑折价", currency.anxiety],
    ["痛苦消耗", currency.pain], ["勇气杠杆", currency.courage], ["被理解", currency.trust]
  ].map(([label, value]) => `<div class="wallet-pill"><span>${label}</span><strong>${value}</strong></div>`).join("");
}

function renderChart() {
  const chart = $("chart");
  const line = chart.querySelector(".strike-line") || document.createElement("div");
  line.className = "strike-line";
  line.innerHTML = "<span>行权线 40</span>";
  chart.innerHTML = "";
  chart.appendChild(line);
  state.candles.forEach(([range, body, tone], i) => {
    const candle = document.createElement("div");
    candle.className = "candle";
    candle.style.setProperty("--range", `${range}px`);
    candle.style.setProperty("--body", `${body}px`);
    candle.style.setProperty("--tone", tones[tone]);
    candle.style.setProperty("--align", tone === "green" ? "end" : "start");
    candle.style.setProperty("--i", i);
    candle.innerHTML = '<i class="body"></i>';
    chart.appendChild(candle);
  });
}

function renderMarket() {
  const market = $("swapMarket");
  const filter = $("marketFilter");
  const search = $("marketSearch");
  if (filter) filter.value = state.marketFilter;
  if (search) search.value = state.marketSearch;
  const listings = visibleListings();
  market.innerHTML = listings.length ? listings.map((item) => {
    const colors = palettes[item.art % palettes.length];
    const hot = item.views + item.likes;
    return `
      <article class="item-card ${state.trades.some((trade) => trade.listingId === item.id && trade.status !== "completed") ? "is-negotiating" : ""} ${item.memeType !== "normal" ? "is-meme" : ""}">
        <div class="art" style="--a:${colors[0]};--b:${colors[1]}" aria-hidden="true"><span>${item.want}</span></div>
        <div>
          <div class="card-topline"><span class="status-pill">${item.reviewStatus === "watchOnly" ? "仅展示" : item.reviewStatus === "approved" ? "已审核" : "待审核"}</span><span>${memeLabels[item.memeType] || "正常换物"}</span><span>热度 ${hot}</span></div>
          <h3>${item.name}</h3>
          <div class="absurd-meter"><strong>离谱指数 ${item.absurdScore}</strong><span>${absurdHint(item.absurdScore)}</span></div>
          <div class="meta"><span>${item.owner}</span><span>想换：${item.want}</span><span>类型：${item.exchangeType || "物品 / 情绪"}</span><span>${gapLabels[item.valueGap] || "低反差"} / ${intentLabels[item.tradeIntent] || "认真协商"}</span><span>${item.note}</span></div>
          <div class="ask-row"><span class="tiny">撮合参考溢价</span><strong>${item.ask}</strong></div>
        </div>
        <div class="card-actions market-actions">
          <button class="swap-btn" type="button" data-swap="${item.id}">${item.reviewStatus === "watchOnly" ? "先围观再聊" : "以物/服务交换"}</button>
          <button class="secondary mini-action" type="button" data-watch-item="${item.id}">围观这个报价</button>
          <button class="secondary mini-action" type="button" data-buy-item="${item.id}" ${item.reviewStatus === "watchOnly" ? "disabled" : ""}>情绪点购买</button>
          <button class="icon-button" type="button" data-reprice="${item.id}" aria-label="刷新${item.name}情绪溢价">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 3v18h18M7 15l4-4 3 3 6-7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </article>`;
  }).join("") : `<div class="empty-state">没有找到匹配挂单，换个情绪或关键词。</div>`;
}

function renderFeed() {
  const feed = $("feed");
  if (!feed) return;
  feed.innerHTML = state.feedEvents.slice(0, 6).map(({ title, copy, time, tone }) => `
    <li><i class="dot" style="background:${tones[tone] || tones.blue}" aria-hidden="true"></i><div><strong>${title}</strong><span>${copy}</span></div><time class="time">${time || "刚刚"}</time></li>
  `).join("");
}

function filteredTrades() {
  const search = state.orderSearch.trim().toLowerCase();
  return state.trades.filter((trade) => {
    const typeMatched = state.orderFilter === "all" || trade.mode === state.orderFilter;
    const status = statusText[trade.status] || trade.status;
    const text = `${trade.title}${trade.buyerId}${trade.sellerId}${trade.offeredItems}${trade.requestedItems}${status}`.toLowerCase();
    return typeMatched && (!search || text.includes(search));
  }).sort((a, b) => b.updatedAt - a.updatedAt);
}

function renderOrders() {
  const orderList = $("orderList");
  const drawer = $("tradeDrawer");
  const badge = $("orderBadge");
  const filter = $("orderFilter");
  const search = $("orderSearch");
  if (!orderList || !drawer) return;
  if (filter) filter.value = state.orderFilter;
  if (search) search.value = state.orderSearch;
  const all = filteredTrades();
  const active = activeTrades().length;
  if (badge) badge.textContent = `${active} 笔进行中 / ${all.length} 笔可见`;
  orderList.innerHTML = all.length ? all.map((trade) => `
    <article class="order-card ${trade.id === state.selectedTradeId ? "active" : ""}" data-select-trade="${trade.id}">
      <div><span class="status-pill">${statusText[trade.status] || trade.status}</span><span class="tiny">${trade.mode === "swap" ? "以物易物" : trade.mode === "buy" ? "情绪点购买" : "合约交易"}</span></div>
      <h3>${trade.title}</h3>
      <p>${trade.offeredItems || "情绪保证金"} → ${trade.requestedItems || trade.title}</p>
      <div class="order-actions">
        <button type="button" data-progress-trade="${trade.id}">${nextActionLabel(trade.status)}</button>
        <button type="button" data-dispute-trade="${trade.id}">平台介入</button>
      </div>
    </article>
  `).join("") : `<div class="empty-state">还没有交易。先从换物委托池发起一次交换。</div>`;
  renderTradeDrawer();
}

function nextActionLabel(status) {
  if (status === "requested") return "接受意向";
  if (status === "negotiating") return "确认交换";
  if (status === "accepted") return "确认交付";
  if (status === "delivering") return "完成交易";
  if (status === "disputed") return "仲裁完成";
  return "查看详情";
}

function renderTradeDrawer() {
  const drawer = $("tradeDrawer");
  if (!drawer) return;
  const trade = state.trades.find((entry) => entry.id === state.selectedTradeId) || state.trades[0];
  if (!trade) {
    drawer.innerHTML = `<div class="empty-state">选择一笔交易查看协商记录。</div>`;
    return;
  }
  const thread = state.messages.filter((msg) => msg.tradeId === trade.id);
  drawer.innerHTML = `
    <span class="eyebrow">Trade Detail</span>
    <h3>${trade.title}</h3>
    <div class="timeline">
      ${["requested", "negotiating", "accepted", "delivering", "completed"].map((step) => `<span class="${step === trade.status ? "current" : ""}">${statusText[step]}</span>`).join("")}
    </div>
    <div class="deal-box compact"><div><span class="tiny">报价</span><strong>${trade.price || 0}</strong></div><span class="tiny">${trade.delivery || "线上协商"}</span></div>
    <div class="message-thread">${thread.map((msg) => `<p><strong>${msg.author}</strong>${msg.text}</p>`).join("") || "<p>暂无消息。</p>"}</div>
    <form class="message-form" data-message-form="${trade.id}">
      <input placeholder="补充协商条件" required>
      <button type="submit">发送</button>
    </form>`;
}

function renderCommunity() {
  const postList = $("postList");
  const postListing = $("postListing");
  const hotList = $("memeRanking");
  if (postListing) {
    postListing.innerHTML = `<option value="">不关联挂单</option>` + state.listings
      .filter((item) => item.status === "active" && item.reviewStatus !== "rejected")
      .map((item) => `<option value="${item.id}">${item.name} · ${item.want}</option>`).join("");
  }
  if (hotList) {
    hotList.innerHTML = memeRankings().map((item, index) => `
      <li><strong>${index + 1}. ${item.name}</strong><span>离谱指数 ${item.absurdScore} / ${item.want}</span><button type="button" data-watch-item="${item.id}">围观</button></li>
    `).join("") || `<li><strong>暂无热梗</strong><span>发布抽象换物后会进入榜单。</span></li>`;
  }
  if (!postList) return;
  postList.innerHTML = state.communityPosts.map((post) => {
    const listing = state.listings.find((item) => item.id === post.linkedListingId);
    const thread = state.messages.filter((msg) => msg.postId === post.id).slice(0, 3);
    return `
      <article class="post-card ${post.tradeIntent === "meme" || ["抽象换物", "许愿换物", "围观帖"].includes(post.type) ? "is-meme" : ""}">
        <div class="avatar">${post.author.slice(0, 1)}</div>
        <div>
          <div class="post-head"><strong>${post.author}</strong><span>${post.type}</span>${post.memeType ? `<span>${memeLabels[post.memeType]}</span>` : ""}</div>
          <p>${post.text}</p>
          ${listing ? `<div class="linked-actions"><button class="linked-item" type="button" data-swap="${listing.id}">关联挂单：${listing.name} · 发起交易</button><button class="linked-item secondary" type="button" data-watch-item="${listing.id}">围观许愿</button></div>` : ""}
          <div class="bump-thread">${thread.map((msg) => `<p><strong>${msg.author}</strong>${msg.text}</p>`).join("")}</div>
          <form class="comment-form" data-comment-form="${post.id}">
            <input maxlength="36" placeholder="写一句评论或补价" aria-label="评论 ${post.text.slice(0, 12)}">
            <button type="submit">评论</button>
          </form>
          <div class="post-actions"><button type="button" data-like-post="${post.id}">赞 ${post.likes}</button><button type="button" data-bump-post="${post.id}">补价 ${post.bumpCount || 0}</button><button type="button" data-report-post="${post.id}">举报</button></div>
        </div>
      </article>`;
  }).join("");
}

function renderSellerWorkbench() {
  const mine = $("sellerListings");
  const offers = $("sellerOffers");
  if (!mine || !offers) return;
  const alias = currentAlias();
  const ownedListings = state.listings.filter((item) => item.owner === alias || item.sellerId === alias || (!state.user && item.owner === "我的匿名摊位"));
  const visibleListings = ownedListings.length ? ownedListings : state.listings.slice(0, 5);
  mine.innerHTML = visibleListings.slice(0, 6).map((item) => `<li><strong>${item.name}</strong><span>${memeLabels[item.memeType]} / 离谱 ${item.absurdScore} / ${item.reviewStatus} / ${item.status} / ${item.likes} 收藏 / ${item.views} 浏览</span></li>`).join("");
  const listingIds = new Set(visibleListings.map((item) => item.id));
  const incoming = state.trades.filter((trade) => trade.status !== "completed" && trade.status !== "cancelled" && (trade.sellerId === alias || listingIds.has(trade.listingId) || (!state.user && trade.sellerId !== "情绪做市池")));
  offers.innerHTML = incoming.slice(0, 6).map((trade) => `
    <li><strong>${trade.title}</strong><span>${intentLabels[trade.tradeIntent] || "认真协商"} / ${statusText[trade.status]} / ${trade.offeredItems || "情绪保证金"} / ${trade.buyerId}</span><div class="admin-actions"><button type="button" data-progress-trade="${trade.id}">推进</button><button type="button" data-cancel-trade="${trade.id}">拒绝</button></div></li>
  `).join("") || `<li><strong>暂无待处理意向</strong><span>收到与你挂单相关的买家意向后会出现在这里。</span></li>`;
}

function renderAdmin() {
  const all = state.roles.buyer + state.roles.seller + state.roles.platform;
  $("allRoleCount").textContent = all;
  $("buyerCount").textContent = state.roles.buyer;
  $("sellerCount").textContent = state.roles.seller;
  $("adminCount").textContent = state.roles.platform;
  document.querySelectorAll("[data-role]").forEach((card) => card.classList.toggle("active", card.dataset.role === state.activeRole));
  $("roleViewTitle").textContent = `${state.activeRole === "all" ? "全部角色" : roleNames[state.activeRole]}视图`;
  const metrics = [["待审挂单", state.reviewQueue.length], ["进行中交易", activeTrades().length], ["社区帖子", state.communityPosts.length], ["纠纷/举报", state.disputeQueue.length + state.reportQueue.length]];
  $("platformMetrics").innerHTML = metrics.map(([label, value]) => `<div class="metric"><span>${label}</span><strong>${value}</strong></div>`).join("");
  $("reviewQueue").innerHTML = renderQueue(state.reviewQueue, "review", "reject");
  $("riskQueue").innerHTML = renderQueue(state.riskQueue, "risk", "log");
  const memeReview = $("memeQueue");
  if (memeReview) memeReview.innerHTML = renderQueue(memeQueue(), "approve-meme", "watchonly-meme") || `<li><strong>暂无抽象换物</strong><span>抽象、许愿和围观型挂单会进入这里。</span></li>`;
  $("opsQueue").innerHTML = state.opsQueue.map((item) => `<li><strong>${item.title}</strong><span>${item.meta}</span></li>`).join("");
  const disputes = $("disputeQueue");
  if (disputes) disputes.innerHTML = renderQueue(state.disputeQueue, "resolve-dispute", "cancel-dispute") || `<li><strong>暂无交易纠纷</strong><span>平台介入后会进入队列。</span></li>`;
  const reports = $("reportQueue");
  if (reports) reports.innerHTML = renderQueue(state.reportQueue, "resolve-report", "log-report");
}

function renderQueue(queue, yesKey, noKey) {
  return queue.map((item) => `<li><strong>${item.title}</strong><span>${item.owner ? item.owner + " / " : ""}${item.meta}</span><div class="admin-actions"><button type="button" data-${yesKey}="${item.id}">处理</button><button type="button" data-${noKey}="${item.id}">记录</button></div></li>`).join("");
}

function showToast(message) {
  const toast = $("toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 3300);
}

function pushCandle(tone, options = {}) {
  const impact = options.impact || 1;
  const bias = Math.max(-10, Math.min(14, state.spot - 37));
  const range = Math.round(54 + Math.random() * 62 + Math.abs(bias) * 2.2 + state.volatility * .24);
  const body = Math.round(18 + Math.random() * 34 + impact * 5);
  state.candles.push([range, body, tone]);
  state.candles = state.candles.slice(-16);
  const direction = tone === "green" ? 1 : -1;
  state.spot = Math.max(24, Math.min(58, state.spot + direction * (0.8 + Math.random() * 1.25) * impact + (Math.random() - .5)));
  state.volatility = Math.max(34, Math.min(92, state.volatility + Math.abs(body - 30) * .06 + (Math.random() - .46) * 4));
  state.depth = Math.max(68, Math.min(220, state.depth + Math.round((Math.random() - .45) * 14 + impact * 3)));
  state.tickCount += 1;
  state.moodTrend = getMoodTrend();
  renderChart();
  renderStats();
  if (options.persist !== false) saveState();
}

function getMoodTrend() {
  const profile = state.buyerProfile.currency;
  if (state.spot >= 43 && profile.relax >= profile.anxiety) return "松弛偏多";
  if (state.spot <= 33 || profile.anxiety > profile.relax + 18) return "焦虑走强";
  if (profile.pain > 35) return "痛苦放量";
  if (profile.courage > 48) return "勇气突破";
  return "情绪震荡";
}

function tickMarket() {
  const profile = state.buyerProfile.currency;
  const personalBias = (profile.relax + profile.courage + profile.trust - profile.anxiety - profile.pain) / 240;
  const greenChance = Math.max(.28, Math.min(.72, .5 + personalBias));
  const tone = Math.random() < greenChance ? "green" : "red";
  pushCandle(tone, { impact: .62, persist: false });
  if (state.tickCount % 4 === 0) addFeed("实时行情", `${state.buyerProfile.mbti} 情绪曲线${tone === "green" ? "上探" : "回撤"}，${state.moodTrend}`, tone);
  saveState();
}

function syncTicker() {
  clearInterval(tickerTimer);
  tickerTimer = null;
  if (state.autoTicker && !document.hidden) tickerTimer = setInterval(tickMarket, 2200);
  renderTickerMeta();
}

function setTicker(enabled) {
  state.autoTicker = enabled;
  syncTicker();
  saveState();
  showToast(enabled ? "实时情绪 K 线已继续。" : "实时情绪 K 线已暂停。");
}

function calculateMoodProfile(event) {
  event.preventDefault();
  const mbti = $("mbtiSelect").value;
  const dimensions = { relax: Number($("qRelax").value), anxiety: Number($("qAnxiety").value), pain: Number($("qPain").value), courage: Number($("qCourage").value), trust: Number($("qTrust").value) };
  const relax = Math.round(dimensions.relax * 14 + (mbti.startsWith("I") ? 8 : -2) + dimensions.trust * 3);
  const anxiety = Math.round(dimensions.anxiety * 12 + (mbti.endsWith("J") ? 5 : -3) + Math.max(0, 4 - dimensions.relax) * 5);
  const pain = Math.round(dimensions.pain * 11 + Math.max(0, dimensions.anxiety - dimensions.trust) * 7);
  const courage = Math.round(dimensions.courage * 13 + (mbti.includes("N") ? 7 : 1) + Math.max(0, dimensions.trust - dimensions.pain) * 4);
  const trust = Math.round(dimensions.trust * 13 + (mbti.includes("F") ? 9 : 3));
  const total = Math.max(80, Math.round(120 + relax + courage + trust - anxiety * .62 - pain * .78));
  state.buyerProfile = { mbti, dimensions, currency: { total, relax, anxiety, pain, courage, trust } };
  state.margin = total;
  state.spot = Math.max(25, Math.min(56, 30 + total / 12 + (relax + courage - anxiety - pain) / 18));
  state.volatility = Math.max(36, Math.min(88, 42 + anxiety * .45 + pain * .5 - relax * .12));
  state.depth = Math.max(80, Math.min(220, 96 + trust + courage));
  state.moodTrend = getMoodTrend();
  state.candles = buildPersonalCandles();
  renderAll();
  syncTicker();
  addFeed("画像生成", `${mbti} 获得 ${total} 枚情绪货币，个人 K 线已重绘`, "violet");
  saveState();
  showToast(`已生成 ${mbti} 情绪资产：${total} 枚情绪货币。`);
}

function buildPersonalCandles() {
  const currency = state.buyerProfile.currency;
  const candles = [];
  let base = Math.max(42, Math.min(110, currency.total * .46));
  for (let i = 0; i < 16; i += 1) {
    const pressure = (currency.relax + currency.courage + currency.trust - currency.anxiety - currency.pain) / 120;
    const green = Math.random() < Math.max(.3, Math.min(.72, .5 + pressure * .18 + (i - 8) * .008));
    const range = Math.round(Math.max(38, Math.min(128, base + Math.sin(i * .9) * 18 + Math.random() * 22)));
    const body = Math.round(Math.max(16, Math.min(58, range * (green ? .42 : .34) + Math.random() * 10)));
    candles.push([range, body, green ? "green" : "red"]);
    base += green ? 2.6 : -2.1;
  }
  return candles;
}

function createContractPosition(type) {
  const premium = Number(type === "call" ? $("callPremium").textContent : $("putPremium").textContent);
  if (state.margin < premium) return showToast("情绪保证金不足，先发起一次换物或降低仓位。");
  const orderId = nowId();
  const position = { id: nowId(), orderId, type, title: type === "call" ? "松弛看涨" : "焦虑看跌", premium, entrySpot: state.spot, status: "open", openedAt: Date.now() };
  state.margin -= premium;
  state.orders.unshift({ id: orderId, type: "contract", side: "buy", assetId: position.id, makerId: currentAlias(), price: premium, status: "filled", createdAt: Date.now() });
  state.positions.unshift(position);
  settlePosition(position.id);
}

function settlePosition(positionId) {
  const position = state.positions.find((entry) => entry.id === positionId);
  if (!position || position.status !== "open") return;
  const win = Math.random() > .34;
  const pnl = win ? Math.round(position.premium * (position.type === "call" ? 1.75 : 1.55)) : Math.round(position.premium * .35);
  position.status = "settled";
  position.exitSpot = state.spot;
  position.pnl = pnl;
  position.settledAt = Date.now();
  state.margin += pnl;
  state.swaps += win ? 1 : 0;
  state.matched += 1;
  const tone = position.type === "call" ? "green" : "red";
  const trade = {
    id: nowId(),
    mode: "contract",
    listingId: null,
    title: position.title,
    buyerId: currentAlias(),
    sellerId: "情绪做市池",
    status: "settled",
    price: position.premium,
    offeredItems: `${position.premium} 情绪保证金`,
    requestedItems: `${position.title}合约`,
    delivery: `入场 ${position.entrySpot.toFixed(1)} / 结算 ${position.exitSpot.toFixed(1)}`,
    createdAt: position.openedAt,
    updatedAt: Date.now()
  };
  state.trades.unshift(trade);
  state.messages.unshift({ id: nowId(), tradeId: trade.id, author: "系统", text: `合约已结算，PnL ${pnl}，${win ? "获得换物筹码" : "未获得筹码"}。`, createdAt: Date.now() });
  state.selectedTradeId = trade.id;
  pushCandle(tone, { impact: 1.8 });
  addFeed(position.type === "call" ? "CALL 成交" : "PUT 成交", `${position.title}${win ? "到期盈利" : "轻微亏损"}，结算${pnl}情绪保证金${win ? "，获得换物筹码" : ""}`, tone, "contract");
  renderAll();
  saveState();
  showToast(`${position.title}已结算：${win ? "获得" : "返还"} ${pnl} 保证金。`);
}

function createTrade(listing, mode = "swap", offerText = "一本旧书或一次技能互助", delivery = "同城自提") {
  if (mode === "swap" && state.swaps <= 0 && state.positions.filter((entry) => entry.status === "settled").length <= 0) {
    closeSwap();
    return showToast("先买入一份情绪合约，获得换物入场券。");
  }
  if (mode === "swap") state.swaps = Math.max(0, state.swaps - 1);
  const offeredItems = mode === "swap" ? offerText : `${listing.ask} 情绪点，可协商补物`;
  const trade = { id: nowId(), mode, listingId: listing.id, title: listing.name, buyerId: currentAlias(), sellerId: listing.owner, status: mode === "buy" ? "accepted" : "requested", price: listing.ask, offeredItems, requestedItems: listing.name, delivery, createdAt: Date.now(), updatedAt: Date.now() };
  state.trades.unshift(trade);
  state.messages.unshift({ id: nowId(), tradeId: trade.id, author: currentAlias(), text: mode === "swap" ? `我想用${offerText}交换${listing.name}，交付方式：${delivery}。` : `我想用${listing.ask}情绪点购买${listing.name}，也可继续协商补充物品或服务。`, createdAt: Date.now() });
  state.selectedTradeId = trade.id;
  listing.views += 1;
  listing.likes += 1;
  state.matched += 1;
  addFeed(mode === "swap" ? "换物意向" : "情绪点购买", `${currentAlias()} 向${listing.owner}发起${listing.name}交易`, mode === "swap" ? "violet" : "blue", "trade");
  renderAll();
  saveState();
  closeSwap();
  showToast(`${mode === "swap" ? "换物" : "情绪点购买"}意向已发出，已进入交易中心。`);
}

function updateTradeStatus(id, explicitStatus) {
  const trade = state.trades.find((entry) => entry.id === id);
  if (!trade) return;
  const flow = { requested: "negotiating", negotiating: "accepted", accepted: "delivering", delivering: "completed", disputed: "completed" };
  trade.status = explicitStatus || flow[trade.status] || trade.status;
  trade.updatedAt = Date.now();
  if (trade.status === "completed") {
    state.matched += 1;
    const listing = state.listings.find((item) => item.id === trade.listingId);
    if (listing) listing.status = "filled";
  }
  state.messages.unshift({ id: nowId(), tradeId: trade.id, author: "系统", text: `交易状态更新为：${statusText[trade.status] || trade.status}`, createdAt: Date.now() });
  addFeed("交易状态", `${trade.title} 已更新为${statusText[trade.status] || trade.status}`, trade.status === "completed" ? "green" : "blue", "trade");
  renderAll();
  saveState();
}

function openSwap(item) {
  state.pending = item;
  $("swapTitle").textContent = `交易意向：${item.name}`;
  $("swapCopy").textContent = `${item.owner} 想换“${item.want}”。离谱指数 ${item.absurdScore}：${absurdHint(item.absurdScore)}。可认真交换，也可转入社区围观许愿。`;
  $("swapPrice").textContent = `${item.ask} 撮合参考点`;
  $("swapMood").textContent = `${item.want} / ${memeLabels[item.memeType] || "正常换物"}`;
  const offer = $("swapOffer");
  if (offer) offer.value = item.exchangeType?.includes("服务") ? "一次技能互助或等值闲置物" : "一本旧书、小摆件或情绪点";
  const intent = $("swapIntent");
  if (intent) intent.value = item.reviewStatus === "watchOnly" || item.tradeIntent === "meme" ? "meme" : "serious";
  $("swapModal").classList.add("show");
  $("confirmSwap").focus();
}

function closeSwap() {
  $("swapModal").classList.remove("show");
  state.pending = null;
}

function confirmSwap() {
  if (!state.pending) return;
  const intent = $("swapIntent")?.value || "serious";
  if (intent === "meme" || state.pending.reviewStatus === "watchOnly") {
    const pending = state.pending;
    closeSwap();
    createWatchPost(pending, "trade-modal");
    return;
  }
  createTrade(state.pending, "swap", $("swapOffer")?.value.trim() || "一本旧书或一次技能互助", $("swapDelivery")?.value || "同城自提");
}

function hasBannedWord(text) {
  return bannedWords.some((word) => text.includes(word));
}

function submitListing(event) {
  event.preventDefault();
  const name = $("itemName").value.trim();
  const want = $("want").value;
  const ask = Number($("ask").value);
  const detail = $("detail").value.trim();
  const help = $("nameHelp");
  help.classList.remove("error");
  if (!name || !detail || !Number.isFinite(ask)) return;
  if (hasBannedWord(`${name}${want}${detail}`)) {
    help.textContent = "包含禁售或高风险词，已进入风控队列，未公开展示。";
    help.classList.add("error");
    state.riskQueue.unshift({ id: nowId(), title: "禁售词命中", meta: `${name || "某物品"} 未进入公开市场` });
    addFeed("合规拦截", `${name || "某物品"}未通过模拟审查`, "gold", "risk");
    renderAdmin();
    saveState();
    return showToast("已拦截：该物品不适合进入合规模拟市场。");
  }
  const id = nowId();
  const memeType = inferMemeType({ name, want, note: detail });
  const valueGap = inferValueGap({ name, want, note: detail });
  const listing = {
    id,
    name,
    owner: state.user ? state.user.alias : "我的匿名摊位",
    sellerId: state.user?.alias || "guest-seller",
    want,
    ask,
    note: detail,
    exchangeType: inferExchangeType(`${want} ${detail}`),
    memeType,
    valueGap,
    absurdScore: normalizeAbsurdScore({ memeType, valueGap, views: 1, likes: 0 }),
    riskLevel: valueGap === "extreme" ? "watch" : "safe",
    tradeIntent: memeType === "normal" ? "serious" : "meme",
    art: state.listings.length,
    status: "active",
    reviewStatus: memeType !== "normal" && valueGap === "extreme" ? "watchOnly" : "pending",
    views: 1,
    likes: 0,
    bumpSuggestions: [],
    createdAt: Date.now()
  };
  state.listings.unshift(listing);
  state.items = state.listings;
  state.roles.seller += state.user && state.user.role === "seller" ? 0 : 1;
  state.reviewQueue.unshift({ id: nowId(), listingId: id, title: name, owner: listing.owner, meta: `想换${want} / ${listing.exchangeType} / 参考溢价 ${ask}` });
  if (listing.memeType !== "normal") {
    state.reportQueue.unshift({ id: nowId(), title: "抽象换物待观察", meta: `${name} / 离谱指数 ${listing.absurdScore} / ${gapLabels[listing.valueGap]}` });
  }
  state.swaps += 1;
  help.textContent = "已进入待审挂单，并获得一枚情绪撮合筹码。";
  addFeed("新物上架", `${name}挂出，想换${want}`, "blue", "listing");
  renderAll();
  saveState();
  showToast(`已挂出 ${name}，等待平台审核。`);
}

async function submitAuth(event) {
  event.preventDefault();
  const alias = $("authAlias").value.trim() || "匿名摊主";
  const mood = $("authMood").value;
  const role = $("authRole").value;
  const isRegister = state.authMode === "register";
  $("confirmAuth").disabled = true;
  $("confirmAuth").textContent = isRegister ? "创建中..." : "登录中...";
  try {
    state.user = isRegister
      ? await backend.signUp({ alias, mood, role })
      : await backend.signIn({ alias, mood, role });
    state.user.role ||= role;
    state.user.mood ||= mood;
    if (isRegister) {
      state.roles[role] += 1;
      state.swaps += 1;
      state.margin += 12;
      addFeed("会员入场", `${state.user.alias} 以${roleNames[role]}身份进入黑市`, "violet", "auth");
    } else {
      addFeed("会员登录", `${state.user.alias} 恢复${roleNames[role]}身份`, "blue", "auth");
    }
    renderAll();
    await saveState();
    closeAuth();
    showToast(`${state.user.alias} 已通过${state.user.provider === "supabase" ? " Supabase" : " mock"}身份进入情绪黑市。`);
  } finally {
    $("confirmAuth").disabled = false;
    $("confirmAuth").textContent = isRegister ? "创建会员证" : "确认登录";
  }
}

function openAuth(mode = "login") {
  state.authMode = mode;
  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");
  $("authTitle").textContent = mode === "login" ? "登录黑市会员证" : "注册黑市会员证";
  $("authCopy").textContent = mode === "login" ? "输入任意代号即可进入本地模拟身份，不会上传账号信息。" : "注册会生成匿名摊位代号，并赠送一次情绪撮合筹码。";
  $("confirmAuth").textContent = mode === "login" ? "确认登录" : "创建会员证";
  $("authModal").classList.add("show");
  $("authAlias").focus();
}

function closeAuth() {
  $("authModal").classList.remove("show");
}

function exportTrades() {
  const payload = {
    exportedAt: new Date().toISOString(),
    filter: { type: state.orderFilter, search: state.orderSearch },
    trades: filteredTrades(),
    messages: state.messages
  };
  console.log("情绪黑市交易导出", JSON.stringify(payload, null, 2));
  showToast(`已导出 ${payload.trades.length} 笔交易到浏览器控制台。`);
}

function submitPost(event) {
  event.preventDefault();
  const text = $("postText").value.trim();
  if (!text) return;
  const linkedListingId = Number($("postListing")?.value) || null;
  const type = $("postType").value;
  const listing = state.listings.find((item) => item.id === linkedListingId);
  const memeType = ["抽象换物", "许愿换物", "围观帖"].includes(type) ? (listing?.memeType === "normal" ? "watch" : listing?.memeType || "wish") : "normal";
  const post = { id: nowId(), type, author: currentAlias(), text, linkedListingId, likes: 0, comments: 0, bumpCount: 0, memeType, valueGap: listing?.valueGap || "low", tradeIntent: memeType === "normal" ? "serious" : "meme", createdAt: Date.now() };
  state.communityPosts.unshift(post);
  addFeed("社区发帖", `${post.author} 发布${post.type}：${text.slice(0, 18)}`, "violet", "community");
  $("postText").value = "";
  if ($("postListing")) $("postListing").value = "";
  renderCommunity();
  renderAdmin();
  saveState();
  showToast("社区帖已发布，可从关联挂单继续发起交易。");
}

function renderAll() {
  renderRoleShell();
  renderBuyerProfile();
  renderChart();
  renderAuth();
  renderStats();
  renderMarket();
  renderOrders();
  renderCommunity();
  renderSellerWorkbench();
  renderFeed();
  renderAdmin();
}

function bindEvents() {
  document.querySelectorAll("[data-contract]").forEach((button) => button.addEventListener("click", () => createContractPosition(button.dataset.contract)));
  document.querySelectorAll("[data-enter-role], [data-role-switch]").forEach((button) => button.addEventListener("click", () => {
    state.activeAppRole = button.dataset.enterRole || button.dataset.roleSwitch;
    state.hasEnteredApp = true;
    renderRoleShell();
    saveState();
    const target = document.querySelector(".role-switch") || document.querySelector(".portal-poster");
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  $("backToPortal")?.addEventListener("click", () => {
    state.hasEnteredApp = false;
    state.activeAppRole = null;
    renderRoleShell();
    saveState();
    document.querySelector(".portal-poster")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  $("swapMarket").addEventListener("click", (event) => {
    const swap = event.target.closest("[data-swap]");
    const buy = event.target.closest("[data-buy-item]");
    const watch = event.target.closest("[data-watch-item]");
    const reprice = event.target.closest("[data-reprice]");
    if (swap) {
      const item = state.listings.find((entry) => entry.id === Number(swap.dataset.swap));
      if (item) openSwap(item);
    }
    if (buy) {
      const item = state.listings.find((entry) => entry.id === Number(buy.dataset.buyItem));
      if (item) createTrade(item, "buy");
    }
    if (watch) {
      const item = state.listings.find((entry) => entry.id === Number(watch.dataset.watchItem));
      if (item) createWatchPost(item, "market");
    }
    if (reprice) {
      const item = state.listings.find((entry) => entry.id === Number(reprice.dataset.reprice));
      if (!item) return;
      item.ask = Math.max(8, item.ask + (Math.random() > .5 ? 2 : -2));
      pushCandle(Math.random() > .45 ? "green" : "red", { impact: .9 });
      addFeed("溢价刷新", `${item.name}情绪溢价变为${item.ask}`, "blue", "listing");
      renderMarket();
      saveState();
    }
  });

  document.body.addEventListener("click", (event) => {
    const selectTrade = event.target.closest("[data-select-trade]");
    const progress = event.target.closest("[data-progress-trade]");
    const dispute = event.target.closest("[data-dispute-trade]");
    const cancel = event.target.closest("[data-cancel-trade]");
    const like = event.target.closest("[data-like-post]");
    const comment = event.target.closest("[data-comment-post]");
    const bump = event.target.closest("[data-bump-post]");
    const report = event.target.closest("[data-report-post]");
    const watchItem = event.target.closest("[data-watch-item]");
    const linkedSwap = event.target.closest(".post-list [data-swap]");
    if (selectTrade) { state.selectedTradeId = Number(selectTrade.dataset.selectTrade); renderOrders(); saveState(); }
    if (progress) updateTradeStatus(Number(progress.dataset.progressTrade));
    if (dispute) {
      const id = Number(dispute.dataset.disputeTrade);
      const trade = state.trades.find((entry) => entry.id === id);
      if (trade) {
        trade.status = "disputed";
        trade.updatedAt = Date.now();
        state.disputeQueue.unshift({ id: nowId(), tradeId: id, title: trade.title, meta: `${trade.buyerId} 与 ${trade.sellerId} 的交易需要仲裁` });
        addFeed("平台介入", `${trade.title} 已进入仲裁队列`, "gold", "governance");
        renderAll();
        saveState();
      }
    }
    if (cancel) updateTradeStatus(Number(cancel.dataset.cancelTrade), "cancelled");
    if (like) {
      const post = state.communityPosts.find((entry) => entry.id === Number(like.dataset.likePost));
      if (post) post.likes += 1;
      renderCommunity();
      saveState();
    }
    if (comment) {
      const post = state.communityPosts.find((entry) => entry.id === Number(comment.dataset.commentPost));
      if (post) post.comments += 1;
      renderCommunity();
      saveState();
    }
    if (bump) addBumpSuggestion(Number(bump.dataset.bumpPost));
    if (watchItem && !event.target.closest("#swapMarket")) {
      const item = state.listings.find((entry) => entry.id === Number(watchItem.dataset.watchItem));
      if (item) createWatchPost(item, "community");
    }
    if (report) {
      const post = state.communityPosts.find((entry) => entry.id === Number(report.dataset.reportPost));
      if (post) state.reportQueue.unshift({ id: nowId(), title: "社区帖子举报", meta: `${post.author} 的${post.type}帖等待复核` });
      addFeed("社区举报", "一条社区内容已进入平台复核", "gold", "governance");
      renderAdmin();
      saveState();
    }
    if (linkedSwap) {
      const item = state.listings.find((entry) => entry.id === Number(linkedSwap.dataset.swap));
      if (item) openSwap(item);
    }
  });

  document.body.addEventListener("submit", (event) => {
    const form = event.target.closest("[data-message-form], [data-comment-form]");
    if (!form) return;
    event.preventDefault();
    if (form.matches("[data-comment-form]")) {
      const postId = Number(form.dataset.commentForm);
      const input = form.querySelector("input");
      const post = state.communityPosts.find((entry) => entry.id === postId);
      const text = input.value.trim() || "我也感兴趣，想继续聊聊。";
      if (post) {
        post.comments += 1;
        state.messages.unshift({ id: nowId(), tradeId: null, postId, author: currentAlias(), text, createdAt: Date.now() });
        addFeed("社区评论", `${currentAlias()} 评论了${post.type}帖`, "blue", "community");
      }
      input.value = "";
      renderCommunity();
      saveState();
      return;
    }
    const tradeId = Number(form.dataset.messageForm);
    const input = form.querySelector("input");
    state.messages.unshift({ id: nowId(), tradeId, author: currentAlias(), text: input.value.trim(), createdAt: Date.now() });
    const trade = state.trades.find((entry) => entry.id === tradeId);
    if (trade && trade.status === "requested") trade.status = "negotiating";
    input.value = "";
    renderOrders();
    saveState();
  });

  document.querySelector(".admin-panel").addEventListener("click", (event) => {
    const roleCard = event.target.closest("[data-role]");
    const review = event.target.closest("[data-review]");
    const reject = event.target.closest("[data-reject]");
    const risk = event.target.closest("[data-risk]");
    const log = event.target.closest("[data-log]");
    const approveMeme = event.target.closest("[data-approve-meme]");
    const watchOnlyMeme = event.target.closest("[data-watchonly-meme]");
    const resolveDispute = event.target.closest("[data-resolve-dispute]");
    const resolveReport = event.target.closest("[data-resolve-report]");
    if (roleCard) {
      state.activeRole = roleCard.dataset.role;
      renderAdmin();
      saveState();
      showToast(`已切换到${state.activeRole === "all" ? "全部角色" : roleNames[state.activeRole]}视图。`);
    }
    if (review || reject) {
      const id = Number((review || reject).dataset.review || (review || reject).dataset.reject);
      const queueItem = state.reviewQueue.find((entry) => entry.id === id);
      const listing = state.listings.find((entry) => entry.id === queueItem?.listingId);
      if (listing) listing.reviewStatus = review ? "approved" : "rejected";
      state.reviewQueue = state.reviewQueue.filter((entry) => entry.id !== id);
      addFeed(review ? "平台审核" : "挂单退回", `${queueItem ? queueItem.title : "挂单"}${review ? "已通过审核" : "已退回修改"}`, review ? "green" : "gold", "governance");
      renderAll();
      saveState();
    }
    if (risk || log) {
      const id = Number((risk || log).dataset.risk || (risk || log).dataset.log);
      const item = state.riskQueue.find((entry) => entry.id === id);
      if (risk) state.riskQueue = state.riskQueue.filter((entry) => entry.id !== id);
      addFeed(risk ? "风控处理" : "风控记录", `${item ? item.title : "风险项"}${risk ? "已处理" : "已留痕"}`, risk ? "violet" : "blue", "governance");
      renderAdmin();
      saveState();
    }
    if (approveMeme || watchOnlyMeme) {
      const id = Number((approveMeme || watchOnlyMeme).dataset.approveMeme || (approveMeme || watchOnlyMeme).dataset.watchonlyMeme);
      const listing = state.listings.find((entry) => entry.id === id);
      if (listing) {
        listing.reviewStatus = approveMeme ? "approved" : "watchOnly";
        listing.tradeIntent = approveMeme ? "serious" : "meme";
        addFeed(approveMeme ? "抽象放行" : "仅展示", `${listing.name}${approveMeme ? "可进入协商" : "已限制为围观"}`, approveMeme ? "green" : "gold", "governance");
      }
      renderAll();
      saveState();
    }
    if (resolveDispute) {
      const id = Number(resolveDispute.dataset.resolveDispute);
      const item = state.disputeQueue.find((entry) => entry.id === id);
      if (item?.tradeId) updateTradeStatus(item.tradeId, "completed");
      state.disputeQueue = state.disputeQueue.filter((entry) => entry.id !== id);
      renderAdmin();
      saveState();
    }
    if (resolveReport) {
      const id = Number(resolveReport.dataset.resolveReport);
      state.reportQueue = state.reportQueue.filter((entry) => entry.id !== id);
      addFeed("举报处理", "社区举报已复核并记录", "violet", "governance");
      renderAdmin();
      saveState();
    }
  });

  $("marketFilter")?.addEventListener("change", (event) => { state.marketFilter = event.target.value; renderMarket(); saveState(); });
  $("marketSearch")?.addEventListener("input", (event) => { state.marketSearch = event.target.value; renderMarket(); saveState(); });
  $("clearMarketFilter")?.addEventListener("click", () => { state.marketFilter = "all"; state.marketSearch = ""; renderMarket(); saveState(); });
  $("orderFilter")?.addEventListener("change", (event) => { state.orderFilter = event.target.value; renderOrders(); saveState(); });
  $("orderSearch")?.addEventListener("input", (event) => { state.orderSearch = event.target.value; renderOrders(); saveState(); });
  $("exportTrades")?.addEventListener("click", exportTrades);
  $("postForm")?.addEventListener("submit", submitPost);
  $("exportState").addEventListener("click", () => { console.log("情绪黑市平台快照", JSON.stringify(state, null, 2)); showToast("平台快照已输出到浏览器控制台。"); });
  $("resetDemo").addEventListener("click", resetDemoState);
  $("tickerToggle").addEventListener("click", () => setTicker(!state.autoTicker));
  $("moodForm").addEventListener("submit", calculateMoodProfile);
  $("listingForm").addEventListener("submit", submitListing);
  $("loginOpen").addEventListener("click", () => openAuth("login"));
  $("registerOpen").addEventListener("click", () => {
    if (state.user) {
      showToast(`${state.user.alias} 已退出会员证。`);
      state.user = null;
      renderAuth();
      saveState();
      return;
    }
    openAuth("register");
  });
  $("loginTab").addEventListener("click", () => openAuth("login"));
  $("registerTab").addEventListener("click", () => openAuth("register"));
  $("authForm").addEventListener("submit", submitAuth);
  $("cancelAuth").addEventListener("click", closeAuth);
  $("cancelSwap").addEventListener("click", closeSwap);
  $("confirmSwap").addEventListener("click", confirmSwap);
  $("swapModal").addEventListener("click", (event) => { if (event.target === $("swapModal")) closeSwap(); });
  $("authModal").addEventListener("click", (event) => { if (event.target === $("authModal")) closeAuth(); });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && $("swapModal").classList.contains("show")) closeSwap();
    if (event.key === "Escape" && $("authModal").classList.contains("show")) closeAuth();
  });
  document.addEventListener("visibilitychange", syncTicker);
}

async function initApp() {
  await restoreState();
  bindEvents();
  renderAll();
  syncTicker();
  showToast(`后端模式：${backend.mode === "supabase" ? "Supabase" : "mock/localStorage"}`);
}

initApp();