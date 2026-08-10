# RETURN HANDOFF

## CURRENT CANDIDATE

**1.3.19 / Build 43** · RPK: `artifacts/com.hunoi.wristshop.debug.1.3.19.rpk` · 755,163B
SHA-256: `C2B932F44AA925A75E1ECC7A7AEDBAE12FF3BC4E00CCE1849055C7C934902A55`

## TESTS: 184 · 5×/100-day/30-day/CommonJS all PASS

## CORRECTED ECONOMY (5000 seeds, init=60 coins, no plan peek, inventory cross-day)

| Player | D1 | D5 | D10 | D15 | D20 | D25 | D30 | P50 | P90 |
|---|---|---|---|---|---|---|---|---|---|
| Conservative | 71 | 151 | 229 | 275 | 303 | 324 | 345 | 344 | 398 |
| Normal | 81 | 227 | 361 | 467 | 564 | 654 | 740 | 759 | 939 |
| Optimizer | 85 | 257 | 430 | 570 | 697 | 816 | 929 | 880 | 1256 |

**结论**: Day30 Normal 玩家 ~740 coins（12.3× 起手）。后期仍积累，但幅度远小于旧报告（旧报告用 300 起手假币 + 偷看 plan，严重虚高）。
**资产阻塞率**: 0%。**money sink 仍需考虑但不再是紧急需求。**

## CORRECTED INVENTORY (same sim)

- 日均利用率: Normal D10 ~4%, D30 ~8%。跨日库存保留，未售库存继续占 capacity。
- **当前 12 格无需扩容。清仓暂时不需要。**

## PREVIOUS SIMULATION BUGS FIXED

| Bug | Impact | Fixed? |
|---|---|---|
| coins=300 初始 (应为 60) | 5× 通胀 | ✓ |
| Agent 偷看 customerPlan 选 shelf | 需求全覆盖，利润虚高 | ✓ |
| purchasePrice 字段不存在 (应为 buyPrice) | 进货成本偏估 | ✓ |
| startBusiness 失败后 phase 错乱 | 96.7% 阻断 | ✓ |

## RISK MONEY SINK

推荐排序: 风险批发单(20%折扣) > 神秘尾货箱(10 coins) > 清仓(50%)
但基于修正数据，**正常玩家 Day30 仍只有 ~740 金币，sink 需求低于预期**。

## STATIC AUDIT: 0 P0，代码清洁 (docs/STATIC_RISK_AUDIT.md)

## M4 PRIORITY: 批发单 → 尾货箱 → 成就 → 清仓 (docs/M4_OPTIONS.md)

## USER DECISIONS NEEDED

1. M4 启动？money sink 需求降低后是否还优先？
2. 风险批发单参数确认 (20%折扣)?
3. 清仓是否与批发单同步上线？

## 336×480 ACCEPTANCE NEEDED

1. last customer 即时结算
2. 市场风向 v2 代表商品
3. popularity 长期体验 (新阈值)
4. 库存 UI 文案 "库存空间"
5. Day3~15 完整体验
