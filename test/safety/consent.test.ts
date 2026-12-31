// 确认之后、写下的字还没存上之前：别处动过的东西不能照旧发，写的字不能丢。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAnswerer } from '../../src/answer.ts'
import { createStarter } from '../../src/board/start.ts'
import { run as cli, CliError, type Run } from '../../src/cli.ts'
import { createDispatcher } from '../../src/dispatch/dispatcher.ts'
import { setLang } from '../../src/i18n/index.ts'
import { buildGroups } from '../../src/shape.ts'
import { createTodos } from '../../src/todos.ts'
import { todoStamp } from '../../src/types.ts'
import { bindActions } from '../../ui/actions.ts'
import { dropSentDrafts, state } from '../../ui/state.ts'
import { orphans } from '../../ui/views/todos.ts'
import { until } from '../support/until.ts'

setLang('zh')

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))
const tick = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))
const gate = () => {
  let open!: () => void
  const wait = new Promise<void>((resolve) => (open = resolve))
  return { wait, open }
}

test('F01 最后一次查对象的时候待办被删了：不派，占位也收回', async () => {
  const dir = await temp()
  const todos = createTodos(dir)
  const [todo] = (await todos.change({ op: 'add', text: '整理周报' })).todos
  const looking = gate()
  const go = gate()
  const done = gate()
  let lists = 0
  let sends = 0
  const d = createDispatcher({
    dir, todos, delayMs: 10, onDone: done.open, host: async () => ({ projects: [] }),
    run: async (args) => {
      if (args[0] === 'orchestration') return sends++, { messageId: 'm' }
      if (args[0] === 'agent') return { agents: [] }
      if (++lists === 2) {
        looking.open()
        await go.wait
      }
      return { bots: [{ id: 'b', name: '甲' }] }
    }
  })
  assert.equal((await d.submit({ todoId: todo!.id, content: 'x', target: { kind: 'bot', botId: 'b' }, seen: { text: '整理周报', name: '甲' } })).ok, true)
  await looking.wait
  await todos.change({ op: 'remove', id: todo!.id, was: todoStamp(todo!) })
  go.open()
  await done.wait
  assert.equal(sends, 0)
  assert.deepEqual(await d.views([]), {})
})

/** 页面实际拿来确认、发回去的标题。 */
function confirmable(title: string): string {
  const bot = { id: 'b', name: '甲', chats: [], items: [{ uid: 'u', number: 1, status: 'planned', title }] }
  const card = buildGroups([], [bot as any]).groups.find((g) => g.key === 'bot:b')!.items.planned![0]!
  return (card as { full?: string }).full ?? card.title
}

test('F02 长标题只改了后半段：确认过的那版不发；页面拿得到完整标题', async () => {
  const head = '客户甲的季度复盘材料，交付对象和范围见下面这一段说明，务必在周五之前整理好并发给相关的几位同事，抄送项目负责人和财务对接人，邮件标题里写清楚版本号：'
  const before = `${head}旧的收件人`
  const item = { uid: 'u', number: 1, status: 'planned', title: `${head}新的收件人`, owner: { botId: 'b' } }
  let sends = 0
  const run: Run = async (args) => (args[1] === 'item' ? { item } : args[0] === 'orchestration' ? (sends++, { messageId: 'm' }) : { chats: [] })
  const starter = createStarter({ run, dir: await temp(), delayMs: 5 })
  assert.equal((await starter.submit({ uid: 'u', botId: 'b', title: confirmable(before) })).ok, false)
  await tick()
  assert.equal(sends, 0)
  assert.equal(confirmable(before), before)
})

