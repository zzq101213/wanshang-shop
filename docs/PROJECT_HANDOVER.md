# 《腕上小卖部》项目交接文档

最后核对：2026-08-06

## 1. 项目总览

- 项目名称：腕上小卖部。
- 当前体验版显示名：小卖部试玩。
- 平台：Xiaomi Vela JS，不是网页、Android App 或小程序。
- 目标设备：小米手环 10 Pro。
- 目标画布：336×480，竖屏、触摸操作。
- 安装包：RPK。
- 联网边界：完全离线；manifest 未声明网络能力，代码不得加入网络请求。
- 游戏定位：校园小卖部题材的轻量单机经营游戏。

玩家每天读取简报、选择进货、进行 45 秒营业、接待单个顾客、完成结算和升级。体验版为 3 天；正式版基础状态流为 7 天。两种版本共用同一套 `src/common/` 核心代码，通过 edition 配置切换，不能复制一套“正式版核心”。

## 2. 当前状态

### 2.1 已实现并可玩的内容

- `BOOT → HOME → DAILY_BRIEFING → STOCKING → BUSINESS → SETTLEMENT → ENDING` 完整状态流。
- 体验版 3 天经营闭环和正式版 7 天共享核心闭环。
- 糖果、矿泉水、辣条；正式版购买小冰柜后可解锁汽水。
- 金币、容量、进货价格、事件价格、库存和昨日进货方案校验。
- 普通学生、运动学生、老师、神秘顾客。
- 正确售卖、点错、缺货、超时、紧急订单、连击、人气和振动反馈。
- 固定种子每日生成、事件、热销/冷门、挑战、特殊订单和安全预设。
- 体验版 4 个事件、3 个挑战、2 个开放升级以及 2 个锁定升级。
- 正式版配置中已有 8 个事件、6 个挑战、4 个升级；新增内容已有核心配置和部分规则，但仍需完整平衡及真机验收。
- Vela 本地存档、损坏 JSON 保护、字段迁移、营业前快照和启动恢复。
- 后台/息屏暂停、营业计时器、顾客计时器和延迟回调统一管理。
- 营业暂停菜单：继续、保存返回、重开当天、安全返回主页。
- 336×480 竖屏页面与暖色校园小卖部主题。
- 新圆形启动图标，保留旧方形图标作为回退资源。

### 2.2 已验证状态

- `startup-stable-1.0.0` 对应的 CommonJS 启动修复已在小米手环 10 Pro 真机验证：可启动、停留 30 秒、退出重开正常。
- 主页、进货、营业、暂停、结算、设置等页面已在 336×480 Vela 模拟器运行。
- 最新暂停菜单隔离修复已在模拟器逐项点击验证，且有自动测试；尚未完成真机连续三天验收。
- 最新圆形图标已通过资源尺寸、安全边距和透明四角自动测试；尚未在真机应用列表观察系统遮罩与图标缓存行为。
- Debug RPK 可以由 toolkit 2.0.5 构建并安装。

### 2.3 产品成熟度判断

当前属于“可运行的体验版 + 正式版技术基础”，不是已经完成内容验收的正式版。

- 体验版：核心流程已具备，主要工作转向真机稳定性、UI 细节和遗留测试修复。
- 正式版：7 天状态流和配置框架存在，但正式结局、长期成长、美术内容、平衡和完整真机验收仍未完成。

## 3. 技术环境

### 3.1 本机已确认环境

| 项目 | 当前值 |
| --- | --- |
| 操作系统 | Windows |
| Node.js | 20.20.2，由 nvm-windows 提供 |
| Node 路径 | `C:\nvm4w\nodejs\node.exe` |
| npm | 10.8.2 |
| AIoT IDE | 产品版本 1.99.3 |
| AIoT IDE 路径 | `C:\Users\Administrator\AppData\Local\Programs\AIoT IDE\AIoT IDE.exe` |
| Vela 扩展 | 已安装；历史记录为 1.7.22 |
| aiot-toolkit | 2.0.5 |
| @aiot-toolkit/jsc | 1.0.8 |
| 模拟设备 | `Vela_WristShop_Band10Pro_336x480` |
| 模拟器皮肤 | `xiaomi_band_pro`，仅作为 336×480 通用手环外壳 |
| 模拟器画布 | 336×480，Portrait |
| Vela 镜像 | `vela-miwear-watch-5.0` |
| 模拟器 ADB | `emulator-5554` |

目标判断始终以小米手环 10 Pro 为准。`xiaomi_band_pro` 是本地模拟器皮肤名，不代表项目改为针对旧型号，也不能用旧型号固件兼容性替代真机验证。

