'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const { ok, fail, createSave, createWechat, createMock, createRewards, syncSnapshot,
  mergeStars, invitation, createPlatform, capabilities } = require('..')
const { host } = require('./host')

for (const create of [
  () => createMock(), () => {
    const wx = host()
    return { data: wx.data, platform: createWechat(wx), emit: v => wx.emit(v ? 'Show' : 'Hide') }
  }
]) {
  const { platform: probe } = create()
  const tag = probe.name
  probe.dispose()
  test(tag + ' | absent capabilities never silently succeed', async () => {
    const { platform: p } = create()
    for (const key of capabilities) {
      if (!p.supports(key)) assert.deepEqual(await p[key](), fail('unsupported'))
    }
    assert.equal(p.supports('toString'), false)
    p.dispose()
    p.dispose()
    for (const key of capabilities) {
      assert.equal(p.supports(key), false)
      assert.deepEqual(await p[key](), fail('closed'))
    }
  })
  test(tag + ' | two generations and an outdated writer', () => {
    const { platform: p, data } = create()
    const s = createSave(p, 'guest')
    assert.deepEqual(s.load().value, { revision: 0, value: null, damaged: false })
    assert.deepEqual(s.commit(0, 0), ok(1))
    assert.deepEqual(s.commit(10, 1), ok(2))
    assert.deepEqual(s.commit(42, 1), fail('conflict'))
    assert.equal(createSave(p, 'guest').load().value.value, 10)
    assert.equal(data.size, 2)
    assert.equal(createSave(p, 'account').load().value.value, null)
  })
  test(tag + ' | damaged newest record needs explicit repair', () => {
    const { platform: p, data } = create()
    const store = createSave(p, 'game')
    store.commit({ n: 1 }, 0)
    store.commit({ n: 2 }, 1)
    data.set('game:B', data.get('game:B').replace(':2}', ':3}'))
    assert.deepEqual(store.load().value, { revision: 1, value: { n: 1 }, damaged: true })
    assert.deepEqual(store.commit({ n: 3 }, 1), fail('corrupt'))
    assert.deepEqual(store.commit({ n: 3 }, 1, { repair: true }), ok(2))
    assert.equal(store.load().value.damaged, false)
  })
  test(tag + ' | dual corruption is never a fresh start', () => {
    const { platform: p, data } = create()
    data.set('g:A', '')
    data.set('g:B', 'malformed')
    const s = createSave(p, 'g')
    assert.deepEqual(s.load(), fail('corrupt'))
    assert.deepEqual(s.commit(3, 0, { repair: true }), fail('corrupt'))
    assert.equal(data.get('g:A'), '')
  })
  test(tag + ' | incompatible version blocks all writes', () => {
    const { platform: p } = create()
    createSave(p, 'g', { schema: 2 }).commit(7, 0)
    const old = createSave(p, 'g')
    assert.deepEqual(old.load(), fail('schema'))
    assert.deepEqual(old.commit(0, 0), fail('schema'))
  })
  test(tag + ' | reward ledger survives a new instance, stops at capacity', () => {
    const { platform: p } = create()
    assert.deepEqual(createRewards(p, 'r').daily(1, 3), ok(3))
    const wallet = createRewards(p, 'r', { limit: 2 })
    assert.deepEqual(wallet.daily(1, 3), fail('duplicate'))
    assert.deepEqual(wallet.grant('x', -1), fail('invalid'))
    assert.deepEqual(wallet.grant('x', 2), ok(5))
    assert.deepEqual(wallet.daily(2, 3), fail('full'))
    assert.deepEqual(wallet.read().value.wallet, { balance: 5, receipts: ['daily:1', 'x'] })
  })
  test(tag + ' | visibility transitions and disposal', () => {
    const controller = create()
    const p = controller.platform
    const log = []
    const stop = p.onVisibility(value => log.push(value)).value
    const emit = controller.setVisible || controller.emit
    emit(false); emit(false); emit(true); stop(); emit(false)
    assert.deepEqual(log, [false, true])
  })
}

