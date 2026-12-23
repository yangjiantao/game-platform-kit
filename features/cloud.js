'use strict'
const { ok, fail } = require('../core/platform.js')

// The server must compare the revision and store the operation ID atomically.
// No blind second write after an unknown response.
async function syncSnapshot(remote, { revision, operation, value }, current) {
  if (!operation || typeof operation !== 'string' || !Number.isSafeInteger(revision) ||
      revision < 0 || revision >= Number.MAX_SAFE_INTEGER || value == null) return fail('invalid')
  if (!current()) return fail('cancelled')
  const matches = item => item && item.operation === operation && item.revision === revision + 1
  let result
  try { result = await remote.write({ revision, operation, value }) } catch (_) {}
  if (!current()) return fail('cancelled')
  if (result && result.ok && matches(result.value)) return ok(result.value)
  if (result && !result.ok && ['invalid', 'unsupported', 'denied'].includes(result.code)) return result
  let latest
  try { latest = await remote.read() } catch (_) {}
  if (!current()) return fail('cancelled')
  if (!latest || !latest.ok) return fail('uncertain')
  if (matches(latest.value)) return ok(latest.value)
  if (latest.value && Number.isSafeInteger(latest.value.revision) && latest.value.revision > revision) {
    return fail('conflict')
  }
  return fail('uncertain')
}
module.exports = { syncSnapshot }
