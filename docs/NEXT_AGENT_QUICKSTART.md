# 新账号快速接手《腕上小卖部》

## 1. 一句话介绍

这是一个面向小米手环 10 Pro、336×480 竖屏、完全离线运行的 Xiaomi Vela JS 校园小卖部经营游戏，输出格式为 RPK。

## 2. 项目位置与当前分支

项目根目录：

```text
C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop
```

当前分支：

```text
fix/vela-startup-crash
```

启动稳定标签：

```text
startup-stable-1.0.0
```

接手后第一条命令必须是：

```powershell
git status --short --branch
```

不要 reset、checkout、删除或覆盖当前工作区。暂停菜单修复、圆形图标和交接文档可能尚未提交；`.vscode/`、`AGENTS.md`、`logs/` 是已有未跟踪内容。

## 3. 当前最重要的已完成内容

- CommonJS 启动崩溃已经修复，稳定点已在小米手环 10 Pro 真机验证。
- 体验版 3 天核心经营闭环、存档、快照、结算和后台暂停已经实现。
- 正式版 7 天共享核心、8 事件、6 挑战、4 升级和汽水解锁基础已经存在。
- 主要页面已按 336×480 竖屏重排。
- 暂停菜单四按钮已隔离并在模拟器验证。
- launcher 图标已切换为 256×256 圆形透明安全区图标。

## 4. 下一步最需要做的 5 件事

1. 构建并安装最新体验版 RPK，在小米手环 10 Pro 检查圆形图标。
2. 真机连续三天验证暂停菜单四按钮、倒计时归零、顾客超时和快速点击。
3. 通过后移除 `[DEBUG-PAUSE-ACTION]` 临时日志并提交稳定点。
4. 修复完整测试的 3 个既有失败：正式结局、订单返回契约、旧存档迁移。
5. 按 `FULL_VERSION_ROADMAP.md` 完成正式版结局与 4～7 天平衡，再考虑新商品或新页面。

## 5. 本地环境

当前已确认：

- Node.js 20.20.2：`C:\nvm4w\nodejs\node.exe`
- npm 10.8.2
- AIoT IDE 1.99.3：`C:\Users\Administrator\AppData\Local\Programs\AIoT IDE\AIoT IDE.exe`
- aiot-toolkit 2.0.5
- @aiot-toolkit/jsc 1.0.8
- Vela 镜像：`vela-miwear-watch-5.0`
- 模拟器：`Vela_WristShop_Band10Pro_336x480`

验证：

```powershell
node -v
npm -v
where.exe node
npm.cmd install
```

如果 AIoT IDE 仍提示 Node 未安装，完全关闭 IDE 后重新打开并刷新开发引导。不要为此修改项目源码。

## 6. 打开和运行模拟器

1. 用 AIoT IDE 打开项目根目录，不要打开 `src/` 或 `.temp_wrist-shop/`。
2. 在设备栏选择 `Vela_WristShop_Band10Pro_336x480`。
3. 确认分辨率 336×480、Portrait、镜像 `vela-miwear-watch-5.0`。
4. 点击“调试”，打开“输出/调试控制台”。

命令行备用：

```powershell
npm.cmd run start
```

ADB 路径：

```text
C:\Users\Administrator\.vela\sdk\tools\adb\win\adb.exe
```

```powershell
& 'C:\Users\Administrator\.vela\sdk\tools\adb\win\adb.exe' devices
```

模拟器通常显示 `emulator-5554`。JS `console` 日志优先看 AIoT IDE 输出，不要假设 `adb dmesg` 一定包含 QuickApp 日志。

## 7. 测试与打包

针对性启动检查：

```powershell
npm.cmd run test:startup-bundle
```

完整测试：

```powershell
npm.cmd test
```

当前基线有 3 个已知失败，不能把它们当成本轮新引入，也不能长期忽略。修改相关模块后应把它们真正修到全绿。

体验版 Debug：

```powershell
npm.cmd run build:trial
```

正式版 Debug：

```powershell
npm.cmd run build:full
```

输出：

```text
dist/com.hunoi.wristshop.trial.debug.1.0.6.rpk
dist/com.hunoi.wristshop.debug.1.0.6.rpk
```

日志必须出现 `build success`。toolkit 通常只在 `dist/` 保留最后构建的版本；若要同时保存两个包，先留档前一个再构建下一个。构建脚本会临时修改 manifest 和 edition 选择，`finally` 中恢复；构建后再次执行 `git status`，确认没有意外残留。

当前交接用体验包固定留存在：

```text
artifacts/com.hunoi.wristshop.trial.debug.1.0.6.round-icon.rpk
```

## 8. 真机安装

- 优先使用 AIoT IDE 的设备安装或用户已经验证可用的 RPK 安装工具。
- 新图标只有重新构建并重新安装 RPK 才会出现。
- 覆盖安装后系统可能缓存旧图标；若需要卸载重装，先确认是否接受丢失该包本地存档。
- 真机验收目标只能写“小米手环 10 Pro”，不能引用小米手环 9 Pro 固件或 API 判断。

