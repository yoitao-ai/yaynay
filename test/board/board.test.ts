// 看板：数据兼容、归列、能不能移、叫 bot 开始做、什么时候给「建议」。全部用假的命令行替身。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDone } from '../../src/board/done.ts'
import { createStarter } from '../../src/board/start.ts'
import { CliError, type Run } from '../../src/cli.ts'
import { createLook } from '../../src/look/store.ts'
import { createTodos } from '../../src/todos.ts'
import { todoStamp, type Group, type Need, type Snapshot } from '../../src/types.ts'
import { botColumn, canStart, cards, refuse, START_WAIT_MS, suggestion, todoColumn, type Bot } from '../../ui/board/model.ts'
import { setLang } from '../../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const dir = () => mkdtemp(join(tmpdir(), 'wb-'))
const read = async (file: string) => JSON.parse(await readFile(file, 'utf8'))

test('旧 todos.json 直接能读；只多一个 board 字段，旧版本读写不丢事项', async () => {
  const root = await dir()
  const file = join(root, 'todos.json')
  const old = [{ id: 'a', text: '甲', done: false, link: '', at: 1 }, { id: 'b', text: '乙', done: true, link: 'bot:x', at: 2 }]
  await writeFile(file, JSON.stringify({ version: 1, todos: old }))
  const todos = createTodos(root)
  assert.deepEqual((await todos.read()).todos, old)

  const on = async () => ({ id: 'a', was: todoStamp((await todos.read()).todos.find((x) => x.id === 'a')!) })
  await todos.change({ op: 'move', ...(await on()), to: 'doing' })
  let saved = await read(file)
  assert.equal(saved.version, 1)
  assert.deepEqual(Object.keys(saved.todos[0]).sort(), ['at', 'board', 'done', 'id', 'link', 'text'])
  assert.equal(saved.todos[0].done, false)
  assert.equal(todoColumn(saved.todos[0]), 'doing')
  assert.deepEqual(saved.todos[1], old[1])
  // 0.5.5 的校验只看 id 和 text，勾选、改字是整条展开再写，board 会原样留着。
  assert.ok(saved.todos.every((t: any) => typeof t.id === 'string' && typeof t.text === 'string'))

  await todos.change({ op: 'move', ...(await on()), to: 'done' })
  saved = await read(file)
  assert.ok(saved.todos[0].done && saved.todos[0].board.doneAt && !saved.todos[0].board.doing)
  // 撤销：放回移动前的样子。
  await todos.change({ op: 'restore', ...(await on()), done: false, board: { doing: 5 } })
  assert.deepEqual((await read(file)).todos[0].board, { doing: 5 })
  await todos.change({ op: 'restore', ...(await on()), done: false })
  assert.deepEqual((await read(file)).todos[0], old[0])
  // 列表里的勾选框也记完成时间。
  await todos.change({ op: 'toggle', ...(await on()), done: true })
  assert.ok((await read(file)).todos[0].board.doneAt)
})

test('看板选择只认固定的值，至少留一列，和颜色、深浅存在一起', async () => {
  const look = createLook(await dir())
  await look.setTheme('light')
  const set = async (input: unknown) => (await look.setBoard(input)).board
  assert.deepEqual(await set({ view: 'board', hidden: ['done', 'x'], wait: 'col' }), { view: 'board', hidden: ['done'], wait: 'col' })
  assert.deepEqual(await set({ view: '?', hidden: ['todo', 'doing', 'done'], wait: 9 }), { view: 'list', hidden: [], wait: 'fold' })
  assert.equal((await look.paint([], true)).theme, 'light')
})

const group = (items: Group['items'], extra: Partial<Group> = {}): Group => ({ key: 'bot:b1', kind: 'bot', name: '甲', spec: '', server: '', last: 1, tabs: [], auto: 0, items, error: '', ...extra })
const item = (uid: string) => ({ uid, n: 1, title: uid, wait: '', at: 1, live: false })

