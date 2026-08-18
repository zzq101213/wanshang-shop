# Build, Test and Release

## 1. Toolchain

- Node：`>=20`；最近成功构建使用 Node `20.20.2`。
- `aiot-toolkit`：`2.0.5`。
- 目标：Xiaomi Vela JS，Xiaomi Smart Band 10 Pro，336×480。
- 根 `package.json`：ESM tooling。
- `src/package.json`：**必须是 CommonJS**。

优先使用 `rtk npm ...` / `rtk node ...`；RTK 不支持时回退普通命令并限制输出。

## 2. 常用构建命令

```powershell
npm run build:full
npm run build:trial
npm run release:full
npm run release:trial
```

实际实现统一走 `scripts/build-edition.js`，临时写入 edition、commercial mode、provenance 和 Production verifier module，并在 `finally` 恢复 source。构建后必须确认 `git status --short` 为空；若构建被强制中断，先比较临时注入文件与 HEAD，禁止带着注入内容提交。

构建正式候选时使用隔离路径：

```powershell
$env:WRIST_SHOP_COMMERCIAL_MODE = 'release'
$env:WRIST_SHOP_LICENSE_SECRET_FILE = 'C:\Users\Administrator\Documents\Codex\WristShopSecrets\production-license-v1.license-secret.json'
$env:WRIST_SHOP_RELEASE_PATH = './dist-community-signed/<run-id>'
$env:WRIST_SHOP_OUTPUT_PATH = './build-community-signed/<run-id>'
node scripts/build-edition.js full release
```

不要输出 secret 文件内容。Production build 必须显示 verifier fingerprint `772D7E8C545A`。

## 3. Test commands（来自当前 package.json/scripts）

```powershell
npm run test:fast
npm run test:heavy
npm run test:economy
npm run test:structural
npm run test:determinism
npm run test:startup-bundle
npm run lint
node scripts/run-commercial-chaos-qa.mjs
node scripts/run-node-tests.mjs tests/startupCommonJs.test.js
```

里程碑命令：

```powershell
npm run test:milestone1
npm run test:milestone2
npm run test:milestone3
npm run test:milestone4
npm run test:milestone5
```

Customer Generator hotfix 最小 smoke：

```powershell
node scripts/run-node-tests.mjs `
  tests/customerGenerator.test.js `
  tests/customerPlanValidator.test.js `
  tests/customerProgressionContract.test.js `
  tests/commercialReleaseGate.test.js
```

测试体系包括：FAST、Demand heavy、30-day economy、100-day structural、same-seed determinism、customer progression、storage fuzz、activation input fuzz、restart、fault injection、Commercial Chaos、startup bundle、RPK content scan、CommonJS 和 Approved Core Hotfix audit。

## 4. Commercial Release Gate

开发门禁：

```powershell
npm run commercial:gate:dev
```

Release 门禁：

```powershell
$env:WRIST_SHOP_LICENSE_SECRET_FILE = 'C:\Users\Administrator\Documents\Codex\WristShopSecrets\production-license-v1.license-secret.json'
node scripts/commercial-release-gate.mjs `
  --mode release `
  --m3-final-artifact 'C:\Users\Administrator\Documents\Codex\2026-08-02\codex-xiaomi-vela-js-codex-text\wrist-shop\dist\com.hunoi.wristshop.debug.1.3.20.rpk'
```

Gate report：`artifacts/release-gate/latest.json` 与 `latest.txt`。

Release Gate/人工 release checklist 必须阻止：

- dirty tree；
- `src/package.json` CommonJS 边界丢失；
- unexpected Frozen Core diff；
- M3 artifact SHA 不匹配；
- License protocol/domain 变化；
- Production secret 输入缺失、格式错误或 fingerprint 不匹配；
- seller tool、secret、diagnostic、mock、debug、absolute path、source map 泄漏；
- RPK manifest 不是 HOME-first release；
- provenance commit/edition/version 不匹配；
- RPK 内 verifier material 副本不一致或 fingerprint 不匹配；
- packed Production fixed vector 不通过；
- save fault、startup storage race、trial gate、customer progression regression；
- RPK >= 2 MiB；
- fixed certificate identity 不匹配。

