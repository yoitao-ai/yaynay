// 还没读到的，不能显示成「现在没有」或 0。走页面真正的刷新流程。
import { assert, test } from 'orca/testing'
import { setLang } from '../../src/i18n/index.ts'
import { home, itemsPage } from '../../ui/views/pages.ts'
import { state } from '../../ui/state.ts'
import { until } from '../support/until.ts'

setLang('zh')

const element = () => ({
  innerHTML: '', textContent: '', value: '', hidden: false, dataset: {}, style: {}, lang: '', placeholder: '', ariaLabel: '', title: '',
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  addEventListener() {}, append() {}, setAttribute() {}, focus() {}, blur() {}, contains: () => false, querySelector: () => null, querySelectorAll: () => []
})

const snapshot = (groups: any[]) => ({ now: 1e12, groups, needs: [], todos: { todos: [], warning: '' }, starts: {}, dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {}, board: { view: 'board' } } })
const bot = (extra = {}) => ({ key: 'bot:b', kind: 'bot', name: '甲', spec: '', server: '', last: 1e12, tabs: [], auto: 0, error: '', items: {}, ...extra })

test('已完成：第一次读到之前不报 0、写「正在读取」；读到 0 才说现在没有；再刷新不闪回；读失败照旧提示', async () => {
  const found = new Map<string, ReturnType<typeof element>>()
  const at = (selector: string) => found.get(selector) ?? found.set(selector, element()).get(selector)!
  const listeners: Record<string, () => void> = {}
  let answer!: { resolve: (v: unknown) => void; reject: (e: Error) => void }
  let asked = 0
  let snapshots = 0
  const page = {
    visibilityState: 'visible', activeElement: null, body: element(), head: element(), documentElement: element(),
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
          if (name === 'doneItems') {
            asked++
            return { output: await new Promise((resolve, reject) => (answer = { resolve, reject })) }
          }
          if (name === 'snapshot') snapshots++
          return { output: name === 'snapshot' ? snapshot([bot()]) : null }
        }
      }
    }
  })
  state.view = 'items'
  state.board.view = 'board'
  const column = () => /<section class="kcol[^"]*" data-col="done".*?<\/section>/s.exec(at('#main').innerHTML)?.[0] ?? ''
  const tab = () => /data-to="done"[^>]*>([^<]*)</.exec(at('#main').innerHTML)?.[1]?.trim()
  const count = () => /<span class="soft num">([^<]*)<\/span>/.exec(column())?.[1]
  const again = async () => {
    const before = asked
    listeners.visibilitychange!()
    await until(() => asked > before)
  }
  try {
    await import('../../ui/app.ts')
    await until(() => asked === 1 && column())
    assert.deepEqual([count(), tab()], ['', '已完成'])
    assert.ok(column().includes('正在读取…') && !column().includes('现在没有'), column())

    answer.resolve({ items: [], errors: [] })
    await until(() => column().includes('现在没有'))
    assert.deepEqual([count(), tab()], ['0', '已完成 0'])

    // 以后再读：没读完时保留上次的。
    await again()
    assert.ok(column().includes('现在没有') && !column().includes('正在读取'), column())
    answer.resolve({ items: [{ uid: 'd', groupKey: 'bot:b', title: '做完的', at: 1e12 }], errors: [] })
    await until(() => column().includes('做完的'))
    await again()
    assert.ok(column().includes('做完的') && !column().includes('正在读取'))
    answer.resolve({ items: [], errors: [] })

    // 第一次就读失败：照旧提示，不说没有，也不报 0。
    await until(() => column().includes('现在没有'))
    state.done = { items: [], errors: [] }
    await again()
    answer.reject(new Error('断了'))
    await until(() => at('#main').innerHTML.includes('class="err"'))
    assert.deepEqual([count(), tab()], ['', '已完成'])
    assert.ok(!column().includes('现在没有') && !column().includes('正在读取'), column())
    assert.ok(snapshots > 1)
  } finally {
    page.visibilityState = 'hidden'
    listeners.visibilitychange!()
  }
})

test('配对电脑还没读到：总览、事项列表的空栏不说没有', () => {
  state.data = snapshot([bot({ unread: true, server: '书房电脑' })]) as any
  state.board.view = 'list'
  for (const html of [home(), itemsPage()]) {
    assert.ok(html.includes('正在读取…'), html.slice(0, 200))
    assert.ok(!html.includes('现在没有') && !html.includes('没有要拍板的事'), html)
  }
  state.data = snapshot([bot()]) as any
  assert.ok(home().includes('没有要拍板的事') && itemsPage().includes('现在没有'))
  state.data = null
})
