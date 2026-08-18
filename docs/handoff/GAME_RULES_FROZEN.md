# Commercial V1 Frozen Game Rules

本文件记录当前 Commercial V1 代码中的冻结事实。除明确 bugfix 授权外，不得重平衡。原始 M3 规则见 `docs/GAME_RULES.md`；若历史文档仍写 7 天，以当前 `src/common/config/edition.js` 的正式版 30 天配置为准。

## 1. 商品与 Category

Category 固定为：

```text
candy
water
snack
carbonatedDrink
stapleFood
dairy
sportsDrink
fruitDrink
stationery
special
```

`sportsDrink` category 的字面值就是 `sportsDrink`。

| ID | 中文名 | Category | 进价 | 售价 | 容量 | 解锁条件 |
|---|---|---|---:|---:|---:|---|
| `candy` | 糖果 | candy | 1 | 3 | 1 | 默认 |
| `water` | 矿泉水 | water | 2 | 5 | 1 | 默认 |
| `spicyStrip` | 辣条 | snack | 3 | 7 | 1 | 默认 |
| `biscuit` | 饼干 | snack | 2 | 5 | 1 | 默认 |
| `soda` | 橙味汽水 | carbonatedDrink | 5 | 11 | 1 | `refrigerator` |
| `cola` | 可乐 | carbonatedDrink | 4 | 9 | 1 | Lv2 |
| `bread` | 面包 | stapleFood | 3 | 8 | 2 | Lv2 |
| `milk` | 牛奶 | dairy | 4 | 10 | 2 | `refrigerator` |
| `sportsDrink` | 运动饮料 | sportsDrink | 5 | 12 | 2 | Lv3 |
| `juice` | 果汁 | fruitDrink | 4 | 9 | 1 | `refrigerator` |
| `noodles` | 泡面 | stapleFood | 6 | 14 | 2 | Lv3 |
| `chocolate` | 巧克力 | candy | 5 | 12 | 1 | Lv4 |
| `energyDrink` | 能量饮料 | sportsDrink | 7 | 16 | 2 | Lv4 |
| `stationery` | 文具 | stationery | 3 | 8 | 1 | Lv3 |
| `smallToy` | 小玩具 | special | 8 | 18 | 2 | Lv5 |
| `limitedSnack` | 限定零食 | snack | 6 | 15 | 1 | Lv5 |

解锁以 `getProductAvailability()` 为准：edition 必须包含商品，同时满足 required upgrade 和 shop level。`fullEditionConfig.maxDay = 30`；体验版仍只开放 `candy/water/spicyStrip`，显示但锁定 `soda`。

## 2. 顾客

| ID | 名称 | 最早日 | 基础权重 | 显式 allowedProducts | 主要偏好 / 特性 |
|---|---|---:|---:|---|---|
| `student` | 普通学生 | 1 | 50 | candy, water, spicyStrip, biscuit | 全品类接近均衡；special 0.7、stationery 0.8 |
| `athlete` | 运动学生 | 1 | 25 | 未定义＝全部合法已解锁商品 | sportsDrink 2.5、water 1.8；成功额外 +1 金币；patience 0.85 |
| `teacher` | 老师 | 1 | 20 | 未定义＝全部合法已解锁商品 | stapleFood/dairy 2.0、water 1.5；3 秒快速服务 +1 人气；错点额外处罚；patience 1.15 |
| `snackFan` | 小吃货 | 6 | 15 | 未定义＝全部合法已解锁商品 | snack/candy 4.0 |
| `hurried` | 赶时间学生 | 8 | 15 | 未定义＝全部合法已解锁商品 | 基础等待 2 秒、patience 0.55；water/snack/candy 偏高 |
| `richStudent` | 土豪学生 | 10 | 10 | 未定义＝全部合法已解锁商品 | special 2.5、sportsDrink 1.8；`spendingFactor=2.5` 偏高价商品 |
| `mysterious` | 神秘顾客 | 特殊计划注入 | 0 | 特殊规则 | 价格 ×2；每日最多 1；不能成为紧急订单 |

顾客类别完整权重以 `src/common/config/customers.js` 为准，事件修正以 `events.js` 为准。

### Generator / Validator contract（P1 hotfix）

当前正确合同：

```text
customer candidate products
= valid unlocked products
∩ customer.allowedProducts（仅当该字段显式存在）
```

