# M3 顾客偏好与校园市场 — 技术实施方案 (修订版)

> 基于 M2 stable (1.2.10)，113/113 tests。严格使用 M2 现有 category 枚举。
> 修订记录：M3-REVIEW-1 批准，加入 22 条修订约束。

---

## 0. 核心约束 [REVISED]

### A. category 枚举来源
必须使用 `products.js` 中已定义的 category 字段实际值：`water`, `carbonatedDrink`, `sportsDrink`, `dairy`, `stapleFood`, `snack`, `candy`, `fruitDrink`, `stationery`, `special`。
> 注意：`sportsDrink` 是 category 也是商品 ID（sportsDrink 商品的 category=sportsDrink）。文档中用 `sportsDrink` 指类别。

### B. 多件订单概率渐进
不按天数硬切。初始概率：

| 天数 | 1件 | 2件 | 3件 |
| ---: | ---: | ---: | ---: |
| 1–5 | 100% | 0% | 0% |
| 6–10 | 75% | 25% | 0% |
| 10–15 | 50% | 40% | 10% |
| 16–20 | 35% | 50% | 15% |
| 21–30 | 25% | 55% | 20% |

### C. 旧订单兼容
`normalizeOrder(order)` 自动将 `{productId:'water'}` → `{items:[{productId:'water',quantity:1}]}`。旧 v3 存档不再升级 schema。

### D. 确定性 RNG
全部使用现有 seeded RNG（`createRandom`）。同 seed×day×state → 完全相同的 customerPlan。

### E. 零权重 fallback
所有 weight=0 退回到 `baseWeight` 从 eligible pool 均匀抽样。

### F. shelfProductIds 绝不进需求池
### G. 顾客出现概率按天渐进

---

## 1. 顾客数据结构

从当前硬编码 `preferredProducts: ['water','soda']` 升级为 category-weight 模型：

```js
export const customers = Object.freeze({
  student: Object.freeze({
    id: 'student',
    name: '普通学生',
    baseWaitSeconds: 5,
    baseWeight: 40,           // 出现权重
    categoryWeights: Object.freeze({
      candy: 1.0,              water: 1.0,
      snack: 1.0,              stapleFood: 1.0,
      carbonatedDrink: 1.0,    sportsDrink: 0.9,
      dairy: 0.9,              fruitDrink: 1.0,
      stationery: 0.8,         special: 0.7
    }),
    orderSize: [1, 1],         // [min, max] 每单商品数
    patience: 1.0               // 等待时间倍率
  }),
  athlete: Object.freeze({
    id: 'athlete',
    name: '运动学生',
    baseWaitSeconds: 4,
    baseWeight: 20,
    categoryWeights: Object.freeze({
      sportsDrink: 2.5,        water: 1.8,
      dairy: 1.2,              stapleFood: 1.2,
      fruitDrink: 1.1,         carbonatedDrink: 0.7,
      snack: 0.6,              candy: 0.5,
      stationery: 0.5,         special: 0.5
    }),
    orderSize: [1, 1],
    patience: 0.85,
    successBonusCoins: 1       // 保留旧字段
  }),
  teacher: Object.freeze({
    id: 'teacher',
    name: '老师',
    baseWaitSeconds: 6,
    baseWeight: 15,
    categoryWeights: Object.freeze({
      stapleFood: 2.0,         dairy: 2.0,
      water: 1.5,              fruitDrink: 1.2,
      carbonatedDrink: 1.0,    snack: 0.8,
      stationery: 1.2,         candy: 0.5,
      sportsDrink: 0.7,        special: 0.5
    }),
    orderSize: [1, 1],
    patience: 1.15,
    quickServiceSeconds: 3,     // 保留旧字段
    quickServicePopularity: 1,
    wrongClickExtraPenalty: 1
  }),
  snackFan: Object.freeze({
    id: 'snackFan',
    name: '小吃货',
    baseWaitSeconds: 5,
    baseWeight: 15,
    categoryWeights: Object.freeze({
      snack: 2.5,              candy: 2.5,
      carbonatedDrink: 1.2,    stapleFood: 1.0,
      water: 0.7,              dairy: 0.8,
      fruitDrink: 0.8,         sportsDrink: 0.5,
      stationery: 0.5,         special: 0.5
    }),
    orderSize: [1, 2],          // 可能买 2 件
    patience: 1.0
  }),
  hurried: Object.freeze({
    id: 'hurried',
    name: '赶时间学生',
    baseWaitSeconds: 2,         // 核心特征：等待极短
    baseWeight: 15,
    categoryWeights: Object.freeze({
      water: 1.3,              snack: 1.2,
      candy: 1.2,              carbonatedDrink: 1.1,
      stapleFood: 1.1,         dairy: 0.9,
      sportsDrink: 0.8,        fruitDrink: 0.8,
      stationery: 0.5,         special: 0.5
    }),
    orderSize: [1, 1],
    patience: 0.55              // 极低耐心
  }),
  richStudent: Object.freeze({
    id: 'richStudent',
    name: '土豪学生',
    baseWaitSeconds: 6,
    baseWeight: 10,             // 低频出现
    categoryWeights: Object.freeze({
      special: 2.5,            sportsDrink: 1.8,
      carbonatedDrink: 1.5,    stapleFood: 1.3,
      dairy: 1.3,              candy: 1.3,
      snack: 1.2,              fruitDrink: 1.1,
      stationery: 1.0,         water: 0.6
    }),
    orderSize: [1, 3],          // 可能 3 件大单
    patience: 1.2,
    spendingFactor: 1.5         // 高售价倾向
  }),
  mysterious: Object.freeze({
    id: 'mysterious',
    name: '神秘顾客',
    baseWaitSeconds: 3,
    baseWeight: 0,              // 非概率出现，由 specialOrders 控制
    priceMultiplier: 2,
    maxPerDay: 1
  })
})
```

