# AI 使用入口

目标是把所选功能接入调用方工程，并提供可复核的缺口清单。遵守目标项目的权限、发布和数据约定。

1. 读目标工程入口、引擎、平台、用户旅程和当前配置。先在 [适配清单](ai/adaptation.json) 选出适用项。未要求的运营或商业能力不默认启用。
2. 在本库根目录用 Node 22 运行 `node tools/plan.js wechat ads menu`，会补齐依赖并关联 [验收清单](ai/acceptance.json)。省略 ID 列出全部。用 `node tools/plan.js douyin` 规划新平台时，`adapter: null` 表示尚无实现。微信条目仅作为需求参考，逐项取得目标平台的 API 依据。禁止把模拟实现接到正式环境。
3. 每项分别记录用户场景、目标端能力、配置、授权、缺失时的产品行为。检查 `index.d.ts` 和实际绑定，`supports` 只说明有实现。空能力数组表示按源码或手册评估。按需接入，不把宿主变量传到通用玩法。账号、链接、密钥和真实数据不进入示例、测试或日志。
4. 修改后跑相关行为测试，如 `node --test tests/features.test.js`。本库全量用 `npm test`，示例用 `npm run demo`。有 TypeScript 时执行 `tsc --noEmit --strict --target es2020 --module commonjs tests/types.ts`。检查生成的微信包，详见 [手册](docs/guide.md)。单测使用模拟回调，在线和设备项单独验证。
5. 对每个适用层填写证据，记录候选提交及配置、环境、操作、预期、实际、脱敏证据位置和剩余风险。层次为 unit、simulator、device、online、review。结果只用 passed、failed、blocked、unverified、not_applicable，后两种写明原因。不能凭方法存在、历史版本、退出码或 mock 推断真机通过。
6. 微信设备交互先跑开发者工具。确需真机时，模拟器通过后才准备同候选预览，给用户最短操作和预期，由用户扫码操作并确认。真实服务使用隔离测试数据，禁用默认上传、发布和自动合并。

新增能力时同步维护注册表、声明、绑定、缺失能力测试、手册和两份清单。修改配置模板后验证生成目录与实际打包文件。
