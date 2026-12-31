// 投递：只发主人现在看着、确认过的那一个问题，发到原会话；拿不准就别当没发。
import { assert, test } from 'orca/testing'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createAnswerer } from '../../src/answer.ts'
import { createStarter } from '../../src/board/start.ts'
import { CliError, run as cli, type Run } from '../../src/cli.ts'
import { setLang } from '../../src/i18n/index.ts'
import { bindActions } from '../../ui/actions.ts'
import { bindBoard } from '../../ui/board/actions.ts'
import { state } from '../../ui/state.ts'

setLang('zh')

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

/** 页面的点击处理装到假的 document 上，记下它向 worker 要了什么。 */
function page() {
  const handlers: Record<string, ((event: any) => void)[]> = {}
  const requested: [string, any][] = []
  const toasts: string[] = []
  Object.assign(globalThis, {
    CSS: { escape: (s: string) => s },
    document: {
      addEventListener: (name: string, f: any) => (handlers[name] ??= []).push(f),
      querySelector: () => null,
      querySelectorAll: () => []
    },
    orca: { host: { call: async (_: string, p: any) => (requested.push([p.name, p.input]), { output: { ok: true } }) } }
  })
  const ui = { render() {}, keepView() {}, refresh: async () => {}, toast: (m: string) => void toasts.push(m) }
  const actions = bindActions({ ...ui, relang() {}, setSample() {} })
  bindBoard({ ...ui, ...actions })
  const emit = (name: string, target: any) => handlers[name]!.forEach((f) => f({ target, preventDefault() {} }))
  const click = (dataset: Record<string, string>) => {
    const button: any = { dataset, closest: (s: string) => (s === 'button' ? button : null) }
    emit('click', button)
  }
  return { requested, toasts, emit, click, sent: (name: string) => requested.filter(([n]) => n === name) }
}

const decision = (label: string) => [{ question: '怎么办?', multi: false, replies: [{ label, detail: '', recommended: true }] }]
const need = (questionId: string, label: string) => ({ uid: 'i', number: 1, questionId, groupKey: 'bot:b', bot: '甲', server: '', title: '示例', gist: '', at: 1, partial: false, decisions: decision(label), state: 'open' as const, sendsIn: 0, answers: [] })
const data = (needs: any[]) => ({ now: 1, needs, todos: { todos: [], warning: '' }, starts: {}, dispatches: {}, errors: [], look: { theme: 'dark' as const, groups: {}, tabs: {} }, groups: [{ key: 'bot:b', kind: 'bot' as const, name: '甲', spec: '', server: '', last: 1, tabs: [], auto: 0, error: '', items: { planned: [{ uid: 'p', n: 2, title: '搬文章', wait: '', at: 1, live: false }] } }] })

test('M01 问题换了以后，旧的建议按钮、选项和手写发送都不发', async () => {
  const p = page()
  // 按钮是按问题 q1 画出来的，点的时候已经是 q2 了。
  state.data = data([need('q2', '删掉')])
  p.click({ act: 'suggest', uid: 'i', key: 'i:q1:bot:b', q: 'q1', o: '发布' })
  p.click({ act: 'pick', key: 'i:q1:bot:b', step: '0', i: '0', label: '发布' })
  state.drafts['i:q1:bot:b'] = { step: 0, answers: [], picked: [], text: '好的' }
  p.emit('submit', { dataset: { form: 'own', key: 'i:q1:bot:b', step: '0' } })
  // 同一个问题，建议或选项换了。
  p.click({ act: 'suggest', uid: 'i', key: 'i:q2:bot:b', q: 'q2', o: '发布' })
  p.click({ act: 'pick', key: 'i:q2:bot:b', step: '0', i: '0', label: '发布' })
  await tick()
  assert.deepEqual(p.sent('answer'), [])
  assert.ok(p.toasts.some((m) => m.includes('问题变了')))
  p.click({ act: 'suggest', uid: 'i', key: 'i:q2:bot:b', q: 'q2', o: '删掉' })
  await tick()
  assert.equal(p.sent('answer')[0]![1].questionId, 'q2')
  Object.assign(state, { data: null, drafts: {} })
})

