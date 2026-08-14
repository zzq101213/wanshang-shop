# 技术设计

## 分层与状态

`.ux` 页面只读取控制器快照、接收触摸、刷新时间和展示结果。`gameController` 是唯一运行时状态入口；核心纯函数返回新状态或增量，控制器校验后提交并在关键节点存档。配置、核心、服务、校验和 Vela API 适配分目录保存。

`editionEngine.js` 将版本配置中的 `"all"` 展开为规范 ID，并根据升级状态计算当日实际可售商品。`activeEdition.js` 只选择默认运行版本；`scripts/build-edition.js` 在构建期间同步 active edition 与 manifest 包身份，结束后恢复工作区。两个版本沿用同一日生成、进货、订单、结算和存档实现。

阶段为 `BOOT`、`HOME`、`DAY_PREPARE`、`DAILY_BRIEFING`、`STOCKING`、`BUSINESS_RESTART`、`BUSINESS`、`SETTLEMENT`、`ENDING`。所有转换经 `phaseManager` 校验。

## 每日生成顺序

`generateDayContent()` 严格执行：

1. 验证营业日。
2. 创建初始种子。
3. 选择事件。
4. 确定可售商品。
5. 选择热销/冷门。
6. 估算顾客数。
7. 筛选可完成挑战。
8. 选择挑战。
9. 生成基础顾客计划。
10. 应用挑战保底。
11. 写入神秘顾客和紧急订单。
12. 验证完整计划。
13. 控制器一次性存档最终内容。
14. 页面进入今日简报。

生成器返回 `trace` 供测试验证因果顺序。挑战先于计划；计划校验通过前控制器不会保存当日内容。恢复直接读取 `currentDay.customerPlan`。

## 随机与重试

随机服务使用 LCG：`seed = seed * 1664525 + 1013904223`（uint32），支持 `next`、`nextInt`、`pick`、`weightedPick`。核心无 `Math.random()`。

尝试编号约定：`attempt: 0` 为初始种子；失败后使用 `deriveRetrySeed(initialSeed, attempt)` 进行 `attempt: 1..3` 三次确定性重试。仍失败使用安全预设，`generation.usedSafePreset: true`，事件为 `supplierSale`、热度为空、挑战为 `stockMaster`（第 1 天仍无挑战），并使用合法安全计划。

## 订单、挑战和结算

`resolveOrder()` 是纯函数，仅返回订单结果、金币/人气/库存增量、连击动作和振动类型。`gameFlow.applyOrderOutcome()` 统一应用增量、连击奖励与挑战进度。库存大师在顾客出现时由 `registerCustomerAppearance()` 检查。

结算先完成挑战判定和一次性奖励，再汇总全局统计并清除营业快照。`settlementApplied` 和 `challengeRewardApplied` 防止重复发放。体验总价值和评价由 `endingResolver` 纯函数计算。

## 存档与恢复

存档键为 `wrist_shop_game_state`、`wrist_shop_settings`、`wrist_shop_session_notice`。自动保存发生在新游戏/每日生成、开始营业、营业完成、结算、升级、下一天、设置修改和结局等关键点，不在 100ms 刷新中写入。

Vela `storage.set` 没有经过验证的取消接口。写入超时只表示应用未在期限内收到确认，不表示底层写入一定失败；因此控制器把它记为 `COMMIT_UNKNOWN`，保留事务后的内存状态并冻结当前会话的全部游戏写入，直到用户重新打开应用并从持久化存档重新建立权威状态。只有明确的写失败才回滚并允许重试。读取结果严格区分 `FOUND`、`NOT_FOUND`、`READ_ERROR` 和 `READ_TIMEOUT`，只有确认 `NOT_FOUND` 才能创建新存档。

进货扣款后保存深拷贝 `businessSnapshot`。BOOT 读取、解析、迁移、补字段和校验；营业中断会恢复快照并转为 `BUSINESS_RESTART`，从完整 45 秒重开且沿用原计划。非法 JSON、未来版本、错误类型或无效快照不会被静默删除，由主页提示用户重新开始。

## 计时与生命周期

`gameTimer` 使用目标时间戳差值，不使用固定步长扣减。营业、顾客等待和延迟出现均由同一服务持有句柄。`app.ux` 的 `onHide` 通知生命周期服务暂停；恢复时按后台时长顺延全部目标时间，后台不判超时。页面销毁会清理所有 interval/timeout 和生命周期订阅。

## Vela 适配

存储、振动分别封装为 `velaStorageAdapter`、`velaVibrationAdapter`。振动设置关闭时不调用设备 API，服务提供 350ms 节流。manifest 只声明 `system.router`、`system.storage`、`system.vibrator`，没有联网 feature。
