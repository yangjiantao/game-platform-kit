'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { createWechat, createRewards, ok, fail } = require('..')
const { host, events } = require('./host')

test('native buffer, capsule and touches are scaled exactly once', () => {
  const wx = host(events('TouchStart', 'TouchMove', 'TouchCancel', 'TouchEnd'))
  wx.getWindowInfo = () => ({ windowWidth: 320, windowHeight: 640, pixelRatio: 3,
    safeArea: { top: 12, left: 0, right: 320, bottom: 612 } })
  wx.getMenuButtonBoundingClientRect = () => ({ bottom: 44 })
  const p = createWechat(wx)
  assert.deepEqual(p.windowInfo(), ok({ width: 320, height: 640, dpr: 3,
    bufferWidth: 960, bufferHeight: 1920, safe: { top: 44, left: 0, right: 320, bottom: 612 } }))
  const out = []
  p.onTouch(event => out.push(event))
  wx.emit('TouchStart', { changedTouches: [{ clientX: 20, clientY: 120, identifier: 0 }] })
  wx.emit('TouchCancel', {})
  assert.deepEqual(out, [{ type: 'start', touches: [], changed: [{ id: 0, x: 20, y: 120 }] },
    { type: 'cancel', touches: [], changed: [] }])
  p.dispose()
  assert.equal(wx.count('TouchStart'), 0)
})