### 3.2 安装依赖

在项目根目录执行：

```powershell
npm.cmd install
```

如 AIoT IDE 检测不到 Node，优先确认 IDE 完全重启后能读取 nvm-windows 当前链接，不要修改游戏源码规避环境问题。

### 3.3 测试与构建

```powershell
npm.cmd test
npm.cmd run test:startup-bundle
npm.cmd run build:trial
npm.cmd run build:full
```

等价的直接构建命令：

```powershell
node scripts/build-edition.js trial build
node scripts/build-edition.js full build
```

输出目录为 `dist/`：

- 体验版：`dist/com.hunoi.wristshop.trial.debug.<version>.rpk`
- 正式版：`dist/com.hunoi.wristshop.debug.<version>.rpk`

toolkit 构建会清理/迁移 `dist/`；连续构建两个版本时通常只保留最后一次构建的 RPK。需要同时留档时，应在下一次构建前记录或复制已经生成的包，不要误以为构建失败。

当前 manifest 源版本为 `versionName: 1.0.6`、`versionCode: 7`。`scripts/build-edition.js` 在构建期间临时切换包名、显示名和 active edition，结束后恢复源码。

必须同时检查构建日志中的 `build success`，不能只看进程退出码。

### 3.4 模拟器运行

1. 用 AIoT IDE 打开项目根目录。
2. 选择 `Vela_WristShop_Band10Pro_336x480`。
3. 点击调试，或执行 `npm.cmd run start`。
4. 在 AIoT IDE 的“输出/调试控制台”查看 QuickApp 日志。
5. 当前日志文件通常位于 `%APPDATA%\AIoT IDE\logs\...\Vela_WristShop_Band10Pro_336x480.log`。

模拟器 ADB：

```powershell
C:\Users\Administrator\.vela\sdk\tools\adb\win\adb.exe devices
```

### 3.5 真机安装

Debug RPK 可通过 AIoT IDE 的设备安装流程或已验证的穿戴设备安装工具安装。安装新图标或新资源后必须重新构建并重新安装 RPK；系统应用列表可能缓存图标，必要时卸载旧包后重装，但先保留存档需求并确认风险。

## 4. 目录结构

```text
wrist-shop/
├── package.json                 Node 脚本、依赖和测试入口
├── package-lock.json            锁定 toolkit 与测试依赖
├── README.md                    环境与常用命令入口
├── AGENTS.md                    当前协作代理约束（未跟踪文件）
├── docs/
│   ├── GAME_RULES.md            当前体验版规则
│   ├── EDITION_RULES.md         体验版/正式版边界和规范 ID
│   ├── TECH_DESIGN.md           状态机、存档、生成与计时架构
│   ├── TEST_CASES.md            自动/模拟器/真机验收
│   ├── PROJECT_HANDOVER.md      本文档
│   ├── FULL_VERSION_ROADMAP.md  正式版功能与里程碑规划
│   └── NEXT_AGENT_QUICKSTART.md 新账号快速接手说明
├── scripts/
│   ├── build-edition.js         体验版/正式版构建切换与源码恢复
│   ├── run-node-tests.mjs       Node 测试加载器
│   └── check-startup-bundle.mjs 启动包 CommonJS 回归检查
├── src/
│   ├── manifest.json            包身份、图标、能力、路由、设计宽度
│   ├── package.json             必须保持 `type: commonjs`
│   ├── app.ux                   应用启动、服务装配、BOOT 与生命周期
│   ├── pages/                   Vela 页面；没有独立 components 目录
│   ├── common/
│   │   ├── assets/              顾客、商品、主页背景、启动图标
│   │   ├── config/              商品、顾客、事件、挑战、升级、版本和平衡
│   │   ├── core/                状态、经营流、生成、结算、计时与控制器
│   │   ├── services/            存档、随机、振动、生命周期和 Vela 适配器
│   │   ├── validation/          配置、存档和核心状态校验
│   │   └── utils/               深拷贝、数值限制等纯工具
│   └── constants/               路由、存档键、错误码和枚举
├── tests/                        Node 自动测试与页面资源契约
├── artifacts/                    为交接留存、不会被 IDE 自动构建清理的 RPK
├── dist/                         已生成 RPK；可重建，不是源码来源
├── build/                        toolkit 中间输出；可重建
└── logs/                         历史模拟器截图和诊断资料（未跟踪）
```

toolkit 还会在项目父目录创建 `.temp_wrist-shop/`。不要在临时目录中做源码修改。