- `allowedProducts` 未定义：可从全部合法已解锁商品需求。
- `allowedProducts` 定义：只能从 whitelist 交集需求。
- 某顾客交集为空：该顾客不能被选择。
- 所有顾客都无合法池：生成明确失败，由 day generator 的确定性验证/重试处理。
- Validator 的 `PRODUCT_NOT_ALLOWED` 必须继续严格拒绝，不能删除或放宽。

## 3. Customer Art

正式资源：

| 文件 | 路径 | 规格 | 大小 |
|---|---|---|---:|
| `snackFan.png` | `src/common/assets/customers/snackFan.png` | 160×160、PNG indexed、128 colors、alpha | 8,438 bytes |
| `hurried.png` | `src/common/assets/customers/hurried.png` | 160×160、PNG indexed、128 colors、alpha | 8,919 bytes |
| `richStudent.png` | `src/common/assets/customers/richStudent.png` | 160×160、PNG indexed、128 colors、alpha | 9,340 bytes |

原始 1024 图、comparison、RGBA/64/128-color candidates 不在正式资源目录，不得打入 RPK。

## 4. Category-first Demand

Demand 由 world/customer/event 决定，不由 shelf 决定。

Stage 1（选 Category）：

```text
customer category preference
× event category multiplier
× focus multiplier
× legacy hot/cold category effect（若 currentDay 配置存在）
```

`FOCUS_MULTIPLIER = 2.5`，只在 Category Stage 使用一次。

Stage 2（Category 内选 Product）：使用商品 baseWeight、richStudent spending factor、challenge guarantee；**不能再次应用 Focus**。

规则：

- locked product：不能 demand；
- unlocked + unshelved：仍可以 demand，营业时成为 `NOT_ON_SHELF`；
- 禁止将需求改成“只从货架选择商品”；
- 权重保留小数并交给固定种子 weighted pick。

## 5. Multi-item

订单数量概率：

| Day | 1 件 | 2 件 | 3 件 |
|---:|---:|---:|---:|
| 1–5 | 100% | 0% | 0% |
| 6–10 | 75% | 25% | 0% |
| 11–15 | 50% | 40% | 10% |
| 16–20 | 35% | 50% | 15% |
| 21–30 | 25% | 55% | 20% |

Secondary item strategy：

- 70%：repeat anchor；
- 20%：same category；没有第二个合法商品时回退 anchor；
- 10%：按 preference/category-first demand 再选。

Repeat 会 merge quantity，所以 `items.length` 不等于订单总数量：

```text
finalTotalQty = sum(item.quantity)
unique product IDs <= 2
total quantity <= 3
```

## 6. Briefing 与销售统计

Briefing canonical source：

```text
final customerPlan
→ per-customer product/category dedup
→ category aggregate
→ representative product
→ dailyFocusHint
→ 最多 2 条市场风向
```

它不读 shelf、不 reroll、不沿用上一天缓存。Settlement 的“今日热销”来自实际销售，不能拿它替代当天计划的 Briefing。

## 7. EXP / Level

唯一经验来源是 `storeExp`；`shopLevel` 必须从 `storeExp` 派生。

| Level | 累计 EXP 阈值 |
|---:|---:|
| 1 | 0 |
| 2 | 60 |
| 3 | 150 |
| 4 | 300 |
| 5 | 500 |

每日 EXP：

```text
10
+ floor(max(0, revenue - stockingCost) × 0.5)
+ successfulOrders × 2
+ challengeBonus
+ zeroShortageBonus
```

- `challengeBonus = 15`：当天 `challengeCompleted === true`。
- `zeroShortageBonus = 5`：`shortageCount === 0 && successfulOrders > 0`。
- facility upgrade 不得直接写 `storeExp` 或 `shopLevel`。

## 8. 订单、货架与事务

- Shelf 最多 4 个 product ID；库存容量按 `capacityCost` 计算。
- `unlocked + unshelved` 的需求合法，但出现时整单 `NOT_ON_SHELF`。
- 多商品订单任一项目未上架或数量不足，整单失败；不能部分扣库存/部分收入。
- 完成全部 `currentOrderRemaining` 后才一次性提交收入、库存、combo、challenge。
- 营业期间不能补货；未售库存保留。

## 9. 不得擅自更改

- 30 天正式版进度、解锁等级、商品经济、顾客权重；
- Focus 2.5 及只应用一次；
- Multi-item 概率与 70/20/10；
- EXP 公式和等级阈值；
- shelf-independent demand；
- generator/validator 严格合同；
- 固定种子与生成因果顺序。
