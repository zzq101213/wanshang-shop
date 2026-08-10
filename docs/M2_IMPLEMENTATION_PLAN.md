# M2 商品与升级 — 详细技术实施方案 (修订版)

> 基于当前 stable HEAD，336×480 竖屏 Vela JS。M2 严格不进入 M3/M4/M5。

**修订记录**：经审查，dayGenerator需求生成逻辑、上架位数、字段重命名、概念分离等已按 M2-REVIEW-1 调整。关键改动标注 `[REVISED]`。

---

## 核心架构决策 [REVISED]

### A. dayGenerator 不基于 shelfProductIds 生成需求
顾客需求（customerPlan）基于**已解锁商品全集** + `baseWeight` + 事件 + edition 约束生成，**不**取决于玩家上架选择。`shelfProductIds` 只用于判断：该商品今天是否可以出售。如果顾客请求了未上架商品 → `PRODUCT_NOT_ON_SHELF`（顾客流失 + 轻微满意度损失 + 统计 `missedDemandCount`）。这确保"选择 4 个上架商品"是真正的经营决策，而非零风险操作。

### B. M2 固定 4 个上架位
`MAX_SHELF_PRODUCTS = 4`，不存在 `displayShelf` 升级（第 5 位留给 M3+）。营业页 2×2 四按钮布局保持不变。

### C. 保留旧字段名
`baseWeight`、`unlockedByDefault` 不改名。只新增 `category` / `capacityCost` / `unlockLevel` / `ruleRisk` / `perishable`。

### D. 库存容量 与 上架位 是独立概念
- `inventoryCapacity`（加权容量上限）= `initialShelfWeight` + 升级加成。计算：`sum(qty × product.capacityCost) ≤ inventoryCapacity`
- `shelfProductIds`（今日上架 4 种商品）= 每天进货时选择，营业中锁定。`MAX_SHELF_PRODUCTS = 4`
- `extendedShelf` 只增加 `inventoryCapacity`，不增加上架位数

---

## 1. 新商品数据结构

当前 `products.js` 每个商品只有 `id/name/buyPrice/sellPrice/baseWeight/unlockedByDefault/requiredUpgrade`。M2 扩展为：

```js
export const products = Object.freeze({
  candy: Object.freeze({
    id: 'candy',
    name: '糖果',
    category: 'candy',
    buyPrice: 1,
    sellPrice: 3,
    capacityCost: 1,
    baseDemand: 25,
    unlocked: true,
    ruleRisk: 0,
    perishable: false,
    icon: '/common/assets/products/candy.png'
  }),
  biscuit: Object.freeze({
    id: 'biscuit',
    name: '饼干',
    category: 'snack',
    buyPrice: 2,
    sellPrice: 5,
    capacityCost: 1,
    baseDemand: 22,
    unlocked: true,
    ruleRisk: 0,
    perishable: false,
    icon: '/common/assets/products/biscuit.png'
  }),
  cola: Object.freeze({
    id: 'cola',
    name: '可乐',
    category: 'carbonatedDrink',
    buyPrice: 4,
    sellPrice: 9,
    capacityCost: 1,
    baseDemand: 18,
    unlocked: false,
    unlockLevel: 2,
    ruleRisk: 1,
    perishable: false,
    icon: '/common/assets/products/cola.png'
  }),
  // ... 其余商品见附录 A
})
```

**新增字段语义**：
| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `category` | string | 商品类别 ID（见 §2） |
| `capacityCost` | number | 每件占用容量（默认 1，大商品 2） |
| `baseDemand` | number | 基础需求权重，替代原 `baseWeight` |
| `unlocked` | boolean | 是否默认解锁（替代 `unlockedByDefault`） |
| `unlockLevel` | number? | 需达到的 `shopLevel`，与 `requiredUpgrade` 互补 |
| `ruleRisk` | 0\|1\|2\|3 | 校园检查风险等级（M3 启用，M2 先置值） |
| `perishable` | boolean | 是否易损耗（M3 启用） |
| `icon` | string | 图标资源路径 |