test('归列：我的、bot 的、7 天前的完成不显示', () => {
  const now = 100 * 864e5
  const data: Snapshot = {
    now, needs: [], dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {} },
    groups: [group({ planned: [item('p'), item('s')], in_progress: [item('i')], waiting: [item('w')] })],
    starts: { s: { phase: 'sent', at: now - 1000, sendsIn: 0, note: '' } },
    todos: {
      warning: '',
      todos: [
        { id: 't', text: '', done: false, link: '', at: now },
        { id: 'd', text: '', done: false, link: '', at: now, board: { doing: now } },
        { id: 'x', text: '', done: true, link: '', at: 1, board: { doneAt: now } },
        { id: 'old', text: '', done: true, link: '', at: 1 }
      ]
    }
  }
  const all = cards(data, [{ uid: 'f', title: '', groupKey: 'bot:b1', at: now }, { uid: 'o', title: '', groupKey: 'bot:b1', at: 1 }, { uid: 'i', title: '', groupKey: 'bot:b1', at: now }])
  assert.deepEqual(Object.fromEntries(all.map((c) => [c.id, c.col])), { t: 'todo', d: 'doing', x: 'done', p: 'todo', s: 'doing', i: 'doing', w: 'wait', f: 'done' })
})

test('30 分钟没开始就回到待办；没发成立刻回到待办', () => {
  const now = 1e12
  const start = (phase: 'sent' | 'unknown' | 'failed', ago: number) => ({ phase, at: now - ago, sendsIn: 0, note: '' })
  assert.equal(botColumn('planned', start('sent', START_WAIT_MS - 1), now), 'doing')
  assert.equal(botColumn('planned', start('sent', START_WAIT_MS), now), 'todo')
  assert.equal(botColumn('planned', start('unknown', 0), now), 'doing')
  assert.equal(botColumn('planned', start('failed', 0), now), 'todo')
  assert.equal(botColumn('in_progress', undefined, now), 'doing')
})

test('bot 的事只能待办→进行中；我的事三列随便移', () => {
  const bot = (status: Bot['status'], extra: Partial<Bot> = {}): Bot => ({ kind: 'bot', id: 'u', col: botColumn(status, extra.start, 0), title: '', at: 0, group: group({}), status, ...extra })
  assert.equal(refuse(bot('planned'), 'doing'), '')
  assert.equal(refuse(bot('planned'), 'todo'), null)
  for (const [status, to] of [['planned', 'done'], ['in_progress', 'todo'], ['in_progress', 'done'], ['waiting', 'doing'], ['done', 'todo']] as const) {
    assert.match(refuse(bot(status), to)!, /这一步由「甲」自己更新/)
  }
  // 通知过的不能再叫；别的电脑上的不能从本机叫。
  assert.ok(!canStart(bot('planned', { start: { phase: 'sent', at: 0, sendsIn: 0, note: '' } })))
  assert.ok(canStart(bot('planned', { start: { phase: 'failed', at: 0, sendsIn: 0, note: 'x' } })))
  const remote = bot('planned', { group: group({}, { server: '书房' }) })
  assert.ok(!canStart(remote))
  assert.match(refuse(remote, 'doing')!, /书房/)
  const mine = { kind: 'mine' as const, id: 't', col: 'done' as const, title: '', at: 0, todo: { id: 't', text: '', done: true, link: '', at: 0 } }
  assert.equal(refuse(mine, 'todo'), '')
  assert.equal(refuse(mine, 'doing'), '')
  assert.match(refuse(mine, 'wait')!, /只在/)
})

test('只有一个单选问题、有建议项、能在本机答，才给建议按钮', () => {
  const decision = { question: 'q', multi: false, replies: [{ label: '好', detail: '', recommended: true }] }
  const need = (extra: Partial<Need> = {}) => ({ server: '', state: 'open', decisions: [decision], ...extra }) as Need
  assert.equal(suggestion(need())!.label, '好')
  for (const extra of [
    { server: '书房' }, { state: 'pending' as const }, { decisions: [] }, { decisions: [decision, decision] },
    { decisions: [{ ...decision, multi: true }] }, { decisions: [{ ...decision, replies: [] }] },
    { decisions: [{ ...decision, replies: [{ label: '好', detail: '', recommended: false }] }] },
    { decisions: [{ ...decision, replies: [{ label: '我自己写', detail: '', recommended: true }] }] }
  ]) assert.equal(suggestion(need(extra)), undefined)
})