function ads(opts = {}) {
  const slots = []
  const wx = host({ createRewardedVideoAd({ adUnitId }) {
    const ad = events('Error', 'Close')
    slots.push(Object.assign(ad, {
      adUnitId, load() {}, show() { ad.shown = true }, destroy() { ad.destroyed = true }
    }))
    return ad
  } })
  const p = createWechat(wx, { adUnits: { hint: 'demo' }, ...opts })
  return { wx, p, slots }
}
for (const [event, expected] of [
  [{ isEnded: true }, ok({ completed: true })],
  [{ isEnded: false }, ok({ completed: false })],
  [undefined, fail('unavailable')]
]) test('rewarded close ' + JSON.stringify(event), async () => {
  const { p, slots } = ads()
  const pending = p.showRewardedVideo('hint')
  await Promise.resolve()
  const ad = slots[0]
  assert.equal(ad.shown, true)
  ad.emit('Close', event)
  assert.deepEqual(await pending, expected)
  assert.equal(ad.destroyed, true)
  assert.equal(ad.count('Close'), 0)
})
test('overlapping placements and late callbacks cannot grant twice', async () => {
  const { wx, p, slots } = ads()
  const wallet = createRewards(p, 'ad')
  const result = wallet.watch('hint', 'id', 10)
  assert.deepEqual(await p.showRewardedVideo('hint'), fail('busy'))
  wx.emit('Hide')
  slots[0].emit('Close', { isEnded: true })
  slots[0].emit('Close', { isEnded: true })
  assert.deepEqual(await result, ok(10))
  assert.deepEqual(await p.showRewardedVideo('hint'), fail('unavailable'))
  wx.emit('Show')
  const next = wallet.watch('hint', 'id2', 10)
  await Promise.resolve()
  slots[0].emit('Close', { isEnded: true })
  slots[1].emit('Error', { errMsg: 'no inventory' })
  assert.deepEqual(await next, fail('failed'))
  assert.equal(wallet.read().value.wallet.balance, 10)
})
test('ad cancelled on hide during load, timeout and dispose all tear down', async () => {
  const { wx, p, slots } = ads({ adTimeoutMs: 12 })
  const start = p.showRewardedVideo('hint')
  wx.emit('Hide')
  assert.deepEqual(await start, fail('unavailable'))
  assert.equal(slots[0].shown, undefined)
  wx.emit('Show')
  assert.deepEqual(await p.showRewardedVideo('hint'), fail('timeout'))
  const last = p.showRewardedVideo('hint')
  p.dispose()
  assert.deepEqual(await last, fail('closed'))
  assert.ok(slots.every(s => s.destroyed))
})
test('native loop obeys user intent across interruptions and background', () => {
  const wx = host(events('AudioInterruptionBegin', 'AudioInterruptionEnd'))
  const trace = []
  wx.createInnerAudioContext = () => ({
    play() { trace.push('play') }, pause() { trace.push('pause') },
    stop() { trace.push('stop') }, destroy() { trace.push('destroy') }
  })
  const p = createWechat(wx)
  const sound = p.music('theme.mp3').value
  sound.setPlaying(true)
  wx.emit('AudioInterruptionBegin')
  wx.emit('Hide')
  wx.emit('AudioInterruptionEnd')
  wx.emit('Show')
  sound.setPlaying(false)
  wx.emit('Hide')
  wx.emit('Show')
  sound.stop()
  assert.equal(trace.filter(e => e === 'play').length, 2)
  assert.deepEqual(trace.slice(-2), ['stop', 'destroy'])
  assert.equal(sound.setPlaying(true).code, 'closed')
})
test('explicit share strips arbitrary fields, throttles and never confirms delivery', () => {
  const log = []
  const p = createWechat(host({ shareAppMessage: input => log.push(input) }),
    { cards: { win: { title: 'win', query: 'ignore' }, bad: { title: 'bad', imageUrl: 'unpaired' } } })
  assert.deepEqual(p.share('bad'), fail('invalid'))
  assert.deepEqual(p.share('win'), ok({ requested: true }))
  assert.deepEqual(p.share('win'), fail('busy'))
  assert.deepEqual(log, [{ title: 'win' }])
})
test('menu resolves current card and falls back if timeline fails', async () => {
  const wx = host(events('ShareAppMessage', 'ShareTimeline'))
  const menus = []
  wx.showShareMenu = ({ menus: m, success, fail }) => {
    menus.push(m); if (m.length > 1) fail({}); else success()
  }
  const p = createWechat(wx, { cards: { home: { title: 'Home' }, win: { title: 'Win' } } })
  let key = 'home'
  assert.deepEqual(await p.wechatMenu(() => key), ok({ timeline: false }))
  key = 'win'
  assert.deepEqual(wx.emit('ShareAppMessage'), [{ title: 'Win' }])
  assert.deepEqual(menus, [['shareAppMessage', 'shareTimeline'], ['shareAppMessage']])
  assert.equal(wx.count('ShareTimeline'), 0)
  p.dispose()
  assert.equal(wx.count('ShareAppMessage'), 0)
})
test('permission denial, cancellation, timeout, and missing added status stay distinct', async () => {
  const p = createWechat(host({
    requirePrivacyAuthorize({ fail }) { fail({ errMsg: 'user deny' }) },
    openCustomerServiceConversation({ fail }) { fail({ errMsg: 'cancel' }) },
    checkIsAddedToMyMiniProgram({ success }) { success({}) },
    login() {}
  }), { timeoutMs: 8 })
  assert.deepEqual(await p.wechatPrivacy(), fail('denied'))
  assert.deepEqual(await p.customerService(), fail('cancelled'))
  assert.deepEqual(await p.login(), fail('timeout'))
  assert.deepEqual(await p.wechatAdded(), fail('unavailable'))
})
test('button requires valid geometry and is retired on hide', () => {
  const taps = []
  const button = Object.assign(events('Tap'), { show() {}, hide() {}, destroy() { taps.push('destroy') } })
  const wx = host({ createGameClubButton: () => button })
  const p = createWechat(wx)
  assert.deepEqual(p.wechatButton('club', 'Open', {}), fail('invalid'))
  assert.deepEqual(p.wechatButton('profile', 'Open', {}), fail('unsupported'))
  const close = p.wechatButton('club', 'Open', { left: 0, top: 3, width: 16, height: 48 },
    () => taps.push('tap')).value
  button.emit('Tap')
  wx.emit('Hide'); button.emit('Tap'); close()
  assert.deepEqual(taps, ['tap', 'destroy'])
})
function pageHost() {
  const handlers = new Map()
  let count = 0
  const page = {
    on: (key, fn) => handlers.set(key, fn), off: key => handlers.delete(key),
    load() {}, show() { count++; handlers.get('show')() }, destroy() {}
  }
  const wx = host({ createPageManager: () => page })
  const p = createWechat(wx, { openlinks: { recommend: 'link' }, timeoutMs: 100 })
  return { p, wx, handlers, shown: () => count }
}
test('page opened once, hide after show is not a negative answer', async () => {
  const { p, wx, handlers, shown } = pageHost()
  const result = p.wechatPage('recommend')
  handlers.get('ready')()
  handlers.get('ready')()
  wx.emit('Hide')
  handlers.get('destroy')({})
  assert.deepEqual(await result, ok({ shown: true, recommended: null }))
  assert.equal(shown(), 1)
  assert.equal(handlers.size, 0)
})
test('background or new activity before ready cancels the invitation', async () => {
  for (const hidden of [true, false]) {
    const { p, wx, handlers, shown } = pageHost()
    const result = p.wechatPage('recommend', () => false)
    const late = handlers.get('ready')
    if (hidden) wx.emit('Hide')
    late()
    assert.deepEqual(await result, fail('cancelled'))
    assert.equal(shown(), 0)
  }
})
test('reporting rechecks consent and filters each payload', () => {
  const out = []
  let consent = false
  const p = createWechat(host({ reportEvent: (name, data) => out.push([name, data]) }),
    { events: { level_end: ['level'] }, consent: () => consent })
  assert.deepEqual(p.report('level_end', {}), fail('denied'))
  consent = true
  p.report('level_end', { level: 2, query: 'private' })
  assert.deepEqual(p.report('other', {}), fail('invalid'))
  consent = false
  p.report('level_end', { level: 1 })
  assert.deepEqual(out, [['level_end', { level: 2 }]])
})
test('cloud allowlist, friend key and clear message', async () => {
  const messages = []
  const wx = host({
    cloud: { callFunction({ name, data, success }) { success({ result: [name, data] }) } },
    setUserCloudStorage({ KVDataList, success }) { messages.push(KVDataList); success() },
    getOpenDataContext: () => ({ postMessage: msg => messages.push(msg) })
  })
  const p = createWechat(wx, { functions: { save: 'demo' } })
  assert.deepEqual(await p.wechatCloud('other', {}), fail('invalid'))
  assert.deepEqual(await p.wechatCloud('save', 5), ok(['demo', 5]))
  assert.deepEqual(await p.wechatFriendScore('stars', -1), fail('invalid'))
  await p.wechatFriendScore('stars', 3)
  p.wechatFriendView('clear', 'stars')
  assert.deepEqual(messages, [[{ key: 'stars', value: '3' }], { action: 'clear', key: 'stars' }])
})
test('device and network callbacks preserve options and release listeners', async () => {
  const wx = host(events('NetworkStatusChange'))
  const calls = []
  for (const name of ['setClipboardData', 'setKeepScreenOn', 'vibrateShort', 'loadSubpackage']) {
    wx[name] = ({ success, fail, ...options }) => { calls.push(options); success() }
  }
  wx.getNetworkType = ({ success }) => success({ networkType: 'wifi' })
  wx.login = ({ success }) => success({ code: 'short-lived' })
  const p = createWechat(wx)
  const off = p.onNetwork(item => calls.push(item)).value
  wx.emit('NetworkStatusChange', { networkType: 'none', isConnected: false })
  off()
  assert.equal(wx.count('NetworkStatusChange'), 0)
  assert.deepEqual(await p.network(), ok({ type: 'wifi', connected: true }))
  assert.deepEqual(await p.login(), ok('short-lived'))
  for (const r of await Promise.all([p.copy('hello'), p.keepAwake(true), p.vibrate(), p.loadPackage('game')])) {
    assert.deepEqual(r, ok())
  }
  assert.deepEqual(calls, [{ type: 'none', connected: false }, { data: 'hello' },
    { keepScreenOn: true }, { type: 'light' }, { name: 'game' }])
})

