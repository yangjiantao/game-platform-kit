'use strict'
const { ok, fail } = require('../core/platform.js')

// Detect accidental corruption of a serialized JS string. This is not authentication.
function checksum(text) {
  let n = 2166136261
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619)
  return n >>> 0
}
function createSave(platform, key, { schema = 1, validate = () => true } = {}) {
  if (!key || typeof key !== 'string' || !Number.isSafeInteger(schema) || schema < 1) {
    throw new TypeError('Provide a namespace and positive schema')
  }
  const slots = [key + ':A', key + ':B']
  // A fresh save starts with A alone. After the second commit both slots must exist.
  let knownRevision = 0
  function scan() {
    let missing = false
    let latest = null
    let damaged = false
    for (const slot of slots) {
      const read = platform.read(slot)
      if (!read.ok) return read
      if (read.value === null) {
        missing = true
        continue
      }
      try {
        const { body, check } = JSON.parse(read.value)
        if (typeof body !== 'string' || checksum(body) !== check) throw Error()
        const record = JSON.parse(body)
        if (record.schema !== schema) return fail('schema')
        const { revision, value } = record
        if (!Number.isSafeInteger(revision) || revision < 1 || value == null || !validate(value)) throw Error()
        if (latest && latest.revision === revision) return fail('conflict')
        if (!latest || latest.revision < revision) latest = { slot, revision, value }
      } catch (_) { damaged = true }
    }
    if (!latest && (damaged || knownRevision > 0)) return fail('corrupt')
    if (latest) knownRevision = Math.max(knownRevision, latest.revision)
    if (missing && knownRevision > 1) damaged = true
    return ok({ latest, damaged })
  }
  function load() {
    const result = scan()
    if (!result.ok) return result
    const { latest, damaged } = result.value
    return ok({ revision: latest ? latest.revision : 0, value: latest ? latest.value : null, damaged })
  }
  function commit(value, expected, { repair = false } = {}) {
    const result = scan()
    if (!result.ok) return result
    const { latest, damaged } = result.value
    if (damaged && !repair) return fail('corrupt')
    if ((latest ? latest.revision : 0) !== expected) return fail('conflict')
    const revision = expected + 1
    if (!Number.isSafeInteger(revision)) return fail('invalid')
    const next = latest && latest.slot === slots[0] ? slots[1] : slots[0]
    let text
    try {
      const body = JSON.stringify({ schema, revision, value })
      const parsed = JSON.parse(body).value
      if (parsed == null || !validate(parsed)) return fail('invalid')
      text = JSON.stringify({ body, check: checksum(body) })
    } catch (_) { return fail('invalid') }
    const resultWrite = platform.write(next, text)
    if (!resultWrite.ok) return resultWrite
    const check = platform.read(next)
    if (!check.ok || check.value !== text) return fail('uncertain')
    knownRevision = revision
    return ok(revision)
  }
  return { load, commit }
}
module.exports = { createSave }