test('adapter exceptions are sanitized and missing bindings fail closed', async () => {
  const p = createPlatform('test', { login() { throw Error('access denied, private detail') }, read() {} })
  assert.deepEqual(await p.login(), fail('denied'))
  assert.deepEqual(p.read('a'), fail('failed'))
})
test('failed listing and mismatched read-back cannot commit', () => {
  const wx = host()
  const store = createSave(createWechat(wx), 'slot')
  const list = wx.getStorageInfoSync
  wx.getStorageInfoSync = () => { throw Error('unreadable') }
  assert.deepEqual(store.commit(1, 0), fail('failed'))
  assert.equal(wx.data.size, 0)
  wx.getStorageInfoSync = list
  wx.setStorageSync = () => {}
  assert.deepEqual(store.commit(1, 0), fail('uncertain'))
})
test('validation applies after serialization', () => {
  const s = createSave(createMock().platform, 'score', { validate: Number.isSafeInteger })
  assert.deepEqual(s.commit(NaN, 0), fail('invalid'))
  assert.deepEqual(s.commit(12, 0), ok(1))
})
test('one wallet handles incomplete and overlapping views', async () => {
  const { platform } = createMock({ outcomes: [false, true] })
  const wallet = createRewards(platform, 'w')
  assert.deepEqual(await wallet.watch('hint', 'one', 1), fail('cancelled'))
  const pending = wallet.watch('hint', 'two', 2)
  assert.deepEqual(await wallet.watch('hint', 'three', 3), fail('busy'))
  assert.deepEqual(await pending, ok(2))
  assert.deepEqual(await wallet.watch('hint', 'two', 2), fail('duplicate'))
})
test('after a verified view a failed write returns the same recoverable ID', async () => {
  const { platform } = createMock({ outcomes: [true], overrides: { write: () => fail('failed') } })
  const wallet = createRewards(platform, 'w')
  assert.deepEqual(await wallet.watch('hint', 'v1', 2),
    { ok: false, code: 'failed', earned: { id: 'v1', amount: 2 } })
  assert.equal(wallet.read().value.wallet.balance, 0)
})
test('a lost reply is reconciled with one read and no second write', async () => {
  const request = { revision: 5, operation: 'op', value: 7 }
  const receipt = { revision: 6, operation: 'op' }
  let writes = 0
  const result = await syncSnapshot({
    write(input) { writes++; assert.deepEqual(input, request); throw Error('lost') },
    read: () => ok(receipt)
  }, request, () => true)
  assert.deepEqual(result, ok(receipt))
  assert.equal(writes, 1)
})
test('cloud write distinguishes conflicts, unknown state, stale session', async () => {
  const input = { revision: 2, operation: 'a', value: 3 }
  const remote = { write: () => fail('timeout'), read: () => ok({ revision: 3, operation: 'b' }) }
  assert.deepEqual(await syncSnapshot(remote, input, () => true), fail('conflict'))
  remote.read = () => fail('timeout')
  assert.deepEqual(await syncSnapshot(remote, input, () => true), fail('uncertain'))
  let account = 1
  remote.write = () => { account++; return ok({ revision: 3, operation: 'a' }) }
  assert.deepEqual(await syncSnapshot(remote, input, () => account === 1), fail('cancelled'))
})
test('level bests merge without inflating the total', () => {
  const a = { first: 1, second: 2 }
  const merged = mergeStars(a, { second: 3, third: 1 })
  assert.equal(merged.total, 5)
  assert.deepEqual(mergeStars(merged.levels, a), merged)
  assert.throws(() => mergeStars({ first: 4 }, {}), RangeError)
})
test('manual invites bypass caps, never override confirmed state or blockers', () => {
  const state = { last: 20, count: 1, confirmed: false }
  const policy = { progress: 3, minimum: 3, limit: 2, cooldown: 10, now: 30 }
  assert.equal(invitation(state, { ...policy, now: 29 }), null)
  assert.deepEqual(invitation(state, policy), { last: 30, count: 2, confirmed: false })
  policy.manual = true
  assert.deepEqual(invitation(state, { ...policy, limit: 0 }), state)
  assert.equal(invitation(state, { ...policy, blocked: true }), null)
  assert.equal(invitation({ ...state, confirmed: true }, policy), null)
})

test('a persisted ad receipt survives interruption before balance commit and settles once', async () => {
  const data = new Map()
  let n = 0
  const mock = createMock({ data, outcomes: [true], overrides: {
    write(key, value) {
      if (++n === 2) return fail('uncertain')
      data.set(key, value)
      return ok()
    }
  } })
  const wallet = createRewards(mock.platform, 'wallet')
  const incomplete = await wallet.watch('hint', 'video', 3)
  assert.deepEqual(incomplete, { ok: false, code: 'uncertain', earned: { id: 'video', amount: 3 } })
  assert.deepEqual(wallet.daily(42, 5), fail('busy'))
  const restart = createRewards(createMock({ data }).platform, 'wallet')
  assert.deepEqual(restart.recover(), ok(3))
  assert.deepEqual(restart.recover(), ok(3))
  assert.deepEqual(restart.grant('video', 3), fail('duplicate'))
  assert.equal(restart.read().value.wallet.balance, 3)
})

