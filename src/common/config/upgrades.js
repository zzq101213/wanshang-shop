export const upgrades = Object.freeze({
  extendedShelf: Object.freeze({
    id: 'extendedShelf',
    name: '加长货架',
    price: 40,
    trialRefund: 20,
    fullRefund: 20,
    description: '库存容量+6',
    minShopLevel: 1
  }),
  newSign: Object.freeze({
    id: 'newSign',
    name: '新招牌',
    price: 60,
    trialRefund: 30,
    fullRefund: 30,
    description: '顾客间隔×0.85',
    minShopLevel: 1
  }),
  refrigerator: Object.freeze({
    id: 'refrigerator',
    name: '小冰柜',
    price: 80,
    fullRefund: 40,
    description: '解锁冷藏商品',
    unlocksProductId: 'soda',
    minShopLevel: 2,
    fullOnly: true
  }),
  fastCheckout: Object.freeze({
    id: 'fastCheckout',
    name: '快速收银台',
    price: 100,
    fullRefund: 50,
    description: '顾客等待+1秒',
    waitSecondsBonus: 1,
    minShopLevel: 3,
    fullOnly: true
  }),
  shelfSlot5: Object.freeze({
    id: 'shelfSlot5',
    name: '货架第五格',
    price: 80,
    fullRefund: 40,
    description: '可上架商品+1',
    shelfSlotsBonus: 1,
    minShopLevel: 3,
    fullOnly: true
  }),
  shelfSlot6: Object.freeze({
    id: 'shelfSlot6',
    name: '货架第六格',
    price: 180,
    fullRefund: 90,
    description: '可上架商品+1',
    shelfSlotsBonus: 1,
    requiredUpgrade: 'shelfSlot5',
    minShopLevel: 5,
    fullOnly: true
  }),
  capacityII: Object.freeze({
    id: 'capacityII',
    name: '库存扩建II',
    price: 120,
    fullRefund: 60,
    description: '库存容量18→24',
    inventoryWeightBonus: 6,
    requiredUpgrade: 'extendedShelf',
    minShopLevel: 4,
    fullOnly: true
  }),
  capacityIII: Object.freeze({
    id: 'capacityIII',
    name: '库存扩建III',
    price: 220,
    fullRefund: 110,
    description: '库存容量24→28',
    inventoryWeightBonus: 4,
    requiredUpgrade: 'capacityII',
    minShopLevel: 5,
    fullOnly: true
  })
})