test('F03 没有选项的问题：答复里带正文；没有正文才用标题', async () => {
  for (const [text, expected] of [['要不要删掉旧的备份？', /问题：要不要删掉旧的备份？/], ['', /问题：事项标题/]] as const) {
    let body = ''
    const done = gate()
    const item = { number: 1, status: 'needs_you', title: '事项标题', owner: { botId: 'b' }, question: { eventId: 'q', text, decisions: [] }, chat: { id: 'c' } }
    const answerer = createAnswerer({
      dir: await temp(), delayMs: 5, onDone: done.open,
      run: async (args) => (args[1] === 'item' ? { item } : args[1] === 'chats' ? { chats: [{ id: 'c' }] } : args[0] === 'orchestration' ? ((body = args.at(-1)!), { messageId: 'm' }) : {})
    })
    assert.equal((await answerer.submit({ uid: 'i', number: 1, botId: 'b', questionId: 'q', answers: ['好'] })).ok, true)
    await done.wait
    assert.match(body, expected)
  }
})

/** 页面的处理函数接到一个真的待办存储上。 */
function page(call: (name: string, input: any) => Promise<any>) {
  const handlers: Record<string, (event: any) => void> = {}
  Object.assign(globalThis, {
    CSS: { escape: (s: string) => s },
    document: { addEventListener: (name: string, f: any) => (handlers[name] = f), querySelector: () => null },
    orca: { host: { call: async (_: string, p: any) => ({ output: await call(p.name, p.input) }) } }
  })
  bindActions({ render() {}, keepView() {}, refresh: async () => {}, toast() {}, relang() {}, setSample() {} })
  return {
    click: (dataset: Record<string, string>) => handlers.click!({ target: { closest: () => ({ dataset }) } }),
    submit: (dataset: Record<string, string>) => handlers.submit!({ preventDefault() {}, target: { dataset } })
  }
}

test('F04 编辑撞上别处的改动：框和字都在，选了「仍用我写的」才覆盖', async () => {
  const todos = createTodos(await temp())
  const [todo] = (await todos.change({ op: 'add', text: '原来的' })).todos
  const p = page((_, change) => todos.change(change))
  state.data = { todos: { todos: [todo!], warning: '' }, needs: [] } as any
  p.click({ act: 'edit', id: todo!.id, was: todoStamp(todo!) })
  state.editText = '我写了很长一段'
  const [other] = (await todos.change({ op: 'edit', id: todo!.id, was: todoStamp(todo!), text: '别处改的' })).todos
  p.submit({ form: 'edit' })
  await until(() => state.data!.todos.todos[0]!.text === '别处改的')
  assert.deepEqual([state.editing, state.editText, state.data!.todos.todos[0]!.text], [todo!.id, '我写了很长一段', '别处改的'])
  p.click({ act: 'editKeep', was: todoStamp(other!) })
  p.submit({ form: 'edit' })
  await until(() => !state.editing)
  assert.deepEqual([state.editing, (await todos.read()).todos[0]!.text], ['', '我写了很长一段'])

  // 别处删掉了：记成新的一条。
  const [now] = (await todos.read()).todos
  p.click({ act: 'edit', id: now!.id, was: todoStamp(now!) })
  state.editText = '删掉后还想留着'
  state.data!.todos = await todos.change({ op: 'remove', id: now!.id, was: todoStamp(now!) })
  p.submit({ form: 'again' })
  await until(() => !state.editing)
  assert.deepEqual([state.editing, (await todos.read()).todos.map((x) => x.text)], ['', ['删掉后还想留着']])
})

test('F04 写不进去或没发成：新增的字和手写的答复原样留着', async () => {
  let fail = true
  const p = page(async (name) => {
    if (fail && name === 'todo') throw new Error('磁盘写不了')
    return name === 'todo' ? { todos: [], warning: '' } : { ok: false, reason: '问题换了' }
  })
  state.data = { todos: { todos: [], warning: '' }, needs: [] } as any
  state.todoText = '还没记上'
  p.submit({ form: 'add' })
  await tick()
  assert.equal(state.todoText, '还没记上')
  fail = false
  p.submit({ form: 'add' })
  await tick()
  assert.equal(state.todoText, '')

  const need = { uid: 'i', number: 1, questionId: 'q', groupKey: 'bot:b', decisions: [], state: 'open' }
  state.data!.needs = [need as any]
  state.drafts['i:q:bot:b'] = { step: 0, answers: [], picked: [], text: '手写的一长段' }
  p.submit({ form: 'own', key: 'i:q:bot:b', step: '0' })
  await tick()
  assert.equal(state.drafts['i:q:bot:b']?.text, '手写的一长段')
  Object.assign(state, { data: null, drafts: {}, editing: '' })
})

