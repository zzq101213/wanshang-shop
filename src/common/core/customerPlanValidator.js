import { products } from '../config/products.js'
import { customers } from '../config/customers.js'
import { challenges } from '../config/challenges.js'
import { getUnlockedProductIds, resolveEditionConfig } from './editionEngine.js'

function getConfiguredSpecialCounts(day, edition) {
  const schedule = edition.specialOrders || {}
  const dayNumber = Number(day)
  const mysteriousDays = Array.isArray(schedule.mysteriousDays) ? schedule.mysteriousDays : []
  const emergencyDays = Array.isArray(schedule.emergencyDays) ? schedule.emergencyDays : []
  return {
    mysteriousCount: mysteriousDays.includes(dayNumber) ? 1 : 0,
    emergencyCount: emergencyDays.includes(dayNumber) ? 1 : 0
  }
}

export function validateCustomerPlan(plan, context) {
  const errors = []
  if (!Array.isArray(plan) || plan.length === 0) {
    return {
      ok: false,
      errors: [{ code: 'EMPTY_CUSTOMER_PLAN', message: '顾客计划不能为空' }]
    }
  }

  const indexes = new Set()
  const edition = resolveEditionConfig(context.editionConfig)
  const available = Array.isArray(context.availableProductIds)
    ? context.availableProductIds
    : getUnlockedProductIds(edition, context.upgrades)
  let mysteriousCount = 0
  let emergencyCount = 0
  let mysteriousIndex = -1
  let emergencyIndex = -1

  plan.forEach((order, position) => {
    if (order.index !== position || indexes.has(order.index)) {
      errors.push({ code: 'INVALID_CUSTOMER_INDEX', message: `第${position + 1}位顾客索引无效` })
    }
    indexes.add(order.index)
    if (!customers[order.customerType]) {
      errors.push({ code: 'UNKNOWN_CUSTOMER_ID', message: `未知顾客${order.customerType}` })
    }
    if (!products[order.productId]) {
      errors.push({ code: 'UNKNOWN_PRODUCT_ID', message: `未知商品${order.productId}` })
    } else if (!available.includes(order.productId)) {
      errors.push({ code: 'PRODUCT_NOT_AVAILABLE', message: `商品${order.productId}未开放` })
    }
    if (edition.isTrial && order.productId === 'soda') {
      errors.push({ code: 'TRIAL_SODA_ORDER', message: '体验版不能生成汽水订单' })
    }
    if (order.customerType === 'student' && !customers.student.allowedProducts.includes(order.productId)) {
      errors.push({ code: 'PRODUCT_NOT_ALLOWED', message: '学生订单商品不合法' })
    }
    if (!Number.isFinite(order.baseSpawnDelayMs) || order.baseSpawnDelayMs <= 0) {
      errors.push({ code: 'INVALID_SPAWN_DELAY', message: '顾客出现延迟无效' })
    }
    if (!Number.isFinite(order.waitSeconds) || order.waitSeconds < 2 || order.waitSeconds > 8) {
      errors.push({ code: 'INVALID_WAIT_SECONDS', message: '顾客等待时间无效' })
    }
    if (order.demandWeight !== undefined && (!Number.isFinite(order.demandWeight) || order.demandWeight < 0)) {
      errors.push({ code: 'INVALID_DEMAND_WEIGHT', message: '商品需求权重无效' })
    }
    if (order.overlapsPrevious === true) {
      errors.push({ code: 'OVERLAPPING_CUSTOMER', message: '顾客计划发生重叠' })
    }
    if (order.isMysterious) {
      mysteriousCount += 1
      mysteriousIndex = position
      if (order.customerType !== 'mysterious') {
        errors.push({ code: 'INVALID_MYSTERIOUS_TYPE', message: '神秘顾客类型无效' })
      }
      if (order.isEmergency) {
        errors.push({ code: 'MYSTERIOUS_IS_EMERGENCY', message: '神秘顾客不能是紧急订单' })
      }
    }
    if (order.customerType === 'mysterious' && !order.isMysterious) {
      errors.push({ code: 'MISSING_MYSTERIOUS_FLAG', message: '神秘顾客缺少标记' })
    }
    if (order.isEmergency) {
      emergencyCount += 1
      emergencyIndex = position
      if (!['student', 'athlete', 'teacher'].includes(order.customerType)) {
        errors.push({ code: 'INVALID_EMERGENCY_CUSTOMER', message: '紧急订单顾客类型无效' })
      }
    }
  })

  const specialCounts = getConfiguredSpecialCounts(context.day, edition)
  if (mysteriousCount !== specialCounts.mysteriousCount) {
    errors.push({
      code: specialCounts.mysteriousCount > 0 ? 'INVALID_MYSTERIOUS_COUNT' : 'UNEXPECTED_MYSTERIOUS',
      message: specialCounts.mysteriousCount > 0 ? '今日应有1位神秘顾客' : '今日不应出现神秘顾客'
    })
  }
  if (emergencyCount !== specialCounts.emergencyCount) {
    errors.push({
      code: specialCounts.emergencyCount > 0 ? 'INVALID_EMERGENCY_COUNT' : 'UNEXPECTED_EMERGENCY',
      message: specialCounts.emergencyCount > 0 ? '今日应有1个紧急订单' : '今日不应出现紧急订单'
    })
  }
  if (mysteriousIndex >= 0 && emergencyIndex >= 0 && Math.abs(mysteriousIndex - emergencyIndex) <= 1) {
    errors.push({ code: 'SPECIAL_ORDERS_ADJACENT', message: '特殊订单不能相邻' })
  }
  if (emergencyIndex >= 0 && emergencyIndex < Math.floor(plan.length / 2)) {
    errors.push({ code: 'EMERGENCY_NOT_IN_SECOND_HALF', message: '紧急订单必须在后半段' })
  }

  const challenge = context.challengeId ? challenges[context.challengeId] : null
  if (context.challengeId && !challenge) {
    errors.push({ code: 'UNKNOWN_CHALLENGE_ID', message: '未知挑战' })
  }
  if (challenge) {
    const minimumCustomerCount = Math.max(0, Math.floor(Number(challenge.minCustomerCount) || 0))
    if (plan.length < minimumCustomerCount) {
      errors.push({ code: 'CHALLENGE_CUSTOMER_COUNT_TOO_LOW', message: '顾客数量不足以完成挑战' })
    }
    const targetProductSales = Math.max(0, Math.floor(Number(challenge.targetProductSales) || 0))
    if (targetProductSales > 0) {
      const productOrderCount = plan.filter((order) => order.productId === challenge.productId).length
      if (productOrderCount < targetProductSales) {
        errors.push({ code: 'CHALLENGE_PRODUCT_GUARANTEE_TOO_LOW', message: '挑战商品订单不足' })
      }
    }
    const requiredCustomerCount = Math.max(0, Math.floor(Number(challenge.requiredCustomerCount) || 0))
    if (requiredCustomerCount > 0) {
      const customerOrderCount = plan.filter((order) => order.customerType === challenge.requiredCustomerType).length
      if (customerOrderCount < requiredCustomerCount) {
        errors.push({ code: 'CHALLENGE_CUSTOMER_GUARANTEE_TOO_LOW', message: '挑战顾客订单不足' })
      }
    }
  }
  if (Array.isArray(context.previousChallengeIds) && context.challengeId && context.previousChallengeIds.includes(context.challengeId)) {
    errors.push({ code: 'DUPLICATE_CHALLENGE', message: '挑战不能重复' })
  }

  return { ok: errors.length === 0, errors }
}
