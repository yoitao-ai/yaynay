// 派发：在途的不能被清掉重派；认工作区和会话只认接口给的编号。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Run } from '../../src/cli.ts'
import { createDispatcher } from '../../src/dispatch/dispatcher.ts'
import { setLang } from '../../src/i18n/index.ts'
import { createTodos } from '../../src/todos.ts'
import { until } from '../support/until.ts'

setLang('zh')

const toBot = { kind: 'bot' as const, botId: 'b' }
const toAgent = { kind: 'agent' as const, projectId: 'g', agent: 'claude' }

async function setup(send: () => Promise<any> = async () => ({ message: { id: 'm' } }), create?: () => any) {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  const todos = createTodos(dir)
  const id = (await todos.change({ op: 'add', text: '整理周报' })).todos[0]!.id
  const calls: string[][] = []
  const spaces: any[] = []
  const notes: string[] = []
  const run: Run = async (args) => {
    calls.push(args)
    if (args[0] === 'agent') return { agents: [{ id: 'claude', name: 'Claude' }] }
    if (args[1] === 'list') return { bots: [{ id: 'b', name: '甲' }] }
    if (args[0] === 'orchestration') return send()
    return {}
  }
  const host = async (method: string) => {
    if (method === 'project.list') return { projects: [{ id: 'g', name: '网站', kind: 'git', path: '/g', hostId: 'local' }] }
    if (method === 'workspace.list') return { workspaces: [...spaces] }
    if (method === 'workspace.create') {
      spaces.push({ id: 'other', projectId: 'g', path: '/g-other' })
      return create!()
    }
    return {}
  }
  const make = () => createDispatcher({ run, host, dir, todos, delayMs: 20, onDone: (note) => notes.push(note) })
  return { dir, id, calls, notes, make, sends: () => calls.filter((a) => a[0] === 'orchestration') }
}

test('M04 另一个窗口清不掉正在交的记录，也派不出第二份', async () => {
  let release!: (value: any) => void
  const held = new Promise((resolve) => (release = resolve))
  const w = await setup(() => held)
  const request = { todoId: w.id, target: toBot, seen: { text: '整理周报', name: '甲' }, content: 'x' }
  await w.make().submit(request)
  await until(() => w.sends().length)
  const other = w.make()
  const view = (await other.views([]))[w.id]!
  assert.equal(view.phase, 'sending')
  assert.equal(await other.forget(w.id, (view as any).attempt), false)
  assert.equal((await other.submit(request)).ok, false)
  release({ message: { id: 'm' } })
  await until(() => w.notes.length)
  assert.equal(w.sends().length, 1)
})

test('M04 持有进程没了才算无法确认；清记录要对上尝试编号', async () => {
  const w = await setup()
  const record = { todoId: w.id, title: '整理周报', at: 1, to: '甲', kind: 'bot', state: 'sending', attempt: 'a1', pid: 2 ** 22 + 12345 }
  await writeFile(join(w.dir, 'dispatch.json'), JSON.stringify({ [w.id]: record }))
  const d = w.make()
  assert.equal((await d.views([]))[w.id]!.phase, 'unknown')
  assert.equal(await d.forget(w.id, '旧的'), false)
  assert.equal(await d.forget(w.id, 'a1'), true)
})

test('M05 派给 bot 收到「只记账」回执：没派出去；回执不明：待核对', async () => {
  for (const [reply, phase] of [[{ recorded: true }, undefined], [{}, 'unknown']] as const) {
    const w = await setup(async () => reply)
    await w.make().submit({ todoId: w.id, target: toBot, seen: { text: '整理周报', name: '甲' }, content: 'x' })
    await until(() => w.notes.length)
    assert.equal((await w.make().views([]))[w.id]?.phase, phase)
  }
})

test('M06 创建失败时别处刚好多出一个工作区：不认领，不改它里面终端的名字', async () => {
  const w = await setup(undefined, () => {
    throw new Error('create failed')
  })
  await w.make().submit({ todoId: w.id, target: toAgent, seen: { text: '整理周报', name: '网站', kind: 'git', path: '/g' }, content: 'x' })
  await until(() => w.notes.length)
  const views = await w.make().views([{ worktreeId: 'other', path: '/g-other', agents: [{ address: 'term_x', orcaSessionId: 's', state: 'working' }] }])
  assert.equal(views[w.id]!.phase, 'unknown')
  assert.ok(!w.calls.some((a) => a[0] === 'terminal'))
  assert.ok(!(await readFile(join(w.dir, 'dispatch.json'), 'utf8')).includes('"other"'))
})

test('M06 接口只给了工作区、没给终端编号：里面唯一的会话不当成它，也不改名', async () => {
  const w = await setup(undefined, () => ({ workspaceId: 'made' }))
  await w.make().submit({ todoId: w.id, target: toAgent, seen: { text: '整理周报', name: '网站', kind: 'git', path: '/g' }, content: 'x' })
  await until(() => w.notes.length)
  const view = (await w.make().views([{ worktreeId: 'made', path: '/g-made', agents: [{ address: 'term_x', orcaSessionId: 's', state: 'working' }] }]))[w.id]!
  assert.match(view.status, /拿不到会话编号/)
  assert.ok(!w.calls.some((a) => a[0] === 'terminal'))
})
