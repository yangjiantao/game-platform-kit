'use strict'
const { createPlatform, ok, fail, own } = require('../../core/platform.js')
const { lifetime, attempt } = require('../../core/runtime.js')
const { windowMetrics } = require('../../core/geometry.js')
const { media } = require('./media.js')
const { social } = require('./social.js')

function hasNetworkType(state) {
  return state && typeof state.networkType === 'string' && state.networkType.trim().length > 0
}

function createWechat(wx, config = {}) {
  if (!wx) throw new TypeError('Pass the host explicitly')
  const ops = {}
  const life = lifetime()
  const timeout = config.timeoutMs || 10000
  const has = (...keys) => keys.every(key => typeof wx[key] === 'function')
  const call = (name, options, map) => life.call(wx, name, options, timeout, map)
  const observers = new Set()
  let front = true
  const visible = () => front
  function visibility(fn) {
    observers.add(fn)
    return life.track(() => observers.delete(fn))
  }
  function update(next) {
    if (front === next) return
    front = next
    for (const fn of observers) attempt(() => fn(next))
  }
  if (has('onShow', 'onHide')) {
    attempt(() => {
      life.listen(wx, { onHide: () => update(false), onShow: () => update(true) })
      ops.onVisibility = fn => ok(visibility(fn))
    })
  }

  if (has('getStorageInfoSync', 'getStorageSync')) {
    ops.read = key => {
      const { keys } = wx.getStorageInfoSync()
      if (!Array.isArray(keys)) return fail('failed')
      if (!keys.includes(key)) return ok(null)
      const value = wx.getStorageSync(key)
      return typeof value === 'string' ? ok(value) : fail('failed')
    }
    if (has('setStorageSync')) ops.write = (key, value) => {
      if (typeof value !== 'string') return fail('invalid')
      try {
        wx.setStorageSync(key, value)
        const check = ops.read(key)
        return check.ok && check.value === value ? ok() : fail('uncertain')
      } catch (_) { return fail('uncertain') }
    }
  }
  if (has('getWindowInfo') || has('getSystemInfoSync')) ops.windowInfo = () => {
    let info, menu
    attempt(() => { info = wx.getWindowInfo() })
    attempt(() => { menu = wx.getMenuButtonBoundingClientRect() })
    return windowMetrics(info || wx.getSystemInfoSync(), menu)
  }
  if (has('getLaunchOptionsSync')) ops.launch = () => {
    const value = wx.getLaunchOptionsSync()
    return ok({ scene: value.scene, query: value.query || {} })
  }
  const touchNames = ['Start', 'Move', 'End', 'Cancel']
  if (has(...touchNames.map(name => 'onTouch' + name))) ops.onTouch = fn => {
    const events = {}
    const points = items => Array.from(items || [], point => ({
      id: point.identifier, x: point.clientX, y: point.clientY
    }))
    for (const name of touchNames) events['onTouch' + name] = event => {
      if (visible()) fn({ type: name.toLowerCase(), touches: points(event.touches),
        changed: points(event.changedTouches) })
    }
    return ok(life.listen(wx, events))
  }
  if (has('onNetworkStatusChange')) ops.onNetwork = fn => ok(life.listen(wx, {
    onNetworkStatusChange(state) {
      if (!hasNetworkType(state) || typeof state.isConnected !== 'boolean') return
      fn({ connected: state.isConnected, type: state.networkType })
    }
  }))
  if (has('getNetworkType')) ops.network = () => call('getNetworkType', {}, state => {
    if (!hasNetworkType(state)) return fail('unavailable')
    return ok({ connected: state.networkType !== 'none', type: state.networkType })
  })
  if (has('login')) ops.login = () => call('login', {}, r =>
    typeof r.code === 'string' && r.code ? ok(r.code) : fail('unavailable'))
  if (has('vibrateShort')) ops.vibrate = () => call('vibrateShort', { type: 'light' })
  if (has('setKeepScreenOn')) ops.keepAwake = enabled => call('setKeepScreenOn', { keepScreenOn: enabled })
  if (has('setClipboardData')) ops.copy = data => call('setClipboardData', { data })
  if (has('loadSubpackage')) ops.loadPackage = name => call('loadSubpackage', { name })
  if (has('openCustomerServiceConversation')) ops.customerService = () =>
    visible() ? call('openCustomerServiceConversation', {}) : fail('unavailable')
  if (has('checkIsAddedToMyMiniProgram')) ops.wechatAdded = () =>
    call('checkIsAddedToMyMiniProgram', {}, r => typeof r.added === 'boolean' ? ok(r.added) : fail('unavailable'))
  if (has('requirePrivacyAuthorize')) ops.wechatPrivacy = () => call('requirePrivacyAuthorize', {})

  if (has('reportEvent') && config.events && typeof config.consent === 'function') {
    ops.report = (event, fields) => {
      if (config.consent() !== true) return fail('denied')
      if (!own(config.events, event) || !Array.isArray(config.events[event])) return fail('invalid')
      const clean = {}
      for (const key of config.events[event]) {
        if (!own(fields, key)) continue
        const value = fields[key]
        if (typeof value === 'boolean' || Number.isFinite(value) ||
          (typeof value === 'string' && value.length <= 64)) clean[key] = value
      }
      wx.reportEvent(event, clean)
      return ok()
    }
  }
  if (has('setUserCloudStorage')) ops.wechatFriendScore = (key, score) =>
    Number.isSafeInteger(score) && score >= 0
      ? call('setUserCloudStorage', { KVDataList: [{ key, value: String(score) }] })
      : fail('invalid')
  if (has('getOpenDataContext')) ops.wechatFriendView = (action, key) => {
    if (!['open', 'clear'].includes(action)) return fail('invalid')
    wx.getOpenDataContext().postMessage({ action, key })
    return ok()
  }
  // The application owns cloud.init and the mapping of environments to functions.
  if (config.functions && Object.values(config.functions).some(Boolean) &&
      wx.cloud && typeof wx.cloud.callFunction === 'function') {
    ops.wechatCloud = (key, data) => {
      if (!own(config.functions, key) || !config.functions[key]) return fail('invalid')
      return life.call(wx.cloud, 'callFunction', { name: config.functions[key], data },
        timeout, r => ok(r.result))
    }
  }
  const context = { wx, config, has, life, timeout, visible, visibility }
  media(context, ops)
  social(context, ops)
  return createPlatform('wechat', ops, life.dispose)
}
module.exports = { createWechat }