test('M02 拖到「进行中」只摆出确认，点了「叫它开始做」才通知；菜单里点的照旧', async () => {
  const p = page()
  const seen = { bot: 'b', title: '搬文章' }
  state.data = data([])
  state.dragging = 'p'
  p.emit('drop', { closest: () => ({ dataset: { col: 'doing' } }) })
  await tick()
  assert.deepEqual(p.sent('start'), [])
  p.click({ act: 'tell', id: 'p', ...seen })
  await tick()
  assert.equal(p.sent('start').length, 1)
  state.data = data([])
  p.click({ act: 'tell', id: 'p', ...seen })
  await tick()
  assert.equal(p.sent('start').length, 2)
  Object.assign(state, { data: null, menu: '' })
})

function world() {
  const w = {
    item: { status: 'needs_you', number: 7, title: '审稿', owner: { botId: 'b' }, chat: { id: 'c' }, question: { eventId: 'q1', decisions: [] } } as any,
    chats: [{ id: 'c', closed: false }],
    reads: 0,
    onRead: (_: number) => {},
    calls: [] as string[][],
    sends: () => w.calls.filter((a) => a[0] === 'orchestration')
  }
  const run: Run = async (args) => {
    w.calls.push(args)
    if (args[1] === 'item') {
      w.onRead(++w.reads)
      return { item: structuredClone(w.item) }
    }
    if (args[1] === 'chats') return { chats: args[2] === 'open' ? [] : w.chats }
    return { message: { id: 'm' } }
  }
  return { w, run }
}
const request = { uid: 'u', questionId: 'q1', botId: 'b', number: 7, answers: ['好'] }

async function answered(change: (w: ReturnType<typeof world>['w']) => void) {
  const { w, run } = world()
  let finish!: (note: string) => void
  const note = new Promise<string>((resolve) => (finish = resolve))
  const answerer = createAnswerer({ run, dir: await temp(), delayMs: 20, onDone: finish })
  change(w)
  const result = await answerer.submit(request)
  return { w, answerer, result, note }
}

test('M03 原会话关了或不在：不发，打开原对话；不让它落到主对话', async () => {
  for (const chats of [[], [{ id: 'c', closed: true }], [{ id: '主对话', closed: false }]]) {
    const { w, result } = await answered((w) => (w.chats = chats))
    assert.equal(result.ok, false)
    assert.match(result.reason!, /原来的对话/)
    assert.equal(w.sends().length, 0)
    assert.ok(w.calls.some((a) => a[1] === 'chats' && a[2] === 'open' && a[3] === 'c'))
  }
  // 倒计时里关掉的也一样。
  const later = await answered(() => {})
  later.w.chats = []
  assert.match(await later.note, /没有发送/)
  assert.equal(later.w.sends().length, 0)
})

test('M03 记账之后、发出之前问题换了：不发，也不留下「已答」', async () => {
  const { w, answerer, note } = await answered((w) => (w.onRead = (n) => n >= 3 && (w.item.question.eventId = 'q2')))
  assert.match(await note, /没有发送/)
  assert.equal(w.sends().length, 0)
  assert.equal((await answerer.states())('u', 'q1').state, 'open')
})

test('M03 叫它开始做：原会话不在也不发', async () => {
  const { w, run } = world()
  w.item.status = 'planned'
  w.chats = []
  const starter = createStarter({ run, dir: await temp(), delayMs: 20 })
  assert.equal((await starter.submit({ uid: 'u', botId: 'b', title: '审稿' })).ok, false)
  await tick(60)
  assert.equal(w.sends().length, 0)
})

