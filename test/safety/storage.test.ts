// 存储：锁只认持有者，坏文件不当空的，权限只给自己，写不成不留垃圾。
import { assert, test } from 'orca/testing'
import { execFile, spawn } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readdir, readFile, stat, utimes, symlink, writeFile } from 'node:fs/promises'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAnswerer } from '../../src/answer.ts'
import { createStarter } from '../../src/board/start.ts'
import type { Run } from '../../src/cli.ts'
import { createDispatcher } from '../../src/dispatch/dispatcher.ts'
import { locked, readJson, tighten, writeJson } from '../../src/files.ts'
import { setLang } from '../../src/i18n/index.ts'
import { createLogHandlers } from '../../src/log/handlers.ts'
import { dayKey } from '../../src/log/day.ts'
import { findOrca } from '../../src/platform/find.ts'
import { createTodos } from '../../src/todos.ts'
import activate, { deactivate } from '../../src/worker.ts'
import { until } from '../support/until.ts'

setLang('zh')

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))
const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const mode = async (file: string) => (await stat(file)).mode & 0o777
const posix = process.platform !== 'win32'

/** 另开一个进程跑一段用到 files.ts 的代码。 */
async function child(dir: string, body: string) {
  const script = join(dir, 'child.mjs')
  const source = new URL('../../src/files.ts', import.meta.url).href
  await writeFile(script, `import { locked, readJson, writeJson } from ${JSON.stringify(source)}\nconst file = process.argv[2]\n${body}\n`)
  return { args: ['--experimental-strip-types', '--no-warnings', script], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } }
}

test('M07 两个进程：持有者还活着，锁再旧也不抢', async () => {
  const dir = await temp()
  const file = join(dir, 'n.json')
  await writeJson(file, [])
  let done: Promise<void> | undefined
  await locked(file, async () => {
    const seen = (await readJson<string[]>(file))!
    const old = new Date(Date.now() - 60_000)
    await utimes(join(dir, 'lock.db'), old, old)
    const c = await child(dir, `await locked(file, async () => writeJson(file, [...await readJson(file), 'second']))`)
    done = new Promise((resolve, reject) => execFile(process.execPath, [...c.args, file], { env: c.env }, (e) => (e ? reject(e) : resolve())))
    await tick(600)
    await writeJson(file, [...seen, 'first'])
  })
  await done
  assert.deepEqual(await readJson(file), ['first', 'second'])
})

test('M07 两个进程：持有者中途死掉，锁能接手', async () => {
  const dir = await temp()
  const file = join(dir, 'n.json')
  const c = await child(dir, `await locked(file, async () => { process.stdout.write('held'); await new Promise((r) => setTimeout(r, 60000)) })`)
  const holder = spawn(process.execPath, [...c.args, file], { env: c.env })
  await new Promise((resolve) => holder.stdout.once('data', resolve))
  holder.kill('SIGKILL')
  await new Promise((resolve) => holder.once('exit', resolve))
  assert.equal(await locked(file, async () => 1), 1)
})

test('M08 能解析但形状不对的记录：原件不动，什么都不发', async () => {
  for (const bad of ['[]', '{"k":1}', 'null', '{"k":{"at":"x"}}', '{坏的']) {
    const dir = await temp()
    for (const name of ['sent.json', 'started.json', 'dispatch.json']) await writeFile(join(dir, name), bad)
    const todos = createTodos(dir)
    const id = (await todos.change({ op: 'add', text: 'x' })).todos[0]!.id
    let sends = 0
    const run: Run = async (args) => {
      if (args[0] === 'orchestration') sends++
      if (args[1] === 'item') return { item: { status: args[0] ? 'needs_you' : '', number: 1, owner: { botId: 'b' }, chat: { id: 'c' }, question: { eventId: 'q' } } }
      if (args[1] === 'list') return { bots: [{ id: 'b', name: '甲' }] }
      return { chats: [{ id: 'c' }], agents: [], message: { id: 'm' } }
    }
    const answer = createAnswerer({ run, dir, delayMs: 10 }).submit({ uid: 'u', questionId: 'q', botId: 'b', number: 1, answers: ['好'] })
    assert.equal(await answer.then((r) => r.ok, () => false), false)
    const start = createStarter({ run, dir, delayMs: 10 }).submit({ uid: 'u', botId: 'b', title: '' })
    assert.equal(await start.then((r) => r.ok, () => false), false)
    const hand = await createDispatcher({ run, dir, todos, delayMs: 10, host: async () => ({ projects: [] }) }).submit({ todoId: id, target: { kind: 'bot', botId: 'b' }, seen: { text: 'x', name: '甲' }, content: 'x' })
    assert.equal(hand.ok, false)
    await tick(40)
    assert.equal(sends, 0, bad)
    for (const name of ['sent.json', 'started.json', 'dispatch.json']) assert.equal(await readFile(join(dir, name), 'utf8'), bad)
  }
})

