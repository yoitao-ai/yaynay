// 发送逻辑全部用假的命令行替身测，不碰真实 bot。
import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAnswerer } from '../src/answer.ts'
import { CliError, type Run } from '../src/cli.ts'
import { setLang } from '../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const request = { uid: 'u1', questionId: 'e1', botId: 'b1', number: 7, answers: ['要改：标题'] }

async function setup(options: { send?: () => any; item?: any } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  const world = {
    item: { status: 'needs_you', number: 7, title: '审稿', owner: { botId: 'b1' }, chat: { id: 'c1' }, question: { eventId: 'e1', decisions: [{ question: '能定稿吗?' }] } },
    sends: [] as string[][]
  }
  Object.assign(world.item, options.item)
  const run: Run = async (args) => {
    if (args[1] === 'item') return { item: structuredClone(world.item) }
    if (args[1] === 'chats') return { chats: [{ id: 'c1', closed: false }] }
    world.sends.push(args)
    return options.send ? options.send() : { message: { id: 'm1' } }
  }
  let finish!: (note: string) => void
  const done = () => new Promise<string>((resolve) => (finish = resolve))
  const make = () => createAnswerer({ run, dir, delayMs: 20, onDone: (note) => finish?.(note) })
  return { dir, world, make, done, answerer: make() }
}

test('过了撤销时间才发，用 handoff，内容按数组传，重启后也不重发', async () => {
  const { answerer, world, done, make } = await setup()
  const sent = done()
  assert.deepEqual(await answerer.submit(request), { ok: true })
  assert.equal(world.sends.length, 0)
  assert.deepEqual(await answerer.submit(request), { ok: false, reason: '这个问题已经答过了' })
  await sent
  assert.equal(world.sends.length, 1)
  const args = world.sends[0]!
  assert.equal(args[args.indexOf('--type') + 1], 'handoff')
  assert.equal(args[args.indexOf('--to') + 1], 'bot:b1')
  assert.equal(args[args.indexOf('--item') + 1], '7')
  assert.match(args[args.indexOf('--body') + 1]!, /能定稿吗\?\n回答：要改：标题/)
  assert.equal((await make().submit(request)).ok, false)
  assert.equal((await make().states())('u1', 'e1').state, 'sent')
})

test('撤销后什么都不发', async () => {
  const { answerer, world } = await setup()
  await answerer.submit(request)
  assert.equal(answerer.undo('u1', 'e1'), true)
  await new Promise((r) => setTimeout(r, 60))
  assert.equal(world.sends.length, 0)
  assert.equal((await answerer.states())('u1', 'e1').state, 'open')
})

test('问题换了或已答，不发并说明', async () => {
  for (const item of [{ status: 'in_progress' }, { question: { eventId: 'e2' } }, { owner: { botId: 'other' } }]) {
    const { answerer, world } = await setup({ item })
    const result = await answerer.submit(request)
    assert.equal(result.ok, false)
    assert.match(result.reason!, /没有发送/)
    assert.equal(world.sends.length, 0)
  }
})

test('等待期间问题变了，也不发', async () => {
  const { answerer, world, done } = await setup()
  const note = done()
  await answerer.submit(request)
  world.item.question.eventId = 'e2'
  assert.match(await note, /没有发送/)
  assert.equal(world.sends.length, 0)
})

test('明确失败可以重发；超时不能重发；只记在事项上不算发到', async () => {
  for (const [send, state] of [
    [() => Promise.reject(new CliError('refused', false)), 'open'],
    [() => Promise.reject(new CliError('timeout', true)), 'unknown'],
    [() => ({ recorded: { item: 7 } }), 'open']
  ] as const) {
    const { answerer, done } = await setup({ send })
    const note = done()
    await answerer.submit(request)
    await note
    assert.equal((await answerer.states())('u1', 'e1').state, state)
  }
})

test('记录文件损坏时不发送，也不覆盖它', async () => {
  const { answerer, world, dir } = await setup()
  await writeFile(join(dir, 'sent.json'), '{坏了')
  await assert.rejects(answerer.submit(request))
  assert.equal(world.sends.length, 0)
  assert.equal(await readFile(join(dir, 'sent.json'), 'utf8'), '{坏了')
})

test('回答不全不发', async () => {
  const { answerer } = await setup()
  assert.equal((await answerer.submit({ ...request, answers: [' '] })).ok, false)
  assert.equal((await answerer.submit({ ...request, answers: ['a', 'b'] })).ok, false)
})
