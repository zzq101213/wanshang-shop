export const customers = Object.freeze({
  student: Object.freeze({
    id: 'student',
    name: '普通学生',
    baseWaitSeconds: 5,
    baseWeight: 50,
    minDay: 1,
    preferredProducts: [],
    allowedProducts: ['candy', 'water', 'spicyStrip', 'biscuit'],
    categoryWeights: Object.freeze({
      water: 1.0, carbonatedDrink: 1.0, sportsDrink: 0.9,
      dairy: 0.9, stapleFood: 1.0, snack: 1.0,
      candy: 1.0, fruitDrink: 1.0, stationery: 0.8, special: 0.7
    }),
    patience: 1.0,
    successBonusCoins: 0
  }),
  athlete: Object.freeze({
    id: 'athlete',
    name: '运动学生',
    baseWaitSeconds: 4,
    baseWeight: 25,
    minDay: 1,
    preferredProducts: ['water', 'soda'],
    categoryWeights: Object.freeze({
      sportsDrink: 2.5, water: 1.8, dairy: 1.2,
      stapleFood: 1.2, fruitDrink: 1.1, carbonatedDrink: 0.7,
      snack: 0.6, candy: 0.5, stationery: 0.5, special: 0.5
    }),
    patience: 0.85,
    successBonusCoins: 1
  }),
  teacher: Object.freeze({
    id: 'teacher',
    name: '老师',
    baseWaitSeconds: 6,
    baseWeight: 20,
    minDay: 1,
    preferredProducts: ['water', 'candy'],
    categoryWeights: Object.freeze({
      stapleFood: 2.0, dairy: 2.0, water: 1.5,
      fruitDrink: 1.2, stationery: 1.2, carbonatedDrink: 1.0,
      snack: 0.8, sportsDrink: 0.7, candy: 0.5, special: 0.5
    }),
    patience: 1.15,
    quickServiceSeconds: 3,
    quickServicePopularity: 1,
    wrongClickExtraPenalty: 1,
    successBonusCoins: 0
  }),
  snackFan: Object.freeze({
    id: 'snackFan',
    name: '小吃货',
    baseWaitSeconds: 5,
    baseWeight: 15,
    minDay: 6,
    categoryWeights: Object.freeze({
      snack: 4.0, candy: 4.0, carbonatedDrink: 1.2,
      stapleFood: 1.0, water: 0.7, dairy: 0.8,
      fruitDrink: 0.8, sportsDrink: 0.5, stationery: 0.5, special: 0.5
    }),
    patience: 1.0,
    successBonusCoins: 0
  }),
  hurried: Object.freeze({
    id: 'hurried',
    name: '赶时间学生',
    baseWaitSeconds: 2,
    baseWeight: 15,
    minDay: 8,
    categoryWeights: Object.freeze({
      water: 1.3, snack: 1.2, candy: 1.2,
      carbonatedDrink: 1.1, stapleFood: 1.1, dairy: 0.9,
      sportsDrink: 0.8, fruitDrink: 0.8, stationery: 0.5, special: 0.5
    }),
    patience: 0.55,
    successBonusCoins: 0
  }),
  richStudent: Object.freeze({
    id: 'richStudent',
    name: '土豪学生',
    baseWaitSeconds: 6,
    baseWeight: 10,
    minDay: 10,
    categoryWeights: Object.freeze({
      special: 2.5, sportsDrink: 1.8, carbonatedDrink: 1.5,
      stapleFood: 1.3, dairy: 1.3, candy: 1.3,
      snack: 1.2, fruitDrink: 1.1, stationery: 1.0, water: 0.6
    }),
    patience: 1.2,
    spendingFactor: 2.5,
    successBonusCoins: 0
  }),
  mysterious: Object.freeze({
    id: 'mysterious',
    name: '神秘顾客',
    baseWaitSeconds: 3,
    baseWeight: 0,
    minDay: 1,
    priceMultiplier: 2,
    maxPerDay: 1,
    patience: 0.8,
    successBonusCoins: 0
  })
})