本轮圆形图标体验包另存为 `artifacts/com.hunoi.wristshop.trial.debug.1.0.6.round-icon.rpk`，避免 AIoT-IDE 后台监听重新构建默认正式版时清理 `dist/`。

## 5. 关键文件入口

| 范围 | 文件 | 说明 |
| --- | --- | --- |
| 应用入口 | `src/app.ux` | 创建 controller、存储、振动和生命周期服务；执行 BOOT |
| 清单/图标 | `src/manifest.json` | 路由、336 设计宽度、能力和 launcher icon |
| 主页 | `src/pages/home/index.ux` | 根据 phase 显示开始、继续、结算或结局入口 |
| 今日简报 | `src/pages/briefing/index.ux` | 显示事件、热度、挑战和进货提示 |
| 进货页 | `src/pages/stock/index.ux` | 计划、容量、费用、昨日方案和开门 |
| 营业页 | `src/pages/business/index.ux` | 顾客、商品按钮、计时、暂停和页面路由 |
| 结算页 | `src/pages/settlement/index.ux` | 一次性结算、升级和下一天 |
| 设置页 | `src/pages/settings/index.ux` | 振动开关和说明 |
| 结局页 | `src/pages/ending/index.ux` | 体验评价/七天摘要和重新开店 |
| 唯一状态入口 | `src/common/core/gameController.js` | 接收页面命令、校验、持久化和恢复 |
| 状态结构 | `src/common/core/gameState.js` | 默认游戏/营业日结构 |
| 状态机 | `src/common/core/phaseManager.js` | 合法 phase 转换 |
| 经营纯流程 | `src/common/core/gameFlow.js` | 进货开门、订单增量、完成营业、结算 |
| 每日生成 | `src/common/core/dayGenerator.js` | 固定种子内容生成、重试和安全预设 |
| 顾客生成 | `src/common/core/customerGenerator.js` | 类型、需求、等待和间隔 |
| 订单规则 | `src/common/core/orderResolver.js` | 四类订单结果与收益/处罚增量 |
| 计时器 | `src/common/core/gameTimer.js` | 营业、顾客、延迟及暂停恢复 |
| 存档服务 | `src/common/services/saveService.js` | JSON 序列化、读取异常与删除 |
| Vela 存储 | `src/common/services/velaStorageAdapter.js` | `@system.storage` Promise 封装 |
| 存档校验 | `src/common/validation/saveValidator.js` | 版本迁移、补字段和损坏保护 |
| 版本配置 | `src/common/config/edition.js` | trial/full 包身份和开放内容 |
| 当前版本 | `src/common/config/activeEdition.js` | 默认正式版；构建脚本会临时切换 |
| 图标 | `src/common/assets/ui/app_icon_round.png` | 256×256 圆形透明启动图标 |
| 旧图标 | `src/common/assets/ui/app_icon.png` | 旧方形插画，暂保留用于回退 |
| 主页背景 | `src/common/assets/ui/home_background_v3.png` | 336×480 首页插画 |
| 构建脚本 | `scripts/build-edition.js` | 不复制核心的双版本构建 |

## 6. 核心运行链路

### 6.1 启动

```text
manifest entry pages/home
→ app.ux 装配离线服务
→ game.boot()
→ 读取存档
→ JSON 解析、迁移、状态校验
→ BUSINESS 存档恢复为 BUSINESS_RESTART
→ home 根据 phase 选择继续入口
```

`src/package.json` 的 `type: commonjs` 是启动稳定修复的一部分。不要删除，也不要重新改动启动模块边界，除非有明确构建或运行堆栈。

### 6.2 每日经营

1. `beginBasicDay()` 使用固定种子生成当天内容并一次性保存。
2. 简报页只显示已生成内容，返回页面不能重抽事件或订单。
3. 进货页只编辑计划；`beginBusiness()` 最后统一验证金币/容量、扣款并创建快照。
4. 营业页启动总计时器和顾客延迟；同一时间只允许一位顾客。
5. 商品点击统一进入 `resolveCurrentOrder()`，页面不自行计算金币、人气或库存。
6. 营业结束只调用一次 `endBusiness()`，进入 `SETTLEMENT`。
7. `ensureSettlement()` 通过 `settlementApplied` 保证奖励和统计只应用一次，之后才清除营业快照。
8. 进入下一天或第 3/7 天结局。

### 6.3 存档与恢复

