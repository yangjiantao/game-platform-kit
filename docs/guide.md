# 小游戏平台接入实践手册

从游戏交互开始选功能。例如“看视频获得一次机会”涉及前后台、广告回调、回执和重启恢复。把弹窗打开只能证明流程开始。验收时应观察关掉广告再重启，实际余额是否恰好增加一次。

本手册把已有微信小游戏工程中的适配经验拆成 **可直接使用的代码**、**需配置的模板** 和 **由接入项目负责的策略**。标有“项目负责”的工作没有随库交付。表格中的短 ID 对应 [AI 清单](../ai/adaptation.json)，在根目录运行 `node tools/plan.js wechat ID` 可以追溯依赖和验收项。

## 1. 从哪里分层

| 层 | 内容 | 修改时先看 |
| --- | --- | --- |
| 具体游戏 | 玩法、奖励额度、场景切换、账号切换、资源与 UI | 按钮是否可见，当前请求归谁，失败后如何继续 |
| [通用功能](../features) | 奖励账本、每日领取、存档、云对账、启动阶段、关卡最佳成绩、邀请频控 | 同一输入在 Mock 和目标端应得到相同的业务结果 |
| [协议](../index.d.ts) | 同步与异步方法、错误、能力探测 | 先定义可观察语义，避免把平台行为硬套到其他端 |
| [微信](../platforms/wechat) / [Mock](../platforms/mock) | 宿主调用、可选功能、事件解绑、原生控件、可控结果 | 缺少 API、配置、权限、网络时分别验证 |

注入平台实例，无隐式全局检测。一个游戏进程通常只需一个实例。模块按需导入，小游戏导出用显式 .js 路径。复制单个 features 模块时保留其相对依赖，最简单的方式是复制生成的 kit 目录。

```js
const { createPlatform, ok, fail } = require('../index.js')
// 最小实现。新平台可先只接入确定支持的能力。
function bindHost(host) {
  return createPlatform('custom', {
    async vibrate() {
      if (!host.ready()) return fail('unavailable')
      await host.pulse()
      return ok()
    }
  })
}
```

只为实际存在的方法创建绑定。不存在的操作默认可调用并返回 unsupported。支持检查不会触发登录、弹窗或广告。它只检查绑定层，按钮种类、具体广告位、资源和运行状态还要看方法结果。异步方法返回 Promise，所有平台方法用 `{ok:true,value}` 或 `{ok:false,code}`。构造参数或纯计算输入非法可能直接抛错。宿主错误文本只用于尽力归类，业务不能靠错误消息做授权判断。

| code | 业务动作 |
| --- | --- |
| unsupported / closed | 隐藏不适用入口，检查绑定或实例寿命 |
| unavailable / busy | 保留当前进度，等待环境恢复或已有操作结束 |
| denied / cancelled | 尊重用户选择，保留核心玩法，禁止循环申请 |
| failed / timeout / uncertain | 区分只读和写操作。超时不保证对端停止执行，写操作先核对回执 |
| invalid / schema / corrupt / conflict | 校验输入、迁移或选择恢复。不要自动重置进度 |
| full / duplicate | 暂停新奖励入口，或按已有余额刷新 UI |

## 2. 启动、屏幕和后台

