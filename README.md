# Game Platform Kit

一套面向小游戏的跨平台 JavaScript 模块。一个游戏可以只取存档，也可以组合激励视频、每日奖励和关卡进度。运行时零依赖，CommonJS 源码附 [TypeScript 声明](index.d.ts)。

| 需要做什么 | 从哪里开始 |
| --- | --- |
| 复制实现与配置 | [通用功能](features) · [微信适配](platforms/wechat) · [配置、开放数据域和引擎桥](templates) |
| 理解平台差异、历史故障和接入取舍 | [开发实践手册](docs/guide.md) |
| 让 AI 评估已有项目 | [执行入口](AGENTS.md) · [适配清单](ai/adaptation.json) |
| 让 AI 制定验收计划 | [验收清单](ai/acceptance.json) · [依赖解析工具](tools/plan.js) |

**支持范围**　微信小游戏提供真实 API 绑定，Mock 提供可控的本地实现。抖音、Android 和 iOS 原生端尚无适配器。微信内的 Android、iOS 差异仍须分别实测。

## 五分钟跑通

使用 Node.js 22，在仓库根目录运行。无需安装依赖。

```sh
npm test
npm run demo
node tools/plan.js wechat ads menu
```

[本地示例](examples/local.js) 先签到得 5 分，跳过广告不变，看完一次变 7，再交同一凭据返回 duplicate。把平台换成微信时，奖励代码不变。

```js
const { createMock, createRewards } = require('./index.js')
const { platform } = createMock({ outcomes: [true] })
const coins = createRewards(platform, 'sample:season1:guest:coins')

async function earn() {
  const resumed = coins.recover()
  if (!resumed.ok) return resumed
  if (!platform.supports('showRewardedVideo')) return { ok: false, code: 'unsupported' }
  return coins.watch('hint', 'view:example-1', 2)
}
earn().then(console.log)
```

示例中的固定 ID 用于演示防重。实际接入要为每次观看生成并保存唯一 ID，重试复用同一 ID。余额已由账本更新，不要在 UI 再加一次。涉及可交易权益时由服务端核验与结算。

## 在微信开发者工具里跑

1. 在当前终端设置环境变量 `WECHAT_APPID` 为自己有开发权限的小游戏 AppID。执行 `npm run wechat`。省略变量只能生成离线模板，部分开发者工具会拒绝游客模式。
2. 导入生成的 **dist/wechat** 根目录。重复构建选择新路径，例如 `npm run wechat -- dist/second`。工具拒绝覆盖已存在的目录。
3. 检查控制台的 `GPK_RESULT`。示例用独立随机键读写和清理本地数据，不主动登录、不投放广告、不连接云服务。[示例入口](examples/wechat/game.js) 用于冒烟验证，生产工程只需复制生成的 `game/kit/` 与 `game/config.js`，保留自己的入口及 AppID。
4. 在游戏的启动代码创建一次实例。根据实际需求注入配置，接入完成后按 [手册](docs/guide.md) 验证。

```js
const { createWechat } = require('./kit/platforms/wechat/index.js')
const { createSave } = require('./kit/features/save.js')
const platform = createWechat(wx, require('./config.js'))
const progress = createSave(platform, 'sample:guest:progress', {
  validate: data => Number.isSafeInteger(data.level) && data.level >= 1
})
const loaded = progress.load()
if (loaded.ok && !loaded.value.damaged) {
  const { value, revision } = loaded.value
  const level = value === null ? 1 : value.level
  // 实际进度变化时调用 progress.commit({ level: nextLevel }, revision) 并检查结果。
  console.log('Level', level)
}
// 读取失败或损坏时转恢复流程，禁止覆盖写入。
```

## 向其他平台扩展

通用代码只依赖 [能力合同](core/platform.js)，每个平台实现自己具备的方法。新增适配器先让同一组存档、生命周期和奖励测试在两个实现上跑通。微信专用能力用 wechat 前缀标明。库不自动发布到 npm，可从仓库根目录运行 `npm pack` 后在其他项目本地安装生成的 tgz，也可以按前述方式直接复制源码。

## 开源许可

本项目采用 [MIT 许可证](LICENSE)。微信示例生成器会把许可证复制到 `game/kit/LICENSE.txt`。将工具库或其主要部分复制到其他项目时，请一并保留版权声明和许可文本。
