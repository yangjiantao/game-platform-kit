'use strict'
function events(...names) {
  const lists = {}
  const api = {
    emit(name, value) { return Array.from(lists[name], callback => callback(value)) },
    count(name) { return lists[name].size }
  }
  for (const name of names) {
    lists[name] = new Set()
    api['on' + name] = fn => lists[name].add(fn)
    api['off' + name] = fn => lists[name].delete(fn)
  }
  return api
}
function host(extra = {}) {
  const data = new Map()
  const base = events('Show', 'Hide')
  const { emit, count, ...methods } = extra
  return Object.assign({}, base, {
    emit(name, value) { return ['Show', 'Hide'].includes(name) ? base.emit(name, value) : emit(name, value) },
    count(name) { return ['Show', 'Hide'].includes(name) ? base.count(name) : count(name) },
    data,
    getStorageInfoSync: () => ({ keys: Array.from(data.keys()) }),
    getStorageSync: key => data.get(key),
    setStorageSync: (key, value) => data.set(key, value)
  }, methods)
}
module.exports = { host, events }
