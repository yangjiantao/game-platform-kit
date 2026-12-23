'use strict'
const { createMock, createRewards, mergeStars } = require('../index.js')
async function main() {
  const { platform } = createMock({ outcomes: [false, true] })
  const rewards = createRewards(platform, 'demo:guest')
  const level = mergeStars({ first: 1 }, { first: 3, second: 2 })
  console.log('Stars', level.total)
  console.log('Check-in', rewards.daily(42, 5))
  console.log('Skipped', await rewards.watch('hint', 'view:1', 2))
  console.log('Completed', await rewards.watch('hint', 'view:2', 2))
  console.log('Replayed', rewards.grant('view:2', 2))
  platform.dispose()
}
main().catch(error => { console.error(error); process.exitCode = 1 })
