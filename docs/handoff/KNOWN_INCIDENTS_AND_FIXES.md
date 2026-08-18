# Known Incidents and Fixes

## 1. CommonJS / `exports is not defined`

- **Symptom**：Vela 真机/运行时启动失败或黑屏，报 `exports is not defined`。
- **Root Cause**：根 package 是 ESM，toolkit 输出 CommonJS；缺少 `src/package.json` runtime boundary。
- **Fix**：保留 `src/package.json = { "type": "commonjs" }`。
- **Regression Test**：`tests/startupCommonJs.test.js`、packed startup bundle。
- **Do Not Reintroduce**：不要删除或改成 module；不要让格式化工具覆盖。

## 2. Briefing `dailyFocusHint` stale after resume/day change

- **Symptom**：Day N+1 显示上一天市场风向；plan 与 Briefing 不一致。
- **Root Cause**：旧 hint/`currentDay` 引用被缓存，或恢复路径没有从 final plan 重算显示摘要。
- **Fix**：final `customerPlan → per-customer dedup → category aggregate → representative product → dailyFocusHint`；恢复不 reroll plan，只修复 stale derived hint。
- **Regression Test**：`tests/briefingAudit.test.js`、`tests/briefingRefresh.test.js`、`tests/saveRecovery.test.js`。
- **Do Not Reintroduce**：不得读 shelf、旧 focus、上一天缓存或独立 simulation。

## 3. BUSINESS lifecycle stale callbacks

- **Symptom**：返回/重启后重复顾客、重复结束、双导航、旧 timer 修改新 session。
- **Root Cause**：timer/listener/async callback 脱离页面生命周期，缺少 session invalidation。
- **Fix**：`businessSessionId`、`businessOpen`、`finishing`、`dismissing`；destroy timer、unsubscribe lifecycle；所有延迟回调检查 sid。
- **Regression Test**：`tests/lastCustomerLifecycle.test.js`、`tests/businessPauseRecovery.test.js`、`tests/p0Softlock.test.js`、Chaos。
- **Do Not Reintroduce**：BUSINESS 不得 `router.back()`；不要移除 guard 或 400ms final transition。

## 4. Symmetric verifier / seller secret architecture issue

- **Symptom**：曾试图把 public-key V2 verifier 或 seller 能力直接塞进设备 production，Vela runtime 不兼容且人工输入完整签名不可用。
- **Root Cause**：TweetNaCl/Noble 在目标 Vela runtime 性能/BigInt 不可接受；64-byte Ed25519 signature 文本约 100+ 字符。
- **Fix**：Commercial V1 固定为 12-character symmetric offline activation；seller generator 与客户端隔离；风险明确接受。
- **Regression Test**：`tests/sellerToolIsolation.test.js`、`tests/licenseSecurityAudit.test.js`、RPK leakage scan。
- **Do Not Reintroduce**：未经用户重启 V2，不做 RSA/Ed25519/Server/online account，不把 seller generation capability 打入 RPK。

## 5. Production verifier material wrong injection

- **Symptom**：seller 对固定向量 PASS，但真机输入相同码显示错误；旧 RPK 使用了错误 material。
- **Root Cause**：Release Gate 曾只验证“有一个结构合法 secret”，seller/build 用同一错误 secret 自洽通过；未 pin Production fingerprint，也未测最终 packed verifier。
- **Fix**：pin full Production material fingerprint；build 注入前后比较；扫描最终 RPK 所有 material 副本；packed runtime fixed-vector 正/负例。
- **Regression Test**：`tests/licenseSecretHandling.test.js`、`tests/commercialReleaseGate.test.js`、`tests/rpkContentAudit.test.js`、`scripts/check-startup-bundle.mjs`。
- **Do Not Reintroduce**：不能只测 seller/helper/generated source；必须测 exact final RPK。

## 6. Activation UI 把多种失败统一显示为“激活码错误”

- **Symptom**：设备读取、verify、storage write/readback、post-status 等不同失败都显示同一文案，误导排查。
- **Root Cause**：页面把结构化 backend error 折叠成通用 UI message；旧 Gate 没覆盖真实 Activation page chain。
- **Fix**：保留结构化错误与真实原子链测试；DEV runtime diagnostic 曾用于区分 D01–D10，Release 禁止包含 diagnostic。
- **Regression Test**：`tests/activationFlow.test.js`、`tests/commercialActivationChaos.test.js`、`tests/commercialDeviceBinding.test.js`、RPK diagnostic leakage scan。
- **Do Not Reintroduce**：不要用通用字符串替代内部 code；不要把 DEV diagnostic 打进 Release。

## 7. Startup storage concurrency 导致 FULL 误判 TRIAL