- 存档键：`wrist_shop_game_state`。
- 序列化：`JSON.stringify`；读取解析包在异常保护中。
- 营业快照是“完成进货扣款后的当天营业起点”。重开时恢复它，不重复扣进货费，也不重生成顾客计划。
- 营业中强退后，BOOT 将 `BUSINESS` 规范化为 `BUSINESS_RESTART`。
- 结算使用 `settlementApplied`、`challengeRewardApplied` 防重复。

### 6.4 暂停与返回主页

当前四个独立入口为：

- `resumeBusiness()`：恢复现有营业和顾客计时器。
- `saveAndReturnHome()`：保存允许保存的状态并回主页，不依赖重开校验。
- `restartCurrentDay()`：唯一允许检查快照并重开当天的入口。
- `returnHomeSafely()`：始终提供主页逃生路径，销毁所有计时器。

`actionPending` 阻止重复点击。当前 Debug 包保留 `[DEBUG-PAUSE-ACTION]` 日志，待真机连续三天验收后再单独移除。

## 7. 已修复的关键问题

1. `exports is not defined` / CommonJS 启动崩溃：通过 `src/package.json` 与构建脚本的局部 CommonJS 标记修复；真机已验证。
2. 损坏存档启动风险：读取、JSON 解析、迁移和 BOOT Promise 均有结构化错误保护。
3. Node 检测：改用 nvm-windows 的 Node 20 LTS，避免 AIoT IDE 对 Node 24 的检测兼容问题。
4. 模拟器环境：建立官方 `vela-miwear-watch-5.0`、336×480 竖屏设备和 AIoT 自带 ADB 路径。
5. 336×480 UI：主要页面改为固定竖屏容器、居中卡片和小屏按钮。
6. 主页返回：不再使用 `router.back()` 伪装应用退出，首页提示系统返回手势。
7. 暂停菜单：四按钮解绑重开校验，增加独立日志、竞态收口和防重复操作。
8. 图标：新增透明四角的圆形徽章图标，主体位于安全区域。

## 8. 当前已知问题

### 高优先级

- 最新暂停菜单修复仍需小米手环 10 Pro 连续三天真机验收，包括倒计时归零、顾客超时和快速点击。
- 完整测试当前存在 3 个既有失败：正式版 ending rating 预期、订单结果 `elapsedSeconds` 契约差异、旧存档迁移用例。不要隐藏失败，应分别确认产品契约后修复。
- 正式版 ending 页面目前硬编码“七天校园经营完成”，未真正展示 `resolveFullRating()` 的四档评价；相关测试目前返回 `NEW_START` 而不是测试期望的 `FULL_COMPLETE`。

### 中优先级

- 圆形图标需要真机重新安装后检查应用列表尺寸、系统圆形遮罩、深色背景和缓存。
- 正式版新增事件/挑战虽已有实现，但 4～7 天整体经济、生成概率和难度尚未做系统平衡。
- 全页面仍需以小米手环 10 Pro 实拍逐页验收，不能只看模拟器。
- README 的历史描述曾落后于代码；以后修改版本能力时必须同步 README 与本交接文档。

### 低优先级

- 真机暂停问题确认后移除 `[DEBUG-PAUSE-ACTION]` 临时日志并再做回归。
- 旧 `app_icon.png` 暂时保留；新图标真机确认后再决定是否删除，避免本轮破坏回退能力。
- 继续压缩图片、避免重复资源，并保持 Debug RPK 明显低于 2 MB。

## 9. Git 与工作区保护

- 当前分支：`fix/vela-startup-crash`。
- `startup-stable-1.0.0` 标签指向 CommonJS 真机启动稳定点。
- 最近已提交 UI 稳定点：`6075e6b fix: stabilize navigation and 336x480 Vela UI`。
- 暂停菜单修复、圆形图标和本轮文档当前是工作区修改，接手时先运行 `git status`，不要 reset、checkout 或覆盖。
- `.vscode/`、`AGENTS.md`、`logs/` 为已有未跟踪内容，不要随意删除。

## 10. 推荐后续顺序

1. 安装最新体验版 Debug RPK，在小米手环 10 Pro 验证暂停菜单和新圆形图标。
2. 根据真机结果只做最小修复；通过后提交暂停/图标/文档稳定点。
3. 修复 3 个完整测试失败并重新跑全部测试。
4. 以 `FULL_VERSION_ROADMAP.md` 的稳定版阶段为准，先完成正式结局和 7 天平衡，不先扩张新页面。
5. 逐页真机验收 UI，再进入商品、顾客、美术扩展。
6. 最后做日志清理、资源压缩、长时间运行和 release 证书验证。
