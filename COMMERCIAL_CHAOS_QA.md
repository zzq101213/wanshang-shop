# COMMERCIAL CHAOS QA

结论：**COMMERCIAL CHAOS QA BLOCKED**

本报告只覆盖 Commercial 授权启动链；没有修改 M3 Gameplay，也没有修改 production `src/`。

## 基线与范围

- branch：`commercial-chaos-qa`
- worktree：`C:\Users\Administrator\Documents\Codex\2026-08-10\files-mentioned-by-the-user-commercial-2\work\commercial-chaos-qa`
- base commit：`85be297` (`feat: verify commercial device binding domain`)
- production 修改：0 个文件
- 既有 fast suite：224/224 PASS（安装锁文件依赖 `npm ci --ignore-scripts --no-audit --no-fund` 后复跑）
- chaos suite：39 个断言单元，28 PASS、9 FAIL、2 TODO

## 覆盖结果

| 场景 | 迭代/矩阵 | 结果 | 备注 |
|---|---:|---|---|
| 启动六状态与随机动作 | 6 状态；`startup/close/resume/restart/retry/activate` 共 3,840 actions | PASS | service-level fail-closed 合法；入口 gate 另见 P0 |
| 冷启动 soak | NOT_ACTIVATED 100 + ACTIVATED 100 + 损坏 License 100 = 300 | PASS | crash/timeout/route/state mismatch 均为 0 |
| Repeated Activation | 10 taps、双击、验证中再点、同码重复 | FAIL | 10 个 request/storage write；同码二次提交再次写入 |
| Retry chaos | 顺序 Retry×20；pending 时快速 Retry×20 | PASS | 单纯 retry storm 的 pending request 有界 |
| Retry timeout/stale | 永不返回、超时后旧结果、页面销毁后回调 | FAIL | 无 watchdog；stale callback 会覆盖新状态/销毁页 |
| License storage fuzz | 16,419（16,384 generated + 35 curated） | PASS | JSON 截断、错误 schema/backend/device/code/domain、Unicode、超长等均 fail-closed |
| Runtime wrong-type fuzz | 3 probes | FAIL | boxed String、`toString`、`Symbol.toPrimitive` 可被 `JSON.parse` 强制转换并激活 |
| Extra-field schema fuzz | 2 probes | FAIL | 有效记录附加未知字段仍被接受 |
| Game/License isolation | 6-case 矩阵 | PASS | valid/bad/missing 两侧互不删除或污染 |
| License persistence | App restart 50/50 | PASS | 激活保持；game reset 保持 license；license reset 保持 game save |
| M3→Commercial overlay | harness：3 状态 × 3 动作 × 6 字段 = 54 assertions | PASS | coins/inventory/storeExp/shopLevel/currentDay/upgrades 保留 |
| Overlay 真机安装升级 | 1 manual scenario | TODO | 需 Vela simulator/手环验证安装器 sandbox retention |
| Activation Code input fuzz | 1,440 invalid cases | PASS | 不 throw、不 freeze、不意外 PASS |
| Listener/timer 静态检查 | timer/listener/callback/pending registration | PASS | 静态 API balance 通过 |
| Listener/timer 可执行 storm | 20 次 retry storm | PASS | pending/retained callbacks 有界 |
| 页面生命周期 guard | 1 contract | TODO/FAIL risk | 当前基线无 generation/cancel guard 可执行实现 |

## 已发现问题

### P0-01：Commercial 入口没有执行 License Gate

- 复现：从 `src/app.ux` 启动；入口只创建 game/lifecycle，没有 `createLicenseManager`、`resolveLicenseDestination` 或统一 Activation 路由。当前 manifest entry 仍是 `pages/device-diagnostic`，但没有授权成功后的单一 HOME gate。
- 结果：`NOT_ACTIVATED`、`INVALID_LICENSE`、`STORAGE_FAILURE` 等状态没有由应用级状态机统一导向 Activation；任何未来直达 HOME 的路径都没有 fail-closed 保障，当前基线也无法完成“合法激活后进入 HOME”。
- suspected files：`src/app.ux`、`src/manifest.json`、`src/constants/routes.js`。
- 建议：实现唯一 BOOT → device/license/storage/re-verify → HOME/ACTIVATION 状态机；所有 HOME 导航入口复用 gate。只有持久化回读并再次验证成功才允许 HOME。

### P1-01：激活没有 single-flight / 幂等写入

