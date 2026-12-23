'use strict'
// Each level contributes its best performance once. Merge only within an account/season.
function mergeStars(local, remote, max = 3) {
  if (!Number.isSafeInteger(max) || max < 1) throw new RangeError('Invalid maximum')
  const levels = Object.create(null)
  for (const entries of [local, remote]) {
    for (const [id, stars] of Object.entries(entries)) {
      if (!Number.isSafeInteger(stars) || stars < 0 || stars > max) throw new RangeError('Invalid stars')
      levels[id] = Math.max(levels[id] || 0, stars)
    }
  }
  const total = Object.values(levels).reduce((sum, n) => sum + n, 0)
  if (!Number.isSafeInteger(total)) throw new RangeError('Total overflow')
  return { levels, total }
}

// A pure decision. Persist the returned next state only after an actual display.
function invitation(state, { now, progress, minimum, cooldown, limit, manual = false, blocked = false }) {
  const { count, last, confirmed } = state
  if (![now, progress, minimum, cooldown, limit, count, last].every(n => Number.isSafeInteger(n) && n >= 0) ||
      typeof confirmed !== 'boolean' || blocked || confirmed) return null
  if (manual) return { ...state }
  if (count >= limit || progress < minimum || (count > 0 && now - last < cooldown)) return null
  return { count: count + 1, last: now, confirmed: false }
}
module.exports = { mergeStars, invitation }
