import { upgrades } from '../config/upgrades.js'
import { ERROR_CODES } from '../../constants/errorCodes.js'
import { resolveEditionConfig } from './editionEngine.js'

export function purchaseUpgrade(gameState, upgradeId, editionConfig) {
  if (!gameState || gameState.phase !== 'SETTLEMENT') {
    return { ok: false, code: ERROR_CODES.INVALID_PHASE, message: '只能在结算页升级' }
  }
  const edition = resolveEditionConfig(editionConfig)
  if (!edition.availableUpgrades.includes(upgradeId)) {
    return { ok: false, code: ERROR_CODES.PRODUCT_LOCKED, message: '正式版开放此升级' }
  }
  const upgrade = upgrades[upgradeId]
  if (!upgrade) return { ok: false, code: 'UPGRADE_NOT_FOUND', message: '升级不存在' }
  if (gameState.upgrades[upgradeId]) {
    return { ok: false, code: 'UPGRADE_ALREADY_OWNED', message: '已经购买' }
  }
  if (upgrade.requiredUpgrade && gameState.upgrades[upgrade.requiredUpgrade] !== true) {
    return { ok: false, code: 'UPGRADE_PREREQUISITE_MISSING', message: '需先购买前置升级' }
  }
  if (Number.isFinite(upgrade.minShopLevel) && (gameState.shopLevel || 0) < upgrade.minShopLevel) {
    return { ok: false, code: 'UPGRADE_LEVEL_REQUIRED', message: '商店等级不足' }
  }
  if (gameState.coins < upgrade.price) {
    return { ok: false, code: ERROR_CODES.INSUFFICIENT_COINS, message: '金币不足' }
  }

  const owned = { ...gameState.upgrades, [upgradeId]: true }
  return {
    ok: true,
    state: {
      ...gameState,
      coins: gameState.coins - upgrade.price,
      upgrades: owned
    }
  }
}