test('lifecycle registration failure retires dependent UI without disabling storage', () => {
  const wx = host({ onShow() { throw Error() }, createGameClubButton() {} })
  const p = createWechat(wx)
  assert.equal(p.supports('onVisibility'), false)
  assert.equal(p.supports('wechatButton'), false)
  assert.equal(wx.count('Hide'), 0)
  assert.deepEqual(p.write('key', 'text'), ok())
})
test('write followed by exception is an unknown result, never safe to blind retry', () => {
  const wx = host()
  wx.setStorageSync = (k, v) => { wx.data.set(k, v); throw Error() }
  const p = createWechat(wx)
  assert.deepEqual(p.write('a', 'b'), fail('uncertain'))
  assert.deepEqual(p.read('a'), ok('b'))
})

test('unconfigured cloud stays unsupported and cannot issue requests', async () => {
  const wx = host({ cloud: { callFunction() { assert.fail('must remain offline') } } })
  const p = createWechat(wx, require('../templates/wechat/config.js'))
  assert.equal(p.supports('wechatCloud'), false)
  assert.deepEqual(await p.wechatCloud('save', {}), fail('unsupported'))
})
test('dispose between shared-menu failure and fallback prevents a new host request', async () => {
  const wx = host(events('ShareAppMessage', 'ShareTimeline'))
  let attempts = 0
  wx.showShareMenu = ({ fail }) => { attempts++; fail({}) }
  const p = createWechat(wx, { cards: { home: { title: 'Test' } } })
  const pending = p.wechatMenu(() => 'home')
  p.dispose()
  assert.deepEqual(await pending, fail('closed'))
  assert.equal(attempts, 1)
})

test('missing network type never implies a connection', async () => {
  let value
  const p = createWechat(host({ getNetworkType({ success }) { success(value) } }))
  for (value of [null, undefined, {}, { networkType: false }, { networkType: '  ' }]) {
    assert.deepEqual(await p.network(), fail('unavailable'))
  }
  value = { networkType: 'none' }
  assert.deepEqual(await p.network(), ok({ type: 'none', connected: false }))
})

test('incomplete network change events do not trigger reconnect handling', () => {
  const wx = host(events('NetworkStatusChange'))
  const p = createWechat(wx)
  const received = []
  const off = p.onNetwork(item => received.push(item)).value
  for (const payload of [{}, { isConnected: true }, { networkType: 'wifi' }, null,
    { networkType: 'wifi', isConnected: true }]) wx.emit('NetworkStatusChange', payload)
  assert.deepEqual(received, [{ type: 'wifi', connected: true }])
  off()
  assert.equal(wx.count('NetworkStatusChange'), 0)
})
