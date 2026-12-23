'use strict'
// Inject only public, reviewed values for the selected game and environment.
// Keep your own override outside version control. No secrets belong in the client.
module.exports = {
  timeoutMs: 10000,
  adTimeoutMs: 120000,
  pageTimeoutMs: 120000,
  adUnits: {}, // { hint: '<your public ad unit>' }
  cards: { home: { title: '一起挑战下一关' }, win: { title: '我过关了，轮到你啦' } },
  openlinks: {}, // { recommend: '...', dailyPost: '...' }
  functions: {}, // { save: '...' } after application-owned cloud.init
  events: { level_end: ['level', 'won'] },
  consent: () => false
}
