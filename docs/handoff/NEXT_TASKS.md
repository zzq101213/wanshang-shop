# Next Tasks

只列未完成事项。已完成的 Customer Generator fix、自动测试、签名 RPK 和文档不再作为 TODO。

## P0

当前没有已知、未处理的 P0 代码缺陷。

若真机出现以下任一项，立即停止发布并按 P0 处理：

- 存档丢失/覆盖、重复结算、重复 EXP/金币；
- valid License 变 TRIAL 或授权被覆盖；
- `exports is not defined`、启动白屏、BUSINESS softlock；
- fixed signing identity overlay install 失败；
- current Next RC 出现 `PRODUCT_NOT_ALLOWED` 或 safe preset flood。

## P1

### 1. Current Next RC 真机验收

对 `d9cde7caed026369b6777c39413cb003599686f6` / `8FBA9B0…` 执行一次完整 device gate。通过前不得把它替代历史 Community baseline。

### 2. 版本升级决策

当前 Next RC 包仍为 `1.3.20 / Build44`。建议公开更新使用 `1.3.21`，但只有用户明确批准后才能改 `manifest/version/provenance` 并重新构建、签名、审计、覆盖安装。

## P2

### 1. 自动 pin Community signing certificate

当前固定签名身份已手工核验，但 `commercial-release-baseline.json.productionSigningCertificateSha256` 仍为 `null`，自动 Gate 会显示 signing PENDING。若用户授权，可增加不泄密的 certificate fingerprint pin 和精确测试；不得读取/提交 private key。

### 2. 清理发布说明

真机 PASS 后准备面向米坛社区的 changelog：只描述新顾客头像与 Day6+ 顾客/需求合同修复，不承诺经济数值变化或新玩法。

## Manual Device QA

使用固定签名覆盖安装到已经有历史 baseline、永久授权和旧高阶存档的 Smart Band 10 Pro：

1. 安装前记录现有版本、授权状态、Day、coins、inventory、storeExp、shopLevel、upgrades。
2. 覆盖安装 Next RC，不清数据、不卸载、不重新激活。
3. HOME 显示 `正式版 · 已激活`。
4. 旧 Day 12 或其他 Day6+ 存档直接继续，所有状态保持。
5. Day6 观察 `snackFan` 出现和头像显示。
6. Day8 观察 `hurried` 出现和头像显示。
7. Day10 观察 `richStudent` 出现和头像显示。
8. 检查 Day6+ market trend 不再长期退化为 candy/water，且与 final customerPlan 对应。
9. 检查高级商品 demand，包括 unlocked + unshelved → NOT_ON_SHELF。
10. 检查 student 只需求 candy/water/spicyStrip/biscuit；不得出现 `PRODUCT_NOT_ALLOWED`。
11. 检查三张 160×160 PNG8 头像边缘、缩放、透明背景和 336×480 布局。
12. 完成一天并检查结算、EXP、等级、库存、金币无回归。
13. App 完全关闭再打开，授权与存档保持。
14. 手环重启后再打开，授权与存档保持。
15. 记录安装 RPK SHA 与结果；通过后再决定 `1.3.21` 构建和 push。

## Push Pending

当前分支无 upstream，尚未 push。只有用户明确授权后才允许：

1. 再核对 branch、HEAD、clean tree、remote；
2. 只 push 当前真实分支；
3. 禁止 force、mirror、all、tags；
4. 不修改 main，不 merge，不 rebase。

## Backlog（需要单独授权）

- V1 public release 的版本号与发行说明；
- 自动 certificate pin；
- 第二块设备覆盖安装/授权稳定性验证；
- 正式 Store submission（当前不是目标）；
- License V2 / public-key transport（目前 blocked/deferred）；
- M4。

## M4

**M4 NOT STARTED。**

只有用户明确说“开始 M4”后才能进入新内容开发。不能把修 bug、文档、真机 QA 或发布准备扩展成 M4。
