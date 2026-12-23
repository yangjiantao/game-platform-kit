'use strict'
const fs = require('node:fs')
const path = require('node:path')
function build(out, appid = 'touristappid') {
  if (appid !== 'touristappid' && !/^wx[0-9a-f]{16}$/.test(appid)) throw Error('Invalid AppID')
  const source = path.resolve(__dirname, '..')
  const template = path.join(source, 'templates/wechat')
  const project = JSON.parse(fs.readFileSync(path.join(template, 'project.config.json'), 'utf8'))
  project.appid = appid
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.mkdirSync(out) // Never replace an existing game or a previous candidate.
  const game = path.join(out, 'game')
  fs.mkdirSync(game)
  fs.writeFileSync(path.join(out, 'project.config.json'), JSON.stringify(project, null, 2))
  for (const name of ['config.js', 'game.json']) fs.copyFileSync(path.join(template, name), path.join(game, name))
  fs.copyFileSync(path.join(source, 'examples/wechat/game.js'), path.join(game, 'game.js'))
  for (const dir of ['core', 'features', 'platforms/wechat']) {
    fs.cpSync(path.join(source, dir), path.join(game, 'kit', dir), { recursive: true })
  }
  fs.copyFileSync(path.join(source, 'LICENSE'), path.join(game, 'kit', 'LICENSE.txt'))
  return out
}
if (require.main === module) {
  if (!process.env.WECHAT_APPID) console.warn('Offline template only. Set WECHAT_APPID for DevTools.')
  console.log(build(path.resolve(process.argv[2] || 'dist/wechat'), process.env.WECHAT_APPID))
}
module.exports = { build }