> **兼容**：原 `baseWeight` 字段保留到 `products.js` 但不再使用；`unlockedByDefault` → `unlocked`；`requiredUpgrade` 仍保持（如 soda→refrigerator）。

## 2. 商品类别设计

```js
export const productCategories = Object.freeze({
  water:              { id: 'water',             name: '饮水',         icon: '' },
  carbonatedDrink:    { id: 'carbonatedDrink',   name: '碳酸饮料',     icon: '' },
  sportsDrink:        { id: 'sportsDrink',       name: '运动饮料',     icon: '' },
  dairy:              { id: 'dairy',             name: '乳制品',       icon: '' },
  stapleFood:         { id: 'stapleFood',        name: '主食',         icon: '' },
  snack:              { id: 'snack',             name: '零食',         icon: '' },
  candy:              { id: 'candy',             name: '糖果',         icon: '' },
  stationery:         { id: 'stationery',        name: '文具',         icon: '' },
  special:            { id: 'special',           name: '特殊商品',     icon: '' }
})
```

**用途**：
- 顾客偏好绑定类别 + 商品二级权重（M3）
- 进货页可按类别分组显示
- 事件可能影响整个类别

## 3. M2 扩充商品完整列表

### 基础商品（默认解锁）
| ID | 名称 | 类别 | 成本 | 售价 | 容费 | 需求 |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| candy | 糖果 | candy | 1 | 3 | 1 | 25 |
| water | 矿泉水 | water | 2 | 5 | 1 | 25 |
| spicyStrip | 辣条 | snack | 3 | 7 | 1 | 22 |
| biscuit | 饼干 | snack | 2 | 5 | 1 | 22 |

### 中期商品（Lv2 或升级解锁）
| ID | 名称 | 类别 | 成本 | 售价 | 容费 | 需求 | 解锁 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| cola | 可乐 | carbonatedDrink | 4 | 9 | 1 | 18 | shopLevel≥2 |
| bread | 面包 | stapleFood | 3 | 8 | 2 | 20 | shopLevel≥2 |
| milk | 牛奶 | dairy | 4 | 10 | 2 | 18 | refrigerator |
| sportsDrink | 运动饮料 | sportsDrink | 5 | 12 | 2 | 17 | shopLevel≥3 |
| juice | 果汁 | carbonatedDrink | 4 | 9 | 1 | 16 | refrigerator |
| noodles | 泡面 | stapleFood | 6 | 14 | 2 | 15 | shopLevel≥3 |

### 后期商品（Lv4+ 解锁）
| ID | 名称 | 类别 | 成本 | 售价 | 容费 | 需求 | 解锁 |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- |
| chocolate | 巧克力 | candy | 5 | 12 | 1 | 14 | shopLevel≥4 |
| energyDrink | 能量饮料 | sportsDrink | 7 | 16 | 2 | 13 | shopLevel≥4 |
| stationery | 文具 | stationery | 3 | 8 | 1 | 16 | shopLevel≥3 |
| smallToy | 小玩具 | special | 8 | 18 | 2 | 10 | shopLevel≥5 |
| limitedSnack | 限定零食 | snack | 6 | 15 | 1 | 12 | shopLevel≥5 |

**总计 14 个商品**，按解锁顺序逐步开放。M2 只实现前 10～11 个（到 noodles/juice），`chocolate/energyDrink/smallToy/limitedSnack` 可作为 M2 后期或 M3 再补。

## 4. 4 上架位机制

**核心规则**：每天营业前，玩家从已解锁商品中选最多 4 个上架。未上架商品当天无法出售。

**状态存储**：
```js
// gameState 新增字段
activeShelf: ['candy', 'water', 'spicyStrip', 'biscuit']  // 当天已上架商品 ID
```

