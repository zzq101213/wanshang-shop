# 静态风险审计

## 检查范围
所有 `src/` 下 `.js` 和 `.ux` 文件。

---

## P0 — 必须处理

无。

### 检查项目
| 检查项 | 结果 |
|---|---|
| TODO/FIXME | **0 处** — 代码清洁 |
| Math.random | **0 处** — 全部使用 seeded random |
| router.back (business) | **0 处** — BUSINESS→HOME 使用安全路径 |
| timer cleanup | business/index.ux 的 `timer.destroy()` 在 finishBusiness 中调用 ✓ |
| stale callback | `businessSessionId` guard 覆盖所有 schedule ✓ |
| undefined/NaN | `clamp()` 保护 popularity/coins; `Math.max(0, ...)` 保护 inventory ✓ |
| shelf leak | focus/briefing/hint 均不读取 shelfProductIds ✓ |
| locked product leak | `getEligibleProductIds` 过滤 unlocked，focus 从 eligible 选 ✓ |
| CommonJS | `src/package.json` = `{"type":"commonjs"}` ✓ |

---

## P1 — 建议关注

| 发现 | 风险 | 建议 |
|---|---|---|
| `createDefaultGameState` hardcodes `inventory: {candy:0, water:0, spicyStrip:0, soda:0}` | 新产品需手动添加初始化 | 未来重构为产品列表遍历 |
| dayGenerator line ~83 `random.pick` 对空数组返回 undefined | eligibleChallenges 为空时边缘 | 已验证初始化时不为空 |
| stock/index.ux 硬编码 `capacity = 12` 逻辑 | 数值修改可能遗漏 | 当前稳定，不改 |

---

## P2 — 未来清理

| 发现 | 建议 |
|---|---|
| `customerPlan` 同时支持 `item` 和 `productId` 两种格式 | 逐步迁移到纯 items 格式 |
| `gameFlow.js` 中部分 clone 使用展开运算符而非 `deepClone` | 未来统一使用 deepClone |
| 多个 UI 文件重复 `products[pid].name` 访问模式 | 可提取 helper |
| version 字符串在 manifest.json 和 version.js 两处定义 | 已有 version.js 单一来源，manifest 是框架要求 |
| save schema version = 3 硬编码在 gameState.js | 未来若升级 schema 需同步修改 saveValidator |

---

## 无风险确认

- **save/load**: saveService 使用 JSON.stringify/parse，无循环引用，无函数序列化
- **business lifecycle**: dismissCustomer/resolveCurrent/finishBusiness 三层 guard (dismissing/finishing/sessionId)
- **category key**: 所有 category 引用在 products.js 中定义，无 magic string
- **version hardcode**: HOME、设置、版本页统一读取 `versionConfig`
- **timer**: gameTimer.js 封装 schedule/clear/destroy，无裸露 setTimeout

---

## 总评

1.3.19 生产代码质量良好。无 P0 风险。P1/P2 为渐进式改进建议。