| ID | 接入方式 | 经验与验收重点 |
| --- | --- | --- |
| boot | 注入 wx 后读取 launch()，按场景选择入口。热启动参数由应用另接 onShow | query 可能来自外部，白名单解析。限定活动码，不记录完整路径。能力查询不能替代接口实调 |
| screen | windowInfo() 输出逻辑宽高、物理缓冲尺寸及 safe 四边坐标，顶部取安全区与胶囊下缘较大值 | 画布缓冲乘 DPR 一次，触摸与 UI 使用逻辑单位。引擎如已缩放就不要再乘。全屏以外的嵌入窗口要扣除窗口原点 |
| input | onTouch(fn) 保留 id、逻辑落点、变化点和 cancel | 同时模拟 mouse、pointer、touch 曾让单击变双击。已有引擎转发时不要再绑一条。长列表还需开启引擎触屏能力，实测隐私页上下滚动 |
| life | onVisibility(fn) 去重，订阅成功后调用 value() 解绑，退出游戏释放 platform.dispose() | 隐藏先暂停计时、停止音频、撤控件、刷写待存进度。广告或原生界面也可能触发 hide，不能据此认定取消。业务暂停与宿主暂停分开 |
| music | music(src) 创建循环原生音乐。setPlaying(true) 表达播放意愿，stop() 释放。首次播放放在用户手势内 | iOS 上曾出现 WebAudio 状态 running 而时钟冻结。用声音和时钟同时验证。长音乐可走 InnerAudioContext，短音效保留引擎链路。项目负责静音策略、时钟监测、有限重建和资源缓存 |
| device | 常亮 keepAwake、轻震 vibrate、用户发起 copy | 尊重关闭震动，离开对局释放常亮，复制失败保留可读文本。长震、强度映射按平台另行扩展 |
| network | network() 加 onNetwork(fn) 处理状态变化 | 查询缺少网络类型返回 unavailable，状态回调缺少类型或连接标志时忽略。网络恢复只表示出现连接。先读取未决结果，按上限退避，重连时避免批量重复提交 |

## 3. 进度、登录和云恢复

### 本地 save

[双槽实现](../features/save.js) 用同步字符串 KV，写后回读。历史故障包括虚拟文件系统尚未恢复就读档、退出时异步刷盘未完成、读取异常被当成新玩家。先在宿主侧枚举键，区分存在且值为空、缺失、读取失败。

1. 每个游戏、环境、账号、用途使用独立且稳定的命名空间。主档、备份、偏好和钱包分开。不要把真实身份或密钥拼进键名。
2. 只存 JSON 可无损表达的数据。提供 validate 校验读入和写出的业务结构，例如日期、等级和库存上下限。两个槽都不存在的 revision 为 0。检查 schema 后读取序号最高的有效记录。
3. 传入 load 返回的 revision 调用 commit。成功保存返回下一序号。旧写者收到 conflict 要重读。校验值只用于发现意外损坏；本地数据始终由客户端控制。
4. 首次写入只有 A 槽。当前实例读到或写成第二版后，如果一个槽缺失或损坏，可以读另一个，damaged 为真。重启后若仅剩第一版，无法仅凭此槽区分首次保存与第二版丢失。先备份、核对云档与权益，再明确传入 `{repair:true}` 修复。两槽损坏、版本不匹配或读取错误都停止覆盖。跨实例、跨进程并发需要应用提供串行写入。去重回执完全被删除时，本地无法恢复防重历史。

### 账号 account 与云同步 cloud

login() 返回短期凭据，只交给可信服务端。项目负责会话检查、账号映射、过期和退出。云开发由应用先初始化，config.functions 只列出允许的函数别名；wechatCloud 只表示传输调用结果。应用还需校验返回结构、权限和业务状态。

[syncSnapshot](../features/cloud.js) 接收远端读写端口，适合“请求超时但云端可能已保存”的情况。项目负责部署和权限，不提供现成数据库。最低合同如下。

- 服务端从受信上下文确定账号，按账号校验 revision 和唯一 operation。相同操作号只对应同一份不可变内容，幂等核验与更新处于同一事务。写成功返回新 revision 和 operation。
- 将业务回包转换为 Result。write 返回匹配回执后结束。丢回包只读一次，读到同一操作及下一版本表示成功，别的写入为 conflict，无法确定为 uncertain。未决时保留本地备份。
- current 回调同时检查会话代次、当前账号及本地版本。它能丢弃迟到结果，不能撤回已发出的请求。应用在覆盖前再次核对奖励、用户当前操作和新进度。无法合并时展示整档选择，切勿把库存直接相加。

```js
// remote 的 read/write 先校验服务端身份及响应类型，返回 Result。
const ack = await syncSnapshot(remote, { revision: 4, operation: savedOperationId, value: snapshot },
  () => session === activeSession && snapshotId === currentSnapshotId)
if (!ack.ok) keepLocalAndReview(ack.code)
```

## 4. 玩法、奖励与变现

