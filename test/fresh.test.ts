import { afterEach, assert, test } from 'orca/testing'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createCollector } from '../src/collect.ts'
import { entryTitle, type Entry } from '../src/log/day.ts'
import { tabTitle } from '../src/shape.ts'
import type { Snapshot } from '../src/types.ts'
import activate, { deactivate } from '../src/worker.ts'
import { summaryHtml } from '../ui/log/format.ts'
import { state } from '../ui/state.ts'
import { home } from '../ui/views/pages.ts'
import { side } from '../ui/views/side.ts'
import { setLang } from '../src/i18n/index.ts'
import { until } from './support/until.ts'

// 这个文件按中文界面断言。
setLang('zh')

/** Orca 传给页面前要求纯 JSON：值为 undefined 的字段会让整次请求失败。 */
const plainJson = (value: unknown, path = 'result'): void => {
  assert.notEqual(value, undefined, path)
  if (value && typeof value === 'object') for (const [key, inner] of Object.entries(value)) plainJson(inner, `${path}.${key}`)
}
const temp = () => mkdtemp(join(tmpdir(), 'wb-'))
// 断言失败也要停掉 worker 的定时器，否则测试进程不退出。
afterEach(() => deactivate())

function worker(dir: string, run: (args: string[]) => Promise<any>) {
  const handlers: Record<string, (input?: any) => any> = {}
  activate(
    { host: { call: async () => ({}) }, panels: { handle: (n: string, f: any) => (handlers[n] = f) }, commands: { register() {} }, log() {} } as any,
    { dir, run, locale: 'zh-CN' }
  )
  return handlers
}

test('先给上次的数据；问题已经换了的旧数据点了答复也不会发出去', async () => {
  const dir = await temp()
  let question = 'q1'
  const sent: string[][] = []
  const item = () => ({ uid: 'i', number: 1, status: 'needs_you', title: '示例', owner: { botId: 'b' }, question: { eventId: question, decisions: [] } })
  const run = async (args: string[]) => {
    if (args[0] === 'worktree') return { worktrees: [{ repo: 'p', worktreeId: 'w', agents: [{ paneKey: 'k', displayName: '标签' }] }] }
    if (args[1] === 'list') return { bots: [{ id: 'b', name: '甲' }] }
    if (args[1] === 'item') return args[2] === 'show' ? { item: item() } : { items: [item()] }
    if (args[0] === 'orchestration') sent.push(args)
    return { chats: [] }
  }
  const first = worker(dir, run)
  assert.equal(await first.cached!(), null)
  plainJson(await first.snapshot!())
  // 缓存是后台写的，写好了再重启。
  await until(() => first.cached!())
  deactivate()

  question = 'q2'
  const later = worker(dir, () => new Promise(() => {}))
  const old: Snapshot = await later.cached!()
  assert.equal(old.stale, true)
  plainJson(old)
  assert.deepEqual([old.needs[0]!.questionId, old.needs[0]!.state, old.groups.length], ['q1', 'open', 2])
  deactivate()

  const real = worker(dir, run)
  const result = await real.answer!({ uid: 'i', questionId: 'q1', botId: 'b', number: 1, answers: ['好'] })
  assert.deepEqual([result.ok, sent.length], [false, 0])
  assert.match(result.reason, /换了问题/)
  deactivate()
})

test('配对电脑没读到时标题下和侧栏都说明；读到过就在读不到时用上次的', async () => {
  const dir = await temp()
  let fail = false
  let release = () => {}
  const run = async (args: string[]) => {
    if (args[0] === 'worktree') return { worktrees: [] }
    if (args[1] === 'list') return { bots: [{ id: 'r', name: '远', server: { on: '书房电脑' } }] }
    await new Promise<void>((r) => (release = r))
    if (fail) throw new Error('断了')
    return { items: [{ uid: 'i', number: 1, status: 'needs_you', title: '远处的事' }] }
  }
  const show = async (collector: ReturnType<typeof createCollector>) => {
    const { groups, needs } = await collector.collect()
    state.data = {
      now: 1, groups, needs: needs.map((n) => ({ ...n, state: 'open', sendsIn: 0, answers: [] })), dispatches: {}, errors: [],
      todos: { todos: [], warning: '' }, look: { theme: 'dark', groups: {}, tabs: {} }
    }
    return { groups, needs, html: home() + side() }
  }
  const collector = createCollector(run, dir)
  let seen = await show(collector)
  assert.equal(seen.groups[0]!.unread, true)
  assert.ok(seen.html.includes('书房电脑 上的事项还没读到') && seen.html.includes('未读到'))
  release()
  await collector.settled()
  seen = await show(collector)
  assert.deepEqual([seen.needs.length, seen.groups[0]!.unread, seen.html.includes('未读到')], [1, false, false])
  release()
  await collector.settled()
  await until(async () => (await readFile(join(dir, 'remote.json'), 'utf8').catch(() => '')).includes('远处的事'))

  fail = true
  const restarted = createCollector(run, dir)
  await show(restarted)
  release()
  await restarted.settled()
  seen = await show(restarted)
  assert.equal(seen.needs.length, 1)
  assert.ok(seen.html.includes('读不到 书房电脑，显示的是上次的数据'))
  release()
})

test('正在更新和远程提示并在日期那一行，不另起一行', () => {
  const group = { key: 'bot:r', kind: 'bot' as const, name: '远', spec: '', server: '书房电脑', last: 1, tabs: [], auto: 0, items: {}, error: '书房电脑 上的事项还没读到' }
  state.data = { stale: true, now: 1, groups: [group], needs: [], dispatches: {}, errors: [], todos: { todos: [], warning: '' }, look: { theme: 'dark', groups: {}, tabs: {} } }
  state.query = ''
  const line = /<div class="head"><div><div class="soft one"[^>]*>([^<]*)<\/div><h1>/.exec(home())![1]!
  assert.match(line, /个会话在跑，书房电脑 上的事项还没读到，正在更新…$/)
  state.data.stale = false
  assert.ok(!home().includes('正在更新'))
})

test('内部头不当标题：剥掉后用提问，再用最后说的话，再没有就说明', () => {
  const header = 'orcaTabId: structured-agent-session-1e47 tabKind: chat orcaSessionId: 1e47'
  assert.equal(tabTitle({ conversationName: 'orcaTabId: structured-agent-session-1e0b…', prompt: `${header}\n帮我查账单` }), '帮我查账单')
  assert.equal(tabTitle({ prompt: header, lastAssistantMessage: '**已经**查完' }), '已经查完')
  assert.equal(tabTitle({ conversationName: 'orcaTabId: x…\n第二行' }), '第二行')
  assert.equal(tabTitle({}), '没有标题的会话')
  assert.equal(entryTitle({ title: 'orcaTabId: structured-agent…', say: '说了这个', main: false } as Entry), '说了这个')
})

test('总结分出小标题、列表和正文，行首的名字加粗，全部转义', () => {
  const html = summaryHtml('先说结论：都好。\n\n做成了什么\n- 甲Bot / 乙项目：发了 <b>\n- 别的：没了\n还在进行什么：\n- 甲：继续', ['甲', '甲Bot', '乙项目'])
  assert.equal(
    html,
    '<p>先说结论：都好。</p><h3>做成了什么</h3><ul><li><b>甲Bot / 乙项目</b>：发了 &lt;b&gt;</li><li>别的：没了</li></ul><h3>还在进行什么</h3><ul><li><b>甲</b>：继续</li></ul>'
  )
})