**放置位置**：`gameState.currentDay` 中新增 `shelfProductIds`，在 `enterStocking` 或 `beginBusiness` 时写入。与 `currentDay.customerPlan` 联动——dayGenerator 根据 `shelfProductIds` 生成顾客计划（只包含上架商品）。

**为何放 currentDay 而非 gameState 顶层**：当天上架是每日临时决策，重开当天应恢复快照中的上架选择。`businessSnapshot` 会捕获 `currentDay`。

**进货页交互**：
- 商品列表改为动态（不硬编码 candy/water/spicyStrip 三卡片）
- 每个商品旁边有"上架"开关（已解锁 + 尚有上架位可用 或 已在上架列表中 → 可关闭）
- 上架位计数器：`4 个上架位 · 已选 3`
- 未解锁商品灰显，提示"Lv.X 解锁"或"需要 XX 升级"

## 5. 进货页兼容方案

当前 `stock/index.ux` 硬编码三商品（candy/water/spicyStrip）+ soda 解锁提示。改为动态渲染：

```
template:
  <list> 或 <div for="product in unlockedProducts">
    <div class="stock-card" onclick="toggleShelf(product.id)">
      <text>{{product.name}}</text>
      <text>库存 {{product.stock}}</text>
      <text>计划 +{{product.plan}}</text>
      <text if="product.onShelf">✓ 已上架</text>
      <text if="!product.onShelf">未上架</text>
    </div>
  </list>
```

**但 Vela 不支持 `<list>` 和 `for` 指令**。需用 `<block>` + 固定最大数量展开，或者直接用多行 if 条件渲染。最实用的 336×480 方案：

- **已解锁商品列表**（每次最多 4~6 行）：用 `<div if="showProduct_candy">` 等条件渲染每个商品卡片
- **上方分页/滚动**：分两页，第 1 页显示 4 个，第 2 页显示剩余
- **或者**：单页纵向滚动（`overflow: scroll`)，每卡片高约 64px，10 个商品 = 640px 可滚

**推荐方案**：单页可滚动 + 每商品一行"名称 · 上架开关 · 计划 +/-"，不堆砌旧版大卡片。保留上方金币/容量摘要行和底部"开始营业"按钮。

## 6. 营业页 336×480 兼容方案

当前营业页固定 4 个按钮（糖果/矿泉水/辣条/汽水）。M2 需要动态适配：

**方案**：预留 4 个固定按钮位，根据当天 `shelfProductIds` 动态填入商品。按钮布局不变：

```html
<div class="product-row">
  <input class="product-button" type="button"
    value="{{shelf[0].name}} ×{{shelf[0].stock}}"
    onclick="sellProduct('{{shelf[0].id}}')"
    if="{{shelf[0].available}}" />
  <input class="product-button" type="button"
    value="{{shelf[1].name}} ×{{shelf[1].stock}}"
    onclick="sellProduct('{{shelf[1].id}}')"
    if="{{shelf[1].available}}" />
</div>
<div class="product-row">
  <!-- shelf[2], shelf[3] -->
</div>
```

`onShow()` 时从 `currentDay.shelfProductIds` 构建 `shelf` 数组（4 项，不足填 null），按钮渲染四商品。升级到 5 上架位后加第三行（单按钮居中）。

**336×480 适配**：
- 两行 × 两列 = 4 按钮（与现状相同）
- 每个按钮 148×52，带数量 `×库存`
- 后续 5 上架位时可改为 2+2+1 三行

## 7. 容量计算方式

当前容量 = `state.upgrades.extendedShelf ? 18 : 12`（件数，不计单件大小）。M2 改为带权容量：

