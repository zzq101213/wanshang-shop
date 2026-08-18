import { products } from '../config/products.js'
import { customers } from '../config/customers.js'
import { events } from '../config/events.js'
import { balanceConfig } from '../config/balance.js'

export function getEligibleProductIds(unlockedProductIds) {
  return unlockedProductIds.filter((pid) => products[pid])
}

export function normalizeOrder(order) {
  if (!order) return { customerType: 'student', items: [{ productId: 'candy', quantity: 1 }] }
  if (order.items) {
    if (!Array.isArray(order.items) || order.items.length === 0) {
      return { customerType: order.customerType, items: [{ productId: 'candy', quantity: 1 }] }
    }
    return order
  }
  if (order.productId) {
    return {
      customerType: order.customerType || 'student',
      items: [{ productId: order.productId, quantity: 1 }],
      isEmergency: order.isEmergency,
      isMysterious: order.isMysterious,
      index: order.index,
      baseSpawnDelayMs: order.baseSpawnDelayMs,
      waitSeconds: order.waitSeconds,
      preventTimeout: order.preventTimeout
    }
  }
  return { customerType: 'student', items: [{ productId: 'candy', quantity: 1 }] }
}

export function getCategoryDemandMultiplier(productCategory, eventId) {
  const event = events[eventId]
  if (!event || !event.categoryDemandMultipliers) return 1.0
  return Number(event.categoryDemandMultipliers[productCategory]) || 1.0
}

export function getDemandWeight(productId, customerType, context) {
  const product = products[productId]
  if (!product) return 0
  const customer = customers[customerType]
  let weight = product.baseWeight || 10
  if (customer && customer.categoryWeights) {
    const catWeight = Number(customer.categoryWeights[product.category]) || 1.0
    weight *= Math.max(0.1, catWeight)
  }
  const eventMult = getCategoryDemandMultiplier(product.category, context.eventId)
  weight *= Math.max(0.1, eventMult)
  if (customer && customer.spendingFactor && customer.spendingFactor > 1) {
    const maxPrice = 18
    const normPrice = Math.min(1, (product.sellPrice || 1) / maxPrice)
    weight *= 1 + normPrice * (customer.spendingFactor - 1)
  }
  return Math.max(0.1, Math.min(weight, 100))
}

export function computeCategoryWeights(catList, catProducts, customerType, event, context, focusMultiplier) {
  const customer = customers[customerType]
  return catList.map(cat => {
    let w = 1.0
    if (customer && customer.categoryWeights) {
      w *= Math.max(0.1, Number(customer.categoryWeights[cat]) || 1.0)
    }
    if (event && event.categoryDemandMultipliers) {
      w *= Math.max(0.1, Number(event.categoryDemandMultipliers[cat]) || 1.0)
    }
    if (context.dailyFocusMultiplier) {
      const hasFocus = catProducts[cat].some(pid => context.dailyFocusMultiplier[pid])
      if (hasFocus) w *= focusMultiplier
    }
    if (context.hotProductId && catProducts[cat].includes(context.hotProductId)) w *= balanceConfig.heatMultiplier
    if (context.coldProductId && catProducts[cat].includes(context.coldProductId)) w *= balanceConfig.coldMultiplier
    return { value: cat, weight: Math.max(0.1, w) }
  })
}

