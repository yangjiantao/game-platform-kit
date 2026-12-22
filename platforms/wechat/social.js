'use strict'
const { ok, fail, own } = require('../../core/platform.js')
const { attempt } = require('../../core/runtime.js')

function social(ctx, ops) {
  const { wx, config, life, visible, visibility, has, timeout } = ctx
  const cards = config.cards || {}
  function card(key) {
    const item = own(cards, key) && cards[key]
    if (!item || typeof item.title !== 'string' || !item.title.trim()) return null
    if (!!item.imageUrl !== !!item.imageUrlId) return null
    const value = { title: item.title }
    if (item.imageUrl) Object.assign(value, { imageUrl: item.imageUrl, imageUrlId: item.imageUrlId })
    return value
  }
  const configured = Object.keys(cards).some(card)
  if (has('shareAppMessage') && configured) {
    let last = -Infinity
    ops.share = key => {
      if (!visible()) return fail('unavailable')
      const item = card(key)
      if (!item) return fail('invalid')
      const now = Date.now()
      if (now >= last && now - last < 750) return fail('busy')
      wx.shareAppMessage(item)
      last = now
      return ok({ requested: true })
    }
  }
  if (has('showShareMenu', 'onShareAppMessage') && configured) {
    let installed = false
    ops.wechatMenu = async getKey => {
      if (installed) return fail('busy')
      const fallback = card(getKey())
      if (!fallback) return fail('invalid')
      const current = () => {
        try { return card(getKey()) || fallback } catch (_) { return fallback }
      }
      const off = life.listen(wx, { onShareAppMessage: current })
      installed = true
      let timeline
      if (has('onShareTimeline')) attempt(() => {
        timeline = life.listen(wx, { onShareTimeline() {
          const value = current()
          if (value.imageUrl) Object.assign(value, {
            imagePreviewUrl: value.imageUrl, imagePreviewUrlId: value.imageUrlId
          })
          return value
        } })
      })
      const show = menus => life.call(wx, 'showShareMenu', { menus, withShareTicket: false }, timeout)
      if (timeline) {
        const both = await show(['shareAppMessage', 'shareTimeline'])
        if (both.ok) return ok({ timeline: true })
        timeline()
        if (both.code === 'closed') return both
      }
      const basic = await show(['shareAppMessage'])
      if (!basic.ok) { off(); installed = false; return basic }
      return ok({ timeline: false })
    }
  }

  const methods = { club: 'createGameClubButton', feedback: 'createFeedbackButton', profile: 'createUserInfoButton' }
  if (ops.onVisibility && Object.values(methods).some(method => has(method))) {
    ops.wechatButton = (kind, text, rect, onTap) => {
      if (!own(methods, kind) || !has(methods[kind])) return fail('unsupported')
      if (!visible()) return fail('unavailable')
      const { left, top, width, height } = rect || {}
      if (![left, top, width, height].every(Number.isFinite) || left < 0 || top < 0 ||
          width <= 0 || height <= 0 || typeof text !== 'string' || !text.trim()) return fail('invalid')
      const button = wx[methods[kind]]({ type: 'text', text, style: { left, top, width, height } })
      let offTap = () => {}
      const hide = visibility(shown => { if (!shown) destroy() })
      const destroy = life.track(() => {
        hide()
        offTap()
        attempt(() => button.hide())
        attempt(() => button.destroy())
      })
      try {
        if (onTap) offTap = life.listen(button, { onTap })
        button.show()
        return ok(destroy)
      } catch (e) { destroy(); throw e }
    }
  }

  const links = config.openlinks || {}
  if (!ops.onVisibility || !has('createPageManager') || !Object.values(links).some(Boolean)) return
  let busy = false
  ops.wechatPage = async (key, stillRelevant = () => true) => {
    if (busy) return fail('busy')
    if (!visible()) return fail('unavailable')
    if (!own(links, key) || !links[key]) return fail('invalid')
    busy = true
    try {
      return await life.task(config.pageTimeoutMs || 120000, ({ finish, reject, local, active }) => {
        const page = wx.createPageManager()
        let requested = false
        let shown = false
        let destroyed = false
        local.track(() => { if (!destroyed) page.destroy() })
        let timer = setTimeout(() => finish(fail('timeout')), timeout)
        local.track(() => clearTimeout(timer))
        local.track(visibility(front => {
          if (!front && !requested) finish(fail('cancelled'))
        }))
        function ready() {
          if (requested || !active()) return
          try {
            if (!visible() || !stillRelevant()) return finish(fail('cancelled'))
            requested = true
            clearTimeout(timer)
            timer = setTimeout(() => finish(fail('timeout')), timeout)
            Promise.resolve(page.show()).catch(reject)
          } catch (e) { reject(e) }
        }
        const handlers = {
          ready, error: reject,
          show() { if (requested) { shown = true; clearTimeout(timer) } },
          destroy(result) {
            destroyed = true
            if (!shown) return finish(fail('cancelled'))
            const confirmed = result && result.isRecommended
            finish(ok({ shown, recommended: typeof confirmed === 'boolean' ? confirmed : null }))
          }
        }
        for (const [name, fn] of Object.entries(handlers)) {
          local.track(() => page.off(name, fn))
          page.on(name, fn)
        }
        const loaded = page.load({ openlink: links[key] })
        if (loaded && typeof loaded.then === 'function') Promise.resolve(loaded).then(ready, reject)
      })
    } finally { busy = false }
  }
}
module.exports = { social }