test('M09 恢复坏待办时另一处刚存的内容不会被抹掉', async () => {
  const dir = await temp()
  const file = join(dir, 'todos.json')
  await writeFile(file, '{"todos":[')
  let reached!: () => void
  let resume!: () => void
  const atBackup = new Promise<void>((resolve) => (reached = resolve))
  const held = new Promise<void>((resolve) => (resume = resolve))
  const fs = process.getBuiltinModule('node:fs/promises') as any
  const original = fs.copyFile
  let copies = 0
  fs.copyFile = async (...args: any[]) => {
    await original(...args)
    if (++copies === 1) {
      reached()
      await held
    }
  }
  syncBuiltinESMExports()
  try {
    const slow = createTodos(dir).read()
    await atBackup
    const saved = createTodos(dir).change({ op: 'add', text: '新记的' })
    await Promise.race([saved, tick(200)])
    resume()
    await Promise.all([slow, saved])
  } finally {
    fs.copyFile = original
    syncBuiltinESMExports()
  }
  assert.deepEqual((await readJson<any>(file)).todos.map((t: any) => t.text), ['新记的'])
})

test('M10 目录 0700，文件和备份 0600；旧的宽权限在启动时收紧', async () => {
  if (!posix) return
  const umask = process.umask(0o022)
  try {
    const dir = join(await temp(), 'data')
    await createTodos(dir).change({ op: 'add', text: 'x' })
    assert.deepEqual([await mode(dir), await mode(join(dir, 'todos.json'))], [0o700, 0o600])
    await writeFile(join(dir, 'todos.json'), '{坏的', { mode: 0o644 })
    await createTodos(dir).read()
    for (const name of await readdir(dir)) assert.equal(await mode(join(dir, name)), 0o600, name)

    const old = join(await temp(), 'old')
    await mkdir(old, { mode: 0o755 })
    await chmod(old, 0o755)
    activate({ host: { call: async () => ({}) }, panels: { handle() {} }, commands: { register() {} }, log() {} } as any, { dir: old, run: async () => ({ bots: [], worktrees: [] }), locale: 'zh-CN' })
    await until(async () => (await mode(old)) === 0o700)
    deactivate()
    assert.equal(await mode(old), 0o700)
  } finally {
    process.umask(umask)
  }
})

test('写到一半失败：原文件完整，临时文件删掉', async () => {
  const dir = await temp()
  const file = join(dir, 'data.json')
  await writeJson(file, { original: true })
  const fs = process.getBuiltinModule('node:fs/promises') as any
  const original = fs.writeFile
  fs.writeFile = async (dest: string, payload: string, ...rest: any[]) => {
    await original(dest, String(payload).slice(0, 4), ...rest)
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' })
  }
  syncBuiltinESMExports()
  try {
    await assert.rejects(() => writeJson(file, { replaced: true }))
  } finally {
    fs.writeFile = original
    syncBuiltinESMExports()
  }
  assert.deepEqual(await readdir(dir), ['data.json'])
  assert.deepEqual(await readJson(file), { original: true })
})

test('一条坏日志不让整个日志打不开，原文件也不改', async () => {
  const dir = await temp()
  const now = Date.now()
  const file = join(dir, 'log', `${dayKey(now)}.json`)
  const good = { key: 's:a', hid: '', groupKey: 'bot:b', group: '甲', title: '好的那条', auto: false, main: false, wsId: '', chatId: '', botId: '', at: now, say: '', started: false }
  const text = JSON.stringify({ version: 1, entries: [null, { at: 'x' }, good] })
  await mkdir(join(dir, 'log'), { recursive: true })
  await writeFile(file, text)
  const log = createLogHandlers({ run: async () => ({ worktrees: [], bots: [] }), host: async () => ({ sessions: [], workspaces: [] }), dir, ask: async () => '', copy: async () => {} })
  const read = await log.requests.logRead({})
  assert.deepEqual(read.days[0]!.entries.map((e) => e.title), ['好的那条'])
  assert.ok(read.errors.some((e) => e.includes('坏记录')))
  assert.equal(await readFile(file, 'utf8'), text)
})

test('找命令只认绝对路径、能执行的文件', async () => {
  if (!posix) return
  const plain = await temp()
  const good = await temp()
  await writeFile(join(plain, 'orca-ide'), '', { mode: 0o644 })
  await writeFile(join(good, 'orca-ide'), '', { mode: 0o755 })
  const lookup = { platform: 'linux' as const, home: plain, env: { PATH: `${plain}:${good}` } }
  assert.equal(findOrca(lookup), join(good, 'orca-ide'))
  assert.equal(findOrca({ ...lookup, env: { PATH: 'relative' }, exists: () => true })?.startsWith('/'), true)
})

test('B04 旧版本的空锁文件不挡路；清理不会删到别人的锁（不再有清理这一步）', async () => {
  const dir = await temp()
  const file = join(dir, 'n.json')
  await writeFile(`${file}.lock`, '')
  assert.equal(await locked(file, async () => 1), 1)
  assert.equal(await mode(join(dir, 'lock.db')), posix ? 0o600 : await mode(join(dir, 'lock.db')))
})

test('B05 只收紧数据根目录：里面别的文件原样，根是链接就不动', async () => {
  if (!posix) return
  const dir = await temp()
  const tool = join(dir, 'user-tool')
  await writeFile(tool, 'x')
  await chmod(tool, 0o755)
  await chmod(dir, 0o755)
  const link = join(await temp(), 'link')
  await symlink(dir, link)
  await tighten(link)
  assert.equal(await mode(dir), 0o755)
  await tighten(dir)
  assert.deepEqual([await mode(dir), await mode(tool)], [0o700, 0o755])
})
