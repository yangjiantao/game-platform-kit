'use strict'
const { createPlatform, ok, fail } = require('../../core/platform.js')
const { windowMetrics } = require('../../core/geometry.js')

function createMock({ data = new Map(), outcomes = [], overrides = {} } = {}) {
  const observers = new Set()
  let visible = true
  const queue = outcomes.slice()
  const bindings = {
    read(key) { return ok(data.has(key) ? data.get(key) : null) },
    write(key, value) {
      if (typeof value !== 'string') return fail('invalid')
      data.set(key, value)
      return ok()
    },
    windowInfo: () => windowMetrics({ windowWidth: 375, windowHeight: 812, pixelRatio: 2 }),
    onVisibility(fn) {
      observers.add(fn)
      return ok(() => observers.delete(fn))
    },
    showRewardedVideo() {
      if (!visible) return fail('unavailable')
      const next = queue.shift()
      return typeof next === 'boolean' ? ok({ completed: next }) : fail(next || 'unavailable')
    },
    ...overrides
  }
  const platform = createPlatform('mock', bindings, () => observers.clear())
  return { platform, data, setVisible(next) {
    if (visible === next) return
    visible = next
    for (const fn of observers) fn(next)
  } }
}
module.exports = { createMock }
