'use strict'
const { createWechat } = require('./kit/platforms/wechat/index.js')
const { createSave } = require('./kit/features/save.js')
const { createRewards } = require('./kit/features/rewards.js')
const platform = createWechat(wx, require('./config.js'))
const canvas = wx.createCanvas()
const info = platform.windowInfo()
const checks = []
function check(name, passed) {
  checks.push({ name, passed: passed === true })
}
check('window', info.ok && info.value.safe.bottom > info.value.safe.top)
check('dpr', info.ok && info.value.bufferWidth === Math.round(info.value.width * info.value.dpr))
check('launch', platform.launch().ok)
check('noAdConfig', !platform.supports('showRewardedVideo'))
const visibility = platform.onVisibility(() => {})
check('lifecycle', visibility.ok)
if (visibility.ok) visibility.value()
const key = 'gpk:isolated:probe:' + Date.now() + ':' + Math.random().toString(36).slice(2)
try {
  const save = createSave(platform, key)
  const first = save.load()
  check('missing', first.ok && first.value.value === null)
  check('A', save.commit({ count: 1 }, 0).ok)
  check('B', save.commit({ count: 2 }, 1).ok)
  const newer = createSave(platform, key).load()
  check('readback', newer.ok && newer.value.value.count === 2)
  check('stale', save.commit({ count: 0 }, 0).code === 'conflict')
  check('rotate', save.commit({ count: 3 }, 2).ok)
  wx.removeStorageSync(key + ':A')
  const fallback = createSave(platform, key)
  const prior = fallback.load()
  check('missingSlot', prior.ok && prior.value.damaged && prior.value.value.count === 2)
  check('protected', fallback.commit({ count: 0 }, 2).code === 'corrupt')
  check('repair', fallback.commit({ count: 3 }, 2, { repair: true }).ok)
  const wallet = createRewards(platform, key + ':coins')
  check('daily', wallet.daily(1, 3).value === 3)
  check('replay', createRewards(platform, key + ':coins').daily(1, 3).code === 'duplicate')
} finally {
  for (const suffix of [':A', ':B', ':coins:A']) wx.removeStorageSync(key + suffix)
}
check('cleanup', [':A', ':B', ':coins:A'].every(suffix => platform.read(key + suffix).value === null))
platform.dispose()
check('disposed', platform.read(key).code === 'closed')
const report = { checks, passed: checks.every(item => item.passed) }
console.log('GPK_RESULT', JSON.stringify(report))
if (info.ok) {
  const { bufferWidth, bufferHeight, dpr, width, height, safe } = info.value
  canvas.width = bufferWidth
  canvas.height = bufferHeight
  const ctx = canvas.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.fillStyle = '#f2f6f4'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#114538'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText('Game Platform Kit', safe.left + 18, safe.top + 40)
  ctx.font = '16px sans-serif'
  const step = Math.min(28, (safe.bottom - safe.top - 84) / checks.length)
  checks.forEach(({ name, passed }, i) => {
    ctx.fillStyle = passed ? '#216453' : '#ac3328'
    ctx.fillText((passed ? 'PASS   ' : 'FAIL   ') + name, safe.left + 18, safe.top + 78 + step * i)
  })
}