async function fakeCli(script: string) {
  const file = join(await temp(), 'fake-orca')
  await writeFile(file, `#!/bin/sh\n${script}\n`, { mode: 0o700 })
  const saved = process.env.ORCA_CLI_COMMAND
  process.env.ORCA_CLI_COMMAND = file
  try {
    await cli(['x'])
    return null
  } catch (error) {
    return (error as CliError).ran
  } finally {
    saved === undefined ? delete process.env.ORCA_CLI_COMMAND : (process.env.ORCA_CLI_COMMAND = saved)
  }
}

test('M05 只有能证明没执行的错误才算没发', async () => {
  if (process.platform === 'win32') return
  const reply = (error: object) => `printf '%s' '${JSON.stringify({ ok: false, error })}'; exit 1`
  // 正常退出但输出看不懂、崩掉、说不清的错误码：都可能已经做了。
  assert.equal(await fakeCli('echo done'), true)
  assert.equal(await fakeCli('exit 1'), true)
  assert.equal(await fakeCli(reply({ code: 'runtime_timeout', message: 'x' })), true)
  assert.equal(await fakeCli(reply({ code: 'invalid_argument', message: 'x', data: { effectsApplied: true } })), true)
  assert.equal(await fakeCli(reply({ code: 'invalid_argument', message: 'x' })), false)
  assert.equal(await fakeCli(reply({ code: 'whatever', message: 'x', data: { effectsApplied: false } })), false)
  assert.equal(await fakeCli('echo "unknown command" >&2; exit 2'), false)
})

test('M05 没有回执编号：按可能已发记下，不能重发', async () => {
  const { w, run } = world()
  let finish!: (note: string) => void
  const note = new Promise<string>((resolve) => (finish = resolve))
  const vague: Run = async (args) => (args[0] === 'orchestration' ? (w.calls.push(args), {}) : run(args))
  const answerer = createAnswerer({ run: vague, dir: await temp(), delayMs: 20, onDone: finish })
  await answerer.submit(request)
  assert.match(await note, /不确定/)
  assert.equal((await answerer.states())('u', 'q1').state, 'unknown')
  assert.equal((await answerer.submit(request)).ok, false)
})

// Orca 1.4.328 默认 --json 的回执（message-send-handler.js 的 sendFields），和带 --full 的。
test('B01 两种回执格式都认', async () => {
  for (const [reply, state] of [
    [{ messageId: 'm' }, 'sent'],
    [{ message: { id: 'm' } }, 'sent'],
    [{ recordedOnItem: 7 }, 'open'],
    [{ recordedOnTask: 't', dispatchId: 'd' }, 'open'],
    [{ recorded: { item: 7 } }, 'open'],
    [{ duplicate: true }, 'unknown']
  ] as const) {
    const { run } = world()
    let finish!: (note: string) => void
    const note = new Promise<string>((resolve) => (finish = resolve))
    const answerer = createAnswerer({ run: async (args) => (args[0] === 'orchestration' ? reply : run(args)), dir: await temp(), delayMs: 10, onDone: finish })
    await answerer.submit(request)
    await note
    assert.equal((await answerer.states())('u', 'q1').state, state, JSON.stringify(reply))
  }
})

test('B01 明说做过了的错误，什么文案都不改判成没发', async () => {
  if (process.platform === 'win32') return
  const reply = { ok: false, error: { code: 'x', message: 'Unknown option reported after it ran', data: { effectsApplied: true } } }
  assert.equal(await fakeCli(`printf '%s' '${JSON.stringify(reply)}'; exit 1`), true)
})

test('B06 发出的消息里带问题原文', async () => {
  const { w, run } = world()
  w.item.question.decisions = [{ question: '要不要发布这一版?' }]
  let finish!: (note: string) => void
  const note = new Promise<string>((resolve) => (finish = resolve))
  const answerer = createAnswerer({ run, dir: await temp(), delayMs: 10, onDone: finish })
  await answerer.submit(request)
  await note
  assert.match(w.sends()[0]!.join(' '), /要不要发布这一版/)
})
