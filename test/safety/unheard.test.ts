// 发出去的答复 bot 没认：回到「等你」，计数算上；去 Orca 里答的链接只用 worker 自己读到的编号。
import { assert, test } from 'orca/testing'
import { mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { GRACE_MS } from '../../src/answer.ts'
import { openCommand } from '../../src/platform/open.ts'
import type { Run } from '../../src/cli.ts'
import { setLang } from '../../src/i18n/index.ts'
import { deactivate } from '../../src/worker.ts'
import { boardPage } from '../../ui/board/view.ts'
import { openNeeds, state } from '../../ui/state.ts'
import { nowCard } from '../../ui/views/needs.ts'
import { home } from '../../ui/views/pages.ts'
import { startWorker } from '../support/worker.ts'

setLang('zh')

const BOT = '11111111-2222-4333-8444-555555555555'
const need = (uid: string, extra: Record<string, unknown> = {}) => ({ uid, number: 7, status: 'needs_you', title: uid, owner: { botId: BOT }, chat: { id: 'chat-1' }, question: { eventId: 'q', text: '发不发？', decisions: [] }, lastActivityAt: 1, ...extra })

function fake(items: any[], server = ''): Run {
  return async (args) => {
    if (args[0] === 'worktree') return { worktrees: [] }
    if (args[1] === 'list') return { bots: [{ id: BOT, name: '甲', ...(server ? { server: { on: server } } : {}) }] }
    if (args[1] === 'item') return args[2] === 'show' ? { item: items.find((i) => i.uid === args[3]) } : { items }
    return { chats: [] }
  }
}

/** sent.json 是唯一的记录：重启、重装后只剩它。旧版本写的只有 at 和 answers。 */
async function withSent(sent: Record<string, unknown>) {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  await writeFile(join(dir, 'sent.json'), JSON.stringify(sent))
  return dir
}

test('发出后：2 分钟内还是刚答过；满 2 分钟、bot 又有动静、说不清有没有发到，都回到「等你」并计数；换了问题重新问', async () => {
  const now = Date.now()
  const items = ['young', 'old', 'moved', 'unsure', 'changed', 'fresh'].map((uid) => need(uid))
  items[2]!.lastActivityAt = now - 1000
  items[4]!.question.eventId = 'q2'
  const dir = await withSent({
    'young:q': { at: now - GRACE_MS + 5000, answers: ['发'] },
    'old:q': { at: now - GRACE_MS, answers: ['发'] },
    'moved:q': { at: now - 30_000, answers: ['发'] },
    'unsure:q': { at: now, answers: ['发'], unsure: true },
    'changed:q': { at: now - GRACE_MS * 9, answers: ['发'] }
  })
  const w = await startWorker({ run: fake(items), dir })
  try {
    const data = await w.call('snapshot')
    assert.deepEqual(Object.fromEntries(data.needs.map((n: any) => [n.uid, n.state])), { young: 'sent', old: 'unheard', moved: 'unheard', unsure: 'unknown', changed: 'open', fresh: 'open' })
    // 状态栏和页面同一个数。
    assert.equal(w.statuses.at(-1), '等你 5')
    state.data = data
    assert.equal(openNeeds().length, 5)
    assert.ok(home().includes('5 件事等你拍板'), home().slice(0, 300))
    // 卡片写明答了什么、bot 没认，主按钮去 Orca，不再给发送的地方。
    for (const uid of ['old', 'unsure']) {
      const card = nowCard(data.needs.find((n: any) => n.uid === uid))
      assert.ok(card.includes('你答了“发”') && card.includes('class="rec" data-act="orca"'), card)
      assert.ok(!card.includes('data-form="own"') && !card.includes('data-act="pick"'), card)
    }
    state.board.view = 'board'
    assert.ok(boardPage('').includes('bot 还没认'))
    assert.ok(!boardPage('').includes('khint'), '没有能点建议的卡，不说那句')
    // 有两张能点建议的卡：整个区也只说一次。
    for (const n of data.needs.filter((n: any) => n.state === 'open')) n.decisions = [{ question: '发不发？', multi: false, replies: [{ label: '发', recommended: true }] }]
    assert.equal(boardPage('').split('点建议是发消息').length - 1, 1)
    // 只发一次的规则不变。
    assert.equal((await w.call('answer', { uid: 'old', number: 7, botId: BOT, questionId: 'q', answers: ['发'] })).ok, false)
  } finally {
    deactivate()
    Object.assign(state, { data: null })
    state.board.view = 'list'
  }
})

test('配对电脑上的事项：卡片不给「去 Orca 里答」', () => {
  const remote = { uid: 'i', number: 1, questionId: 'q', groupKey: `bot:${BOT}`, bot: '甲', server: '书房电脑', title: '事', gist: '', at: 1, partial: false, decisions: [], sendsIn: 0, answers: ['发'] }
  state.data = { now: 2, groups: [], needs: [], todos: { todos: [], warning: '' }, dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {} } } as any
  for (const kind of ['open', 'unheard'] as const) assert.ok(!nowCard({ ...remote, state: kind }).includes('data-act="orca"'))
  state.data = null
})

test('去 Orca 里答：编号和归属用 worker 读到的；不合法、打不开就退回那段对话，再不行说出事项编号', async () => {
  const items = [need('good'), need('bad-bot', { owner: { botId: 'x&calc' } }), need('bad-number', { number: '7; rm' }), need('no-chat', { chat: undefined })]
  const opened: string[] = []
  const chats: string[] = []
  let broken = false
  const run: Run = async (args) => (args[2] === 'open' ? (chats.push(args[3]!), {}) : fake(items)(args))
  const w = await startWorker({ run, openUrl: async (url) => { if (broken) throw new Error('没有程序能打开'); opened.push(url) } })
  try {
    // 页面带来的编号只用于提示，链接里用读到的。
    assert.deepEqual(await w.call('openInOrca', { uid: 'good', number: 999 }), { message: '' })
    assert.deepEqual(opened, [`orca://bot/${BOT}?botItem=7`])
    // botId 不合法：链接和对话都不碰。
    await assert.rejects(() => w.call('openInOrca', { uid: 'bad-bot', number: 7 }), /找事项 7/)
    const fallback = '打不开这张事项卡，先带你到那段对话。'
    assert.deepEqual(await w.call('openInOrca', { uid: 'bad-number', number: 7 }), { message: fallback })
    await assert.rejects(() => w.call('openInOrca', { uid: '--help', number: 3 }), /找事项 3/)
    broken = true
    assert.deepEqual(await w.call('openInOrca', { uid: 'good', number: 7 }), { message: fallback })
    await assert.rejects(() => w.call('openInOrca', { uid: 'no-chat', number: 7 }), /找事项 7/)
    assert.deepEqual([opened.length, chats], [1, ['chat-1', 'chat-1']])
    assert.ok(w.logs.some((line) => line.includes('没有程序能打开')))
  } finally {
    deactivate()
  }
})

test('打开链接的命令：参数整个传给系统，不经过 shell', () => {
  const url = `orca://bot/${BOT}?botItem=7&x=1`
  assert.deepEqual(openCommand(url, 'darwin'), ['/usr/bin/open', [url]])
  assert.deepEqual(openCommand(url, 'linux'), ['xdg-open', [url]])
  assert.deepEqual(openCommand(url, 'win32', { SystemRoot: 'C:\\Windows' }), ['C:\\Windows\\System32\\rundll32.exe', ['url.dll,FileProtocolHandler', url]])
})
