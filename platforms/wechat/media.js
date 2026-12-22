'use strict'
const { ok, fail, own } = require('../../core/platform.js')
const { attempt } = require('../../core/runtime.js')

function media(ctx, ops) {
  const { wx, config, life, visible, has, timeout, visibility } = ctx
  const units = config.adUnits || {}
  if (ops.onVisibility && has('createRewardedVideoAd') && Object.keys(units).some(k => valid(units[k]))) {
    let busy = false
    ops.showRewardedVideo = async placement => {
      if (!own(units, placement) || !valid(units[placement])) return fail('invalid')
      if (busy) return fail('busy')
      if (!visible()) return fail('unavailable')
      busy = true
      try {
        return await life.task(config.adTimeoutMs || 120000, ({ finish, reject, active, local }) => {
          const ad = wx.createRewardedVideoAd({ adUnitId: units[placement], multiton: true })
          local.track(() => ad.destroy && ad.destroy())
          let showing = false
          const timer = setTimeout(() => finish(fail('timeout')), timeout)
          local.track(() => clearTimeout(timer))
          local.track(visibility(shown => {
            if (!shown && !showing) finish(fail('unavailable'))
          }))
          local.listen(ad, {
            onError: reject,
            onClose(result) {
              if (!showing) return
              const completed = result && result.isEnded
              finish(typeof completed === 'boolean' ? ok({ completed }) : fail('unavailable'))
            }
          })
          Promise.resolve(ad.load()).then(() => {
            if (!active()) return
            clearTimeout(timer)
            if (!visible()) return finish(fail('unavailable'))
            showing = true
            return ad.show()
          }).catch(reject)
        })
      } finally { busy = false }
    }
  }
  function valid(id) { return typeof id === 'string' && id.trim().length > 0 }

  if (!ops.onVisibility || !has('createInnerAudioContext')) return
  ops.music = src => {
    if (!valid(src)) return fail('invalid')
    const sound = wx.createInnerAudioContext()
    let wanted = false
    let interrupted = false
    let closed = false
    let off = () => {}
    let offInterruption = () => {}
    const stop = life.track(() => {
      closed = true
      off()
      offInterruption()
      attempt(() => sound.stop())
      attempt(() => sound.destroy())
    })
    const sync = () => {
      if (closed) return
      if (wanted && visible() && !interrupted) sound.play()
      else sound.pause()
    }
    try {
      sound.loop = true
      sound.src = src
      off = visibility(() => attempt(sync))
      if (has('onAudioInterruptionBegin', 'onAudioInterruptionEnd')) {
        offInterruption = life.listen(wx, {
          onAudioInterruptionBegin() { interrupted = true; attempt(sync) },
          onAudioInterruptionEnd() { interrupted = false; attempt(sync) }
        })
      }
      return ok({ setPlaying(value) {
        if (closed) return fail('closed')
        wanted = value === true
        try { sync(); return ok() } catch (_) { return fail('failed') }
      }, stop })
    } catch (e) { stop(); throw e }
  }
}
module.exports = { media }
