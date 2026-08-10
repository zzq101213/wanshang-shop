export const events = Object.freeze({
  sportsDay: Object.freeze({
    id: 'sportsDay',
    name: '运动会',
    briefingText: '运动学生增多，运动饮料更受欢迎',
    customerWeightMultipliers: { athlete: 1.5 },
    categoryDemandMultipliers: Object.freeze({ sportsDrink: 1.8, water: 1.3, stapleFood: 1.2 }),
    productDemandMultipliers: { water: 1.5 },
    heatExcludedProductId: 'water'
  }),
  hotWeather: Object.freeze({
    id: 'hotWeather',
    name: '炎热天气',
    briefingText: '饮料需求上升，糖果需求减少',
    productPriceBonuses: { water: 2 },
    categoryDemandMultipliers: Object.freeze({ water: 1.5, sportsDrink: 1.3, fruitDrink: 1.3, carbonatedDrink: 1.2 }),
    productDemandMultipliers: { candy: 0.5 },
    heatExcludedProductId: 'candy'
  }),
  rainyDay: Object.freeze({
    id: 'rainyDay',
    name: '下雨天',
    briefingText: '客流略慢，主食类需求提高',
    spawnIntervalMultiplier: 1.2,
    waitSecondsBonus: 1,
    categoryDemandMultipliers: Object.freeze({ stapleFood: 1.4, carbonatedDrink: 0.8 })
  }),
  supplierSale: Object.freeze({
    id: 'supplierSale',
    name: '供货商促销',
    briefingText: '所有进货价-1，最低1金币',
    purchasePriceDiscount: 1
  }),
  examWeek: Object.freeze({
    id: 'examWeek',
    name: '考试周',
    briefingText: '文具、牛奶和面包需求增加',
    minDay: 4,
    fullOnly: true,
    categoryDemandMultipliers: Object.freeze({ stationery: 2.0, dairy: 1.5, stapleFood: 1.3 })
  }),
  campusInspection: Object.freeze({
    id: 'campusInspection',
    name: '校园检查',
    briefingText: '老师来访增多，服务要更快',
    customerWeightMultipliers: { teacher: 1.5 },
    waitSecondsBonus: -1,
    minDay: 4,
    fullOnly: true
  }),
  influencerRecommendation: Object.freeze({
    id: 'influencerRecommendation',
    name: '达人推荐',
    briefingText: '达人推荐带来客流，汽水更受关注',
    spawnIntervalMultiplier: 0.9,
    productDemandMultipliers: { soda: 1.5 },
    heatExcludedProductId: 'soda',
    minDay: 4,
    fullOnly: true
  }),
  powerOutage: Object.freeze({
    id: 'powerOutage',
    name: '停电',
    briefingText: '客流变慢，但顾客更没耐心',
    spawnIntervalMultiplier: 1.15,
    waitSecondsBonus: -1,
    productDemandMultipliers: { soda: 0.5 },
    heatExcludedProductId: 'soda',
    minDay: 4,
    fullOnly: true
  }),
  luckyDay: Object.freeze({
    id: 'luckyDay',
    name: '幸运日',
    briefingText: '糖果售价+1，今天格外受欢迎',
    productPriceBonuses: { candy: 1 },
    productDemandMultipliers: { candy: 1.25 },
    heatExcludedProductId: 'candy',
    minDay: 4,
    fullOnly: true
  })
})