真机反馈至少记录：

- 点击图标是否启动。
- 图标是否圆形、是否被裁、深色列表中是否自然。
- 暂停四按钮分别发生什么。
- 返回主页后计时器是否继续。
- 倒计时归零/顾客超时附近是否卡住。
- 连续三天是否重复扣费或重复结算。

## 9. 重要文件入口

| 想修改什么 | 从哪里开始 |
| --- | --- |
| 启动/BOOT | `src/app.ux`、`src/common/core/gameController.js` |
| manifest/图标 | `src/manifest.json`、`src/common/assets/ui/` |
| 主页 UI | `src/pages/home/index.ux` |
| 进货 UI | `src/pages/stock/index.ux` |
| 营业/暂停 | `src/pages/business/index.ux`、`gameTimer.js` |
| 结算/升级 | `src/pages/settlement/index.ux`、`upgradeEngine.js` |
| 设置 | `src/pages/settings/index.ux` |
| 商品/价格 | `src/common/config/products.js`、`economy.js` |
| 顾客/订单 | `customers.js`、`customerGenerator.js`、`orderResolver.js` |
| 事件/挑战 | `events.js`、`challenges.js`、`challengeEngine.js` |
| 每日生成 | `dayGenerator.js`、`customerPlanValidator.js` |
| 存档 | `saveService.js`、`velaStorageAdapter.js`、`saveValidator.js` |
| 版本边界 | `edition.js`、`activeEdition.js`、`build-edition.js` |
| 规则和路线图 | `docs/PROJECT_HANDOVER.md`、`docs/FULL_VERSION_ROADMAP.md` |

## 10. 不要重复踩的坑

1. 这是 Vela JS 项目；不要改成网页、Android、Canvas 浏览器游戏。
2. `src/package.json` 的 `type: commonjs` 是真机启动稳定边界，不要删除。
3. manifest 页面 `component` 必须是目录内文件名 `index`。
4. 不要在 `.temp_wrist-shop`、`build` 或解包 RPK 中改源码。
5. 不要在页面复制金币、库存、phase 等核心状态；唯一入口是 controller。
6. 核心随机禁止 `Math.random()`；相同种子必须可复现。
7. 体验版与正式版不能复制两套业务逻辑，只能 edition 门控。
8. 不要把营业中每 100ms 刷新写入存档。
9. 离页必须清理 interval、timeout、延迟回调和生命周期订阅。
10. `businessSnapshot` 是完成进货扣款后的起点；重开不能再次扣进货费。
11. 只有重新开始当天可以显示“当前没有可重新开始的营业”；返回主页永远要有逃生路径。
12. 不使用 `router.back()` 伪装退出应用；主页使用系统返回手势。
13. 只使用 Vela 支持的 flex、固定尺寸、margin、padding、背景和边框；不使用 CSS Grid 和浏览器 CSS。
14. 图片按最终尺寸导入，避免 1024×1024 资源直接在手环运行时加载。
15. 不加入网络请求、登录、广告、排行榜或远程配置。

## 11. 接手后的第一步

不要立刻加功能。先执行：

```powershell
git status --short --branch
node -v
npm -v
npm.cmd run test:startup-bundle
npm.cmd run build:trial
```

然后读取：

1. `docs/PROJECT_HANDOVER.md`
2. `docs/FULL_VERSION_ROADMAP.md`
3. `src/manifest.json`
4. `src/app.ux`
5. `src/pages/business/index.ux`
6. `src/common/core/gameController.js`

确认当前 RPK 可启动，再选择一个最小里程碑。

## 12. UI、美术、玩法分别从哪里开始

- UI：先从对应 `src/pages/<page>/index.ux` 和 `tests/phase2LayoutContracts.test.js` 开始；每页单独构建、截图、真机验收。
- 美术：从 `src/common/assets/` 和 manifest 引用开始；先核对实际像素、alpha、包体和安全区，不覆盖已有回退资源。
- 玩法：先更新 `docs/FULL_VERSION_ROADMAP.md` 中的规则，再改 `common/config`、纯 core、validation、tests，最后才改页面。

## 13. 可直接复制给下一账号的摘要

```text
接手现有 Xiaomi Vela JS 项目《腕上小卖部》，根目录为
C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop。
目标设备仅为小米手环10 Pro，336×480竖屏，RPK，完全离线。
先读取 docs/PROJECT_HANDOVER.md、docs/FULL_VERSION_ROADMAP.md 和 docs/NEXT_AGENT_QUICKSTART.md，执行 git status，不要 reset、重建项目或覆盖现有修改。保留 src/package.json 的 type: commonjs。先构建体验版并真机验证暂停菜单与圆形图标，再修复3个已知测试失败；不要先新增玩法。
```
