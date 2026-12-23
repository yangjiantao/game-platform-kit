'use strict'
const { ok, fail, failure } = require('./platform.js')

function attempt(fn) {
  try { fn() } catch (_) { /* cleanup is best effort */ }
}

function lifetime() {
  const tasks = new Set()
  let disposed = false
  function track(fn) {
    function stop() {
      if (tasks.delete(stop)) attempt(fn)
    }
    tasks.add(stop)
    if (disposed) stop()
    return stop
  }
  function dispose() {
    disposed = true
    for (const stop of Array.from(tasks).reverse()) stop()
  }
  function listen(host, events) {
    if (disposed) throw Error('Disposed')
    const removers = []
    let live = true
    const stop = track(() => {
      live = false
      for (const remove of removers) attempt(remove)
    })
    try {
      for (const name of Object.keys(events)) {
        const handler = (...args) => { if (live) return events[name](...args) }
        const off = 'off' + name.slice(2)
        removers.push(() => { if (host[off]) host[off](handler) })
        host[name](handler)
      }
      return stop
    } catch (e) {
      stop()
      throw e
    }
  }
  // A host may throw, report twice, or never respond. Own all handlers until settlement.
  function task(ms, start) {
    if (disposed) return Promise.resolve(fail('closed'))
    return new Promise(resolve => {
      const local = lifetime()
      let active = true
      const cancel = track(() => finish(fail('closed')))
      const timer = setTimeout(() => finish(fail('timeout')), ms)
      function finish(result) {
        if (!active) return
        active = false
        clearTimeout(timer)
        cancel()
        local.dispose()
        resolve(result)
      }
      const reject = error => finish(failure(error))
      try { start({ finish, reject, local, active: () => active }) }
      catch (e) { reject(e) }
    })
  }
  function call(host, key, params, ms, map = () => ok()) {
    return task(ms, ({ finish, reject, active }) => {
      host[key]({ ...params, success(value) {
        if (!active()) return
        try { finish(map(value)) } catch (e) { reject(e) }
      }, fail: reject })
    })
  }
  return { track, listen, task, call, dispose }
}
module.exports = { lifetime, attempt }
