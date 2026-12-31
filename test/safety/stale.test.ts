// 页面上的东西过时了：点下去、清记录时都按「当时看到的那一版」核对，对不上就不做。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStarter } from '../../src/board/start.ts'
import type { Run } from '../../src/cli.ts'
import { createDispatcher } from '../../src/dispatch/dispatcher.ts'
import { setLang } from '../../src/i18n/index.ts'
import { dayKey } from '../../src/log/day.ts'
import { createLogHandlers } from '../../src/log/handlers.ts'
import { createTodos } from '../../src/todos.ts'
import { todoStamp } from '../../src/types.ts'
import { bindActions } from '../../ui/actions.ts'
import { bindBoard } from '../../ui/board/actions.ts'
import { draftKey, state } from '../../ui/state.ts'
import { until } from '../support/until.ts'

setLang('zh')

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

function page() {
  const handlers: Record<string, ((event: any) => void)[]> = {}
  const requested: [string, any][] = []
  Object.assign(globalThis, {
    CSS: { escape: (s: string) => s },
    document: { addEventListener: (name: string, f: any) => (handlers[name] ??= []).push(f), querySelector: () => null, querySelectorAll: () => [] },
    orca: { host: { call: async (_: string, p: any) => (requested.push([p.name, p.input]), { output: { ok: true } }) } }
  })
  const ui = { render() {}, keepView() {}, refresh: async () => {}, toast() {} }
  const actions = bindActions({ ...ui, relang() {}, setSample() {} })
  bindBoard({ ...ui, ...actions })
  const emit = (name: string, target: any) => handlers[name]!.forEach((f) => f({ target, preventDefault() {}, dataTransfer: { setData() {} } }))
  const click = (dataset: Record<string, string>) => {
    const button: any = { dataset, closest: (s: string) => (s === 'button' ? button : null) }
    emit('click', button)
  }
  return { emit, click, sent: (name: string) => requested.filter(([n]) => n === name).map(([, input]) => input) }
}

const board = (bot: string, title: string) => ({
  now: 1, needs: [], todos: { todos: [], warning: '' }, starts: {}, dispatches: {}, errors: [], look: { theme: 'dark' as const, groups: {}, tabs: {} },
  groups: [{ key: `bot:${bot}`, kind: 'bot' as const, name: bot, spec: '', server: '', last: 1, tabs: [], auto: 0, error: '', items: { planned: [{ uid: 'p', n: 2, title, wait: '', at: 1, live: false }] } }]
})

test('B02 确认框开着时事项改派或改名：不发，重画再问，看过新内容再点才发', async () => {
  for (const [bot, title] of [['新主人', '搬文章'], ['b', '删文章']] as const) {
    const p = page()
    state.data = board('b', '搬文章')
    state.dragging = 'p'
    p.emit('drop', { closest: () => ({ dataset: { col: 'doing' } }) })
    state.data = board(bot, title)
    // 旧按钮上带的还是原来的内容。
    p.click({ act: 'tell', id: 'p', bot: 'b', title: '搬文章' })
    await tick()
    assert.deepEqual(p.sent('start'), [])
    assert.equal(state.confirm, 'p')
    p.click({ act: 'tell', id: 'p', bot, title })
    await tick()
    assert.deepEqual(p.sent('start'), [{ uid: 'p', botId: bot, title }])
  }
  Object.assign(state, { data: null, confirm: '' })
})

test('B02 worker 也核对标题', async () => {
  let sends = 0
  const run: Run = async (args) => {
    if (args[1] === 'item') return { item: { status: 'planned', number: 1, title: '新标题', owner: { botId: 'b' } } }
    if (args[0] === 'orchestration') sends++
    return { chats: [] }
  }
  const starter = createStarter({ run, dir: await temp(), delayMs: 5 })
  assert.equal((await starter.submit({ uid: 'u', botId: 'b', title: '旧标题' })).ok, false)
  await tick(30)
  assert.equal(sends, 0)
})

test('改派后旧的答复按钮不发给新 bot', async () => {
  const p = page()
  const need = { uid: 'i', number: 1, questionId: 'q', groupKey: 'bot:b', bot: '甲', server: '', title: '示例', gist: '', at: 1, partial: false, decisions: [{ question: '?', multi: false, replies: [{ label: '好', detail: '', recommended: true }] }], state: 'open' as const, sendsIn: 0, answers: [] }
  const key = draftKey(need)
  state.data = { ...board('b', 'x'), needs: [{ ...need, groupKey: 'bot:新主人' }] }
  p.click({ act: 'pick', key, step: '0', i: '0', label: '好' })
  p.click({ act: 'suggest', uid: 'i', key, q: 'q', o: '好' })
  await tick()
  assert.deepEqual(p.sent('answer'), [])
  Object.assign(state, { data: null, drafts: {} })
})

test('B03 读到旧记录后被清掉又记了新的：旧视图删不掉新记录', async () => {
  const dir = await temp()
  const file = join(dir, 'started.json')
  await writeFile(file, JSON.stringify({ i: { at: 1 } }))
  const fs = process.getBuiltinModule('node:fs/promises') as any
  const original = fs.readFile
  let seen!: () => void
  let resume!: () => void
  const reached = new Promise<void>((r) => (seen = r))
  const released = new Promise<void>((r) => (resume = r))
  let held = false
  fs.readFile = async (...args: unknown[]) => {
    const out = await original(...args)
    if (args[0] === file && !held) {
      held = true
      seen()
      await released
    }
    return out
  }
  syncBuiltinESMExports()
  const starter = createStarter({ dir, run: async () => ({}) })
  try {
    const stale = starter.views(['i'])
    await reached
    // 另一处清掉旧记录，又记了一条新的。
    await writeFile(file, JSON.stringify({ i: { at: Date.now(), attempt: '新', unsure: true } }))
    resume()
    await stale
  } finally {
    fs.readFile = original
    syncBuiltinESMExports()
  }
  assert.equal(JSON.parse(await readFile(file, 'utf8')).i.attempt, '新')
})

