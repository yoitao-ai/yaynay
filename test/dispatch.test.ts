// 派发全部用假的命令行和假的宿主接口测，不碰真实 bot 和项目。
import { assert, test } from 'orca/testing'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { CliError, type Run } from '../src/cli.ts'
import { createDispatcher } from '../src/dispatch/dispatcher.ts'
import { agentStatus, botStatus } from '../src/dispatch/status.ts'
import { createTodos } from '../src/todos.ts'
import { setLang } from '../src/i18n/index.ts'
import { todoStamp } from '../src/types.ts'
import { until } from './support/until.ts'

// 这个文件按中文界面断言。
setLang('zh')

/** 只用在「不该发生」的地方：给它一点时间，再看确实没发生。 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 90))
const toBot = { kind: 'bot' as const, botId: 'b1' }
/** 页面点确认时带上的内容。 */
const seenBot = { text: '整理周报', name: '研究' }
const seenGit = { text: '整理周报', name: '网站', kind: 'git', path: '/g' }
const seenFolder = { text: '整理周报', name: '资料', kind: 'folder', path: '/f/' }

async function setup(fail: { send?: Error; create?: Error; half?: boolean } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  const todos = createTodos(dir)
  const id = (await todos.change({ op: 'add', text: '整理周报' })).todos[0]!.id
  const sends: string[][] = []
  const calls: [string, any][] = []
  const world = { item: undefined as any, chat: true }
  const run: Run = async (args) => {
    const what = `${args[0]} ${args[1]}`
    if (what === 'bot list') return { bots: [{ id: 'b1', name: '研究' }, { id: 'r', name: '远程', server: { on: 'x' } }] }
    if (what === 'agent installed') return { agents: [{ id: 'claude', name: 'Claude' }] }
    if (what === 'bot chats') return { chats: world.chat ? [{ id: 'c1', title: 'plugin:local.yaynay: 整理周报' }] : [] }
    if (what === 'bot item') return { items: world.item ? [world.item] : [] }
    if (what === 'orchestration send') {
      sends.push(args)
      if (fail.send) throw fail.send
      return { message: { id: 'm1' } }
    }
    return {}
  }
  const spaces: any[] = [{ id: 'wg', projectId: 'old', path: '/g-new' }, { id: 'wf', projectId: 'f', path: '/f' }]
  const host = async (method: string, params?: any) => {
    calls.push([method, params])
    if (method === 'project.list') return { projects: [{ id: 'g', name: '网站', kind: 'git', path: '/g', hostId: 'local' }, { id: 'f', name: '资料', kind: 'folder', path: '/f/', hostId: null }, { id: 'h', name: '自己', kind: 'folder', path: dir, hidden: true }] }
    if (method === 'workspace.list') return { workspaces: [...spaces] }
    if (method === 'workspace.create') {
      // half：工作区建出来了，Agent 启动时报错。
      if (fail.half) spaces.push({ id: 'new', projectId: 'g', path: '/g-half' })
      if (fail.create) throw fail.create
      return { workspaceId: 'wg', terminalId: 'term_1' }
    }
    if (method === 'agent.launch') return { terminalId: 'term_2' }
    return {}
  }
  const notes: string[] = []
  const make = () => createDispatcher({ run, host, dir, todos, delayMs: 30, onDone: (n) => notes.push(n) })
  return { dir, todos, id, sends, calls, notes, world, make, dispatcher: make() }
}

test('确认后过了撤销时间才发；handoff 开新会话；连点和重启后都不重复', async () => {
  const w = await setup()
  const request = { todoId: w.id, target: toBot, seen: seenBot, content: '整理周报，--body 也只是文字' }
  const [first, second] = await Promise.all([w.dispatcher.submit(request), w.dispatcher.submit(request)])
  assert.equal([first, second].filter((r) => r.ok).length, 1)
  assert.equal(w.sends.length, 0)
  assert.equal((await w.dispatcher.views([]))[w.id]!.phase, 'pending')
  await until(() => w.notes.length)
  assert.equal(w.sends.length, 1)
  const args = w.sends[0]!
  const flag = (name: string) => args[args.indexOf(name) + 1]
  assert.deepEqual([flag('--to'), flag('--type'), flag('--chat'), flag('--subject'), flag('--body')], ['bot:b1', 'handoff', 'new', '整理周报', request.content])
  assert.equal((await w.make().submit(request)).ok, false)
  await settle()
  assert.equal(w.sends.length, 1)

  // 重启后靠会话认出对方的事项。
  const after = () => w.make().views([]).then((v) => v[w.id]!.status)
  assert.equal(await after(), '停下了，去看看（对方还没建事项）')
  w.world.item = { uid: 'i', status: 'needs_you' }
  assert.equal(await after(), '等你')
  w.world.item = { uid: 'i', status: 'done' }
  assert.equal(await after(), '对方事项已完成')
  // 完成与否只由主人勾。
  assert.equal((await w.todos.read()).todos[0]!.done, false)
})