```js
// economy.js 或 gameFlow.js 中新增
function calcShelfCapacity(state) {
  const base = balanceConfig.initialShelfCapacity  // 12（加权单位）
  const bonus = state.upgrades.extendedShelf
    ? balanceConfig.extendedShelfBonus  // 6（即总 18）
    : 0
  return base + bonus
}

function calcInventoryWeight(inventory) {
  let weight = 0
  for (const [productId, qty] of Object.entries(inventory)) {
    const product = products[productId]
    if (!product) continue
    weight += qty * (product.capacityCost || 1)
  }
  return weight
}
```

进货和营业中所有容量判断改用 `calcInventoryWeight(inventory) <= calcShelfCapacity(state)`。

**balance.js 新增**：
```js
initialShelfWeight: 12,      // 加权容量上限
extendedShelfBonus: 6,       // 加长货架 +6
displayShelfBonus: 4,        // 展示架 +4（总 22，留给 M2 后期）
maxShelfProductCount: 4,     // 默认上架位
displayShelfProductCount: 5, // 展示架升级后的上架位数
```

## 8. 升级数据结构

现有 `upgrades.js` 保持不变（语义兼容）。新增升级：

```js
displayShelf: Object.freeze({
  id: 'displayShelf',
  name: '展示货架',
  price: 160,
  fullRefund: 80,
  description: '增加第5个上架位',
  unlocksShelfSlot: 5,
  minShopLevel: 3,
  fullOnly: true
})
```

现有升级补充 `minShopLevel`：
- `refrigerator`: `minShopLevel: 2`（需要 Lv2 商店）
- `fastCheckout`: `minShopLevel: 3`
- `extendedShelf` / `newSign`: `minShopLevel: 1`（任意可买）

**upgradeEngine 修改**：`purchaseUpgrade` 增加 `minShopLevel` 检查（不满足 → "商店等级不足"）。

## 9. v2 存档需要增加的字段

**gameState 顶层新增**：
```js
activeShelf: [],            // 废弃（移至 currentDay）
unlockedProducts: [...],    // 已解锁商品 ID 列表（可选，可由 level+upgrades 推导）
```

**currentDay 新增**：
```js
shelfProductIds: ['candy','water','spicyStrip','biscuit'],  // 当天上架
```

**businessSnapshot 新增**：
```js
currentDay: { ...currentDay, shelfProductIds: [...] }  // 随快照捕获
```

**statistics 新增**（可选，留给 M4 图鉴）：
```js
productSales: { candy: 0, water: 0, ... },  // 累计各商品销售数
```

## 10. 旧存档如何补默认值

在 `saveValidator.js` 的 `mergeObject` 逻辑中：

```js
// v2 存档补默认
if (version < 3) {  // M2 后升 v3
  value.activeShelf = value.activeShelf || []
  if (value.currentDay && !value.currentDay.shelfProductIds) {
    // 旧存档无上架记录 → 默认取前 4 个已解锁商品
    const unlocked = getUnlockedProductIds(editionConfig, value.upgrades)
    value.currentDay.shelfProductIds = unlocked.slice(0, 4)
  }
}
```

`schemaVersion` 升级到 3（v1→v2 在 M1 完成；v2→v3 在 M2 完成）。

## 11. 预计修改文件

| 文件 | 改动摘要 |
| --- | --- |
| `src/common/config/products.js` | 扩展 14 商品，新字段（category/capacityCost/unlocked/unlockLevel/ruleRisk/perishable） |
| `src/common/config/upgrades.js` | 新增 displayShelf；现有升级加 minShopLevel |
| `src/common/config/balance.js` | 新增容量和上架位相关常量；shopExpConfig 不变 |
| `src/common/core/gameState.js` | schemaVersion→3；currentDay 加 shelfProductIds |
| `src/common/core/gameFlow.js` | startBusiness 校验上架位；applyStockPlan 用加权容量 |
| `src/common/core/economy.js` | validateStockPlan/applyStockPlan 适配加权容量 |
| `src/common/core/dayGenerator.js` | 仅对 shelfProductIds 生成顾客计划 |
| `src/common/core/gameController.js` | 新增 getShelfCapacity / getUnlockedProducts 等接口 |
| `src/common/core/upgradeEngine.js` | 加 minShopLevel 校验 |
| `src/common/validation/saveValidator.js` | v2→v3 迁移（补 shelfProductIds 默认） |
| `src/pages/stock/index.ux` | 动态商品列表 + 上架开关 |
| `src/pages/business/index.ux` | 四按钮动态填入 |
| `tests/longPlay.test.js` | 适配新商品数和容量 |
| `tests/stress100.test.js` | 同上 |
| `tests/fullEditionFlow.test.js` | 适配新商品 |
| `tests/fullEdition.test.js` | 新增商品数断言 |
| `tests/configValidator.test.js` | 新增配置校验 |
| `tests/new: shelfFlow.test.js` | 上架位核心测试 |
| `src/manifest.json` | 版本号 M2 完成后提升 |

