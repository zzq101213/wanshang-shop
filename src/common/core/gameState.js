import { balanceConfig } from '../config/balance.js'
import { editionConfig } from '../config/edition.js'
import { upgrades as upgradeRegistry } from '../config/upgrades.js'
import { resolveEditionConfig } from './editionEngine.js'

const defaultUpgrades = Object.freeze(
  Object.keys(upgradeRegistry).reduce((acc, upgradeId) => {
    acc[upgradeId] = false
    return acc
  }, {})
)

export function createDefaultGameState(config = editionConfig) {
  const edition = resolveEditionConfig(config)
  return {
    schemaVersion: 3,
    edition: edition.id,
    phase: 'HOME',
    day: 1,
    maxDay: edition.maxDay,
    coins: balanceConfig.initialCoins,
    popularity: balanceConfig.initialPopularity,
    shopLevel: 1,
    storeExp: 0,
    inventory: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    upgrades: { ...defaultUpgrades },
    statistics: {
      totalRevenue: 0,
      totalPurchaseCost: 0,
      servedCustomers: 0,
      lostCustomers: 0,
      highestCombo: 0,
      completedChallenges: 0
    },
    dayHistory: [],
    previousTargetInventory: null,
    previousShelfProductIds: [],
    currentDay: null,
    businessSnapshot: null,
    settings: {
      vibrationEnabled: true,
      tutorialCompleted: false
    }
  }
}

export function createDefaultDayState(dayNumber = 1) {
  return {
    dayNumber,
    generation: { initialSeed: 0, finalSeed: 0, attempt: 0, usedSafePreset: false },
    eventId: null,
    hotProductId: null,
    coldProductId: null,
    challengeId: null,
    challengeCompleted: false,
    challengeFailed: false,
    challengeRewardApplied: false,
    startCoins: 0,
    startPopularity: 0,
    purchaseCost: 0,
    revenue: 0,
    successfulOrders: 0,
    lostCustomers: 0,
    wrongClicks: 0,
    shortageCount: 0,
    timeoutCount: 0,
    currentCombo: 0,
    highestCombo: 0,
    comboRewardsClaimed: { 3: false, 5: false, 8: false },
    emergencyOrdersCompleted: 0,
    candySold: 0,
    productSales: { candy: 0, water: 0, spicyStrip: 0, soda: 0 },
    fastServiceCount: 0,
    targetInventoryAtStart: null,
    customerPlan: [],
    mysteriousCustomerIndex: null,
    emergencyCustomerIndexes: [],
    businessCompleted: false,
    settlementApplied: false,
    shelfProductIds: [],
    missedDemandCount: 0,
    currentOrderRemaining: null
  }
}
