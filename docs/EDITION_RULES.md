# 版本边界与配置 ID

体验版和正式版共用 `src/common/` 核心代码，只由 `edition.js` 控制开放范围，禁止复制业务逻辑。体验版包名 `com.hunoi.wristshop.trial`、显示名“小卖部试玩”、3 天；正式版包名 `com.hunoi.wristshop`、显示名“腕上小卖部”、7 天。`activeEdition.js` 选择默认运行版本，`scripts/build-edition.js` 在构建期间切换包身份并在结束后恢复源码。

## ID 对照

| 类型 | ID | 配置文件 | 体验版状态 |
|---|---|---|---|
| 商品 | `candy` | `products.js` | 开放 |
| 商品 | `water` | `products.js` | 开放 |
| 商品 | `spicyStrip` | `products.js` | 开放 |
| 商品 | `soda` | `products.js` | 显示但锁定 |
| 顾客 | `student` | `customers.js` | 开放 |
| 顾客 | `athlete` | `customers.js` | 开放，过滤汽水需求 |
| 顾客 | `teacher` | `customers.js` | 开放 |
| 顾客 | `mysterious` | `customers.js` | 仅第 3 天一次 |
| 事件 | `sportsDay` | `events.js` | 开放 |
| 事件 | `hotWeather` | `events.js` | 开放 |
| 事件 | `rainyDay` | `events.js` | 开放 |
| 事件 | `supplierSale` | `events.js` | 开放 |
| 事件 | `campusInspection` | `events.js` | 正式版预留 |
| 事件 | `influencerRecommendation` | `events.js` | 正式版预留 |
| 事件 | `powerOutage` | `events.js` | 正式版预留 |
| 事件 | `luckyDay` | `events.js` | 正式版预留 |
| 挑战 | `goldService` | `challenges.js` | 开放 |
| 挑战 | `stockMaster` | `challenges.js` | 开放 |
| 挑战 | `friendlyBoss` | `challenges.js` | 开放 |
| 挑战 | `candySpecialist` | `challenges.js` | 正式版预留 |
| 挑战 | `fastCashier` | `challenges.js` | 正式版预留 |
| 挑战 | `popularShop` | `challenges.js` | 正式版预留 |
| 升级 | `extendedShelf` | `upgrades.js` | 开放 |
| 升级 | `newSign` | `upgrades.js` | 开放 |
| 升级 | `refrigerator` | `upgrades.js` | 显示但锁定 |
| 升级 | `fastCheckout` | `upgrades.js` | 显示但锁定 |

## 校验与宣传边界

`validateConfigReferences()` 检查对象键/内部 ID、重复和大小写、开放/锁定冲突、商品/顾客/事件/挑战/升级引用及错误类型引用。应用 BOOT 时校验失败会阻止新游戏。

正式版说明仅宣传完整 7 天、汽水、4 升级、8 事件、6 挑战、完整紧急订单和 4 结局；一次购买，无广告、无内购。不得宣传购买后更容易通关、获得更多金币、降低难度，或暗示体验版故意降低奖励。

## 正式版实现边界

- `fullEditionConfig` 的 `"all"` 由 `editionEngine.js` 统一展开，页面与核心不直接解释字符串门控。
- 汽水属于正式版商品，但仍需购买 `refrigerator` 才能进入进货和订单池；`fastCheckout` 令顾客等待时间增加 1 秒。
- 原始两部分规范只给出 4 个新增事件和 3 个新增挑战的 ID/名称，以及“4 种结局”的数量，没有给数值效果、目标、奖励、阈值和文案。新增事件当前不施加未定义数值；新增挑战标记为未实现并从可完成挑战池排除；正式结局规则等待补充，禁止自行编造后宣称符合原规范。
