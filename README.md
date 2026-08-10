# 腕上小卖部

面向小米手环的离线 Xiaomi Vela JS 经营小游戏。正式版包名为 `com.hunoi.wristshop`、经营 7 天；体验版包名为 `com.hunoi.wristshop.trial`、经营 3 天。两个版本共用 `src/common/` 核心，无联网、登录、广告、内购、排行榜和背景音乐。

## 环境

- Node.js 8.10 以上；本机验证版本为 Node.js 24.16.0。
- `aiot-toolkit` 2.0.5、`@aiot-toolkit/jsc` 1.0.8。
- 推荐使用 AIoT-IDE 打开项目根目录并选择 Xiaomi Vela JS `watch` 设备。本机已安装官方 AIoT-IDE 1.7.0 分发版（应用版本 1.99.3）及 Vela 1.7.22 扩展。
- 当前模板来自 `npm create aiot@2.0.5 -- ux --template vela-demo`。

## 安装与测试

```powershell
npm.cmd install
npm.cmd test
```

分里程碑测试：

```powershell
npm.cmd run test:milestone1
npm.cmd run test:milestone2
npm.cmd run test:milestone3
npm.cmd run test:milestone4
npm.cmd run test:milestone5
```

## 运行、构建和打包

```powershell
npm.cmd run start
npm.cmd run build
npm.cmd run build:trial
npm.cmd run release
```

- `start` 调用 `aiot start --watch`，需本机已配置 Vela 模拟器。
- `build`/`build:full` 生成 `dist/com.hunoi.wristshop.debug.1.0.0.rpk`。
- `build:trial` 生成 `dist/com.hunoi.wristshop.trial.debug.1.0.0.rpk`；构建结束会恢复正式版默认源码，不复制业务逻辑。
- `release:full` 与 `release:trial` 使用相同的版本选择方式生成签名包。
- `release` 需要 AIoT-IDE/工具链配置 production 证书目录。本机源码编译通过，但因没有 production 证书路径，release 在签名打包阶段停止。
- 本机 toolkit 即使构建失败也可能返回进程码 0，必须同时检查日志中是否出现 `build success`。

## 模拟器与真机

1. 在 AIoT-IDE 中打开本目录。
2. 确认 `src/manifest.json` 的 `deviceTypeList` 为 `watch`。
3. 创建或选择 Vela 模拟器，运行 `npm run start` 或使用 IDE 顶部运行按钮。
4. 真机调试时连接支持 Xiaomi Vela JS 应用的小米穿戴设备，使用 IDE 的设备列表安装 debug RPK。
5. 真机重点验证 480 设计宽度下的点击区域、息屏恢复、振动节流和图片清晰度。

## 调试配置

`src/common/config/debug.js` 提供固定种子、起始天数、起始金币和营业时长入口。当前交付保持 `enabled: false`、营业 45 秒。开发时可临时改为 10 秒；正式构建前必须恢复。

## 项目结构

- `src/pages/`：只负责显示、触摸和计时刷新。
- `src/common/config/`：商品、顾客、事件、挑战、升级和数值。
- `src/common/core/`：状态机、日生成、订单、经济、挑战、结局和计时器。
- `src/common/services/`：随机、存档、振动、生命周期及 Vela API 适配。
- `src/common/validation/`：配置、存档和状态校验。
- `tests/`：可由 Node.js 独立运行的核心测试。
- `docs/`：完整规则、版本边界、技术设计和验收用例。

## 正式版进度

- 已完成同一核心的 7 天状态流、正式版包身份、`"all"` 配置解析、冰柜解锁汽水、汽水进货/订单按钮、快速收银台等待时间加成及正式版升级购买。
- `campusInspection`、`influencerRecommendation`、`powerOutage`、`luckyDay` 已进入正式版事件池，但原始需求未给出数值效果，当前只保留事件身份和简报文案。
- `candySpecialist`、`fastCashier`、`popularShop` 与正式版 4 种结局缺少目标、奖励、阈值和文案定义。为避免生成不可完成挑战，三个挑战暂不进入可选池；正式版结束页先显示七天完成摘要。

## SDK/模板差异

- 本机 AIoT-IDE 与项目内 `aiot-toolkit` 均可用；命令行构建仍以项目锁定的 toolkit 2.0.5 为准。
- 本地 manifest 的 `component` 必须写目录内文件名 `index`；写页面目录名会被 toolkit 判定为文件不存在。
- 存储使用 `@system.storage` 回调接口，振动使用 `@system.vibrator.vibrate({ mode: 'short' })`，差异均封装在适配器中。
- 应用前后台使用 `app.ux` 的 `onShow`/`onHide`，计时器由生命周期服务统一暂停和恢复。

## 已知限制

- 当前本地 Xiaomi Vela SDK 未提供已确认可用的应用主动退出 API。项目不使用 `router.back()` 伪装退出；首页提示玩家使用设备系统返回手势，营业暂停面板仅提供安全返回主页。
- 营业中主动“保存并返回主页”采用当天重开策略：保存既有营业前快照，下次继续时沿用同一天事件、挑战、热销/冷门商品和顾客计划，并且不会重复扣除进货费用。
- AIoT-IDE 已安装，但模拟器镜像尚未由设备管理向导完成初始化；本机固件虚拟化当前显示关闭，启动模拟器前可能需要在 BIOS 开启 Intel VT-x。
- 手环真机尚未连接，仍需完成触摸、息屏恢复、振动和图片清晰度验收。
- production RPK 需要正式证书；当前可交付 debug RPK。
- 第一版不依赖音频，仅使用短振动反馈。
