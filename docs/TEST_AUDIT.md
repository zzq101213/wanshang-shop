# 测试质量审计

## 总览
- 总数: **183**
- 42 个测试文件
- 分布: 核心逻辑 ~120, 集成/流程 ~40, 模拟/分析 ~23

## 重复测试
- `p0Softlock.test.js` 和 `stabilityFlow.test.js` 有部分重叠（multi-item atomic commit）
- `fullEdition.test.js` 和 `fullEditionFlow.test.js` 验证类似场景
- 状态: 可接受的冗余，不作为清理优先级

## 低价值测试
- `phase1PageContracts.test.js`: 只验证页面文件存在 → 低价值但无损
- `iconAsset.test.js`: 验证图标文件存在 → 同上
- `stabilityFlow.test.js`: assert did not throw → 覆盖范围小
- 建议: 保留作为 smoke test，不删除

## 假绿风险
- 所有 simulation 测试 (balanceSim, inventoryBuildup, coinCurve, popularitySim) 使用独立简化的 harness → 不是复制 production 算法
- `lastCustomerLifecycle.test.js` 直接调用 production 函数 → 真实
- 状态: 无假绿风险

## 覆盖缺口
### P0 级
- [ ] save 过程中断电/异常 → 无覆盖（平台级，难以自动测试）
- [x] save → restore → 版本迁移 → 已有 saveValidator.test.js

### P1 级
- [ ] stock 页面负库存 edge case → 无覆盖
- [ ] business 页面并发点击 guard → 无覆盖
- [ ] popularity=0 时所有 flow 路径 → 部分覆盖

### P2 级
- [ ] upgrade 购买后立即 restart → 无覆盖
- [ ] Day30→Day31 截断 → 无覆盖
- [ ] UI 文本溢出验证 → 无覆盖（需真机）

## 推荐新增 (不改 production)
- `concurrentClickGuard.test.js`: 验证 resolveCurrent 的 isPaused guard
- `popularityZeroFlow.test.js`: 验证 pop=0 时不崩溃

## Flaky 风险
- 无 `Math.random` 依赖（所有随机使用 seeded random）
- 无 `setTimeout` 依赖
- 无文件系统依赖
- 状态: 零 flaky 风险
