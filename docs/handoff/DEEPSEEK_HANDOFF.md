# DeepSeek 项目交接总览

最后核对日期：2026-08-18（Asia/Shanghai）

## 1. 项目与职责

《腕上小卖部》是运行于 Xiaomi Vela JS / Xiaomi Smart Band 10 Pro（336×480）的完全离线经营游戏。项目没有服务器后端、账号系统、联网依赖、广告或内购。

本交接中的“后端代码”是指设备本地的 Core / Domain Logic，包括顾客与需求、每日生成、经济、存档、授权、激活、构建、测试、故障注入与 Release Gate，不是服务器。

DeepSeek 默认负责：

- `src/common/core/` 中经用户授权可修改的领域逻辑；
- `src/common/services/` 的存档、生命周期和设备服务；
- `src/common/license/` 的现有 V1 授权实现维护；
- `scripts/`、`tests/`、`tools/license-generator/`；
- 确定性、故障处理、性能、发布自动化与门禁。

未经明确授权，不负责 UI 大改、视觉重做、图片生成、经济重平衡、商业模式改变、License V2、联网服务或 M4。

## 2. 两个仓库

| 目录 | 定位 | 规则 |
|---|---|---|
| `C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop` | M3 GAME-ONLY 原始基线 | **永久只读，不得修改** |
| `C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop-commercial` | 当前商业开发仓库 | 后续代码维护仅在这里进行 |

GitHub：`https://github.com/zzq101213/wanshang-shop.git`

当前真实 Git、版本、RPK 与推送状态见 [CURRENT_RELEASE_STATE.md](CURRENT_RELEASE_STATE.md)。

## 3. 必读顺序

首次接手时按顺序阅读：

1. 本文件；
2. [CURRENT_RELEASE_STATE.md](CURRENT_RELEASE_STATE.md)；
3. [ARCHITECTURE.md](ARCHITECTURE.md)；
4. [GAME_RULES_FROZEN.md](GAME_RULES_FROZEN.md)；
5. [LICENSE_AND_SAVE_SAFETY.md](LICENSE_AND_SAVE_SAFETY.md)；
6. [BUILD_TEST_RELEASE.md](BUILD_TEST_RELEASE.md)；
7. [KNOWN_INCIDENTS_AND_FIXES.md](KNOWN_INCIDENTS_AND_FIXES.md)；
8. [NEXT_TASKS.md](NEXT_TASKS.md)。

项目原始规则与设计仍以 `docs/GAME_RULES.md`、`docs/EDITION_RULES.md`、`docs/TECH_DESIGN.md`、`docs/TEST_CASES.md` 为源文档；本目录记录当前 Commercial V1 的真实实现边界、事故经验和发布状态，不复制全部原始规范。

## 4. P0 不可破坏边界

### 4.1 CommonJS 运行边界

`src/package.json` 必须保持：

```json
{
  "type": "commonjs"
}
```

仓库根 `package.json` 是 ESM，但 Xiaomi AIoT toolkit 输出的 Vela 应用 bundle 是 CommonJS。删除这个边界可能导致真机出现 `exports is not defined`。

**P0 DO NOT CHANGE。**

### 4.2 M3 Frozen Core

- 原始 `wrist-shop` 仓库只读。
- Commercial 仓库的 Frozen Core 由 `scripts/commercial-release-baseline.json` 和 `frozenCoreAudit()` 管理。
- 当前仅批准三个 Commercial Core hotfix：`gameController.js`、`saveService.js`、`customerGenerator.js`。
- 任何其他 Core diff 都必须先复现问题、获得用户授权、加入精确回归测试，并更新批准哈希；不能为了“代码更漂亮”扩大范围。

### 4.3 BUSINESS 稳定边界

- 不得从 BUSINESS 使用 `router.back()`；HOME 是安全逃生入口。
- 保留 `businessSessionId`、`businessOpen`、`finishing`、`dismissing`。
- 页面离开时销毁 timer、取消 listener、使 stale callback 失效。
- 最后一位顾客完成后保留 400ms 结算跳转语义。
- 多商品订单必须整单经济提交；`currentDay.currentOrderRemaining` 是 UI 点击进度的权威值。

