// 看示例：除了界面偏好，什么都不交给 worker。
import { assert, test } from 'orca/testing'
import { setLang } from '../../src/i18n/index.ts'
import { request } from '../../ui/actions.ts'
import { resetSample, sampleRequest } from '../../ui/sample/backend.ts'
import { boardPage } from '../../ui/board/view.ts'
import { state } from '../../ui/state.ts'
import { home, itemsPage, tabsPage } from '../../ui/views/pages.ts'
import { side } from '../../ui/views/side.ts'

test('示例里答复、开工、派活、记待办都不出页面', async () => {
  const sent: string[] = []
  ;(globalThis as any).orca = { host: { call: async (_: string, p: any) => (sent.push(p.name), { output: {} }) } }
  setLang('en')
  resetSample()
  state.sample = true
  try {
    const data = await request('snapshot')
    const need = data.needs.find((n: any) => n.state === 'open')
    await request('answer', { uid: need.uid, answers: ['yes'] })
    await request('start', { uid: 'x' })
    await request('todo', { op: 'add', text: 'try me' })
    await request('dispatchSubmit', { todoId: data.todos.todos[0].id, target: { kind: 'bot' } })
    for (const name of ['jump', 'window', 'openGroup', 'logCopy', 'summaryStart', 'place']) {
      await request(name, {}).then(() => assert.fail(name), () => {})
    }
    assert.deepEqual(sent, [])
    await request('theme', { theme: 'dark' })
    assert.deepEqual(sent, ['theme'])
    // 4 秒后显示成已发出。
    const later = await sampleRequest('snapshot', undefined, Date.now() + 5000)
    assert.equal(later.needs.find((n: any) => n.uid === need.uid).state, 'sent')
  } finally {
    state.sample = false
    delete (globalThis as any).orca
    resetSample()
  }
})

test('画出来的页面里没有漏掉插值的占位', async () => {
  setLang('en')
  resetSample()
  state.data = await sampleRequest('snapshot')
  try {
    for (const html of [home(), itemsPage(), tabsPage(), side(), boardPage('')]) assert.ok(!html.includes('${'), html.slice(html.indexOf('${') - 80, html.indexOf('${') + 40))
  } finally {
    state.data = null
    resetSample()
  }
})
