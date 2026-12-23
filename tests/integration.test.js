'use strict'
const assert = require('node:assert/strict')
const test = require('node:test')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const vm = require('node:vm')
const { capabilities } = require('..')
const { host } = require('./host')
const { plan } = require('../tools/plan')
const { build } = require('../tools/wechat')
const root = path.resolve(__dirname, '..')
test('all tasks resolve, cover every public operation and carry test expectations', () => {
  const tasks = plan().tasks
  const ids = tasks.map(t => t.id)
  assert.deepEqual(ids.slice().sort(), Object.keys(require('../ai/acceptance.json')).sort())
  assert.deepEqual([...new Set(tasks.flatMap(t => t.capabilities))].sort(), [...capabilities].sort())
  for (const task of tasks) {
    assert.ok(fs.existsSync(path.join(root, task.source)))
    assert.ok(task.expect && task.layers.length)
    assert.equal(task.status, 'unverified')
    for (const key of task.requires) assert.ok(ids.indexOf(key) < ids.indexOf(task.id))
  }
})
test('plans include prerequisites once, flag an unimplemented adapter and reject typos', () => {
  const result = plan(['ads', 'reward'], 'douyin')
  assert.equal(result.adapter, null)
  assert.deepEqual(result.tasks.map(t => t.id), ['life', 'save', 'reward', 'ads'])
  assert.throws(() => plan(['__proto__']))
})
test('copied example runs with an isolated host and cleans up only its own keys', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }))
  const dir = path.join(tmp, 'demo')
  assert.throws(() => build(dir, 'invalid'))
  build(dir)
  assert.throws(() => build(dir), /EEXIST/)
  assert.equal(require(path.join(dir, 'project.config.json')).setting.urlCheck, true)
  assert.equal(require('../package.json').license, 'MIT')
  assert.deepEqual(fs.readFileSync(path.join(dir, 'game/kit/LICENSE.txt')), fs.readFileSync(path.join(root, 'LICENSE')))
  const wx = host({
    createCanvas: () => ({ getContext: () => ({ scale() {}, fillRect() {}, fillText() {} }) }),
    getWindowInfo: () => ({ windowWidth: 320, windowHeight: 600, pixelRatio: 2 }),
    getLaunchOptionsSync: () => ({ scene: 1000 })
  })
  wx.removeStorageSync = key => wx.data.delete(key)
  wx.data.set('existing', 'keep')
  let report
  const entry = path.join(dir, 'game/game.js')
  vm.runInNewContext(fs.readFileSync(entry, 'utf8'), {
    wx, require: require('node:module').createRequire(entry),
    console: { log(name, json) { if (name === 'GPK_RESULT') report = JSON.parse(json) } }
  })
  assert.equal(report.checks.length, 18)
  assert.equal(report.passed, true)
  assert.deepEqual([...wx.data], [['existing', 'keep']])
})
test('open data drawing sorts numeric values and ignores results after clear', () => {
  let message, reply
  const rows = []
  const wx = {
    getSharedCanvas: () => ({ width: 300, height: 120, getContext: () => ({
      clearRect: () => { rows.length = 0 }, fillText: text => rows.push(text)
    }) }),
    onMessage: fn => { message = fn }, getFriendCloudStorage: args => { reply = args.success }
  }
  vm.runInNewContext(fs.readFileSync(path.join(root, 'templates/wechat/open-data/index.js'), 'utf8'), { wx })
  const data = [2, 10].map(value => ({ nickname: 'N', KVDataList: [{ key: 's', value: String(value) }] }))
  message({ action: 'open', key: 's' })
  reply({ data })
  assert.deepEqual(rows, ['1. N  10', '2. N  2'])
  message({ action: 'open', key: 's' })
  message({ action: 'clear' })
  reply({ data })
  assert.deepEqual(rows, [])
})

test('engine bridge accepts only declared JSON calls and replies asynchronously', async () => {
  const { createBridge } = require('../templates/engine/bridge')
  const { createMock } = require('..')
  const bridge = createBridge(createMock({ outcomes: [true] }).platform)
  assert.equal(bridge.version, 1)
  assert.equal(bridge.supports('read'), true)
  assert.equal(JSON.parse(bridge.call('dispose', '[]')).code, 'invalid')
  assert.equal(JSON.parse(bridge.call('read', '{}')).code, 'invalid')
  assert.ok(JSON.parse(bridge.call('write', '["key","payload"]')).ok)
  assert.equal(JSON.parse(bridge.call('read', '["key"]')).value, 'payload')
  const result = await new Promise(resolve => {
    assert.equal(bridge.request('showRewardedVideo', '["hint"]', resolve), true)
  })
  assert.deepEqual(JSON.parse(result), { ok: true, value: { completed: true } })
})
