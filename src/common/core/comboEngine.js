import { balanceConfig } from '../config/balance.js'

export function applyComboAction(comboState, action) {
  const claimed = { ...comboState.comboRewardsClaimed }
  if (action !== 'INCREASE') {
    return {
      state: { ...comboState, currentCombo: 0, comboRewardsClaimed: claimed },
      coinChange: 0,
      popularityChange: 0,
      threshold: null
    }
  }

  const currentCombo = Math.max(0, Number(comboState.currentCombo) || 0) + 1
  const highestCombo = Math.max(Number(comboState.highestCombo) || 0, currentCombo)
  const reward = balanceConfig.comboRewards[currentCombo]
  if (!reward || claimed[currentCombo] === true) {
    return {
      state: { ...comboState, currentCombo, highestCombo, comboRewardsClaimed: claimed },
      coinChange: 0,
      popularityChange: 0,
      threshold: null
    }
  }

  claimed[currentCombo] = true
  return {
    state: { ...comboState, currentCombo, highestCombo, comboRewardsClaimed: claimed },
    coinChange: reward.coinChange,
    popularityChange: reward.popularityChange,
    threshold: currentCombo
  }
}
