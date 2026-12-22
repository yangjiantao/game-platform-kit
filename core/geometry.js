'use strict'
const { ok, fail } = require('./platform.js')
function windowMetrics(info, menu) {
  const { windowWidth: width, windowHeight: height, pixelRatio } = info
  if (![width, height].every(n => Number.isFinite(n) && n > 0)) return fail('unavailable')
  const dpr = Number.isFinite(pixelRatio) && pixelRatio > 0 ? pixelRatio : 1
  const area = info.safeArea || {}
  const valid = (n, max) => Number.isFinite(n) && n >= 0 && n <= max
  const top = Math.max(valid(area.top, height) ? area.top : 0,
    menu && valid(menu.bottom, height) ? menu.bottom : 0)
  const bottom = valid(area.bottom, height) ? area.bottom : height
  const left = valid(area.left, width) ? area.left : 0
  const right = valid(area.right, width) ? area.right : width
  if (right <= left || bottom <= top) return fail('unavailable')
  return ok({ width, height, dpr, bufferWidth: Math.round(width * dpr),
    bufferHeight: Math.round(height * dpr), safe: { top, left, bottom, right } })
}
module.exports = { windowMetrics }
