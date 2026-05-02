# 情绪黑市

一个中文互动市场原型：外层用情绪期权模拟价格波动，内层用闲鱼式以物易物撮合闲置物交换，并加入买家、卖家、平台方三类角色和平台后台管理。

## 项目结构

```text
.
├── index.html
├── src
│   ├── app.js           # 前端入口、页面渲染和交互编排
│   ├── backend.js       # Supabase / mock 后端适配层
│   ├── config.js        # 运行时配置读取
│   ├── env.js           # 本地运行配置，默认空配置走 mock
│   ├── env.example.js   # Supabase 配置示例
│   ├── mockData.js      # 演示种子数据和初始状态
│   └── styles.css
├── assets
│   └── showcase-4x3.png
├── package.json
└── README.md
```

## 体验方式

建议用静态服务器启动，ES module 拆分文件在浏览器里需要通过 HTTP 加载：

```bash
npm run start
```

然后访问：

```text
http://localhost:4173
```

## 核心功能

- 入口门户先选择买家、卖家或平台方身份，进入后只展示对应端，并可返回入口重新选择
- 注册 / 登录本地模拟会员证
- 用户角色划分：买家、卖家、平台方
- 买入情绪期权：松弛看涨、焦虑看跌
- K 线即时刷新与模拟结算
- 统一交易模型：合约、情绪点购买、以物易物都进入订单 / 交易实体
- 买家市场：按物品 / 服务 / 情绪 / 抽象类型搜索筛选、查看离谱指数、发起以物易物、情绪点购买或围观报价
- 交易中心：订单状态线、协商消息、交付推进、平台介入
- 抽象换物玩法：支持正常换物、抽象换物、许愿换物和围观帖，极端价值差默认进入社区围观
- 社区动态：求换帖、抽象换物、许愿帖、围观帖、晒单帖、行情讨论、点赞、评论、补价建议、举报、从帖子发起交换
- 黑市热梗榜：按离谱指数和热度展示高反差换物提案
- 卖家工作台：发布闲置物、查看我的挂单、区分认真协商和玩梗围观意向
- 平台后台：角色统计、挂单审核、抽象换物队列、风控队列、交易仲裁、社区举报、运营数据
- 禁售词模拟拦截：高风险挂单只进入风控，不公开展示
- 本地状态持久化：刷新后保留演示数据
- 平台快照导出：后台控制台输出当前状态 JSON
- 演示数据重置：一键恢复默认市场

## 用户角色

- 买家：购买情绪合约、筛选换物委托池挂单，用闲置物、服务或情绪点发起交易，随后在交易中心协商和推进交付。
- 卖家：发布闲置物、设置想换的物品 / 服务 / 情绪状态和撮合参考溢价、查看我的挂单、处理收到的交易意向。
- 平台方：查看角色分层、处理挂单审核、风控队列、交易仲裁、社区举报和运营指标。

## 交易模型

- `listings[]`：公开或待审的闲置物挂单，包含 `memeType`、`valueGap`、`absurdScore`、`tradeIntent`、`riskLevel` 等抽象换物治理字段。
- `orders[]`：合约买入等订单记录。
- `trades[]`：统一交易实体，覆盖情绪点购买、以物易物和协商状态。
- `positions[]`：情绪合约持仓与结算结果。
- `messages[]`：交易协商、社区评论和补价建议消息。
- `communityPosts[]`：社区求换、抽象换物、许愿、围观、晒单、避坑和行情讨论。
- `feedEvents[]`：市场动态与平台审计事件。

## 方案评估维度

- 创新性：用期权式情绪交易作为以物易物的前置玩法。
- 可体验性：无需真实注册和支付，2 分钟内可完成买合约、换物、挂单、后台审核。
- 完整性：包含前台交易、卖家发布、平台治理、角色分层和运营指标。
- 合规性：无真实金融交易、无真实支付、禁售词拦截、明确模拟边界。
- 可扩展性：前端状态已集中管理，可替换为真实 API、账号系统和审核服务。

## 实现说明

- 前端使用浏览器原生 ES modules 拆分：`src/app.js` 编排页面交互，`src/mockData.js` 提供演示数据，`src/backend.js` 统一处理后端访问。
- `src/backend.js` 会根据 `src/env.js` 配置自动选择后端模式：配置了 Supabase URL 和 anon key 时走 Supabase；未配置或请求失败时走 mock/localStorage。
- 登录 / 注册演示优先调用 Supabase Auth；失败时自动生成 mock 会员证，保证演示流程不中断。
- 市场、订单、交易、社区、后台队列等状态会先写入 localStorage；Supabase 可用时同步 upsert 到 `app_state` 表。
- `src/styles.css` 负责汇文明朝体风格、响应式布局、卡片和终端视觉。

## Supabase 配置

默认 `src/env.js` 为空配置，页面启动后显示 `mock/localStorage` 后端模式。接入 Supabase 时修改 `src/env.js`：

```js
window.__EMOTION_MARKET_CONFIG__ = {
  supabaseUrl: "https://YOUR_PROJECT.supabase.co",
  supabaseAnonKey: "YOUR_SUPABASE_ANON_KEY",
  stateTable: "app_state",
  stateKey: "emotion-black-market-demo"
};
```

需要在 Supabase 中准备一张状态表，用于保存整站演示状态：

```sql
create table if not exists app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
```

`stateTable` 和 `stateKey` 可按部署环境调整。Auth 演示使用固定 mock 密码创建或登录 `代号@emotion-market.local`，不依赖真实支付或真实交易数据。

## 验证方式

```bash
npm run validate
```

手动核心流程建议：

1. 打开页面后确认只显示入口门户，点击买家、卖家或平台方身份后才进入对应端。
2. 在任一端点击“返回入口”，确认回到身份选择页且演示数据不丢失。
3. 买家端筛选市场挂单，发起以物 / 服务交换或情绪点购买，确认交易进入订单中心。
4. 在订单中心按交易类型 / 关键词筛选，推进状态并点击“导出交易”查看控制台输出。
5. 在社区发布帖子时选择关联挂单，提交评论、点赞、举报，并从关联挂单发起交换。
6. 切到卖家端，确认只展示当前卖家相关挂单和收到的交易意向。
7. 切到平台端，处理挂单审核、交易仲裁、社区举报和风控记录。

## 提交信息

- 作品名称：情绪黑市
- 作品介绍：情绪期权定价换物筹码，三方角色共管的以物易物市场。
- 展示图：`assets/showcase-4x3.png`
