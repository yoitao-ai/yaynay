// 事项的行和卡片都带「打开对话」的动作。
import { assert, test } from 'orca/testing'
import { buildGroups } from '../../src/shape.ts'
import type { Need, Snapshot } from '../../src/types.ts'
import { boardPage } from '../../ui/board/view.ts'
import { state } from '../../ui/state.ts'
import { answeredBox } from '../../ui/views/needs.ts'
import { findPage, groupPage, home, itemsPage } from '../../ui/views/pages.ts'
import { setLang } from '../../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const item = (n: number, status: string) => ({ uid: `u${n}`, number: n, status, title: `事项${n}<b>`, updatedAt: 1, chat: { id: 'c' } })

test('总览、事项页、单页、搜索、看板里的事项行都能点开对话', () => {
  const { groups } = buildGroups([], [{ id: 'b1', name: '甲', specialty: '', server: '', chats: [], error: '', items: [item(1, 'in_progress'), item(2, 'waiting'), item(3, 'planned')] }])
  state.data = {
    now: 10, groups, needs: [{ uid: 'u9', questionId: 'q', groupKey: 'bot:b1', bot: '甲', server: '', title: '答过的', state: 'sent', answers: ['好'], decisions: [] } as unknown as Need],
    dispatches: {}, errors: [], look: { theme: 'dark', groups: {}, tabs: {} }, todos: { todos: [], warning: '' }
  } satisfies Snapshot
  state.done = { items: [{ uid: 'u4', title: '做完的', groupKey: 'bot:b1', at: 5 }], errors: [] }
  Object.assign(state, { query: '', group: 'bot:b1', open: new Set(), who: 'all', menu: '' })
  const act = (uid: string) => `data-act="item" data-uid="${uid}" data-key="bot:b1" aria-label="打开对话：`
  const has = (html: string, ...uids: string[]) => uids.forEach((uid) => assert.ok(html.includes(act(uid)), `${uid} 没带动作`))

  has(home(), 'u1')
  state.board = { view: 'list', hidden: [], wait: 'fold' }
  has(itemsPage(), 'u1', 'u2', 'u3')
  assert.ok(itemsPage().includes('打开对话：事项1&lt;b'))
  has(groupPage(), 'u1', 'u2', 'u3')
  has(answeredBox(), 'u9')
  state.query = '事项'
  has(findPage(), 'u1', 'u2', 'u3')
  state.query = ''
  state.board = { view: 'board', hidden: [], wait: 'fold' }
  has(boardPage(''), 'u1', 'u2', 'u3', 'u4')
})
