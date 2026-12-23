'use strict'

// Bind this object to the global object seen by the engine, not the entire host.
// JSON-only allowlists exclude subscriptions, UI handles and arbitrary property access.
function createBridge(platform) {
  const sync = ['read', 'write', 'launch', 'windowInfo', 'share']
  const asyncKeys = ['network', 'keepAwake', 'vibrate', 'loadPackage', 'showRewardedVideo']
  const invalid = () => JSON.stringify({ ok: false, code: 'invalid' })
  function args(text) {
    const value = JSON.parse(text)
    if (!Array.isArray(value)) throw Error()
    return value
  }
  return Object.freeze({
    version: 1,
    supports(key) { return (sync.includes(key) || asyncKeys.includes(key)) && platform.supports(key) },
    call(key, text) {
      if (!sync.includes(key)) return invalid()
      try { return JSON.stringify(platform[key](...args(text))) } catch (_) { return invalid() }
    },
    request(key, text, reply) {
      if (!asyncKeys.includes(key) || typeof reply !== 'function') return false
      let input
      try { input = args(text) } catch (_) { return false }
      platform[key](...input).then(result => setTimeout(() => reply(JSON.stringify(result)), 0))
      return true
    }
  })
}
module.exports = { createBridge }
