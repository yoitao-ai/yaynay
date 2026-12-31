// 走页面真正的刷新流程：一条答过、发出去了、本窗口没有草稿的事项，不能让刷新半路出错。
import { assert, test } from 'orca/testing'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import activate, { deactivate } from '../../src/worker.ts'
import { until } from '../support/until.ts'

const element = () => ({
  innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: {}, lang: '', placeholder: '', ariaLabel: '', title: '',
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  addEventListener() {}, append() {}, setAttribute() {}, focus() {}, blur() {}, contains: () => false, querySelector: () => null, querySelectorAll: () => []
})

test('有一条答过的事项、没有草稿：连续刷新两次不出错误条，别处换的语言也跟得上', async () => {
  const found = new Map<string, ReturnType<typeof element>>()
  const at = (selector: string) => found.get(selector) ?? found.set(selector, element()).get(selector)!
  const listeners: Record<string, () => void> = {}
  const html = element()
  const need = { uid: 'i', number: 1, questionId: 'q', groupKey: 'bot:b', bot: '甲', server: '', title: '示例', gist: '', at: 1, partial: false, decisions: [], state: 'sent', sendsIn: 0, answers: ['好'] }
  let language = 'zh'
  let reads = 0
  const page = {
    visibilityState: 'visible', activeElement: null, body: element(), head: element(), documentElement: html,
    createElement: element, querySelector: at, querySelectorAll: () => [],
    addEventListener: (name: string, f: () => void) => (listeners[name] = f)
  }
  Object.assign(globalThis, {
    CSS: { escape: (s: string) => s },
    document: page,
    window: { addEventListener() {}, scrollTo() {}, scrollY: 0 },
    orca: {
      locale: 'zh-CN',
      host: {
        call: async (_: string, { name }: { name: string }) => {
          if (name !== 'snapshot') return { output: null }
          reads++
          const data = { now: 2, groups: [{ key: 'bot:b', kind: 'bot', name: '甲', spec: '', server: '', last: 1, tabs: [], auto: 0, error: '', items: {} }], needs: [need], todos: { todos: [], warning: '' }, starts: {}, dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {}, lang: language } }
          return { output: data }
        }
      }
    }
  })
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
  const shown = () => at('#main').innerHTML
  try {
    await import('../../ui/app.ts')
    await settle()
    assert.ok(!shown().includes('class="err"'), shown().slice(0, 200))
    // 另一处打开的面板换了语言。
    language = 'en'
    listeners.visibilitychange!()
    await settle()
    assert.equal(reads, 2)
    assert.ok(!shown().includes('class="err"'), shown().slice(0, 200))
    assert.equal(html.lang, 'en-US')
  } finally {
    // 停掉定时刷新，失败时也要停，否则进程退不出来。
    page.visibilityState = 'hidden'
    listeners.visibilitychange!()
  }
})

test('状态栏和页面同一口径：答过的不再算进「等你」', async () => {
  const handlers = new Map<string, (input?: any) => Promise<any>>()
  const statuses: string[] = []
  const item = (uid: string) => ({ uid, number: 1, status: 'needs_you', title: uid, owner: { botId: 'b' }, chat: { id: 'c' }, question: { eventId: 'q', text: '?', decisions: [] } })
  activate(
    { host: { call: async (m: string, p: any) => (m === 'statusBar.update' && statuses.push(p.text), m === 'project.list' ? { projects: [] } : {}) }, panels: { handle: (n: string, h: any) => handlers.set(n, h) }, commands: { register() {} }, log() {} } as any,
    {
      dir: await mkdtemp(join(tmpdir(), 'wb-')), locale: 'zh-CN',
      run: async (args) =>
        args[0] === 'orchestration' ? { messageId: 'm' } : args[0] === 'worktree' ? { worktrees: [] } : args[1] === 'list' ? { bots: [{ id: 'b', name: '甲' }] } : args[1] === 'chats' ? { chats: [{ id: 'c' }] } : args[2] === 'show' ? { item: item(args[3]!) } : args[2] === 'list' ? { items: [item('i'), item('j')] } : {}
    }
  )
  try {
    await handlers.get('snapshot')!({})
    assert.equal(statuses.at(-1), '等你 2')
    assert.equal((await handlers.get('answer')!({ uid: 'i', number: 1, botId: 'b', questionId: 'q', answers: ['好'] })).ok, true)
    await handlers.get('snapshot')!({})
    assert.equal(statuses.at(-1), '等你 1')
    // 4 秒后真正发出去，状态栏自己再读一次，口径一样。
    const before = statuses.length
    await until(() => statuses.length > before)
    assert.equal(statuses.at(-1), '等你 1')
  } finally {
    deactivate()
  }
})