test('撤销后什么都没发；不认识的对象和勾完的事项不派', async () => {
  const w = await setup()
  await w.dispatcher.submit({ todoId: w.id, target: toBot, seen: seenBot, content: 'x' })
  assert.equal(w.dispatcher.undo(w.id), true)
  await settle()
  assert.equal(w.sends.length, 0)
  assert.equal((await w.dispatcher.submit({ todoId: w.id, target: { kind: 'bot', botId: 'r' }, seen: seenBot, content: 'x' })).ok, false)
  await w.todos.change({ op: 'toggle', id: w.id, done: true, was: todoStamp((await w.todos.read()).todos[0]!) })
  assert.equal((await w.dispatcher.submit({ todoId: w.id, target: toBot, seen: seenBot, content: 'x' })).ok, false)
})

test('发送明确失败可以再派；不确定的记下来，不能再派，只能主人清掉', async () => {
  const sure = await setup({ send: new CliError('no bot', false) })
  await sure.dispatcher.submit({ todoId: sure.id, target: toBot, seen: seenBot, content: 'x' })
  await until(() => sure.notes.length)
  assert.equal((await sure.dispatcher.views([]))[sure.id], undefined)

  const unsure = await setup({ send: new CliError('超时', true) })
  await unsure.dispatcher.submit({ todoId: unsure.id, target: toBot, seen: seenBot, content: 'x' })
  await until(() => unsure.notes.length)
  assert.equal((await unsure.make().views([]))[unsure.id]!.phase, 'unknown')
  assert.equal((await unsure.make().submit({ todoId: unsure.id, target: toBot, seen: seenBot, content: 'x' })).ok, false)
  assert.equal(await unsure.dispatcher.forget(unsure.id, (await unsure.dispatcher.views([]))[unsure.id]!.attempt!), true)
})

test('权限不够时什么都没建，记录清掉、还能再派', async () => {
  const w = await setup({ create: new Error('plugin does not have the "workspace:create" capability') })
  await w.dispatcher.submit({ todoId: w.id, target: { kind: 'agent', projectId: 'g', agent: 'claude' }, seen: seenGit, content: '做' })
  await until(() => w.notes.length)
  assert.equal((await w.dispatcher.views([]))[w.id], undefined)
  assert.ok(w.notes[0]!.startsWith('没有派出去'))
})

test('工作区建好但 Agent 没起来：照实显示位置，不重建', async () => {
  const w = await setup({ create: new Error('agent failed; the workspace was created: new'), half: true })
  const request = { todoId: w.id, target: { kind: 'agent' as const, projectId: 'g', agent: 'claude' }, seen: seenGit, content: '做' }
  await w.dispatcher.submit(request)
  await until(() => w.notes.length)
  const view = (await w.make().views([{ worktreeId: 'x', path: '/g-half', agents: [] }]))[w.id]!
  assert.equal(view.status, '工作区建好了，Agent 没启动成功。工作区：/g-half')
  assert.equal((await w.make().submit(request)).ok, false)
  assert.equal(w.calls.filter(([m]) => m === 'workspace.create').length, 1)
})

test('Git 项目开新工作区；文件夹项目在原处开；之后按会话认状态', async () => {
  const git = await setup()
  await git.dispatcher.submit({ todoId: git.id, target: { kind: 'agent', projectId: 'g', agent: 'claude' }, seen: seenGit, content: '做' })
  await until(() => git.notes.length)
  const made = git.calls.find(([m]) => m === 'workspace.create')![1]
  assert.deepEqual(made, { projectId: 'g', name: '整理周报', agent: 'claude', prompt: '做' })
  assert.ok(!git.calls.some(([m]) => m === 'agent.launch'))
  const tree = (agents: any[]) => [{ worktreeId: 'repo::/g-new', path: '/g-new/', agents }]
  const status = async (trees: any[]) => (await git.make().views(trees))[git.id]!.status
  assert.equal(await status(tree([{ address: 'term_1', orcaSessionId: 's', state: 'working' }])), '在做')
  // 重启后终端句柄变了，仍按会话 id 认。
  assert.equal(await status(tree([{ address: 'term_9', orcaSessionId: 's', state: 'done' }])), '停下了，去看看')
  assert.equal(await status(tree([])), '会话已关闭或找不到。工作区：/g-new')
  assert.equal(await status([]), '工作区已经不在了')

  const folder = await setup()
  await folder.dispatcher.submit({ todoId: folder.id, target: { kind: 'agent', projectId: 'f', agent: 'claude' }, seen: seenFolder, content: '做' })
  await until(() => folder.notes.length)
  assert.deepEqual(folder.calls.find(([m]) => m === 'agent.launch')![1], { workspaceId: 'wf', agent: 'claude', prompt: '做' })
  assert.ok(!folder.calls.some(([m]) => m === 'workspace.create'))
})

test('停下了不等于完成', () => {
  assert.equal(botStatus({ status: 'in_progress' }, 'done', true), '停下了，去看看')
  assert.equal(botStatus({ status: 'waiting' }, undefined, true), '停下了，去看看')
  assert.equal(botStatus({ status: 'canceled' }, 'done', true), '停下了，去看看')
  assert.equal(botStatus(undefined, 'blocked', true), '等你')
  assert.equal(agentStatus('done', true), '停下了，去看看')
})