test('B03 比这次清单还新的记录不清', async () => {
  const dir = await temp()
  const file = join(dir, 'started.json')
  await writeFile(file, JSON.stringify({ old: { at: 10 }, fresh: { at: 30 } }))
  await createStarter({ dir, run: async () => ({}) }).views(['old', 'fresh'], 20)
  assert.deepEqual(Object.keys(JSON.parse(await readFile(file, 'utf8'))), ['fresh'])
})

test('清掉的派发记录，不会被还拿着旧记录的读取写回来', async () => {
  const dir = await temp()
  const file = join(dir, 'dispatch.json')
  const record = { todoId: 't', title: '整理', at: 1, to: '甲', kind: 'bot', state: 'sent', botId: 'b', attempt: 'a' }
  await writeFile(file, JSON.stringify({ t: record }))
  const d = createDispatcher({
    dir, todos: createTodos(dir), host: async () => ({}),
    // 读状态的当口，记录被清掉了。
    run: async (args) => (args[1] === 'chats' ? (await writeFile(file, '{}'), { chats: [{ id: 'c', title: 'plugin:local.yaynay: 整理' }] }) : { items: [] })
  })
  await d.views([])
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), {})
})

test('待办在别处改过：旧按钮删不掉、勾不上', async () => {
  const todos = createTodos(await temp())
  const [made] = (await todos.change({ op: 'add', text: '原来的字' })).todos
  const was = todoStamp(made!)
  await todos.change({ op: 'edit', id: made!.id, was, text: '别处改成的字' })
  for (const change of [{ op: 'remove' as const }, { op: 'toggle' as const, done: true }, { op: 'edit' as const, text: '旧页面的字' }, { op: 'move' as const, to: 'doing' as const }]) {
    const out = await todos.change({ ...change, id: made!.id, was })
    assert.equal(out.changed, true, change.op)
    assert.deepEqual(out.todos.map((x) => [x.text, x.done]), [['别处改成的字', false]])
  }
})

test('确认派发后待办或对象变了：不派', async () => {
  const dir = await temp()
  const todos = createTodos(dir)
  const [todo] = (await todos.change({ op: 'add', text: '整理周报' })).todos
  let sends = 0
  let name = '甲'
  let note!: (text: string) => void
  const said = new Promise<string>((resolve) => (note = resolve))
  const d = createDispatcher({
    dir, todos, delayMs: 30, onDone: note, host: async () => ({ projects: [] }),
    run: async (args) => (args[0] === 'orchestration' ? (sends++, { messageId: 'm' }) : args[0] === 'bot' ? { bots: [{ id: 'b', name }] } : { agents: [] })
  })
  const request = { todoId: todo!.id, content: 'x', target: { kind: 'bot' as const, botId: 'b' }, seen: { text: '整理周报', name: '甲' } }
  assert.equal((await d.submit({ ...request, seen: { text: '旧的字', name: '甲' } })).ok, false)
  assert.equal((await d.submit(request)).ok, true)
  // 倒计时里对象改名。
  name = '乙'
  assert.match(await said, /变了/)
  assert.equal(sends, 0)
})

async function logWorld() {
  const now = Date.now()
  const world = { note: '甲', sent: '' }
  const handlers = createLogHandlers({
    dir: await temp(),
    run: async (args) => (args[0] === 'worktree' ? { worktrees: [{ worktreeId: 'w', path: '/demo', repo: 'Demo', agents: [{ orcaSessionId: 'a', updatedAt: now, displayName: '甲会话', lastAssistantMessage: world.note }] }] } : { bots: [] }),
    host: async () => ({ sessions: [], workspaces: [] }),
    ask: async (_, input) => ((world.sent = input), 'ok'),
    copy: async () => {},
    hasClaude: () => true
  })
  return { world, handlers, scope: { date: dayKey(now), scope: 'day' as const, group: '' } }
}

test('B07 看过预览后内容变了：不发，给回新的；再点才发。没看预览按当前内容发', async () => {
  const { world, handlers, scope } = await logWorld()
  const seen = (await handlers.requests.summaryPreview(scope)) as any
  world.note = '预览里没有的新内容'
  await handlers.requests.logRead({ force: true })
  const refused = (await handlers.requests.summaryStart({ ...scope, seen: seen.id })) as any
  assert.equal(refused.ok, false)
  assert.match(refused.preview.input, /预览里没有的新内容/)
  await tick(20)
  assert.equal(world.sent, '')
  assert.equal((await handlers.requests.summaryStart({ ...scope, seen: refused.preview.id })).ok, true)
  await until(() => world.sent)
  assert.equal(world.sent, refused.preview.input)

  const other = await logWorld()
  assert.equal((await other.handlers.requests.summaryStart(other.scope)).ok, true)
})

test('总结重新生成过：旧页面的「复制总结」不复制没看过的那份', async () => {
  const { handlers, scope } = await logWorld()
  await handlers.requests.summaryStart(scope)
  await until(async () => ((await handlers.requests.summaryRead(scope)) as { summary?: unknown }).summary)
  await assert.rejects(() => handlers.requests.summaryCopy({ ...scope, at: 1 }), /重新生成/)
})
