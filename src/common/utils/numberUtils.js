export function toNonNegativeInteger(value) {
  return Math.max(0, Math.floor(Number(value) || 0))
}

export function sumInventory(inventory) {
  return Object.keys(inventory || {}).reduce(
    (sum, productId) => sum + toNonNegativeInteger(inventory[productId]),
    0
  )
}
