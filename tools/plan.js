'use strict'
const tasks = require('../ai/adaptation.json')
const checks = require('../ai/acceptance.json')
function plan(ids = [], target = 'wechat') {
  const result = new Map()
  const stack = new Set()
  function visit(id) {
    if (!Object.hasOwn(tasks, id)) throw Error('Unknown task: ' + id)
    if (stack.has(id)) throw Error('Circular prerequisite: ' + id)
    if (result.has(id)) return
    stack.add(id)
    const task = tasks[id]
    for (const dep of task.requires) visit(dep)
    stack.delete(id)
    result.set(id, { id, ...task, ...checks[id], status: 'unverified', evidence: [] })
  }
  for (const id of ids.length ? ids : Object.keys(tasks)) visit(id)
  return { target, adapter: ['wechat', 'mock'].includes(target) ? target : null,
    reference: 'wechat', tasks: [...result.values()] }
}
if (require.main === module) {
  const [target, ...ids] = process.argv.slice(2)
  console.log(JSON.stringify(plan(ids, target), null, 2))
}
module.exports = { plan }
