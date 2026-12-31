// 点之前和出错时，页面要把话说清楚。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CliError, type Run } from '../../src/cli.ts'
import { lang, setLang } from '../../src/i18n/index.ts'
import { dayKey } from '../../src/log/day.ts'
import { createLogHandlers } from '../../src/log/handlers.ts'
import activate, { deactivate } from '../../src/worker.ts'
import { welcome } from '../../ui/setup/cards.ts'
import { state } from '../../ui/state.ts'
import { until } from '../support/until.ts'

setLang('zh')

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))

test('M11 第一次打开的页面写明会读配对电脑、多久一次、缓存在哪', () => {
  state.data = { now: 1, todos: { todos: [], warning: '' }, dispatches: {}, groups: [], needs: [], errors: [], look: { theme: 'dark', groups: {}, tabs: {} } }
  const before = lang
  for (const [language, words] of [['zh', ['配对', '每分钟', '缓存']], ['en', ['paired', 'once a minute', 'cached']]] as const) {
    setLang(language)
    for (const word of words) assert.ok(welcome().includes(word), word)
  }
  setLang(before)
  state.data = null
})

test('M12 「看看会发什么」就是真正发出去的文字，搜索和折叠不影响', async () => {
  const now = Date.now()
  let sent: [string, string] | undefined
  const handlers = createLogHandlers({
    dir: await temp(),
    run: async (args) => (args[0] === 'worktree' ? { worktrees: [{ worktreeId: 'w', path: '/demo', repo: 'Demo', agents: [
      { orcaSessionId: 'a', updatedAt: now, displayName: '看得到的', lastAssistantMessage: '甲' },
      { orcaSessionId: 'b', updatedAt: now, displayName: 'Daily run 2', lastAssistantMessage: '折叠起来的定时任务' }
    ] }] } : { bots: [] }),
    host: async () => ({ sessions: [], workspaces: [] }),
    ask: async (system, input) => ((sent = [system, input]), 'ok'),
    copy: async () => {},
    hasClaude: () => true
  })
  const scope = { date: dayKey(now), scope: 'day' as const, group: '', query: '看得到' }
  const preview = await handlers.requests.summaryPreview(scope)
  assert.equal(sent, undefined)
  await handlers.requests.summaryStart(scope)
  await until(() => sent)
  assert.deepEqual([preview.system, preview.input], sent)
  assert.match(preview.input, /折叠起来的定时任务/)
})

test('没有 orca 命令时第一次打开：命令结果里说清怎么办', async () => {
  const run: Run = async () => {
    throw new CliError('missing', false, 'noCli')
  }
  let open!: () => Promise<unknown>
  const statuses: string[] = []
  activate(
    { host: { call: async (m: string, p: any) => (m === 'statusBar.update' && statuses.push(p.text), m === 'project.list' ? { projects: [] } : {}) }, panels: { handle() {} }, commands: { register: (_: string, f: any) => (open = f) }, log() {} } as any,
    { dir: await temp(), run, locale: 'zh-CN' }
  )
  try {
    const said = String(await open())
    assert.match(said, /orca 命令/)
    assert.match(said, /右侧栏/)
    assert.ok(statuses.includes('找不到 orca 命令'))
  } finally {
    deactivate()
  }
})

/** Orca 只收纯 JSON：找出值是 undefined 的字段。 */
const undefinedAt = (value: unknown, path: string): string[] =>
  value === undefined ? [path] : value && typeof value === 'object' ? Object.entries(value).flatMap(([k, v]) => undefinedAt(v, `${path}.${k}`)) : []

test('日志的每个接口返回里都没有 undefined 字段', async () => {
  const now = Date.now()
  const handlers = new Map<string, (input?: unknown) => Promise<unknown>>()
  activate(
    { host: { call: async () => ({ sessions: [], workspaces: [] }) }, panels: { handle: (n: string, h: any) => handlers.set(n, h) }, commands: { register() {} }, log() {} } as any,
    {
      dir: await temp(), locale: 'zh-CN', ask: async () => 'ok', copy: async () => {}, hasClaude: () => true,
      run: async (args) => (args[0] === 'worktree' ? { worktrees: [{ worktreeId: 'w', path: '/demo', repo: 'Demo', agents: [{ paneKey: 'p', orcaSessionId: 'a', updatedAt: now, displayName: '甲', lastAssistantMessage: '乙' }] }] } : { bots: [] })
    }
  )
  const scope = { date: dayKey(now), scope: 'day', group: '', query: '' }
  try {
    const { days } = (await handlers.get('logRead')!({})) as { days: { entries: { key: string }[] }[] }
    const entry = { date: scope.date, key: days[0]!.entries[0]!.key }
    const names = ['logRead', 'logJump', 'logWindow', 'logCopy', 'summaryRead', 'summaryPreview', 'summaryStart', 'summaryCancel', 'summaryCopy']
    let at = 0
    for (const name of names) {
      if (name === 'summaryCopy') {
        await until(async () => ((await handlers.get('summaryRead')!(scope)) as { summary?: unknown }).summary)
        at = ((await handlers.get('summaryRead')!(scope)) as { summary: { at: number } }).summary.at
      }
      const out = await handlers.get(name)!(name === 'logJump' || name === 'logWindow' ? entry : name === 'summaryCopy' ? { ...scope, at } : scope)
      assert.deepEqual(undefinedAt(out, name), [])
    }
  } finally {
    deactivate()
  }
})

test('B06 B08 README 两种语言都照实写：发出后那一瞬间的默认路由、缓存的是整条事项、读取频率', async () => {
  for (const [file, words] of [
    ['README.md', ['checked again right before sending', 'home chat', 'complete item records', 'about once a minute', 'about every 15 seconds', 'more often']],
    ['README.zh-CN.md', ['发出前会再检查一次', '主对话', '完整的事项记录', '大约每分钟一次', '约 15 秒一次', '更频繁']]
  ] as const) {
    const text = await readFile(new URL(`../../${file}`, import.meta.url), 'utf8')
    for (const word of words) assert.ok(text.includes(word), `${file}: ${word}`)
  }
})
