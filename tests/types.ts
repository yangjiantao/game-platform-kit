import { createWechat, createPlatform, createMock, ok, createSave, createRewards, Capability } from '..'
const wxHost = createWechat({}, { cards: { home: { title: 'Play' } } })
const mock = createMock({ outcomes: [false, 'timeout'] })
const other = createPlatform('port', { async login() { return ok('test') } })
for (const p of [wxHost, mock.platform, other]) {
  const key: Capability = 'onVisibility'
  if (p.supports(key)) p.onVisibility(front => { if (front) p.network() })
  createRewards(p, 'r').watch('demo', 'id', 5)
  const store = createSave<{level: number}>(p, 'slot')
  const result = store.load()
  if (result.ok) store.commit({level: (result.value.value?.level ?? 0) + 1}, result.value.revision)
  // @ts-expect-error A platform must explicitly declare new capabilities.
  p.supports('notAPlatformMethod')
}