test('命令回的 JSON 不是对象：按说不清处理', async () => {
  if (process.platform === 'win32') return
  const fake = join(await temp(), 'orca')
  await writeFile(fake, '#!/bin/sh\necho null\n', { mode: 0o755 })
  const before = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = fake
  try {
    await assert.rejects(() => cli(['status']), (error: unknown) => error instanceof CliError && error.ran)
  } finally {
    if (before === undefined) delete process.env.ORCA_CLI_COMMAND
    else process.env.ORCA_CLI_COMMAND = before
  }
})

test('R01 按「保存」就是改，清单没读成不算删掉；存的时候输入框只读', async () => {
  const todos = createTodos(await temp())
  const [todo] = (await todos.change({ op: 'add', text: '原来的' })).todos
  const held = gate()
  const ops: string[] = []
  const p = page(async (_, change) => {
    ops.push(change.op)
    await held.wait
    return todos.change(change)
  })
  state.data = { todos: { todos: [todo!], warning: '' }, needs: [], groups: [] } as any
  p.click({ act: 'edit', id: todo!.id, was: todoStamp(todo!) })
  state.editText = '改过的'
  state.data!.todos = { todos: [], warning: '待办读不出来' }
  assert.match(orphans(), /data-form="edit"/)
  p.submit({ form: 'edit' })
  state.data!.todos = { todos: [], warning: '' }
  assert.match(orphans(), /readonly/)
  held.open()
  await until(() => !state.editing)
  assert.deepEqual([ops, (await todos.read()).todos.map((x) => x.text)], [['edit'], ['改过的']])
  Object.assign(state, { data: null, editing: '' })
})

test('R02 别处先答了：没发过、或发过又改了的字都留着', () => {
  const need = { uid: 'i', questionId: 'q', groupKey: 'bot:b', state: 'sent', answers: ['别处的回答'] }
  state.drafts['i:q:bot:b'] = { step: 0, answers: [], picked: [], text: '我没发的字' }
  dropSentDrafts([need as any])
  assert.equal(state.drafts['i:q:bot:b']?.text, '我没发的字')
  const mine = { step: 0, answers: ['我的'], picked: [] as string[], text: '我的', sent: JSON.stringify([['我的'], '我的', []]) }
  state.drafts['i:q:bot:b'] = { ...mine, text: '我的，又改了' }
  dropSentDrafts([{ ...need, answers: ['我的'] } as any])
  assert.equal(state.drafts['i:q:bot:b']?.text, '我的，又改了')
  state.drafts['i:q:bot:b'] = mine
  dropSentDrafts([{ ...need, answers: ['我的'] } as any])
  assert.equal(state.drafts['i:q:bot:b'], undefined)
})

test('同名的两次派发同时找对话：只有一条认得到', async () => {
  const dir = await temp()
  const file = join(dir, 'dispatch.json')
  const record = (todoId: string) => ({ todoId, title: '同一个标题', at: Date.now(), to: '甲', kind: 'bot', state: 'sent', attempt: todoId, botId: 'b' })
  await writeFile(file, JSON.stringify({ x: record('x'), y: record('y') }))
  const both = gate()
  let asked = 0
  const d = createDispatcher({
    dir, todos: createTodos(dir), host: async () => ({}),
    run: async (args) => {
      if (args[1] !== 'chats') return { items: [] }
      if (++asked === 2) both.open()
      await both.wait
      return { chats: [{ id: 'only', title: 'plugin:local.yaynay: 同一个标题' }] }
    }
  })
  await d.views([])
  const saved = Object.values(JSON.parse(await readFile(file, 'utf8'))) as { chatId?: string }[]
  assert.deepEqual(saved.map((r) => r.chatId).filter(Boolean), ['only'])
})
