import { assert, test } from 'orca/testing'
import { buildGroups } from '../src/shape.ts'
import type { Need, Snapshot } from '../src/types.ts'
import { state } from '../ui/state.ts'
import { findPage, groupPage, home, itemsPage, tabsPage } from '../ui/views/pages.ts'
import { side } from '../ui/views/side.ts'
import { setLang } from '../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const agent = (id: string, extra: object = {}) => ({ paneKey: id, state: 'done', updatedAt: 1, displayName: id, ...extra })
const need = (uid: string, extra: Partial<Need> = {}): Need => ({
  uid, number: 1, questionId: 'q', groupKey: 'proj:甲项目', bot: '甲', server: '', title: `标题${uid}`, gist: '', at: 1, partial: false,
  decisions: [{ question: `问题${uid}<b>`, multi: false, replies: [{ label: '好', detail: '选了就发布<i>', recommended: true }] }],
  state: 'open', sendsIn: 0, answers: [], ...extra
})

function load(needs: Need[]) {
  const { groups } = buildGroups(
    [{ repo: '甲项目', worktreeId: 'w', lastActivityAt: 1, agents: [agent('普通'), agent('巡检 run 1'), agent('卡住', { state: 'waiting', toolName: 'AskUserQuestion' })] }],
    []
  )
  groups[0]!.tabs.find((t) => t.id === '巡检 run 1')!.auto = true
  state.data = {
    now: 2, groups, needs, dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {} },
    todos: { todos: [{ id: 't1', text: '买<菜>', done: false, link: 'proj:甲项目', at: 1 }], warning: '' }
  } satisfies Snapshot
  Object.assign(state, { query: '', pin: '', rank: {}, open: new Set(), group: 'proj:甲项目' })
}

test('当前一件显示选项说明，外来文字转义；钉住后新事项不顶掉它', () => {
  load([need('a')])
  let html = home()
  assert.ok(html.includes('问题a&lt;b&gt;') && html.includes('选了就发布&lt;i&gt;') && html.includes('买&lt;菜&gt;'))
  assert.ok(html.includes('停下等你的会话') && html.includes('等你回答'))
  state.data!.needs = [need('新'), need('a')]
  html = home()
  assert.ok(html.indexOf('问题a') < html.indexOf('问题新'))
  // 先放一放只换顺序。
  state.rank.a = 1
  state.pin = ''
  html = home()
  assert.ok(html.indexOf('问题新') < html.indexOf('问题a'))
})

test('别的电脑上的只说明去哪答；答过的留着能撤销', () => {
  load([need('远', { server: '书房' }), need('发', { state: 'pending', sendsIn: 3000, answers: ['好'] })])
  const html = home()
  assert.ok(html.includes('要到那台电脑回答') && !html.includes('data-act="pick"'))
  assert.ok(html.includes('data-act="undo"'))
})

test('各页都能画；定时任务收在展开里；空数据有空状态', () => {
  load([need('a')])
  state.query = '甲'
  for (const html of [itemsPage(), tabsPage(), groupPage(), findPage(), side()]) assert.ok(html.includes('甲项目'))
  state.query = ''
  assert.ok(tabsPage().includes('含定时任务 1 个'))
  state.data!.groups = []
  state.data!.needs = []
  state.data!.todos.todos = []
  assert.ok(home().includes('看示例') && tabsPage().includes('还没有读到任何标签'))
})

test('没读到、又没有上次的数据时，不说「没事」也不报 0，自己的事项照常', () => {
  for (const extra of [{ problem: 'noCli' as const, errors: [] }, { problem: 'oldCli' as const, errors: [] }, { errors: ['读不到'] }]) {
    load([])
    Object.assign(state.data!, { groups: [], ...extra })
    state.board = { view: 'list', hidden: [], wait: 'fold' }
    const pages = [home(), itemsPage(), tabsPage()]
    state.board.view = 'board'
    pages.push(itemsPage())
    state.board.view = 'list'
    for (const html of pages) {
      assert.match(html, /还读不到/)
      for (const claim of ['没有事等你', '没有要拍板的', 'bot 在做', '还没有读到任何标签', '一共 0', '0 件', '等你拍板 0', '现在没有', '进行中 0', '>0</span>']) assert.ok(!html.includes(claim), claim)
    }
    assert.ok(pages[0]!.includes('买&lt;菜&gt;') && pages[0]!.includes('data-form="add"'))
  }
})