**reward / ads**　[奖励实现](../features/rewards.js) 把余额与回执放在同一钱包。每日奖励传入可信服务端业务日序号，先约定时区和换日点。广告位映射由 config.adUnits 传入，多种奖励用独立的请求号前缀。不要用用户昵称、登录短码或仅秒级时间做请求号。

| 时点 | 期望 |
| --- | --- |
| 初始化或重启 | 先调用 recover()。已持久化的待结算凭据只结算一次。失败时暂缓接收新奖励 |
| 点击 | 预检重复、容量和前台状态。一个平台实例同时只展示一个视频。观看到记账完成期间，共用该实例与钱包键的 grant、daily 及其他 watch 请求返回 busy，调用方应在结算后重试。不同钱包仍可独立发奖 |
| SDK 关闭 | 明确 isEnded 为 true 才记待结算，false 表示跳过，未知或错误无奖励。show 成功和前台恢复都不能替代完成回调 |
| 持久化 | 首次写入待结算凭据，随后原子地记录余额与已结算 ID。写盘不明先重读并 recover。若首次写失败，earned 可交给应用按原 ID 对账，进程终止前未落盘的凭据无法凭空恢复 |
| 后续 | grant / daily / watch 成功返回新余额。默认 256 条，满时返回 full。项目负责按赛季归档与服务端去重。涉及高价值资产需要服务端证明和结算 |

**levels**　[mergeStars](../features/progression.js) 对同一账号和赛季内的相同关卡取历史最佳，再求总星，避免重复补关累计。默认单关上限 3。不同赛季、变更关卡 ID、首次达成日期、段位动画和开榜门槛由游戏自己定义。

**invite**　invitation 是纯决策函数。输入的 now、last 与 cooldown 使用同一时间单位，首次展示不要求历史时间。自动入口检查门槛、冷却、上限；手动操作不消耗自动次数。结果为 null 时不要展示。保留“正在显示”的单次锁，明确展示后才持久化新状态。只有推荐组件返回明确肯定结果才能将 confirmed 设为真。读取偏好失败时停止自动邀请。

## 5. 社交与平台专属能力

| ID | 实现与调用 | 高风险细节 |
| --- | --- | --- |
| share | 在 config.cards 配置首页、成功、失败、每日、排行卡片，在玩家点击时 share(key) | 文案按语言选，审核封面地址和 ID 配对，禁止传递个人标识。750ms 连点保护。requested 仅表示已请求分享，不能证明成功或用作发奖凭据 |
| menu | wechatMenu(() => currentKey) 安装好友与朋友圈回调，朋友圈失败回退好友菜单 | 保持唯一注册，离开结算页恢复首页卡。没有明确分享结果时不推断触达，验收需看接收端 |
| added | wechatAdded() 查询“我的小程序”状态 | 用户主动添加、桌面快捷方式、再次启动是三种不同信号。失败保持未知，明确添加才隐藏，重进复查。库未实现桌面快捷方式 |
| support | customerService() 发起客服，wechatButton('feedback', text, rect) 挂反馈入口 | 业务弹窗出现前调用返回的销毁函数，离开页面也要调用。原生热区会盖住引擎控件，失败提供文本帮助 |
| club | wechatButton('club', ...) 用逻辑矩形展示游戏圈。帖子用 wechatPage 配置指定环境的 OpenLink | 开发、体验、正式链接分开核对。缺链接隐藏直达入口。切后台时销毁按钮，返回时按当前页面重建 |
| invite | wechatPage('recommend', stillRelevant) 等待加载、show 与 destroy 事件，读取推荐明确状态 | 只适用于有这些事件的渠道。页面变化或新手势使 stillRelevant 返回 false。show 后 hide 不等于取消。未确认返回 null，不能解释为拒绝。按实际渠道测试关闭事件 |
| privacy | 用户自愿触发 wechatPrivacy，再按需展示 wechatButton('profile', ...) | 隐私同意、头像昵称与好友关系分别处理。应用检查授权范围和撤回；资料先预览再确认。不要记录按钮原始回包，拒绝仍应允许离线玩 |
| friends | wechatFriendScore 写非负整数，wechatFriendView 向开放域传达 open / clear | 将 [开放域模板](../templates/wechat/open-data/index.js) 放入 game/open-data/index.js，game.json 加 `"openDataContext":"open-data"`，主域自行把共享画布合成到游戏。按环境与赛季隔离键，先确认权限，离页或撤权时 clear。模板只画文本，不回传好友数据 |
| ranking | 公共总榜由项目负责。独立集合或服务从可信成绩更新，按稳定次级键解决并列 | 好友榜与全服榜分开，头像失败退回占位图，昵称用足够字形的字体。撤权清 UI 与缓存，切号使未完成请求失效。先只读预演再回填旧成绩 |

