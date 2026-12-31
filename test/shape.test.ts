import { assert, test } from 'orca/testing'
import type { Run } from '../src/cli.ts'
import { createCollector } from '../src/collect.ts'
import { askOf, buildGroups, tabTitle } from '../src/shape.ts'
import { setLang } from '../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const agent = (id: string, extra: object = {}) => ({ paneKey: id, orcaSessionId: id, state: 'done', agentType: 'claude', updatedAt: 10, ...extra })
const bot = { id: 'b1', name: '甲Bot', specialty: '', server: '', error: '', items: [], chats: [{ id: 'c1', title: 'Home', home: true }, { id: 'c2', title: '扫描 run 3' }] }

test('按 bot 和项目归组，在跑的排前面，记下怎么跳', () => {
  const { groups, targets } = buildGroups(
    [
      { repo: 'Bots', bot: '甲Bot', botHome: true, worktreeId: 'folder:1', displayName: '甲Bot', lastActivityAt: 5, agents: [agent('c1'), agent('x', { state: 'working', updatedAt: 1 }), agent('c2', { updatedAt: 0 })] },
      { repo: 'proj', worktreeId: 'w::/p', displayName: 'main', lastActivityAt: 9, agents: [agent('t', { address: 'term_1' })] }
    ],
    [bot]
  )
  assert.deepEqual(groups.map((g) => [g.kind, g.name, g.tabs.length, g.auto]), [['proj', 'proj', 1, 0], ['bot', '甲Bot', 3, 1]])
  assert.deepEqual(groups[1]!.tabs.map((t) => [t.id, t.main]), [['x', false], ['c1', true], ['c2', false]])
  assert.deepEqual(groups[1]!.tabs.map((t) => t.auto), [false, false, true])
  assert.equal(targets.get('c1')!.chatId, 'c1')
  assert.equal(targets.get('t')!.terminal, 'term_1')
  assert.equal(targets.get('x')!.chatId, '')
})

test('标题没意义时用提问内容', () => {
  assert.equal(tabTitle({ displayName: 'orcaTabId:abc', prompt: '──── From: x ──── Subject: 查一下日志' }), '查一下日志')
  assert.equal(tabTitle({ conversationName: 'Terminal 2' }), '没有标题的会话')
})

test('某项读失败就沿用上次的并说明', async () => {
  let fail = false
  const run: Run = async (args) => {
    if (args[1] === 'ps') {
      if (fail) throw new Error('断了')
      return { worktrees: [{ repo: 'p', worktreeId: 'w', displayName: 'm', path: '/p', agents: [agent('a')] }] }
    }
    if (args[1] === 'list' && args[0] === 'bot') return { bots: [] }
    return {}
  }
  const collector = createCollector(run, '/home/.yaynay')
  assert.equal((await collector.collect()).groups[0]!.tabs.length, 1)
  fail = true
  const again = await collector.collect()
  assert.equal(again.groups[0]!.tabs.length, 1)
  assert.match(again.errors[0]!, /标签列表没读到/)
})

test('停下等人的会话按 Orca 给的状态和工具名分类，不看文字', () => {
  assert.equal(askOf({ state: 'waiting', toolName: 'AskUserQuestion' }), 'answer')
  assert.equal(askOf({ state: 'blocked', toolName: 'Bash' }), 'approve')
  assert.equal(askOf({ state: 'waiting' }), 'act')
  assert.equal(askOf({ state: 'done', lastAssistantMessage: '要不要授权？' }), '')
  assert.equal(askOf({ state: 'working', toolName: 'AskUserQuestion' }), '')
})