## 12. 新增测试

`shelfFlow.test.js` 至少覆盖：

1. 新游戏默认解锁 4 商品，4 上架位可用
2. 只上架 3 个 → 第 4 位为空 → 营业页该按钮不渲染
3. 上架含未解锁商品 → 拒绝
4. 容量：capacityCost=2 商品占双倍容量
5. 升级 extendedShelf → 容量上限 +6
6. upgradeEngine 拒绝 Lv1 商店买 refrigerator
7. 到达 Lv2 → 可买 refrigerator
8. 旧 v2 存档迁移到 v3 → shelfProductIds 补 4 默认
9. purchaseUpgrade 购买 displayShelf → shelfProductCount → 5

## 13. 经济平衡初始参数

| 参数 | 值 | 说明 |
| --- | ---: | --- |
| 初始加权容量 | 12 | 相当于 12 件容量Cost=1 商品 |
| 初始上架位 | 4 | displayShelf 升级后变 5 |
| 基础商品数 | 4 | candy/water/spicyStrip/biscuit |
| Lv2 解锁 | cola/bread | 不需要升级 |
| refrigerator 解锁 | milk/juice | 需要升级冰柜 |
| Lv3 解锁 | sportsDrink/noodles/stationery | — |
| Lv4 解锁 | chocolate/energyDrink | — |
| Lv5 解锁 | smallToy/limitedSnack | — |

**盈利模型**（Day1，4 上架位，全基础商品）：
- 顾客约 6~8 人 / 45 秒
- 向每人卖出 1 件均价 5 金币 → 营收约 30~40
- 全部进货成本约 10~15 → 日利润约 15~25
- 日经验约 40~50 → Day5 可达 Lv2

不调高初始金币（保持 60），玩家必须做进货决策。

## 14. 风险

| 风险 | 缓解 |
| --- | --- |
| **R1**：进货页重做后空间不够显示 10 个商品 | 用可滚动单列 + 紧凑行布局（名称 + 库存 + 计划 ±1 + 上架开关），每行约 50px，10 商品 = 500px 可滚，336×480 可用 |
| **R2**：`dayGenerator` 改用 `shelfProductIds` 后顾客计划与旧版统计冲突 | `createBaseCustomerPlan` 中 `availableProductIds` 参数从 edition 改为 `shelfProductIds`，其余不变 |
| **R3**：旧版 `customerPlan.js` 校验 `TRIAL_SODA_ORDER` 与新上架位冲突 | 将校验改为 "PRODUCT_NOT_IN_SHELF"（只判断是否已上架，不依赖 edition） |
| **R4**：加权容量与旧版 `sumInventory()` 冲突 | 新建 `calcInventoryWeight()` 替代，所有调用点统一替换 |
| **R5**：图片资源缺失 | M2 只上代码，图片可临时复用同类或纯色占位，M5 统一补美术 |
| **R6**：版本号升级 | schemaVersion 1→2 (M1), 2→3 (M2)，需 make 1→3 直跳迁移兼容 |

---