## 6. 工程、性能与运营

**package / startup**　主包只放启动所需内容，按场景分离引擎、首关、其余资源。用 [createStartup](../features/startup.js) 顺序执行命名阶段，例如本地读档、loadPackage 和可操作首帧。每步返回 Result，失败停止，再运行从未完成阶段开始。步骤本身应可重入。进度只统计已完成阶段，别让进度条到顶后仍长时间卡住。项目负责核对实际包体、缓存失效、资源校验、首次可操作耗时与低内存表现。

轻量首关和完整版要共用关卡身份、教学断点、奖励规则。云同步可以延后，但不能在玩家操作中静默替换进度。启动探针分别记录首帧、可输入、首笔持久化；异常退出或离线缺报只标为未知。日志限长、限频，常规序列化移出首帧。

**analytics**　report 按配置白名单提取标量，每次调用都重新取 consent。推荐只传有限枚举、事件 ID、阶段和耗时桶，禁止任意异常正文、用户资料、堆栈、完整 query 和存档。撤回后停发并清本地队列。默认模板关闭上报。应用另做限量离线队列、重试保留 ID、服务端幂等与删除策略。

**engine**　[JS 桥](../templates/engine/bridge.js) 和 [Godot 示例](../templates/engine/GameHost.gd) 是选用模板。导出工程在引擎可见的全局对象挂载 `GameHost = createBridge(platform)`，仅在 Web 导出加载脚本。用 invoke 读取 windowInfo，或 request 异步调用。桥只接受列出的方法及 JSON 参数数组，回调延迟一轮防止 WASM 重入。版本或接口不符时不要写档。引擎侧长期持有回调引用，UI 销毁后忽略迟到结果。项目负责全局映射、转发和实机调试。锁定编辑器、导出模板、适配器和编译参数，先导出探针再接游戏，避免改写原生工程。

**release**　配置模板里的 AppID 仅占位。正式工程使用独立环境注入，排除测试账号、真实用户数据、跨项目资源、云函数源码、凭据、调试回传和重置入口。保留合法域名校验。固定同一候选的提交、配置摘要、包体哈希、构建工具版本及证据。核对开发者工具结构化日志和平台产物，单独的退出码可能误导。用手机核对广告、授权、音乐、后台与触摸。提审前逐项核对隐私内容可滚动、审核可达路径、所需权限、分享素材、线上服务和错误回退。

## 7. 按接口核实版本

本手册提炼工程经验，具体可用范围须按目标基础库、终端和后台资质复核。首版对照了 [微信小游戏类型定义](https://github.com/wechat-miniprogram/minigame-api-typings) 的 3.8.24 包，包版本与基础库版本各自独立。查阅 [小游戏指南](https://developers.weixin.qq.com/minigame/dev/guide/)、[窗口信息](https://developers.weixin.qq.com/minigame/dev/api/base/system/wx.getWindowInfo.html)、[激励视频关闭](https://developers.weixin.qq.com/minigame/dev/api/ad/RewardedVideoAd.onClose.html)、[开放页面](https://developers.weixin.qq.com/minigame/dev/api/open-api/openlink/wx.createPageManager.html)、[朋友圈](https://developers.weixin.qq.com/minigame/dev/api/share/wx.onShareTimeline.html)、[隐私授权](https://developers.weixin.qq.com/minigame/dev/api/open-api/privacy/wx.requirePrivacyAuthorize.html) 和 [好友数据](https://developers.weixin.qq.com/minigame/dev/api/open-api/data/wx.getFriendCloudStorage.html)。