### 字段语义

| 字段 | 说明 |
| --- | --- |
| `categoryWeights` | 类别偏好权重（9 类别 × 倍率），不绑定具体商品 |
| `orderSize` | `[min, max]` 该顾客每单商品数量范围 |
| `patience` | 等待时间倍率（`baseWaitSeconds × patience`） |
| `spendingFactor` | 高价格商品额外权重（`price × spendingFactor`） |
| `successBonusCoins` | 旧字段保留，运动员成功 +1 金币 |
| `quickServiceSeconds/Popularity` | 旧字段保留，老师快速服务机制 |
| `wrongClickExtraPenalty` | 旧字段保留，老师点错额外惩罚 |

### 向后兼容
- `allowedProducts` → 废弃（由 `getUnlockedProductIds` 替）
- `preferredProducts` → 废弃（由 `categoryWeights` 替）
- 旧 `customerGenerator.createProductWeight` 迁移到新 `demandEngine`

---

## 2. 6 种顾客初始权重

| 顾客 | 出现权重 | 耐心 | 最多件数 | 特点 |
| --- | ---: | ---: | ---: | --- |
| student | 40 | 1.00 | 1 | 基线 |
| athlete | 20 | 0.85 | 1 | 运动偏好 |
| teacher | 15 | 1.15 | 1 | 快速服务奖励 |
| snackFan | 15 | 1.00 | 2 | 零食偏好 |
| hurried | 15 | 0.55 | 1 | 极低耐心 |
| richStudent | 10 | 1.20 | 3 | 低频大单 |
| mysterious | 0 | - | 1 | 特殊日 |

---

## 3. demandEngine 结构

新增 `src/common/core/demandEngine.js`：

```js
// 返回当前所有 eligible 商品（已解锁 + 事件可访问）
export function getEligibleProductIds(state, edition, eventId)

// 计算某顾客对某商品的需求权重
// = product.baseWeight × customerCategoryWeight × eventCategoryMultiplier × spendingFactor
export function getDemandWeight(productId, customerType, context)

// 从 eligible pool 中按权重随机选一个商品（多件订单调用多次）
export function pickDemandProduct(eligibleIds, customerType, context, random)

// 生成一位顾客的订单：{ customerType, items: [{productId, quantity}], ... }
export function generateCustomerOrder(customerType, context, random)
```