export function pickDemandProduct(eligibleIds, customerType, context, random, focusMultiplier) {
  if (focusMultiplier === undefined) focusMultiplier = FOCUS_MULTIPLIER
  if (!eligibleIds || eligibleIds.length === 0) return null

  const catProducts = {}
  for (const pid of eligibleIds) {
    const cat = products[pid] ? products[pid].category : '?'
    if (!catProducts[cat]) catProducts[cat] = []
    catProducts[cat].push(pid)
  }
  const catList = Object.keys(catProducts)
  if (catList.length === 0) return null

  const customer = customers[customerType]
  const event = events[context.eventId]

  const catWeights = computeCategoryWeights(catList, catProducts, customerType, event, context, focusMultiplier)

  let pickedCatObj
  const catTotalWeight = catWeights.reduce((sum, cw) => sum + cw.weight, 0)
  if (catTotalWeight <= 0) {
    pickedCatObj = { value: random.pick(catList) || catList[0] }
  } else {
    pickedCatObj = random.weightedPick(catWeights)
  }
  const pickedCat = pickedCatObj && pickedCatObj.ok ? pickedCatObj.value : (random.pick(catList) || catList[0])
  const catProdList = catProducts[pickedCat] || []

  // Stage 2: Product pick within selected category (NO focus re-applied)
  const prodWeights = catProdList.map(pid => {
    let w = products[pid] ? (products[pid].baseWeight || 10) : 10
    if (customer && customer.spendingFactor && customer.spendingFactor > 1) {
      const maxPrice = 18
      const normPrice = Math.min(1, (products[pid] && products[pid].sellPrice) ? products[pid].sellPrice : 1 / maxPrice)
      w *= 1 + normPrice * (customer.spendingFactor - 1)
    }
    const challenge = context.challenge
    if (challenge && challenge.productId === pid) {
      w *= Number(challenge.productDemandGuaranteeMultiplier) || 1
    }
    return { value: pid, weight: Math.max(0.1, w) }
  })

  const prodTotalWeight = prodWeights.reduce((sum, pw) => sum + pw.weight, 0)
  if (prodTotalWeight <= 0) {
    return random.pick(catProdList) || catProdList[0]
  }
  const pp = random.weightedPick(prodWeights)
  return pp && pp.ok ? pp.value : (random.pick(catProdList) || catProdList[0])
}

export function getOrderSizeProbability(day) {
  if (day <= 5) return { 1: 1.0, 2: 0, 3: 0, 4: 0 }
  if (day <= 10) return { 1: 0.75, 2: 0.25, 3: 0, 4: 0 }
  if (day <= 15) return { 1: 0.50, 2: 0.40, 3: 0.10, 4: 0 }
  if (day <= 20) return { 1: 0.35, 2: 0.50, 3: 0.15, 4: 0 }
  return { 1: 0.25, 2: 0.55, 3: 0.20, 4: 0 }
}

export function pickOrderSize(day, random) {
  const prob = getOrderSizeProbability(day)
  const entries = [{ value: 1, weight: prob[1] }]
  if (prob[2] > 0) entries.push({ value: 2, weight: prob[2] })
  if (prob[3] > 0) entries.push({ value: 3, weight: prob[3] })
  if (prob[4] > 0) entries.push({ value: 4, weight: prob[4] })
  const pick = random.weightedPick(entries)
  return pick && pick.ok ? pick.value : 1
}

export function getCustomerAppearanceWeights(day, eventId) {
  const weights = {}
  const eventMod = events[eventId] && events[eventId].customerWeightMultipliers
  for (const [id, customer] of Object.entries(customers)) {
    if (id === 'mysterious') continue
    if (customer.minDay && day < customer.minDay) continue
    let w = customer.baseWeight || 0
    if (eventMod && eventMod[id]) w *= Number(eventMod[id])
    if (w > 0) weights[id] = Math.max(1, w)
  }
  if (Object.keys(weights).length === 0) {
    weights.student = 40
  }
  return weights
}

export function generateCustomerOrder(customerType, eligibleIds, context, random) {
  const size = pickOrderSize(context.day, random)
  const items = []
  for (let i = 0; i < size; i++) {
    const pid = pickDemandProduct(eligibleIds, customerType, context, random)
    if (!pid) continue
    const existing = items.find((it) => it.productId === pid)
    if (existing) {
      existing.quantity += 1
    } else {
      items.push({ productId: pid, quantity: 1 })
    }
  }
  if (items.length === 0 && eligibleIds.length > 0) {
    const fallback = random.pick(eligibleIds)
    items.push({ productId: fallback || eligibleIds[0], quantity: 1 })
  }
  return {
    customerType,
    items,
    isEmergency: false,
    isMysterious: false
  }
}