- 复现：同一 manager 并发 `activate(validCode)` 10 次。
- 观察：`deviceRequests=10`、`maxDeviceRequestsInFlight=10`、`storageWrites=10`；要求值均应为 1。
- suspected files：`src/common/license/licenseManager.js:94`、`src/pages/device-diagnostic/index.ux:61`。
- 建议：在 activation flow 建立共享 in-flight Promise；相同已提交 code 直接返回已验证状态，不再次写入。

### P1-02：成功写入后没有 read-back re-verify

- 复现：storage `set()` 返回成功但不实际持久化；`activate(validCode)` 返回 `{ok:true}`，随后 `getLicenseStatus()` 为 `LICENSE_NOT_ACTIVATED`。
- suspected file：`src/common/license/licenseManager.js:107`。
- 建议：`activate()` 在保存后立即 `getLicenseStatus()`，只有回读、设备匹配、backend re-verify 全部成功才返回 activated；否则返回 fail-closed。

### P1-03：设备/存储请求没有 watchdog，可能永久卡在“检查中”

- 复现：device provider Promise 永不 settle；Retry 页面永久保持 `loading=true`，后续 Retry 被吞掉。
- suspected file：`src/pages/device-diagnostic/index.ux:61`。
- 建议：设备读取、license load/save 都加有限超时和结构化失败；超时后释放 retry，并清除对应 timer。

### P1-04：超时后的 stale callback 可以覆盖新 Retry 状态

- 复现：第一次请求延迟返回/失败，第二次请求成功；旧结果到达后页面回到 `FAIL`，覆盖第二次成功状态。
- suspected file：`src/pages/device-diagnostic/index.ux:61`。
- 建议：为每次 retry 分配 generation/token，回调只允许更新当前 generation；旧请求结果必须丢弃。

### P1-05：页面销毁后异步 callback 仍写页面状态

- 复现：请求 pending 时销毁页面，之后 callback 仍写入 device/license/error 字段。
- suspected file：`src/pages/device-diagnostic/index.ux:49`。
- 建议：实现 `onHide/onDestroy` 的取消/失效标记，清理 timer、listener、pending request；所有 callback 先检查页面存活与 generation。

### P1-06：License storage 接受可被强制转换的非字符串值

- 复现：`wrist_shop_license_v1` 返回 boxed String、带 `toString` 的对象或 `Symbol.toPrimitive` 对象；`JSON.parse(raw)` 发生隐式转换并可激活。
- suspected file：`src/common/license/licenseStorage.js:26`。
- 建议：在 JSON.parse 前严格要求 `typeof raw === 'string'`；其他运行时类型统一 `INVALID_LICENSE_STORAGE`，不得 coercion。

### P1-07：License record 未拒绝未知字段

- 复现：在有效 record 上加入 `untrustedExtra` 或其他额外字段，`getLicenseStatus()` 仍返回 `LICENSE_ACTIVE`。
- suspected file：`src/common/license/licenseManager.js:10`。
- 建议：按 schema version 做 exact-key allowlist；未知字段、重复/冲突字段全部 fail-closed。

## 最小复现命令

```powershell
rtk node scripts/run-node-tests.mjs tests/commercialActivationChaos.test.js tests/commercialStorageChaos.test.js tests/commercialSoakChaos.test.js
```

可重复入口：

```powershell
rtk node scripts/run-commercial-chaos-qa.mjs
```

## 其他验证

- `rtk npm run build:trial`：PASS；仅有既有 `business/index.ux:331` 与 `stock/index.ux:216` 未使用变量 warning。
- `rtk npm run test:startup-bundle`：PASS，`empty-save`、`malformed-save`、`read-failure` 三场景均完成启动 bundle 检查。
- 技能 preflight `validate-config-ids.js`：FAIL，报 16 个 UNKNOWN_ID（如 `biscuit`、`cola`、`snackFan`、`examWeek`）；仓库现有 `configValidator` 测试仍 PASS。该差异需由配置/脚本维护者单独核对，本 QA 未改配置。
- 真机/模拟器尚未执行：真实 device API 回调、安装覆盖后的 sandbox retention、息屏/后台 lifecycle、Commercial B2 合并后的最终路由。

## 交付

- 新增 `tests/commercialActivationChaos.test.js`
- 新增 `tests/commercialStorageChaos.test.js`
- 新增 `tests/commercialSoakChaos.test.js`
- 新增 `scripts/run-commercial-chaos-qa.mjs`
- 新增本报告 `COMMERCIAL_CHAOS_QA.md`
- production `src/` 修改：0
- tests/scripts/docs commit：待提交（本 QA 分支）

