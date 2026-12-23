export type FailureCode = 'invalid' | 'closed' | 'busy' | 'timeout' | 'unavailable' | 'unsupported'
  | 'cancelled' | 'denied' | 'failed' | 'corrupt' | 'schema' | 'conflict' | 'uncertain' | 'duplicate' | 'full'
export type Failure = { ok: false; code: FailureCode }
export type Result<T = void> = { ok: true; value: T } | Failure
type Task<T = void> = Promise<Result<T>>
type Stop = () => void
export function ok(): { ok: true; value: void }
export function ok<T>(value: T): { ok: true; value: T }
export function fail(code: FailureCode): Failure
export interface WindowInfo {
  width: number; height: number; dpr: number; bufferWidth: number; bufferHeight: number
  safe: { top: number; left: number; bottom: number; right: number }
}
type Network = { connected: boolean; type: string }
type Point = { id: number; x: number; y: number }
type Touch = { type: 'start' | 'move' | 'end' | 'cancel'; touches: Point[]; changed: Point[] }
type Rect = { left: number; top: number; width: number; height: number }
export interface Operations {
  read(key: string): Result<string | null>
  write(key: string, value: string): Result
  windowInfo(): Result<WindowInfo>
  launch(): Result<{scene: number; query: Record<string, string>}>
  onVisibility(fn: (visible: boolean) => void): Result<Stop>
  onTouch(fn: (event: Touch) => void): Result<Stop>
  onNetwork(fn: (state: Network) => void): Result<Stop>
  music(src: string): Result<{ setPlaying(wanted: boolean): Result; stop: Stop }>
  share(card: string): Result<{requested: true}>
  report(event: string, fields: Record<string, boolean | string | number>): Result
  login(): Task<string>
  vibrate(): Task
  keepAwake(value: boolean): Task
  copy(text: string): Task
  network(): Task<Network>
  loadPackage(name: string): Task
  showRewardedVideo(placement: string): Task<{completed: boolean}>
  customerService(): Task
  wechatAdded(): Task<boolean>
  wechatPrivacy(): Task
  wechatButton(kind: 'club' | 'feedback' | 'profile', text: string, rect: Rect,
    onTap?: (response: unknown) => void): Result<Stop>
  wechatMenu(getKey: () => string): Task<{timeline: boolean}>
  wechatPage(key: string, stillRelevant?: () => boolean): Task<{shown: boolean; recommended: boolean | null}>
  wechatFriendView(action: 'open' | 'clear', key: string): Result
  wechatFriendScore(key: string, score: number): Task
  wechatCloud(key: string, data: unknown): Task<unknown>
}
export type Capability = keyof Operations
export const capabilities: readonly Capability[]
export interface Platform extends Operations {
  readonly name: string
  supports(key: Capability): boolean
  dispose(): void
}
export function createPlatform(name: string, bindings: Partial<Operations>, cleanup?: Stop): Platform
export interface WechatConfig {
  timeoutMs?: number; adTimeoutMs?: number; pageTimeoutMs?: number
  adUnits?: Record<string, string>
  cards?: Record<string, { title: string; imageUrl?: string; imageUrlId?: string }>
  openlinks?: Record<string, string>
  functions?: Record<string, string>
  events?: Record<string, string[]>
  consent?: () => boolean
}
export function createWechat(host: object, config?: WechatConfig): Platform
export function createMock(options?: {
  data?: Map<string, string>; outcomes?: (boolean | FailureCode)[]; overrides?: Partial<Operations>
}): { platform: Platform; data: Map<string, string>; setVisible(value: boolean): void }
export function createSave<T>(platform: Platform, key: string, options?: {
  schema?: number; validate?: (value: unknown) => boolean
}): {
  load(): Result<{ value: T | null; revision: number; damaged: boolean }>
  commit(value: T, expected: number, options?: {repair?: boolean}): Result<number>
}
export function createRewards(platform: Platform, key: string, options?: {limit?: number}): {
  read(): Result<{ revision: number; wallet: {balance: number; receipts: string[]; pending?: {id: string; amount: number}} }>
  recover(): Result<number>
  grant(id: string, amount: number): Result<number>
  daily(day: number, amount: number): Result<number>
  watch(placement: string, id: string, amount: number): Promise<
    {ok: true; value: number} | (Failure & {earned?: {id: string; amount: number}})>
}
export interface StartupStatus { completed: number; total: number; next: string | null }
export function createStartup(steps: {name: string; run(): Result<unknown> | Task<unknown>}[],
  observe?: (status: StartupStatus) => void): { run(): Task; status(): StartupStatus }
export type Receipt = {revision: number; operation: string}
export function syncSnapshot<T>(remote: {
  write(input: Receipt & { value: T }): Task<Receipt>
  read(): Task<Receipt | null>
}, input: Receipt & { value: T }, current: () => boolean): Task<Receipt>
export function mergeStars(local: Record<string, number>, remote: Record<string, number>, max?: number):
  {levels: Record<string, number>; total: number}
type Invitation = {count: number; last: number; confirmed: boolean}
export function invitation(state: Invitation, policy: {
  now: number; progress: number; minimum: number; cooldown: number; limit: number
  manual?: boolean; blocked?: boolean
}): Invitation | null