**关键约束**：
- `getEligibleProductIds` 只返回 `isProductUnlocked(id) === true` 的商品
- `pickDemandProduct` 从 eligible pool 随机，不依赖 shelfProductIds
- 事件倍率按 category 而非 productId 施加

---

## 4. 事件倍率

更新 `events.js`，新增 `categoryDemandMultipliers`：

```js
sportsDay: {
  categoryDemandMultipliers: { sportsDrink: 1.8, water: 1.3, stapleFood: 1.2 }
},
hotWeather: {
  categoryDemandMultipliers: { water: 1.5, sportsDrink: 1.3, fruitDrink: 1.3, carbonatedDrink: 1.2 }
},
rainyDay: {
  categoryDemandMultipliers: { stapleFood: 1.4 },
  spawnIntervalMultiplier: 1.2         // 客流略降（已有）
},
examWeek: {
  categoryDemandMultipliers: { stationery: 2.0, dairy: 1.5, stapleFood: 1.3 }
},
peakHours: {
  spawnIntervalMultiplier: 0.8,        // 客流增加（已有）
  categoryDemandMultipliers: { snack: 1.2, carbonatedDrink: 1.1 }
},
supplierSale: {
  // 只影响进货价格，不影响需求
}
```

---

## 5. 多件订单模型

`order` 结构升级：

```js
// 旧
{ customerType, productId, quantity: 1 }
// 新
{ customerType, items: [{ productId, quantity }], waitSeconds, ... }
```

`generateCustomerOrder` 逻辑：
1. 根据顾客 `orderSize: [min, max]` 随机决定本单件数 N
2. 循环 N 次调用 `pickDemandProduct`（每次可不同商品）
3. 合并同商品数量：`[{productId: 'water', quantity: 3}, {productId: 'sportsDrink', quantity: 1}]`
4. 返回 `{ customerType, items, ... }`

**难度曲线**（day 驱动 orderSize 上限）：

| 天数 | 最多件数 |
| ---: | ---: |
| 1–5 | 1 |
| 6–10 | 2 |
| 11–20 | 3 |
| 21–30 | 3（频率更高） |

实现方式：在 `generateCustomerOrder` 中 `clamp(orderSize, 1, dayMaxForOrder)`。

**库存扣除**：逐件校验，`inventory[pid] -= quantity`。库存不足时整单失败（OUT_OF_STOCK）。

**营业页按钮**：多件订单下，按钮显示数量（如 "运动饮料 ×2"）；点击一次售出全部同商品数量。

---

## 6. patience 模型

`getCustomerWaitSeconds` 改用 `baseWaitSeconds × patience`：

| 顾客 | 基础秒 | patience | 实际秒 |
| --- | ---: | ---: | ---: |
| student | 5 | 1.00 | 5 |
| athlete | 4 | 0.85 | 3.4 |
| teacher | 6 | 1.15 | 6.9 |
| snackFan | 5 | 1.00 | 5 |
| hurried | 2 | 0.55 | 1.1 |
| richStudent | 6 | 1.20 | 7.2 |

`clamp(result, 2, 8)` 保持边界。

---

## 7. 难度曲线

| 天数 | 新变化 |
| ---: | --- |
| 1–5 | 基本顾客，单件订单，教学节奏 |
| 6–10 | snackFan/hurried 加入概率；少量 2 件 |
| 11–15 | richStudent 加入；2 件频率上升 |
| 16–20 | 事件倍率全面激活；3 件偶尔出现 |
| 21–30 | 全顾客组合 + 3 件正常 + 事件影响更强 |

实现方式：`customer.baseWeight` 可叠加 `dayMin` 门控（如 richStudent `day >= 11`）。

---

## 8. businessSnapshot 需包含的 M3 字段

当前 snapshot 已 deepClone `currentDay`（含 `customerPlan`）。M3 `customerPlan` 项从单 productId 变为 items 数组，snapshot 的 `deepClone` 会自动捕获。无需额外字段。

---

## 9. 存档是否需要 schema 升级

**不需要**。schemaVersion 保持 3。`currentDay.customerPlan` 是临时数据，每天重新生成。旧存档兼容。