const FOCUS_SPREAD = 3
const FOCUS_MULTIPLIER = 2.5

export function getDailyFocusMultipliers(day, eligibleIds, eventId, seed) {
  const focus = {}
  const eligibleSet = new Set(eligibleIds)
  const s = ((day * 2654435761 + (Number(seed) || 0) * 16807 + 1) >>> 0)

  const catProducts = {}
  for (const pid of eligibleIds) {
    const cat = products[pid] ? products[pid].category : '?'
    if (!catProducts[cat]) catProducts[cat] = []
    catProducts[cat].push(pid)
  }

  // For each category, produce a seed-weighted list
  const catWeighted = {}
  for (const [cat, plist] of Object.entries(catProducts)) {
    const items = plist.map(pid => ({
      pid,
      weight: Math.max(1, getDemandWeight(pid, 'student', { eventId: null }))
    }))
    items.sort((a, b) => b.weight - a.weight)
    // Deterministic weighted pick order: cumulative probability with seed
    const selected = []
    const remaining = [...items]
    while (remaining.length > 0) {
      const total = remaining.reduce((sum, it) => sum + it.weight, 0)
      const hash = ((s + cat.split('').reduce((x, c) => x * 31 + c.charCodeAt(0), 0) + selected.length * 8191) >>> 0)
      const r = (hash % 1048573) / 1048573
      let acc = 0, pickIdx = 0
      for (let i = 0; i < remaining.length; i++) {
        acc += remaining[i].weight / total
        if (r <= acc) { pickIdx = i; break }
      }
      selected.push(remaining[pickIdx].pid)
      remaining.splice(pickIdx, 1)
    }
    catWeighted[cat] = selected
  }

  const event = events[eventId]
  const eventCats = event && event.categoryDemandMultipliers
    ? Object.keys(event.categoryDemandMultipliers)
      .filter(c => (event.categoryDemandMultipliers[c] || 1) > 1)
      .sort((a, b) => (event.categoryDemandMultipliers[b] || 1) - (event.categoryDemandMultipliers[a] || 1))
    : []

  const eventCatMax = eventCats.length > 0 ? Math.ceil(FOCUS_SPREAD / 2) : 0
  let picked = 0

  // Event categories: pick one product per category from the shuffled list
  for (const cat of eventCats) {
    const list = catWeighted[cat] || []
    for (const pid of list) {
      if (picked >= eventCatMax) break
      if (!focus[pid] && eligibleSet.has(pid)) { focus[pid] = FOCUS_MULTIPLIER; picked++ }
    }
  }

  // Remaining: hash-order categories, pick one product each
  const allCats = Object.keys(catWeighted)
  const catOrder = [...allCats]
  for (let i = catOrder.length - 1; i > 0; i--) {
    const j = ((s + i * 10007) >>> 0) % (i + 1);
    [catOrder[i], catOrder[j]] = [catOrder[j], catOrder[i]]
  }

  for (const cat of catOrder) {
    if (picked >= FOCUS_SPREAD) break
    const list = catWeighted[cat] || []
    for (const pid of list) {
      if (picked >= FOCUS_SPREAD) break
      if (!focus[pid] && eligibleSet.has(pid)) { focus[pid] = FOCUS_MULTIPLIER; picked++ }
    }
  }

  return focus
}

const CAT_GROUP = {
  water: '饮水', carbonatedDrink: '汽水', sportsDrink: '运动饮料', fruitDrink: '果饮',
  dairy: '乳品', stapleFood: '主食', snack: '零食', candy: '糖果',
  stationery: '文具', special: '特色'
}

