# Current Release State

事实核对日期：2026-08-18（Asia/Shanghai）。

## 1. 当前 Commercial 仓库

- Root：`C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop-commercial`
- Branch（生成交接前）：`commercial-customer-generator-contract-hotfix`
- Customer Generator Next RC source commit：`d9cde7caed026369b6777c39413cb003599686f6`
- Remote：`origin = https://github.com/zzq101213/wanshang-shop.git`
- 当前分支未配置 upstream；本地未发现对应 tracking ref。
- **PUSH PENDING。不要自行 push。**
- 交接文档将形成位于 `d9cde7c…` 之上的 docs-only commit；因此提交完成后的 repository HEAD 与 RPK embedded commit 不同是预期行为。生产代码仍对应 `d9cde7c…`。

## 2. M3 GAME-ONLY FINAL

- Repo：`C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop`
- Commit：`4fdd2d6a6fcf54b570f8bfbe7209e8ad55650604`
- Tag：`m3-game-only-final-1.3.20-build44`
- RPK：`dist\com.hunoi.wristshop.debug.1.3.20.rpk`
- Size：754,700 bytes
- SHA-256：`EF8E7EADB6EAFD738BB069EFEB45B2563F5D1FAED39FF158212279984BFA6612`

**M3 ORIGINAL REPO IS READ-ONLY。** 该仓库存在历史遗留的本地 untracked 文档、日志和 artifacts；不要清理、提交或修改它们。

Commercial 仓库的 Frozen Core 审计基准提交是 `5ea7bbd4f9018e0806544a2e6f0ccc98f5f03930`。这与独立 M3 原仓库的 tag commit 是两个不同仓库中的基准概念，不能混为一谈。

## 3. Community Release V1 Baseline（已真机通过）

- Source commit：`2de23665059e783fb1cdfa28061a06b28c890701`
- RPK：`com.hunoi.wristshop.release.1.3.20.rpk`
- Artifact：`C:\Users\Administrator\Documents\Codex\wrist-shop-community-release\dist-community-release\20260815140003412\com.hunoi.wristshop.release.1.3.20.rpk`
- Size：747,923 bytes
- SHA-256：`87475146A9DA548C9582F4761080AAB99AD3C1B7BF7B71C7CB68C653DD97153A`
- Device evidence：固定签名覆盖安装 PASS；永久授权保留；Day 12 存档保留；App 完全退出重启 PASS；整块手环重启 PASS。

标记：**COMMUNITY RELEASE V1 BASELINE**。不要被后续 RC 覆盖或删除。

## 4. Customer Art 历史节点

- Commit：`6211f5d8a432332a6749b706cb9c2aaf46c576c4`
- Artifact：`C:\Users\Administrator\Documents\Codex\wrist-shop-community-release\dist-customer-art-release\20260815160738090\com.hunoi.wristshop.release.1.3.20.rpk`
- SHA-256：`F4A7D4485225776BF96DA9FC215463D1F7CAC76095C41A6FABE311792C1590CD`
- 内容：接入 `snackFan.png`、`hurried.png`、`richStudent.png`。

这是历史资源更新节点，不是当前最新候选。

## 5. Current Next RC：Customer Generator Contract Hotfix

- Root cause fix commit：`3ad3c05b92e03c4fd970699f723e6daf0da679a3`
- Final source commit：`d9cde7caed026369b6777c39413cb003599686f6`
- Branch：`commercial-customer-generator-contract-hotfix`
- Artifact：`C:\Users\Administrator\Documents\Codex\wrist-shop-community-release\dist-customer-generator-hotfix\20260817213320263\com.hunoi.wristshop.release.1.3.20.rpk`
- Size：775,468 bytes
- SHA-256：`8FBA9B0C63EFE711D6CAEA1D0FDACF8DAC8A6F16FEF6CA73B8A1172DDDB78E68`
- Embedded provenance：`gitCommit=d9cde7caed026369b6777c39413cb003599686f6`、`edition=full-release`、`version=1.3.20`
- Production verifier fingerprint：`772D7E8C545A`
- Fixed compatibility vector：PASS
- RPK content audit：PASS
- CommonJS / release manifest / provenance：PASS
- Signing identity：与固定 Community Release certificate/key pair 匹配
- Device QA：**PENDING**
- Push：**PENDING**

