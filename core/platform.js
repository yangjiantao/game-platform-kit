'use strict'

// Operations are optional. Adapters supply only working bindings, never success stubs.
const sync = [
  'read', 'write', 'windowInfo', 'launch', 'onVisibility', 'onTouch', 'onNetwork',
  'music', 'share', 'report', 'wechatButton', 'wechatFriendView'
]
const asyncOps = [
  'login', 'vibrate', 'keepAwake', 'copy', 'network', 'loadPackage',
  'showRewardedVideo', 'customerService', 'wechatAdded', 'wechatPrivacy',
  'wechatMenu', 'wechatPage', 'wechatFriendScore', 'wechatCloud'
]
const capabilities = Object.freeze(sync.concat(asyncOps))
const ok = value => ({ ok: true, value })
const fail = code => ({ ok: false, code })
const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key)
function failure(error) {
  const text = String(error && (error.errMsg || error.message || error))
  if (/cancel/i.test(text)) return fail('cancelled')
  if (/deny|denied|refus|not authorized/i.test(text)) return fail('denied')
  if (/timeout/i.test(text)) return fail('timeout')
  return fail('failed')
}

function createPlatform(name, bindings, cleanup = () => {}) {
  let closed = false
  const supports = key => !closed && capabilities.includes(key) &&
    own(bindings, key) && typeof bindings[key] === 'function'
  const platform = { name, supports, dispose() {
    if (closed) return
    closed = true
    cleanup()
  } }
  for (const key of capabilities) {
    const invoke = args => {
      if (closed) return fail('closed')
      if (!supports(key)) return fail('unsupported')
      return bindings[key](...args)
    }
    const check = result => closed ? fail('closed')
      : result && typeof result.ok === 'boolean' ? result : fail('failed')
    platform[key] = sync.includes(key)
      ? (...args) => {
        try { return check(invoke(args)) } catch (e) { return failure(e) }
      }
      : async (...args) => {
        try { return check(await invoke(args)) } catch (e) { return failure(e) }
      }
  }
  return Object.freeze(platform)
}
module.exports = { createPlatform, capabilities, ok, fail, failure, own }
