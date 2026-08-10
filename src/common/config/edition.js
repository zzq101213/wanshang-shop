export const editionConfig = Object.freeze({
  id: 'trial',
  isTrial: true,
  packageName: 'com.hunoi.wristshop.trial',
  displayName: '小卖部试玩',
  maxDay: 3,
  dayMultipliers: Object.freeze({ 1: 1, 2: 1, 3: 0.95 }),
  specialOrders: Object.freeze({
    mysteriousDays: Object.freeze([3]),
    emergencyDays: Object.freeze([3])
  }),
  availableProducts: ['candy', 'water', 'spicyStrip'],
  visibleLockedProducts: ['soda'],
  availableEvents: ['sportsDay', 'hotWeather', 'rainyDay', 'supplierSale'],
  availableChallenges: ['goldService', 'stockMaster', 'friendlyBoss'],
  availableUpgrades: ['extendedShelf', 'newSign'],
  visibleLockedUpgrades: ['refrigerator', 'fastCheckout']
})

export const fullEditionConfig = Object.freeze({
  id: 'full',
  isTrial: false,
  packageName: 'com.hunoi.wristshop',
  displayName: '腕上小卖部',
  maxDay: 30,
  dayMultipliers: Object.freeze({
    1: 1,
    2: 1,
    3: 0.95,
    4: 0.93,
    5: 0.91,
    6: 0.89,
    7: 0.87,
    8: 0.86,
    9: 0.86,
    10: 0.86,
    11: 0.85,
    12: 0.85,
    13: 0.85,
    14: 0.84,
    15: 0.84,
    16: 0.84,
    17: 0.83,
    18: 0.83,
    19: 0.83,
    20: 0.82,
    21: 0.82,
    22: 0.82,
    23: 0.81,
    24: 0.81,
    25: 0.81,
    26: 0.80,
    27: 0.80,
    28: 0.80,
    29: 0.79,
    30: 0.79
  }),
  specialOrders: Object.freeze({
    mysteriousDays: Object.freeze([3, 7]),
    emergencyDays: Object.freeze([3, 5, 7])
  }),
  availableProducts: ['candy', 'water', 'spicyStrip', 'biscuit', 'soda', 'cola', 'bread', 'milk', 'sportsDrink', 'juice', 'noodles', 'chocolate', 'energyDrink', 'stationery', 'smallToy', 'limitedSnack'],
  availableEvents: 'all',
  availableChallenges: 'all',
  availableUpgrades: 'all'
})