async function starting(options: { item?: object; send?: () => any } = {}) {
  const root = await dir()
  const world = { item: { status: 'planned', number: 7, title: '搬文章', owner: { botId: 'b1' }, ...options.item }, sends: [] as string[][] }
  const run: Run = async (args) => {
    if (args[1] === 'item') return { item: structuredClone(world.item) }
    if (args[1] === 'chats') return { chats: [] }
    world.sends.push(args)
    return options.send ? options.send() : { message: { id: 'm1' } }
  }
  let finish!: (note: string) => void
  const note = new Promise<string>((resolve) => (finish = resolve))
  const make = () => createStarter({ run, dir: root, delayMs: 20, onDone: finish })
  return { world, note, make, starter: make() }
}
const request = { uid: 'u1', botId: 'b1', title: '搬文章' }

test('叫它开始做：过了撤销时间才发，连点和重启都不会发第二次，不改事项状态', async () => {
  const { starter, world, note, make } = await starting()
  assert.deepEqual(await starter.submit(request), { ok: true })
  assert.equal((await starter.submit(request)).ok, false)
  assert.equal(world.sends.length, 0)
  assert.equal((await starter.views()).u1!.phase, 'pending')
  await note
  assert.equal(world.sends.length, 1)
  const args = world.sends[0]!
  assert.deepEqual(args.slice(0, 2), ['orchestration', 'send'])
  assert.equal(args[args.indexOf('--to') + 1], 'bot:b1')
  assert.equal(args[args.indexOf('--type') + 1], 'handoff')
  assert.equal(args[args.indexOf('--item') + 1], '7')
  assert.equal((await make().submit(request)).ok, false)
  assert.equal((await make().views()).u1!.phase, 'sent')
  // 看到它已经动起来了，记录作废。
  assert.deepEqual(await starter.views(['u1']), {})
})

test('撤销后不发；发前状态变了也不发', async () => {
  const undone = await starting()
  await undone.starter.submit(request)
  assert.equal(undone.starter.undo('u1'), true)
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(undone.world.sends.length, 0)
  assert.deepEqual(await undone.starter.views(), {})

  const late = await starting()
  await late.starter.submit(request)
  late.world.item.status = 'in_progress'
  assert.match(await late.note, /没有发送/)
  assert.equal(late.world.sends.length, 0)

  for (const item of [{ status: 'waiting' }, { owner: { botId: '别人' } }]) {
    const { starter, world } = await starting({ item })
    assert.equal((await starter.submit(request)).ok, false)
    assert.equal(world.sends.length, 0)
  }
})

test('发送失败记下原因，可以再试；超时算不确定，不再发', async () => {
  const failed = await starting({ send: () => Promise.reject(new CliError('refused', false)) })
  await failed.starter.submit(request)
  await failed.note
  assert.deepEqual([(await failed.starter.views()).u1!.phase, (await failed.starter.views()).u1!.note], ['failed', '发送失败：refused'])
  assert.equal((await failed.starter.submit(request)).ok, true)
  failed.starter.dispose()

  const unsure = await starting({ send: () => Promise.reject(new CliError('timeout', true)) })
  await unsure.starter.submit(request)
  await unsure.note
  assert.equal((await unsure.starter.views()).u1!.phase, 'unknown')
  assert.equal((await unsure.starter.submit(request)).ok, false)
})

test('做完的事项：翻到 7 天前就停，缓存一分钟', async () => {
  let now = 100 * 864e5
  const calls: string[][] = []
  const row = (uid: string, days: number) => ({ uid, title: uid, closedAt: now - days * 864e5, updatedAt: now - days * 864e5, chat: { id: `c${uid}` } })
  const run: Run = async (args) => {
    calls.push(args)
    return args.includes('--cursor') ? { items: [row('b', 6), row('c', 8)], nextCursor: '3' } : { items: [row('a', 1)], nextCursor: '2' }
  }
  const done = createDone(run, () => now)
  const bots = [{ id: 'b1', name: '甲', server: '' }]
  assert.deepEqual((await done.read(bots)).items.map((i) => i.uid), ['a', 'b'])
  assert.equal(calls.length, 2)
  assert.ok(calls[0]!.join(' ').includes('--status done'))
  await done.read(bots)
  assert.equal(calls.length, 2)
  assert.deepEqual(done.chat('a'), { chatId: 'ca', botId: 'b1' })
  now += 61_000
  await done.read(bots)
  assert.equal(calls.length, 4)
})
