'use strict'
const { createPlatform, capabilities, ok, fail } = require('./core/platform.js')
const { createMock } = require('./platforms/mock/index.js')
const { createWechat } = require('./platforms/wechat/index.js')
const { createSave } = require('./features/save.js')
const { createRewards } = require('./features/rewards.js')
const { syncSnapshot } = require('./features/cloud.js')
const { mergeStars, invitation } = require('./features/progression.js')
const { createStartup } = require('./features/startup.js')
module.exports = { createStartup, createPlatform, capabilities, ok, fail, createMock, createWechat,
  createSave, createRewards, syncSnapshot, mergeStars, invitation }
