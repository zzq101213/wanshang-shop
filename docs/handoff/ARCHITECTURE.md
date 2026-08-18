# Architecture

## 1. Runtime topology

这是单进程、离线、无服务器的 Xiaomi Vela JS 应用。页面只负责渲染、触控与调用业务接口；唯一核心状态由 `createGameController()` 管理。

```text
src/app.ux
├─ Vela storage adapter ── saveService ── gameController
├─ Vela device provider ── deviceIdentityService ── licenseManager
├─ vibration adapter/service
├─ lifecycle service
└─ entitlement session state

pages → gameController / licenseManager / lifecycle
      → common/core pure/domain functions
      → common/services platform adapters
```

## 2. 主要目录与职责

| 路径 | 职责 |
|---|---|
| `src/app.ux` | 组合 storage、game、license、lifecycle；串行启动读取；维护 session entitlement |
| `src/common/config/` | 商品、顾客、事件、挑战、升级、版本、edition 与数值配置 |
| `src/common/core/` | 游戏状态、日生成、需求、顾客、订单、经济、挑战、升级、结算、结局、timer |
| `src/common/services/` | storage、save、lifecycle、vibration 的平台隔离层 |
| `src/common/license/` | Device Code、V1 verifier、license storage/manager、activation flow、entitlement、trial gate |
| `src/common/validation/` | 配置、存档迁移、核心状态与顾客计划约束 |
| `src/pages/home/` | HOME-first 启动、存档恢复入口、授权状态与安全重试 |
| `src/pages/activation/` | 用户主动激活；自定义 12 字符键盘；调用 activation flow |
| `src/pages/trial-gate/` | Day 4+ 的 TRIAL 商业边界，不改原存档 |
| `src/pages/briefing/` | 显示已生成并存档的事件、挑战与市场风向 |
| `src/pages/stock/` | 选择货架与进货；确认时统一扣款并建立营业快照 |
| `src/pages/business/` | 单顾客 UI、timer、触控、生命周期 guard；不自行计算经济 |
| `src/pages/settlement/` | 只调用幂等结算、展示 EXP/升级、进入下一天或 Trial Gate |
| `tests/` | Node 合同、确定性、fuzz、chaos、bundle、RPK 与 release-gate 测试 |
| `scripts/` | edition build、Commercial Gate、license secret 注入、Node test runner、startup bundle harness |
| `tools/license-generator/` | Seller-only V1 activation generator；不得进入 RPK |
| `dist-commercial-release/` | ignored 的历史 Gate RPK；不能按目录最新文件直接发布 |
| 外部 `...\wrist-shop-community-release\` | 固定签名 Community RPK 的长期归档 |

## 3. 应用启动

`src/app.ux` 的真实顺序：

```text
onCreate
→ game.boot()                         // bounded game-save read
→ bootPromise settle
→ refreshEntitlement()                // bounded license read；与 game read 不并发
→ HOME waits whenReady + whenEntitlementReady
→ HOME renders
→ 若 TRIAL_DEGRADED，session 内最多自动 retry 一次
```

启动 `licenseManager.getEntitlement()` 是 storage-only 校验，不调用 device API。启动阶段 `device.getDeviceId` 调用数必须保持 0。

## 4. 游戏日循环

冻结循环：

```text
briefing
→ choose shelf / stocking
→ business
→ settlement
→ upgrade
→ next day
```

目标节奏约 2～3 分钟/Day。不要重新设计核心循环。

每日内容由 `beginBasicDay()` / `generateDayContent()` 一次性产生并验证，然后存档。顺序保持：事件 → 可售商品 → focus → 顾客数量估算 → challenge → base plan → challenge guarantee → special orders → validator → atomic save。恢复时读取已有 `currentDay.customerPlan`，不 reroll。

## 5. Demand 与 Briefing 数据流

```text
unlocked product IDs
∩ customer.allowedProducts（若显式配置）
→ category-first demand
→ final customerPlan
→ per-customer dedup aggregate
→ category aggregate
→ representative product
→ dailyFocusHint（最多两行）
→ Briefing UI
```

Briefing 的“市场风向”只能来自 final `customerPlan`。它不能读取 shelf、旧 focus 文本、上一天缓存或独立 demand simulation。Settlement 的“今日热销”来自实际销售，不能与 Briefing 混用。

## 6. BUSINESS transaction

`STOCKING confirm`：验证金币/容量/解锁 → 扣进货成本 → 加库存 → 建立 `businessSnapshot` → 持久化后进入 BUSINESS。

`businessSnapshot` 是进入 BUSINESS 前、已完成进货的深快照。营业中的金币、库存、人气、订单进度是 provisional：

- 正常完成：`endBusiness()` 持久化 SETTLEMENT；`ensureSettlement()` 原子应用结算并清快照。
- restart / save-home / mid-business return：回滚到深快照并进入 `BUSINESS_RESTART`。
- 旧存档 phase=BUSINESS：BOOT 使用快照恢复为 `BUSINESS_RESTART`，计划不重生成。
- 多商品订单先做整单货架/库存 preflight；任一商品 OOS/NOT_ON_SHELF 整单失败。
- 逐次点击只更新 `currentDay.currentOrderRemaining`；全部满足后才调用一次整单 `resolveOrder()`，经济与库存一次提交。

## 7. BUSINESS lifecycle guards

`src/pages/business/index.ux` 的稳定性约束：

- `businessSessionId`：每次 stop/restart 递增，所有 scheduled callback 先比较 session id。
- `businessOpen`：营业倒计时结束后不再生成顾客。
- `finishing`：阻止重复结束与双导航。
- `dismissing`：阻止同一顾客重复离场。
- `timer.destroy()`：页面结束/销毁时清理营业、顾客和延迟 timer。
- `unsubscribeLifecycle()`：`onDestroy` 清理前后台 listener。
- `onBackPress()` 只打开 pause；不允许 `router.back()` 离开 BUSINESS。
- HOME 使用 clearTask 语义作为安全逃生入口。
- 最后一位顾客完成或离场后保留 400ms transition。

## 8. Settlement 与等级

`applySettlement()` 先拒绝重复结算，再应用 challenge reward、统计、EXP、等级和服务表现人气。`settlementApplied`、`challengeRewardApplied`、持久化结果共同保证重入不重复奖励。

`shopLevel` 只能由 `deriveShopLevel(storeExp)` 等价逻辑得出；facility upgrade 只能改 upgrades/coins，不能直接改 EXP 或等级。详见 [GAME_RULES_FROZEN.md](GAME_RULES_FROZEN.md)。

## 9. 商业边界

- HOME、briefing、stock、business、settlement 都有 entitlement guard。
- TRIAL Day 1–3 可完整游玩。
- Day 4+ 只有 FULL 可进入。
- `TRIAL_DEGRADED + high-day save` 先 recheck；再次 transient 时安全阻止并显示“授权状态暂时无法确认”，不能误导用户重新购买。
- direct route、resume、stale callback 也必须经过相同 guard。

## 10. Source-of-truth

- Game rules：`docs/GAME_RULES.md`、本目录的 Frozen Commercial 补充。
- Edition：`src/common/config/edition.js`。
- Runtime values：`src/common/config/*.js`。
- State transitions：`src/common/core/phaseManager.js`、`gameController.js`。
- Release allowlist/frozen hashes：`scripts/commercial-release-baseline.json`。
- Release behavior：`scripts/build-edition.js`、`commercial-release-gate.mjs`。
