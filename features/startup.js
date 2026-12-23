'use strict'
const { ok, fail } = require('../core/platform.js')

// Run stages in order, retaining progress only for completed stages.
// Retry starts at the first unfinished stage. Make each stage idempotent.
function createStartup(steps, observe = () => {}) {
  if (!Array.isArray(steps) || !steps.length || steps.some(step =>
    !step || typeof step.run !== 'function' || !step.name)) throw new TypeError('Invalid stages')
  const stages = steps.slice()
  let completed = 0
  let busy = false
  const status = () => ({
    completed, total: stages.length,
    next: completed === stages.length ? null : stages[completed].name
  })
  async function run() {
    if (busy) return fail('busy')
    busy = true
    try {
      while (completed < stages.length) {
        const result = await stages[completed].run()
        if (!result || result.ok !== true) return result && result.ok === false ? result : fail('failed')
        completed++
        try { observe(status()) } catch (_) { /* diagnostics do not gate startup */ }
      }
      return ok()
    } catch (_) { return fail('failed') }
    finally { busy = false }
  }
  return { run, status }
}
module.exports = { createStartup }
