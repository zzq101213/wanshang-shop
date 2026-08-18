# License and Save Safety

## 1. 数据隔离

| 数据 | Storage key | 所有者 |
|---|---|---|
| 游戏存档 | `wrist_shop_game_state` | `saveService` / `gameController` |
| 设置 | `wrist_shop_settings` | 游戏设置 |
| session notice | `wrist_shop_session_notice` | 游戏 session |
| 永久授权 | `wrist_shop_license_v1` | `licenseStorage` / `licenseManager` |

Activation 不得读取、写入或删除 game save；startup entitlement read/retry 只读 License，不得迁移重写。

## 2. Save read 四态

`saveService.loadGame()` 必须保留：

- `FOUND`
- `NOT_FOUND`
- `READ_ERROR`
- `READ_TIMEOUT`

只有 `NOT_FOUND` 允许创建 New Game。`READ_ERROR`/`READ_TIMEOUT` 必须显示重读入口，不能当 fresh install，不能写默认新档。

存档非法 JSON/结构失败属于 `READ_ERROR`。可安全迁移才迁移；不可恢复时不能静默覆盖。

## 3. Save write 三态

- `SUCCESS`
- `CONFIRMED_FAILURE`
- `COMMIT_UNKNOWN`

`CONFIRMED_FAILURE`：底层明确失败，`acceptAndPersist()` 回滚内存状态，允许用户重试。

`COMMIT_UNKNOWN`：`@system.storage.set` 超时且没有可靠取消 API；写入可能稍后完成。此时：

1. 不 rollback 内存假装未写；
2. 不重试同一 transaction；
3. `SAVE_SESSION_STATE` 锁为 `COMMIT_UNKNOWN`；
4. 阻止后续 game-save 写入；
5. UI 要求重新打开 App；
6. 重启后重新读取 storage，以 storage 为 source of truth。

不能把 `COMMIT_UNKNOWN` 降级成普通保存失败。

## 4. BUSINESS snapshot safety

进货事务成功后创建深快照。正常营业完成/结算才 commit；重启、回 HOME、BOOT 恢复都回到快照中的金币、人气、库存、升级和原 `customerPlan`。恢复不得重新生成事件、Focus、Challenge 或订单。

## 5. Startup storage race

真机事故的旧实现同时启动：

```text
game.boot()
||
refreshEntitlement()
```

目标设备上两个 `@system.storage.get` 并发时，License read 曾 transient fail/timeout/empty，被缓存成 TRIAL，虽然同一 License 稍后串行读取可得到 FULL。

当前修复：

```text
game.boot() bounded settle
→ refreshEntitlement() bounded read
→ HOME ready
```

回归硬指标：`MAX_CONCURRENT_STORAGE_GET = 1`，启动 device API calls = 0。

## 6. Entitlement 状态

| 状态 | 权限 | 含义 |
|---|---|---|
| `FULL` | FULL | storage record 结构有效且 verifier 通过 |
| `TRIAL_CONFIRMED` | TRIAL | 明确 NOT_FOUND 或明确 invalid |
| `TRIAL_DEGRADED` | TRIAL | READ_ERROR / READ_TIMEOUT，状态未确认 |

`TRIAL_DEGRADED` 继续 fail-closed，不能获得 FULL；但不能永久缓存为“确认未授权”。HOME 稳定后每个 app session 最多自动 retry 一次，single-flight，不得形成 storage storm。

高阶存档（Day >= 4）在 `TRIAL_DEGRADED` 下点击继续时必须显式 recheck：

- FULL：继续原 Day；
- TRIAL_CONFIRMED：进入 Trial Gate；
- 再次 transient：安全阻止，显示“授权状态暂时无法确认，请重试”，不得提示重新购买/激活。

Day 1–3 在 degraded 状态可以按体验版权限游玩，因为没有授予 FULL。

## 7. Trial / Full 商业边界

- HOME FIRST；启动异常不能白屏、死锁或强制 Activation。
- 未激活默认 TRIAL；只有用户点击“激活正式版”才进入 Activation。
- Day 1–3 完整体验；Day 4+ 需要 FULL。
- HOME、briefing、stock、business、settlement、resume/direct route 都要 guard。
- Trial Gate 不修改 `day/coins/inventory/storeExp/shopLevel/upgrades/currentDay`。
- License 异常不能阻止 HOME，但高级存档必须按上节安全 recheck。

## 8. License V1

- Device Code：`WS-XXXX-XXXX`
- Activation Code：`XXXX-XXXX-XXXX`
- 输入 normalization：忽略 spaces、hyphens、case。
- Version domain：`WRIST_SHOP_FULL_V1`
- Backend：12-character offline symmetric activation。
- Storage schema version：1；字段集合严格固定。

这是 **KNOWN ACCEPTED V1 RISK**：设备绑定、防普通复制、提高分享门槛，但客户端 verifier material 可被逆向，不能称为强 DRM。

除非用户明确重新开启 V2，不得自行引入 RSA、Ed25519、Server、在线账号或 secret rotation。

## 9. Activation atomic transaction

真实调用链：

```text
activation page
→ activationFlow.normalizeActivationInput
→ licenseManager.activate (single-flight)
→ normalizeActivationCode
→ deviceIdentityService.getDeviceCode
→ seedLicenseBackend.verifyActivationCode
→ licenseStorage.load
→ licenseStorage.save
→ licenseStorage.load (readback)
→ validatePersistedRecord + verifier recheck
→ activationFlow.getLicenseStatus
→ device binding + verifier recheck
→ onActivated / FULL
```

必须保留：

- verify → persist → readback → reverify → FULL；
- `activationInFlight` single-flight；
- bounded timeout；
- generation/stale callback guard；
- `onHide`/page destroyed cancellation；
- 任一中间失败不得 FULL；
- 激活失败不得修改 game save。

## 10. Production compatibility facts

允许公开的兼容向量：

- Device Code：`WS-RE33-BVFD`
- Activation Code：`X43M-4HKB-3NG3`
- Production verifier fingerprint：`772D7E8C545A`

它们是 test vector / 安全摘要，不是 Production secret。

Production secret 文件位于外部：

`C:\Users\Administrator\Documents\Codex\WristShopSecrets\production-license-v1.license-secret.json`

只允许构建脚本读取；禁止打开内容、打印、复制进 repo、加入文档或提交。

## 11. 必须保留的回归

- `tests/saveService.test.js`
- `tests/commercialReleaseBlockerHotfix.test.js`
- `tests/saveRecovery.test.js`
- `tests/startupEntitlementRace.test.js`
- `tests/commercialStorageChaos.test.js`
- `tests/licenseManager.test.js`
- `tests/activationFlow.test.js`
- `tests/commercialActivationChaos.test.js`
- `tests/licenseStorageIsolation.test.js`
- `tests/licenseRecordTampering.test.js`
- `scripts/check-startup-bundle.mjs`

这些测试覆盖 read-state 区分、COMMIT_UNKNOWN、startup serialization、transient retry、激活原子性、game/license 隔离和最终 RPK packed runtime。