---

## 10. UI 修改

| 页面 | 改动 |
| --- | --- |
| `business/index.ux` | 适配多件订单：按钮标数量，多次点击完成；顾客卡片显示总需求 |
| `briefing/index.ux` | 事件文本已有 `briefingText`，本轮增强为类别需求提示 |
| `settlement/index.ux` | 增加"最畅销商品"/"最被错过商品"（可选，M3 后期） |
| `stock/index.ux` | 不修改（M2 已稳定） |

---

## 11. 测试方案

新增 `tests/demandEngine.test.js`：

| # | 用例 |
| --- | --- |
| 1 | teacher 可生成 cola 订单（非"只能买面包"） |
| 2 | athlete 生成 sportsDrink 概率 > student 2× |
| 3 | athlete 不是只能生成 sportsDrink |
| 4 | locked 商品永远不出现在 eligible pool |
| 5 | unlocked-but-not-on-shelf 仍出现在 eligible pool |
| 6 | sportsDay 事件使 sportsDrink 需求权重 ×1.8 |
| 7 | hotWeather 使饮料类总需求权重上升 |
| 8 | examWeek 使 stationery 需求上升 |
| 9 | 同 seed 确定性复现（deterministic） |
| 10 | 多件订单库存正确逐件扣除 |
| 11 | 错误点击不扣库存（combo 清零 + patience 减少） |
| 12 | hurried patience 1.1s → 超时正确流失 |
| 13 | PRODUCT_NOT_ON_SHELF 保持不变 |
| 14 | 100-seed Day1 验证：零 locked 商品泄漏 |
| 15 | BUSINESS rollback 正确恢复 multi-item 状态 |

---

## 12. 经济/概率初始参数

| 参数 | 值 |
| --- | ---: |
| 顾客总数 | 7（6 常态 + 1 神秘） |
| 常态顾客权重和 | 115 |
| 每顾客平均订单 | 6–8 单 / 45s |
| 事件频率 | 每天 1 事件（从 8 事件池选，不重复连续日） |
| 多件订单 Day6+ | ~20% 的订单为 2 件 |
| 多件订单 Day11+ | ~30% 为 2 件，~5% 为 3 件 |

---

## 13. 风险

| 风险 | 缓解 |
| --- | --- |
| **R1** 多件订单营业页 UI 复杂 | 同商品合并数量显示，按钮点击售出全部同商品 → 只需乘 quantity |
| **R2** categoryWeight × eventModifier 乘积爆炸 | `clamp(finalWeight, 0.1, 100)` |
| **R3** 旧 customerGenerator 与新 demandEngine 路径分叉 | 删除旧 `createProductWeight`，统一走 demandEngine |
| **R4** 神秘顾客不属于 6 类常态 | 保持独立逻辑，不走 categoryWeight |
| **R5** 100-seed 压力测试时间 | 预计算 unlocked pool，缓存结果 |

---

## 14. 预计修改文件

| 文件 | 改动 |
| --- | --- |
| `src/common/config/customers.js` | 重写：7 顾客 + categoryWeights + orderSize + patience |
| `src/common/config/events.js` | 新增 `categoryDemandMultipliers` |
| `src/common/core/demandEngine.js` | **新文件**：eligible pool / weight / pick |
| `src/common/core/customerGenerator.js` | 重写：使用 demandEngine；`createBaseCustomerPlan` 适配 multi-item |
| `src/common/core/orderResolver.js` | 适配 `items[]` 结构 + 多件逐件校验 |
| `src/common/core/gameFlow.js` | `applyOrderOutcome` 适配多件库存扣除 |
| `src/common/core/dayGenerator.js` | 难度曲线 dayMaxForOrder |
| `src/pages/business/index.ux` | 多件订单 UI 适配 |
| `src/pages/settlement/index.ux` | 可选增强 |
| `tests/demandEngine.test.js` | **新文件** |
| `tests/orderResolver.test.js` | 适配 multi-item |
| `src/manifest.json` | 版本号升级 |

---

**等待确认后开始 M3 编码。**
