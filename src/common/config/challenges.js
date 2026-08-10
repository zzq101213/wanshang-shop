export const challenges = Object.freeze({
  goldService: Object.freeze({
    id: 'goldService',
    name: '金牌服务',
    minCustomerCount: 5,
    targetCombo: 5,
    rewardCoins: 15,
    briefingText: '达到5连击，奖励15金币'
  }),
  stockMaster: Object.freeze({
    id: 'stockMaster',
    name: '库存大师',
    maxShortageCount: 0,
    failOnAppearanceOutOfStock: true,
    failureResults: Object.freeze(['OUT_OF_STOCK']),
    rewardCoins: 15,
    briefingText: '不能让需求商品缺货，奖励15金币'
  }),
  friendlyBoss: Object.freeze({
    id: 'friendlyBoss',
    name: '热情老板',
    maxLostCustomers: 0,
    failureResults: Object.freeze(['WRONG_PRODUCT', 'OUT_OF_STOCK', 'TIMEOUT']),
    rewardPopularity: 3,
    briefingText: '不能流失顾客，奖励3人气'
  }),
  candySpecialist: Object.freeze({
    id: 'candySpecialist',
    name: '糖果专家',
    fullOnly: true,
    minDay: 4,
    minCustomerCount: 3,
    productId: 'candy',
    targetProductSales: 3,
    productDemandGuaranteeMultiplier: 3,
    rewardCoins: 12,
    briefingText: '卖出3份糖果，奖励12金币'
  }),
  fastCashier: Object.freeze({
    id: 'fastCashier',
    name: '快速收银员',
    fullOnly: true,
    minDay: 4,
    minCustomerCount: 3,
    targetFastOrders: 3,
    fastServiceSeconds: 3,
    rewardCoins: 12,
    briefingText: '3单在3秒内完成，奖励12金币'
  }),
  popularShop: Object.freeze({
    id: 'popularShop',
    name: '人气小店',
    fullOnly: true,
    minDay: 4,
    minCustomerCount: 6,
    targetSuccessfulOrders: 6,
    rewardPopularity: 2,
    briefingText: '成功接待6位顾客，奖励2人气'
  })
})