**M2 预计改动量**：约 12 个文件，新约 400 行，改约 200 行。完成后 `npm test` 预期从 79 个涨到约 90 个。

---

### 附录 A：M2 完整商品配置草案

```js
export const products = Object.freeze({
  candy:        { id:'candy',        name:'糖果',     category:'candy',            buyPrice:1, sellPrice:3,  capacityCost:1, baseDemand:25, unlocked:true,  ruleRisk:0, perishable:false },
  water:        { id:'water',        name:'矿泉水',   category:'water',            buyPrice:2, sellPrice:5,  capacityCost:1, baseDemand:25, unlocked:true,  ruleRisk:0, perishable:false },
  spicyStrip:   { id:'spicyStrip',   name:'辣条',     category:'snack',            buyPrice:3, sellPrice:7,  capacityCost:1, baseDemand:22, unlocked:true,  ruleRisk:0, perishable:false },
  biscuit:      { id:'biscuit',      name:'饼干',     category:'snack',            buyPrice:2, sellPrice:5,  capacityCost:1, baseDemand:22, unlocked:true,  ruleRisk:0, perishable:false },
  cola:         { id:'cola',         name:'可乐',     category:'carbonatedDrink',  buyPrice:4, sellPrice:9,  capacityCost:1, baseDemand:18, unlocked:false, unlockLevel:2,  ruleRisk:1, perishable:false },
  bread:        { id:'bread',        name:'面包',     category:'stapleFood',       buyPrice:3, sellPrice:8,  capacityCost:2, baseDemand:20, unlocked:false, unlockLevel:2,  ruleRisk:0, perishable:true  },
  milk:         { id:'milk',         name:'牛奶',     category:'dairy',            buyPrice:4, sellPrice:10, capacityCost:2, baseDemand:18, unlocked:false, requiredUpgrade:'refrigerator', ruleRisk:0, perishable:true  },
  sportsDrink:  { id:'sportsDrink',  name:'运动饮料', category:'sportsDrink',      buyPrice:5, sellPrice:12, capacityCost:2, baseDemand:17, unlocked:false, unlockLevel:3,  ruleRisk:0, perishable:false },
  juice:        { id:'juice',        name:'果汁',     category:'carbonatedDrink',  buyPrice:4, sellPrice:9,  capacityCost:1, baseDemand:16, unlocked:false, requiredUpgrade:'refrigerator', ruleRisk:1, perishable:true  },
  noodles:      { id:'noodles',      name:'泡面',     category:'stapleFood',       buyPrice:6, sellPrice:14, capacityCost:2, baseDemand:15, unlocked:false, unlockLevel:3,  ruleRisk:0, perishable:false },
  chocolate:    { id:'chocolate',    name:'巧克力',   category:'candy',            buyPrice:5, sellPrice:12, capacityCost:1, baseDemand:14, unlocked:false, unlockLevel:4,  ruleRisk:0, perishable:false },
  energyDrink:  { id:'energyDrink',  name:'能量饮料', category:'sportsDrink',      buyPrice:7, sellPrice:16, capacityCost:2, baseDemand:13, unlocked:false, unlockLevel:4,  ruleRisk:3, perishable:false },
  stationery:   { id:'stationery',   name:'文具',     category:'stationery',       buyPrice:3, sellPrice:8,  capacityCost:1, baseDemand:16, unlocked:false, unlockLevel:3,  ruleRisk:0, perishable:false },
  smallToy:     { id:'smallToy',     name:'小玩具',   category:'special',          buyPrice:8, sellPrice:18, capacityCost:2, baseDemand:10, unlocked:false, unlockLevel:5,  ruleRisk:1, perishable:false },
  limitedSnack: { id:'limitedSnack', name:'限定零食', category:'snack',            buyPrice:6, sellPrice:15, capacityCost:1, baseDemand:12, unlocked:false, unlockLevel:5,  ruleRisk:0, perishable:false }
})
```