注意：当前 `commercial-release-baseline.json` 的 `productionSigningCertificateSha256` 仍为 `null`，所以自动 signing gate 会报告 PENDING，而不是自动确认固定证书。Community Release 的 certificate identity 目前必须按下节手工核验；不得把 PENDING 写成 PASS。

## 5. 固定 Community Release signing identity

Signing material 外部目录：

`C:\Users\Administrator\Documents\wrist-shop-release-signing\`

文件：

- `certificate.pem`
- `private.pem`

证书 SHA-256 fingerprint：

`28:28:84:41:76:2B:04:E0:99:19:44:43:60:24:A7:A1:B6:77:25:C5:02:CB:02:A5:7A:17:55:9A:46:0B:94:A2`

Certificate 与 private key 的公开 SPKI SHA-256 均为：

`f7e8df7345f6e0a3ca79374157be1239c02e05053eace45fb0078395fba3a896`

规则：

1. 永远复用这套身份；不得重新生成证书。
2. 不得读取、打印、提交 `private.pem` 内容。
3. 构建时把两文件临时复制到 `sign/release/`；结束后删除精确临时副本和空目录。
4. 构建日志必须确认 toolkit 使用 `sign/release/private.pem` 与 `certificate.pem`。
5. 签名前核对 certificate fingerprint 和 cert/key public-key hash 一致。

证书只读检查：

```powershell
openssl x509 -in 'C:\Users\Administrator\Documents\wrist-shop-release-signing\certificate.pem' `
  -noout -fingerprint -sha256
```

不要运行任何会打印 private key body 的命令。

## 6. RPK 审计与 provenance

每个候选必须记录：

- source Git commit；
- edition；
- versionName/versionCode；
-绝对 artifact path；
- byte size；
- SHA-256；
- embedded provenance；
- verifier fingerprint；
- certificate identity；
- Device QA 状态。

内容扫描：

```powershell
node tools/commercial-qa/audit-rpk.mjs '<exact-rpk-path>'
```

还必须用 `auditRpk()` 或 Release Gate 对 exact RPK 检查：CommonJS、release manifest、embedded commit、两份 verifier material 和 fixed vector。不要只检查 `build/` 或 seller helper。

正式候选须包含 marker：

```text
WRIST_SHOP_BUILD_PROVENANCE|gitCommit=<40 hex>|edition=full-release|version=<x.y.z>
```

`embedded commit == target source commit` 才允许发布。

## 7. Artifact isolation

- `dist/`、`build/`、`dist-commercial-*`、`artifacts/` 中有许多 ignored 历史产物。
- 不按文件名或 mtime 猜“最新包”。
- Release 输出使用唯一 run id。
- 验证完成后复制到外部 `C:\Users\Administrator\Documents\Codex\wrist-shop-community-release\<release-kind>\<run-id>\`。
- 复制后比较 source/destination SHA，再删除本次精确临时 build/dist 目录。
- 不覆盖历史 baseline 或 RC。

## 8. Current Next RC 的已执行结果

- FAST：379 PASS / 1 manual TODO。
- Heavy/Economy/Structural/Determinism：8 PASS。
- Chaos：40 PASS / 1 manual TODO。
- CommonJS：PASS。
- Frozen Core：PASS，unapproved diff 0。
- RPK content：PASS。
- Production fixed vector：PASS。
- Embedded commit：`d9cde7caed026369b6777c39413cb003599686f6`。
- Signed RPK SHA：`8FBA9B0C63EFE711D6CAEA1D0FDACF8DAC8A6F16FEF6CA73B8A1172DDDB78E68`。
- Device QA：PENDING。

## 9. 发布前最后检查

```text
[ ] branch/HEAD 与目标一致
[ ] worktree clean
[ ] no secret/private key tracked
[ ] CommonJS PASS
[ ] Frozen Core PASS
[ ] customer progression PASS
[ ] save/startup/activation chaos PASS
[ ] exact RPK provenance PASS
[ ] exact RPK verifier vector PASS
[ ] certificate identity MATCH
[ ] overlay install preserves license/save
[ ] Day6/8/10+ 真机顾客和市场风向 PASS
[ ] App restart / band restart PASS
[ ] user explicitly authorizes push/release
```