### 4.4 存档与授权

- `READ_TIMEOUT`/`READ_ERROR` 不是 `NOT_FOUND`。
- `COMMIT_UNKNOWN` 不能 rollback 或重试写入；本 session 必须锁定，重启后以 storage 为准。
- Startup 的 game-save read 与 license read 必须串行，最大并发 storage get 为 1。
- 启动阶段 device API 调用数必须为 0。
- Activation 必须保持 `verify → persist → readback → reverify → FULL`。
- License V1 的 12 字符离线对称方案是已接受风险；不要擅自引入 RSA、Ed25519、Server 或在线账号。

## 5. Rules for DeepSeek

每次开始工作前：

```powershell
git status --short
git branch --show-current
git rev-parse HEAD
```

执行规则：

1. 先只读复现，再判断 P0/P1/P2；没有证据不改生产代码。
2. 每次只做一个最小、连贯的改动和小 commit。
3. 不批量格式化、不顺手 rename、不大规模重构、不复制实现。
4. 先跑变更模块的定向测试，再跑 FAST；完成里程碑后才跑 Heavy/Chaos/Release Gate。
5. 测试必须覆盖真实 failure mode，不能只修改断言让测试变绿。
6. 所有随机行为继续使用固定种子服务；核心代码禁止 `Math.random()`。
7. 页面不自行计算经济、库存、EXP、等级或订单结果。
8. 不打印、不提交、不嵌入 Production secret、私钥、token 或 raw Device ID。
9. 不发布来源不明的 RPK；必须验证 embedded commit 等于目标 source commit。
10. 未经用户明确说“开始 M4”，不得进入 M4。

## 6. 建议技能

- `wrist-shop-development`：游戏规则、确定性生成、存档与验收。
- `diagnosing-bugs`：P0/P1 故障复现和最小修复。
- `veladev`：仅在本地 SDK/template 无法回答具体 Vela API、生命周期或打包问题时使用。
- `implement`：用户给出明确修复规格并授权实现时使用。

## 7. 交接健康检查

只拿到 GitHub 仓库与 `docs/handoff/` 后，下一位 Agent 应能从这些文档找到：

- 当前源码 HEAD、历史稳定包、当前 Next RC 及其 SHA；
- 构建、签名、测试、RPK 审计与 provenance 方法；
- Production secret/签名材料只允许使用外部路径且禁止读取内容；
- M3 原仓库只读、Commercial Frozen Core 和批准 hotfix 边界；
- 游戏循环、16 商品、顾客、Demand、Multi-item、EXP 与 BUSINESS 事务；
- Save/License 的 fail-safe 状态机；
- 当前唯一待完成的 Next RC 真机 QA 与 Push Pending。

若其中任何项与 Git 或 artifact 不一致，以 Git、RPK hash、包内 provenance 和测试输出为准，并先报告冲突，不要自行“修正历史”。

## 8. 给 DeepSeek 的首次工作提示词

```text
你现在接手 Xiaomi Vela JS 手环游戏《腕上小卖部》的 Commercial V1 代码维护。

仓库：
C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop-commercial

第一轮只读，不修改任何文件：
1. 完整阅读 docs/handoff/ 下全部 Markdown。
2. 检查 git status、当前 branch、HEAD、remote 和 upstream。
3. 核对 docs/handoff/CURRENT_RELEASE_STATE.md 中的 repository HEAD、Current Next RC commit、RPK SHA 和 PUSH PENDING。
4. 确认 src/package.json 仍为 { "type": "commonjs" }。
5. 运行最小 smoke：Customer Generator/Validator 定向测试、startup CommonJS、Frozen Core audit；不要构建 Release。
6. 输出你对当前架构、Frozen Core、Save/License 安全边界、当前阻塞和下一步优先级的理解。
7. 等用户确认后再开发。

禁止修改原 wrist-shop M3 仓库；禁止读取或输出 Production secret/private key；禁止 push、M4、UI 大改、经济重平衡或 License V2。
```
