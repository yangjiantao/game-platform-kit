'use strict'
// Optional. Enable openDataContext in game.json and import only in the open data domain.
const canvas = wx.getSharedCanvas()
const context = canvas.getContext('2d')
let generation = 0
wx.onMessage(({ action, key }) => {
  const ticket = ++generation
  context.clearRect(0, 0, canvas.width, canvas.height)
  if (action !== 'open' || typeof key !== 'string' || !key) return
  wx.getFriendCloudStorage({
    keyList: [key],
    success({ data }) {
      if (generation !== ticket || !Array.isArray(data)) return
      const rows = []
      for (const user of data) {
        const item = (user.KVDataList || []).find(entry => entry.key === key)
        if (item && /^\d+$/.test(item.value) && Number.isSafeInteger(Number(item.value))) {
          rows.push({ name: user.nickname || '玩家', score: Number(item.value) })
        }
      }
      rows.sort((a, b) => b.score - a.score)
      context.fillStyle = '#245149'
      context.font = '16px sans-serif'
      rows.slice(0, Math.floor(canvas.height / 30)).forEach((row, i) => {
        context.fillText((i + 1) + '. ' + Array.from(row.name).slice(0, 8).join('') + '  ' + row.score,
          8, i * 30 + 22, Math.max(1, canvas.width - 16))
      })
    },
    fail() {
      if (generation === ticket) context.fillText('暂时无法加载', 8, 22)
    }
  })
})