- **Symptom**：同一有效永久 License 在 diagnostic 为 FULL，正常 HOME 却显示 TRIAL；重启/串行读取又正常。
- **Root Cause**：`game.boot()` 与 `refreshEntitlement()` 并发调用同一 Vela storage；License read transient fail 后被永久缓存成 confirmed trial。
- **Fix**：startup reads 串行；`FULL/TRIAL_CONFIRMED/TRIAL_DEGRADED`；session 最多一次 bounded retry；high-day degraded 显式 recheck。
- **Regression Test**：`tests/startupEntitlementRace.test.js`、`tests/commercialStorageChaos.test.js`、packed startup bundle；`MAX_CONCURRENT_STORAGE_GET=1`。
- **Do Not Reintroduce**：不要并行 game/license storage get；启动不能调用 device API。

## 8. `persist()` confirmed failure 被忽略

- **Symptom**：内存继续推进而 storage 未写成功，重启后状态倒退或奖励/经济分叉。
- **Root Cause**：业务函数先接受 next state，但没有在 confirmed write failure 后恢复 previous state。
- **Fix**：`acceptAndPersist()` 保存前留 previous state；`CONFIRMED_FAILURE` rollback；调用方必须检查结果。
- **Regression Test**：`tests/commercialReleaseBlockerHotfix.test.js`、`tests/commercialStorageChaos.test.js`、save fault tests。
- **Do Not Reintroduce**：任何关键状态变化都不能忽略 persist result。

## 9. Write timeout + late callback → `COMMIT_UNKNOWN`

- **Symptom**：storage.set 超时后用户重试/rollback，但原写入稍后完成，产生双提交或未知状态。
- **Root Cause**：Vela storage.set 没有已验证的取消能力；timeout 不能证明未写入。
- **Fix**：timeout 标记 `COMMIT_UNKNOWN`；不 rollback、不 retry、session lock、重启 authoritative reload。
- **Regression Test**：`tests/saveService.test.js`、`tests/commercialReleaseBlockerHotfix.test.js`、storage chaos late-callback cases。
- **Do Not Reintroduce**：不要把 write timeout 当 `CONFIRMED_FAILURE`。

## 10. Read timeout 被当 NOT_FOUND，可能覆盖老档

- **Symptom**：暂时读不到存档时显示 New Game；用户点击后默认档覆盖老档。
- **Root Cause**：读取结果只有“有/无”，没有区分 timeout/error/not-found。
- **Fix**：`FOUND/NOT_FOUND/READ_ERROR/READ_TIMEOUT`；只有明确 NOT_FOUND 才可建新档；错误显示重新读取。
- **Regression Test**：`tests/saveService.test.js`、`tests/commercialStorageChaos.test.js`、`tests/saveRecovery.test.js`。
- **Do Not Reintroduce**：不能用空值 fallback 吞掉 read error。

## 11. Trial Day 4 direct-route bypass

- **Symptom**：TRIAL 高阶存档可以从 HOME、briefing、stock、business、settlement 或恢复路径绕过 Day 4 gate。
- **Root Cause**：Gate 只放在某个 UI 按钮，页面/direct route/lifecycle 没统一 guard。
- **Fix**：`trialGate.js` 统一 `guardCommercialGameplayEntry()`；各流程页和 Day3→4 settlement boundary 调用；degraded high-day 特别处理。
- **Regression Test**：`tests/commercialTrialEntry.test.js`、`tests/fullEditionFlow.test.js`、Commercial Chaos。
- **Do Not Reintroduce**：不要只在 HOME 做 gate；Gate 不能修改高级存档。

## 12. Customer Generator / Validator mismatch → safe preset flood

- **Symptom**：Day6+ 长期市场风向只有 candy/water；新顾客和高级商品需求消失；validator 报 `PRODUCT_NOT_ALLOWED`，day generator retries exhausted 后整天 safe preset。
- **Root Cause**：`customerGenerator` 从 all unlocked products 为 student 生成需求，没遵守 `student.allowedProducts`；validator 正确拒绝。safe preset 是 8 个 student/candy/water/spicyStrip，造成系统性偏差。
- **Fix**：在 Generator 将 unlocked products 与显式 `allowedProducts` 取交集；无显式 whitelist 的顾客保留全部合法商品；空池顾客不参与选择。Validator 保持严格。
- **Regression Test**：`tests/customerGenerator.test.js`、`tests/customerPlanValidator.test.js`、`tests/customerProgressionContract.test.js`；D1–D30 13,800 plans，0 violation/validation failure/safe preset/retry。
- **Do Not Reintroduce**：不能删除 `PRODUCT_NOT_ALLOWED`、增加 retry、放宽 validator、调概率或调 safe preset 掩盖 generator bug。

## 13. 事故处理通用规则

1. 先拿真实设备/production runtime/最终 RPK 的证据。
2. 构造可在旧实现失败的 deterministic regression。
3. 只修最小责任层。
4. 核对 storage、lifecycle、stale callback 和 package boundary。
5. 跑 targeted → FAST → Chaos/Gate。
6. 保留历史 artifact 和 SHA，不覆盖旧 baseline。