export function getBriefingHint(customerPlan, maxLines = 3) {
  if (!Array.isArray(customerPlan) || customerPlan.length === 0) return ''
  const totalCust = customerPlan.length
  const lineLimit = Math.max(1, Math.min(3, Math.floor(Number(maxLines) || 3)))

  // Per-customer (deduped) product count
  const prodCustCount = {}
  const catCustCount = {}
  const catBestProd = {}
  for (const order of customerPlan) {
    const seenCat = new Set()
    const seenProd = new Set()
    const items = (order.items && order.items.length > 0) ? order.items : (order.productId ? [{ productId: order.productId }] : [])
    for (const item of items) {
      const p = products[item.productId]
      if (!p) continue
      if (!seenProd.has(item.productId)) {
        prodCustCount[item.productId] = (prodCustCount[item.productId] || 0) + 1
        seenProd.add(item.productId)
      }
      if (!seenCat.has(p.category)) {
        catCustCount[p.category] = (catCustCount[p.category] || 0) + 1
        seenCat.add(p.category)
      }
    }
  }
  // Find best representative product per category
  for (const [cat] of Object.entries(catCustCount)) {
    let bestPid = null, bestCount = 0
    for (const pid of Object.keys(prodCustCount)) {
      if (products[pid] && products[pid].category === cat && prodCustCount[pid] > bestCount) {
        bestCount = prodCustCount[pid]; bestPid = pid
      }
    }
    if (bestPid) catBestProd[cat] = { pid: bestPid, count: bestCount }
  }

  // Sort by share, pick top N
  const sorted = Object.entries(catCustCount).sort((a, b) => b[1] - a[1])
  const lines = []
  for (const [cat, count] of sorted) {
    if (lines.length >= lineLimit) break
    const share = count / totalCust
    const catLabel = CAT_GROUP[cat] || cat
    const prod = catBestProd[cat]
    const prodName = prod ? (products[prod.pid] ? products[prod.pid].name : '') : ''

    let intensity = ''
    if (share >= 0.4) intensity = '比较走俏'
    else if (share >= 0.2) intensity = '需求偏热'
    else intensity = '可能有需求'

    if (prodName && share > 0) {
      lines.push(`${catLabel} ${intensity} · ${prodName}`)
    } else {
      lines.push(`${catLabel} ${intensity}`)
    }
  }
  return lines.join('\n')
}

const HINTABLE_CUSTOMER_TYPES = Object.freeze(['athlete', 'teacher', 'snackFan', 'hurried', 'richStudent', 'mysterious'])
const CUSTOMER_HINT_TEXT = Object.freeze({
  athlete: '运动学生今天更活跃',
  teacher: '今天老师顾客比较多',
  snackFan: '今天小吃货比较多',
  hurried: '赶时间的学生今天不少',
  richStudent: '土豪学生今天可能会来',
  mysterious: '今天有神秘顾客光临'
})
const CUSTOMER_HINT_RARITY = Object.freeze(['richStudent', 'mysterious', 'hurried', 'snackFan', 'teacher', 'athlete'])

export function getCustomerHint(customerPlan) {
  if (!Array.isArray(customerPlan) || customerPlan.length === 0) return ''
  const counts = {}
  for (const order of customerPlan) {
    const type = order && order.customerType
    if (HINTABLE_CUSTOMER_TYPES.includes(type)) counts[type] = (counts[type] || 0) + 1
  }
  if ((counts.mysterious || 0) >= 1) return CUSTOMER_HINT_TEXT.mysterious
  const candidates = HINTABLE_CUSTOMER_TYPES.filter((type) => (counts[type] || 0) >= 2 && type !== 'mysterious')
  if (candidates.length === 0) return ''
  let best = null
  for (const type of candidates) {
    if (!best) { best = type; continue }
    if ((counts[type] || 0) > (counts[best] || 0)) { best = type; continue }
    if ((counts[type] || 0) === (counts[best] || 0)) {
      if (CUSTOMER_HINT_RARITY.indexOf(type) < CUSTOMER_HINT_RARITY.indexOf(best)) best = type
    }
  }
  return CUSTOMER_HINT_TEXT[best] || ''
}