test('startup retries only unfinished work and refuses a second tap', async () => {
  const { createStartup } = require('..')
  const log = []
  let offline = true
  const startup = createStartup([
    { name: 'local', run: () => { log.push('local'); return ok() } },
    { name: 'assets', run: () => { log.push('assets'); return offline ? fail('timeout') : ok() } }
  ], status => log.push(status.completed))
  const one = startup.run()
  assert.deepEqual(await startup.run(), fail('busy'))
  assert.deepEqual(await one, fail('timeout'))
  assert.deepEqual(startup.status(), { completed: 1, total: 2, next: 'assets' })
  offline = false
  assert.deepEqual(await startup.run(), ok())
  assert.deepEqual(log, ['local', 1, 'assets', 'assets', 2])
})

test('watch reserves the last receipt across handles for the same wallet only', async () => {
  const { platform } = createMock({ outcomes: [true] })
  const wallet = createRewards(platform, 'limited', { limit: 1 })
  const second = createRewards(platform, 'limited', { limit: 1 })
  const pending = wallet.watch('hint', 'video', 5)
  const during = [wallet.daily(4, 1), second.grant('other', 2), await second.watch('hint', 'other', 2)]
  assert.deepEqual(during, [fail('busy'), fail('busy'), fail('busy')])
  assert.deepEqual(await pending, ok(5))
  assert.deepEqual(second.read().value.wallet, { balance: 5, receipts: ['video'] })
  assert.deepEqual(second.daily(4, 1), fail('full'))
})

test('other namespaces remain usable and the ad lock is released on failure or skip', async () => {
  const { platform } = createMock({ outcomes: ['timeout', false] })
  const wallet = createRewards(platform, 'coins')
  const other = createRewards(platform, 'stars')
  const timeout = wallet.watch('hint', 'a', 2)
  assert.deepEqual(other.daily(2, 3), ok(3))
  assert.deepEqual(await timeout, fail('timeout'))
  assert.deepEqual(wallet.grant('x', 2), ok(2))
  assert.deepEqual(await wallet.watch('hint', 'b', 1), fail('cancelled'))
  assert.deepEqual(wallet.daily(2, 3), ok(5))
})

for (const slot of ['A', 'B']) {
  test('a missing ' + slot + ' slot after rotation blocks writes across restarts', () => {
    const { platform, data } = createMock()
    const s = createSave(platform, 'rotated')
    for (let n = 1; n <= 3; n++) assert.deepEqual(s.commit(n, n - 1), ok(n))
    data.delete('rotated:' + slot)
    const fresh = createSave(platform, 'rotated')
    const revision = slot === 'A' ? 2 : 3
    assert.deepEqual(fresh.load(), ok({ revision, value: revision, damaged: true }))
    assert.deepEqual(fresh.commit(7, revision), fail('corrupt'))
    assert.equal(data.size, 1)
    assert.deepEqual(fresh.commit(7, revision, { repair: true }), ok(revision + 1))
    assert.equal(fresh.load().value.damaged, false)
  })
}
test('only the first slot is normal until a second slot has been observed', () => {
  const { platform, data } = createMock()
  const s = createSave(platform, 'first')
  assert.deepEqual(s.commit('one', 0), ok(1))
  assert.equal(createSave(platform, 'first').load().value.damaged, false)
  assert.deepEqual(s.commit('two', 1), ok(2))
  data.delete('first:B')
  assert.deepEqual(s.commit('obsolete', 1), fail('corrupt'))
  data.delete('first:A')
  assert.deepEqual(s.commit('reset', 0), fail('corrupt'))
})
test('a missing reward generation cannot be replayed as a new grant', () => {
  const { platform, data } = createMock()
  const wallet = createRewards(platform, 'daily')
  for (let day = 1; day <= 3; day++) assert.deepEqual(wallet.daily(day, 1), ok(day))
  data.delete('daily:A')
  assert.deepEqual(createRewards(platform, 'daily').daily(3, 1), fail('corrupt'))
})
