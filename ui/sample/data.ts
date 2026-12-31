// 示例数据：全部现编，跟随当前语言。
import { t } from '../../src/i18n/index.ts'
import { dayKey, lastDays, type Entry } from '../../src/log/day.ts'
import type { LogData } from '../../src/log/read.ts'
import type { DoneItem, Group, Need, Snapshot, Tab, Todo } from '../../src/types.ts'

const MIN = 60_000
const HOUR = 60 * MIN

export function sampleData(now: number): Snapshot {
  const s = t.sample
  const tab = (id: string, i: number, extra: Partial<Tab> = {}): Tab => ({
    id, title: s.tabs[i]!, state: 'done', at: now - (i + 1) * 25 * MIN, say: s.says[i]!, where: 'main', agent: i === 1 ? 'codex' : 'claude', main: false, auto: false, ask: '', ...extra
  })
  const group = (key: string, name: string, extra: Partial<Group> = {}): Group => ({
    key, kind: key.startsWith('bot') ? 'bot' : 'proj', name, spec: '', server: '', last: now - HOUR, tabs: [], auto: 0, items: {}, error: '', ...extra
  })
  const item = (uid: string, title: string, wait = '', live = false) => ({ uid, n: 1, title, wait, at: now - 2 * HOUR, live })
  const groups = [
    group('bot:planner', s.planner, {
      spec: s.plannerSpec, last: now - 5 * MIN,
      items: { in_progress: [item('i2', s.doing[1]!)], planned: [item('p1', s.planned[0]!)] }
    }),
    group('bot:writer', s.writer, {
      spec: s.writerSpec, last: now - 12 * MIN,
      items: { in_progress: [item('i1', s.doing[0]!, '', true)], waiting: [item('w1', s.waiting, s.waitingFor)] }
    }),
    group('bot:support', s.support, { spec: s.supportSpec, items: { planned: [item('p2', s.planned[1]!)] } }),
    group(`proj:${s.project}`, s.project, { last: now - 2 * MIN, tabs: [tab('t1', 0, { state: 'working' }), tab('t2', 1, { state: 'blocked', ask: 'answer' })] }),
    group(`proj:${s.otherProject}`, s.otherProject, { tabs: [tab('t3', 2)] })
  ]
  const need = (uid: string, bot: 'planner' | 'writer' | 'support', q: { title: string; question: string; gist: string; yes: string; no: string; yesDetail?: string }, ago: number): Need => ({
    uid, number: 1, questionId: 'q', groupKey: `bot:${bot}`, bot: s[bot], server: '', title: q.title, gist: q.gist, at: now - ago, partial: false,
    decisions: [{ question: q.question, multi: false, replies: [{ label: q.yes, detail: q.yesDetail ?? '', recommended: true }, { label: q.no, detail: '', recommended: false }] }],
    state: 'open', sendsIn: 0, answers: []
  })
  const todo = (id: string, i: number, link: string, extra: Partial<Todo> = {}): Todo => ({ id, text: s.todos[i]!, done: false, link, at: now - (i + 1) * 3 * HOUR, ...extra })
  return {
    now,
    look: {
      theme: 'dark',
      groups: { 'bot:planner': 0, 'bot:writer': 2, 'bot:support': 1, [`proj:${s.project}`]: 4, [`proj:${s.otherProject}`]: 7 },
      tabs: { t1: 4, t2: 5, t3: 7 }
    },
    groups,
    needs: [need('n1', 'planner', s.q1, 18 * MIN), need('n2', 'support', s.q2, 40 * MIN), need('n3', 'writer', s.q3, 3 * HOUR)],
    todos: {
      todos: [
        todo('a', 0, 'bot:' + s.planner),
        todo('b', 1, `proj:${s.project}`, { board: { doing: now - 2 * HOUR } }),
        todo('c', 2, ''),
        todo('d', 3, '', { done: true, board: { doneAt: now - HOUR } })
      ],
      warning: ''
    },
    dispatches: { c: { to: s.writer, at: now - 30 * MIN, status: t.worker.status.working, phase: 'sent', sendsIn: 0 } },
    starts: {},
    errors: []
  }
}

export const sampleDone = (now: number): DoneItem[] =>
  t.sample.finished.map((title, i) => ({ uid: `f${i}`, title, groupKey: i ? 'bot:support' : 'bot:writer', at: now - (i * 20 + 3) * HOUR }))

export function sampleLog(now: number): LogData {
  const s = t.sample
  // 顺序要和 s.log、s.logSays、s.summary 对得上。
  const who = [[`proj:${s.project}`, s.project], ['bot:writer', s.writer], ['bot:planner', s.planner]] as const
  const days = lastDays(now).map((date, d) => ({
    date,
    entries: (d > 2 ? [] : who).map(([groupKey, group], i): Entry => {
      const at = now - d * 24 * HOUR - (i + 1) * 40 * MIN
      return { key: `s:${date}-${i}`, hid: '', groupKey, group, title: s.log[i]!, say: s.logSays[i]!, at: dayKey(at) === date ? at : new Date(`${date}T10:0${i}:00`).getTime(), auto: false, main: false, started: false, wsId: 'w', chatId: '', botId: '' }
    })
  }))
  return { days, tabs: {}, errors: [], readAt: now }
}
