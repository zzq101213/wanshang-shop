export const balanceConfig = Object.freeze({
  shopExpConfig: Object.freeze({
    baseExpPerDay: 10,
    expPerProfit: 0.5,
    expPerCustomerServed: 2,
    expPerChallengeCompleted: 15,
    expBonusForNoShortage: 5,
    levels: Object.freeze([
      Object.freeze({ level: 1, expRequired: 0, title: '校园小摊' }),
      Object.freeze({ level: 2, expRequired: 60, title: '普通小卖部' }),
      Object.freeze({ level: 3, expRequired: 150, title: '校园便利店' }),
      Object.freeze({ level: 4, expRequired: 300, title: '人气商店' }),
      Object.freeze({ level: 5, expRequired: 500, title: '明星小卖部' })
    ])
  }),
  initialCoins: 60,
  initialPopularity: 50,
  initialShelfCapacity: 12,
  extendedShelfCapacity: 18,
  initialShelfWeight: 12,
  extendedShelfWeightBonus: 6,
  maxShelfProducts: 4,
  businessDurationSeconds: 45,
  baseSpawnIntervalSeconds: Object.freeze([4, 7]),
  spawnIntervalLimits: Object.freeze([2.5, 8]),
  firstCustomerDelayMs: 1000,
  firstDayWaitBonus: 1,
  emergencyWaitSeconds: 3,
  emergencyPriceMultiplier: 2,
  emergencyPopularityBonus: 1,
  yesterdayPurchasePriority: Object.freeze(['candy', 'water', 'spicyStrip', 'soda']),
  capacityReductionTiePriority: Object.freeze(['soda', 'spicyStrip', 'water', 'candy']),
  dayMultipliers: Object.freeze({ 1: 1, 2: 1, 3: 0.95 }),
  popularityMultipliers: Object.freeze([
    Object.freeze({ min: 80, multiplier: 0.9 }),
    Object.freeze({ min: 40, multiplier: 1 }),
    Object.freeze({ min: 20, multiplier: 1.1 }),
    Object.freeze({ min: 0, multiplier: 1.2 })
  ]),
  heatMultiplier: 1.5,
  coldMultiplier: 0.5,
  preferenceMultiplier: 1.5,
  comboRewards: Object.freeze({
    3: Object.freeze({ coinChange: 2, popularityChange: 0 }),
    5: Object.freeze({ coinChange: 5, popularityChange: 1 }),
    8: Object.freeze({ coinChange: 10, popularityChange: 2 })
  }),
  retrySeedStep: 2654435761,
  trialRatings: Object.freeze({
    famous: Object.freeze({ value: 150, popularity: 65 }),
    stable: Object.freeze({ value: 110, popularity: 40 })
  }),
  fullRatings: Object.freeze([
    Object.freeze({
      id: 'CAMPUS_STAR',
      value: 260,
      popularity: 70,
      completedChallenges: 4,
      text: '你的招牌已经成了校园传说！'
    }),
    Object.freeze({
      id: 'STEADY_OWNER',
      value: 190,
      popularity: 50,
      text: '小卖部成了大家常来的地方。'
    }),
    Object.freeze({
      id: 'GROWING_SHOP',
      value: 120,
      popularity: 25,
      text: '经营正逐渐步入正轨。'
    }),
    Object.freeze({
      id: 'NEW_START',
      value: 0,
      popularity: 0,
      text: '再调一调进货与服务节奏，下次会更好。'
    })
  ])
})
