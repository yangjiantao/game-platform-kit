'use strict'
const { ok, fail } = require('../core/platform.js')
const { createSave } = require('./save.js')

const validId = id => typeof id === 'string' && /^[a-zA-Z0-9:_-]{1,96}$/.test(id)
function validWallet(value) {
  return Number.isSafeInteger(value.balance) && value.balance >= 0 &&
    Array.isArray(value.receipts) && value.receipts.every(validId) &&
    new Set(value.receipts).size === value.receipts.length &&
    (value.pending === undefined || (value.pending && validId(value.pending.id) &&
      Number.isSafeInteger(value.pending.amount) && value.pending.amount > 0 &&
      !value.receipts.includes(value.pending.id)))
}

// All handles for a wallet on this platform share the same reservation.
const activeViews = new WeakMap()

// Single-writer local wallet. Do not silently evict IDs that could be replayed.
function createRewards(platform, key, { limit = 256 } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1) throw new TypeError('Invalid receipt limit')
  const store = createSave(platform, key, { validate: validWallet })
  if (!activeViews.has(platform)) activeViews.set(platform, new Set())
  const viewing = activeViews.get(platform)
  function read() {
    const state = store.load()
    if (!state.ok) return state
    const { value, revision, damaged } = state.value
    if (damaged) return fail('corrupt')
    return ok({ revision, wallet: value || { balance: 0, receipts: [] } })
  }
  function check(id, amount) {
    if (!validId(id) || !Number.isSafeInteger(amount) || amount <= 0) return fail('invalid')
    const state = read()
    if (!state.ok) return state
    const { wallet } = state.value
    if (wallet.pending) return fail('busy')
    if (wallet.receipts.includes(id)) return fail('duplicate')
    if (wallet.receipts.length >= limit) return fail('full')
    if (!Number.isSafeInteger(wallet.balance + amount)) return fail('invalid')
    return state
  }
  function grant(id, amount) {
    if (viewing.has(key)) return fail('busy')
    const state = check(id, amount)
    if (!state.ok) return state
    const { wallet, revision } = state.value
    const balance = wallet.balance + amount
    const saved = store.commit({ balance, receipts: [...wallet.receipts, id] }, revision)
    return saved.ok ? ok(balance) : saved
  }
  // Resume the same transaction after an interrupted final write. The receipt
  // and balance are committed in one revision, which also clears pending.
  function recover() {
    const state = read()
    if (!state.ok) return state
    const { wallet, revision } = state.value
    if (!wallet.pending) return ok(wallet.balance)
    const { id, amount } = wallet.pending
    const balance = wallet.balance + amount
    if (!Number.isSafeInteger(balance)) return fail('invalid')
    const saved = store.commit({ balance, receipts: [...wallet.receipts, id] }, revision)
    return saved.ok ? ok(balance) : saved
  }
  async function watch(placement, id, amount) {
    if (viewing.has(key)) return fail('busy')
    const state = check(id, amount)
    if (!state.ok) return state
    viewing.add(key)
    try {
      const ad = await platform.showRewardedVideo(placement)
      if (!ad.ok) return ad
      if (!ad.value || ad.value.completed !== true) return fail('cancelled')
      const latest = check(id, amount)
      if (!latest.ok) return { ...latest, earned: { id, amount } }
      const { wallet, revision } = latest.value
      const receipt = store.commit({ ...wallet, pending: { id, amount } }, revision)
      const result = receipt.ok ? recover() : receipt
      // The caller can reconcile a verified view after storage failure with the same ID.
      return result.ok ? result : { ...result, earned: { id, amount } }
    } finally { viewing.delete(key) }
  }
  function daily(day, amount) {
    if (!Number.isSafeInteger(day) || day < 0) return fail('invalid')
    return grant('daily:' + day, amount)
  }
  return { read, grant, daily, watch, recover }
}
module.exports = { createRewards }