推荐下一公开版本：`1.3.21`。当前候选包内实际仍为 `1.3.20 / Build44`，版本升级必须单独获批并重新走完整 Release Gate、签名和真机覆盖安装。

存在一个较早的同 hotfix 中间包：

- Commit：`3ad3c05…`
- SHA：`C779E8DAE7A47CEE9A28963EBE24235CF59141C7786A4CC1BE73F7ACB56FADB2`

它不是 final RC，不得发布。

## 6. Hotfix 最终统计

- ROOT CAUSE FIX：PASS
- D1–D30 计划：13,800
- 生成顾客：118,380
- `PRODUCT_NOT_ALLOWED`：0
- Plan validation failure：0
- Safe preset：0（0.00%）
- Retry attempt：0
- Day 6 含 `snackFan`：64.10%
- Day 8 含新顾客：90.30%
- Day 10 含新顾客：93.80%
- Day 12 独立 1,500 计划含新顾客：95.67%
- Day 12 category distribution（21,123 item quantities）：water 4,992 / 23.63%；snack 4,019 / 19.03%；candy 3,931 / 18.61%；stapleFood 2,089 / 9.89%；sportsDrink 2,089 / 9.89%；carbonatedDrink 1,142 / 5.41%；stationery 1,008 / 4.77%；special 711 / 3.37%；dairy 695 / 3.29%；fruitDrink 447 / 2.12%。
- Day 12 product distribution：water 4,992 / 23.63%；candy 3,415 / 16.17%；biscuit 1,829 / 8.66%；spicyStrip 1,828 / 8.65%；bread 1,185 / 5.61%；sportsDrink 1,184 / 5.61%；stationery 1,008 / 4.77%；cola 918 / 4.35%；energyDrink 905 / 4.28%；noodles 904 / 4.28%；smallToy 711 / 3.37%；milk 695 / 3.29%；chocolate 516 / 2.44%；juice 447 / 2.12%；limitedSnack 362 / 1.71%；soda 224 / 1.06%。
- FAST：380 executions；379 PASS；1 manual-device TODO
- Heavy/Economy/Structural/Determinism：8/8 PASS
- Chaos：41 executions；40 PASS；1 manual-device TODO
- 合计：429 executions；427 PASS；2 TODO；0 FAIL（包含显式重复运行，不代表 429 个唯一测试定义）

## 7. 当前 Gate 状态

| Gate | 状态 |
|---|---|
| Customer Generator / Validator contract | PASS |
| Frozen Core approved diff | PASS；unapproved diff = 0 |
| FAST / Heavy / Economy / Structural / Determinism | PASS |
| Chaos / fault injection | PASS；真机项 TODO |
| CommonJS | PASS |
| Production verifier material | PASS；`772D7E8C545A` |
| Fixed activation vector | PASS |
| RPK content / leakage / provenance | PASS |
| Fixed Community signing identity | MATCH（手工核验）；自动 Gate 的 certificate pin 当前仍为 PENDING 配置 |
| Current Next RC device QA | PENDING |
| Production store signing/submission | PENDING / not in scope |
| Store ready | NO |
| M4 | NOT STARTED |

## 8. 版本和来源冲突处理

仓库中保留多枚历史 `dist-commercial-release/`、`dist-commercial-dev/` 和 `dist/` 包，它们是 ignored 历史产物，不代表当前候选。只能按完整路径、SHA-256 和包内 provenance 识别 RPK，不能按“最新修改时间”或同名文件猜测。

若本文与 Git/RPK 冲突，优先级为：

1. 目标 RPK 的 SHA-256 与包内 provenance；
2. 对应 source commit；
3. 当前测试输出；
4. 本文；
5. 历史聊天记录。
