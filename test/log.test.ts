// 日志：按天分组、同会话合并、跨零点、定时任务折叠、复制日报。
import { assert, test } from 'orca/testing'
import { buildDays, lastDays, reportMarkdown, type Past, type Seen } from '../src/log/day.ts'
import { log } from '../ui/log/data.ts'
import { logView } from '../ui/log/view.ts'
import { state } from '../ui/state.ts'
import { setLang } from '../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

// 用本机时区构造时间，任何时区下都成立。
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const base = { groupKey: 'bot:b1', group: '写作', auto: false, main: false, wsId: 'w1', chatId: '', botId: '' }
const seen = (id: string, time: number, extra: Partial<Seen> = {}): Seen => ({ ...base, id, at: time, title: id, say: '', tabId: '', ...extra })
const past = (hid: string, createdAt: number, updatedAt: number, title: string): Past => ({ ...base, hid, createdAt, updatedAt, title })
const dates = lastDays(at(30, 12))

test('最近 7 天从今天往回，按本机时区分天', () => {
  assert.deepEqual(dates, ['2026-12-30', '2026-12-29', '2026-12-28', '2026-12-27', '2026-12-26', '2026-12-25', '2026-12-24'])
  const days = buildDays(dates, {}, [seen('a', at(29, 23, 59)), seen('b', at(30, 0, 1))], [])
  assert.deepEqual(days['2026-12-29']!.map((e) => e.title), ['a'])
  assert.deepEqual(days['2026-12-30']!.map((e) => e.title), ['b'])
  assert.equal(days['2026-12-28']!.length, 0)
})

test('同一会话同一天只有一条，当天按时间倒序', () => {
  const sources = [seen('a', at(30, 9), { say: '旧' }), seen('a', at(30, 11)), seen('b', at(30, 10))]
  const today = buildDays(dates, {}, sources, [past('h1', at(30, 8), at(30, 11, 1), 'a')])['2026-12-30']!
  assert.deepEqual(today.map((e) => e.title), ['a', 'b'])
  assert.equal(today[0]!.say, '旧')
  assert.equal(today[0]!.hid, 'h1')
  // 再读一次并上存档，条数不变。
  const again = buildDays(dates, { '2026-12-30': today }, sources, [past('h1', at(30, 8), at(30, 11, 1), 'a')])
  assert.equal(again['2026-12-30']!.length, 2)
})

test('跨零点的会话：开始那天和最后活动那天各一条', () => {
  const days = buildDays(dates, {}, [seen('x', at(30, 0, 30), { say: '做完了' })], [past('h', at(29, 23, 50), at(30, 0, 30), 'x')])
  assert.equal(days['2026-12-29']!.length, 1)
  assert.equal(days['2026-12-29']![0]!.started, true)
  assert.equal(days['2026-12-29']![0]!.say, '')
  assert.equal(days['2026-12-30']!.length, 1)
  assert.equal(days['2026-12-30']![0]!.say, '做完了')
})

test('前一天存下的记录，会话再动也留在原来那天；只有历史的记录补上标签后不重复', () => {
  const yesterday = buildDays(dates, {}, [seen('a', at(29, 15), { say: '昨天的话' })], [])['2026-12-29']!
  const alone = buildDays(dates, {}, [], [past('h', at(29, 16), at(29, 16), 'z')])['2026-12-29']!
  const days = buildDays(dates, { '2026-12-29': [...yesterday, ...alone] }, [seen('a', at(30, 9)), seen('z', at(29, 16))], [past('h', at(29, 16), at(29, 16), 'z')])
  assert.deepEqual(days['2026-12-29']!.map((e) => e.title), ['z', 'a'])
  assert.equal(days['2026-12-29']![1]!.say, '昨天的话')
})

test('定时任务默认折成一行，展开后逐条列出；内容转义', () => {
  const entries = buildDays(dates, {}, [seen('<img>', at(30, 9)), seen('巡检 run 1', at(30, 8), { auto: true }), seen('巡检 run 2', at(30, 7), { auto: true })], [])
  log.data = { days: dates.map((date) => ({ date, entries: entries[date]! })), tabs: {}, errors: [], readAt: 0 }
  state.open = new Set()
  let html = logView()
  assert.ok(html.includes('定时任务会话 · 2 条'))
  assert.ok(!html.includes('巡检 run 1'))
  assert.ok(html.includes('&lt;img&gt;') && !html.includes('<img>'))
  assert.ok(!html.includes('<div class="hint">没有记录'))
  state.open = new Set(['#auto'])
  html = logView()
  assert.ok(html.includes('巡检 run 1') && html.includes('巡检 run 2'))
  state.logDate = '2026-12-28'
  assert.ok(logView().includes('<div class="hint">没有记录'))
  state.logDate = ''
})

test('复制的日报：总结在最前，折叠的定时任务只写条数', () => {
  const entries = buildDays(dates, {}, [seen('改标题*', at(30, 9, 5), { say: '好了' }), seen('巡检 run 1', at(30, 8), { auto: true })], [])['2026-12-30']!
  const text = reportMarkdown('2026-12-30', entries, { withAuto: false, summary: '结论在前' })
  assert.ok(text.indexOf('结论在前') < text.indexOf('改标题'))
  assert.ok(text.includes('- 09:05 **写作** 改标题\\*：好了'))
  assert.ok(text.includes('定时任务会话 1 条'))
  assert.ok(!text.includes('巡检 run 1'))
  assert.ok(reportMarkdown('2026-12-30', entries, { withAuto: true }).includes('巡检 run 1'))
  assert.ok(reportMarkdown('2026-12-28', [], { withAuto: false }).includes('没有记录'))
})

test('不在现有工作区的会话折成一行，展开后逐条列出，日报里只写条数', () => {
  const entries = buildDays(dates, {}, [seen('正经会话', at(30, 9)), seen('外部评审', at(30, 8), { groupKey: 'other', group: '不在现有工作区', wsId: '' })], [])
  log.data = { days: dates.map((date) => ({ date, entries: entries[date]! })), tabs: {}, errors: [], readAt: 0 }
  state.open = new Set()
  assert.ok(logView().includes('不在现有工作区的会话 · 1 条') && !logView().includes('外部评审'))
  state.open = new Set(['#other'])
  assert.ok(logView().includes('外部评审'))
  state.open = new Set()
  const text = reportMarkdown('2026-12-30', entries['2026-12-30']!, { withAuto: false })
  assert.ok(text.includes('不在现有工作区的会话 1 条') && !text.includes('外部评审'))
})
