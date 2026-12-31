// 按本机时区把会话记到某一天。纯函数，页面和 worker 共用，不能引用 node 模块。
import { t } from '../i18n/index.ts'
import { unheaded } from '../look/text.ts'
export type Source = {
  groupKey: string
  group: string
  /** 会话原标题，配对历史记录时用。 */
  title: string
  auto: boolean
  main: boolean
  wsId: string
  chatId: string
  botId: string
}
/** 来自总览或 bot 对话列表：知道最后说了什么。id 是 Orca 会话 id。 */
export type Seen = Source & { id: string; at: number; say: string; tabId: string }
/** 来自会话历史：只有标题和起止时间。hid 是 agent 自己的会话 id。 */
export type Past = Source & { hid: string; createdAt: number; updatedAt: number }

export type Entry = Source & {
  key: string
  hid: string
  at: number
  say: string
  /** 这天只知道会话是这天开的，之后还在继续。 */
  started: boolean
}

export type LogFilter = { group: string; query: string }

export function dayKey(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
}

/** 今天在前。按日历往回数，夏令时也不会漏天。 */
export function lastDays(now: number, count = 7): string[] {
  const d = new Date(now)
  return Array.from({ length: count }, (_, i) => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - i, 12).getTime()))
}

// 两边取标题的长度不一样，一个是另一个的开头也算同名。
const bare = (title: string) => title.replace(/…$/, '').trim().toLowerCase()
function sameTitle(a: string, b: string): boolean {
  const [short, long] = [bare(a), bare(b)].sort((x, y) => x.length - y.length) as [string, string]
  return short === long || (short.length >= 12 && long.startsWith(short))
}

// 历史记录的 id 和 Orca 的对不上，按「同一 bot/项目、同一标题、时间最近」一对一配上。
function pair(seen: Seen[], past: Past[]): Map<string, string> {
  const groups = new Map<string, Map<string, Seen>>()
  for (const s of seen) {
    const list = groups.get(s.groupKey) ?? new Map<string, Seen>()
    if (!list.has(s.id)) list.set(s.id, s)
    groups.set(s.groupKey, list)
  }
  const paired = new Map<string, string>()
  const candidates = past
    .flatMap((p) => [...(groups.get(p.groupKey)?.values() ?? [])].filter((s) => sameTitle(p.title, s.title)).map((s) => ({ p, s, gap: Math.abs(p.updatedAt - s.at) })))
    .sort((a, b) => a.gap - b.gap)
  const used = new Set<string>()
  for (const { p, s } of candidates) {
    if (paired.has(p.hid) || used.has(s.id)) continue
    paired.set(p.hid, s.id)
    used.add(s.id)
  }
  return paired
}

/** 同一会话同一天只留一条；时间取最晚的，「说了什么」取最晚的那个有内容的。 */
export function buildDays(dates: string[], stored: Record<string, Entry[]>, seen: Seen[], past: Past[]): Record<string, Entry[]> {
  const paired = pair(seen, past)
  const byId = new Map(seen.map((s) => [s.id, s]))
  const result: Record<string, Entry[]> = {}
  for (const date of dates) {
    const entries = new Map<string, Entry>()
    // 历史 hid → 这天已经记下它的那一条。
    const owner = new Map<string, string>()
    const add = (next: Entry) => {
      const key = next.hid ? (owner.get(next.hid) ?? next.key) : next.key
      const old = entries.get(key)
      if (!old) entries.set(key, { ...next, key })
      else {
        const [late, early] = next.at >= old.at ? [next, old] : [old, next]
        entries.set(key, { ...early, ...late, key, hid: late.hid || early.hid, say: late.say || early.say, started: late.started && early.started })
      }
      if (next.hid) owner.set(next.hid, key)
    }
    const before = [...(stored[date] ?? [])]
    // 先放带 Orca 会话的记录，历史记录才能并进来。
    before.sort((a, b) => Number(a.key.startsWith('h:')) - Number(b.key.startsWith('h:')))
    for (const e of before) if (!e.key.startsWith('h:') || !paired.has(e.hid)) add(e)
    for (const { id, tabId: _, ...s } of seen) {
      if (dayKey(s.at) === date) add({ ...s, key: `s:${id}`, hid: '', started: false })
    }
    for (const { hid, createdAt, updatedAt, ...p } of past) {
      const mate = byId.get(paired.get(hid) ?? '')
      for (const at of [updatedAt, createdAt]) {
        if (!at || dayKey(at) !== date) continue
        const base = mate ? { ...p, chatId: mate.chatId, botId: mate.botId, main: mate.main } : p
        add({ ...base, key: mate ? `s:${mate.id}` : `h:${hid}`, hid, at, say: '', started: at === createdAt && dayKey(updatedAt) !== date })
      }
    }
    result[date] = [...entries.values()].sort((a, b) => b.at - a.at)
  }
  return result
}

export const entryTitle = (e: Entry) => (e.main ? t.shell.mainChat : unheaded(e.title) || [...e.say].slice(0, 30).join('') || t.shell.untitled)

/** 「不在现有工作区」这一组的名字跟着当前语言，不用存档里的。 */
export const groupName = (e: Entry) => (e.groupKey === 'other' ? t.log.other : e.group)

export function filterEntries(entries: Entry[], { group, query }: LogFilter): Entry[] {
  const q = query.trim().toLowerCase()
  return entries.filter((e) => (!group || e.groupKey === group) && (!q || `${groupName(e)} ${entryTitle(e)} ${e.say}`.toLowerCase().includes(q)))
}

export const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 5)

// Markdown 里只转义会改变结构的字符。
const md = (text: string) => text.replace(/\s+/g, ' ').replace(/[\\`*_[\]<>]/g, '\\$&')

export function reportMarkdown(date: string, entries: Entry[], options: { withAuto: boolean; withOther?: boolean; summary?: string; scopeName?: string }): string {
  const line = (e: Entry) => `- ${clock(e.at)} **${md(groupName(e))}** ${md(entryTitle(e))}${e.say ? `${t.log.colon}${md(e.say)}` : ''}`
  const mine = entries.filter((e) => !e.auto && (options.withOther || e.groupKey !== 'other'))
  const other = entries.filter((e) => !e.auto && e.groupKey === 'other').length
  const auto = entries.filter((e) => e.auto)
  const parts = [t.log.reportTitle(date, options.scopeName ?? '')]
  if (options.summary) parts.push(t.log.reportSummary(options.summary))
  parts.push(`${t.log.reportRecords(entries.length)}\n\n${mine.map(line).join('\n') || t.log.reportNone}`)
  if (other && !options.withOther) parts.push(t.log.reportElsewhere(other))
  if (auto.length) parts.push(options.withAuto ? `${t.log.reportScheduled(auto.length)}\n\n${auto.map(line).join('\n')}` : t.log.reportScheduledFolded(auto.length))
  return `${parts.join('\n\n')}\n`
}
