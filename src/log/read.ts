// 日志的数据来源和存档。只在打开日志视图时读。
import { join } from 'node:path'
import type { Run } from '../cli.ts'
import { locked, readJson, writeJson } from '../files.ts'
import { t } from '../i18n/index.ts'
import { normal, samePath } from '../platform/paths.ts'
import type { Host } from '../jump.ts'
import { clean, isRun, tabTitle } from '../shape.ts'
import { buildDays, lastDays, type Entry, type Past, type Seen } from './day.ts'

export type LogData = {
  days: { date: string; entries: Entry[] }[]
  /** 这次能直接切过去的会话标签：条目 key → 标签 id。 */
  tabs: Record<string, string>
  errors: string[]
  readAt: number
}

const OTHER = () => ({ groupKey: 'other', group: t.log.other })

// Orca 一次最多给 200 条。最近这几天装不下时，再按工作区问（一次 4 个，问太多 Orca 会拒绝）。
const PAGE = 200
const SWEEP_EVERY_MS = 10 * 60_000

/** 逐个工作区问要好几秒，隔一阵才重来；期间只补最新的一页。 */
export type Sweep = { at: number; sessions: Map<string, any>; note: '' | 'sweepCut' | 'sweepCapped' }
export const newSweep = (): Sweep => ({ at: 0, sessions: new Map(), note: '' })

async function readHistory(host: Host, spaces: any[], since: number, errors: string[], sweep: Sweep): Promise<any[]> {
  const all = await host('agent.listSessions', { limit: PAGE })
  const sessions: any[] = all.sessions
  if (!all.truncated || (sessions.at(-1)?.updatedAt ?? 0) < since) return sessions
  if (Date.now() - sweep.at >= SWEEP_EVERY_MS) {
    const found = new Map<string, any>()
    let cut = false
    for (let i = 0; i < spaces.length; i += 4) {
      const parts = await Promise.all(spaces.slice(i, i + 4).map((space) => host('agent.listSessions', { workspaceId: space.id, limit: PAGE })))
      for (const part of parts) {
        for (const s of part.sessions as any[]) found.set(s.sessionId, s)
        cut ||= part.truncated && (part.sessions.at(-1)?.updatedAt ?? 0) >= since
      }
    }
    Object.assign(sweep, { at: Date.now(), sessions: found, note: cut ? 'sweepCut' : 'sweepCapped' })
  }
  for (const s of sessions) sweep.sessions.set(s.sessionId, s)
  if (sweep.note) errors.push(t.worker[sweep.note])
  return [...sweep.sessions.values()]
}

// Orca 给 bot 自带例行会话起的固定标题，算定时任务。
const ROUTINES = ['Look around', 'Tidy-up']

export async function readSources(run: Run, host: Host, homeDir: string, since: number, sweep: Sweep) {
  const errors: string[] = []
  const attempt = async <T>(label: string, read: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await read()
    } catch (error) {
      errors.push(t.worker.missed(label, clean((error as Error).message, 120)))
      return empty
    }
  }
  const [trees, bots, spaces] = await Promise.all([
    attempt(t.worker.label.tabs, async () => (await run(['worktree', 'ps', '--limit', '1000'])).worktrees as any[], []),
    attempt(t.worker.label.bots, async () => (await run(['bot', 'list'])).bots as any[], []),
    attempt(t.worker.label.spaces, async () => ((await host('workspace.list')).workspaces ?? []) as any[], [])
  ])

  const history = await attempt(t.worker.label.history, () => readHistory(host, spaces, since, errors, sweep), [] as any[])

  const localBots = bots.filter((b) => !b.server)
  const chats = await Promise.all(
    localBots.map((bot) => attempt(t.worker.label.chats(bot.name), async () => (await run(['bot', 'chats', '--bot', bot.id, '--all'])).chats as any[], []))
  )

  const botByName = new Map(localBots.map((b) => [b.name, b]))
  const places = new Map<string, { groupKey: string; group: string }>()
  const homes = new Map<string, string>()
  for (const tree of trees) {
    if (samePath(tree.path, homeDir)) continue
    const bot = tree.bot ? botByName.get(tree.bot) : undefined
    const name = tree.repo || tree.displayName
    places.set(tree.worktreeId, bot ? { groupKey: `bot:${bot.id}`, group: bot.name } : { groupKey: `proj:${name}`, group: name })
    if (bot && tree.botHome) homes.set(bot.id, tree.worktreeId)
  }

  const seen: Seen[] = []
  const chatById = new Map<string, any>()
  localBots.forEach((bot, i) => {
    for (const chat of chats[i]!) {
      chatById.set(chat.id, chat)
      if (!chat.lastActivityAt) continue
      seen.push({
        id: chat.id, groupKey: `bot:${bot.id}`, group: bot.name, title: clean(chat.title, 80), auto: isRun(chat.title),
        main: Boolean(chat.home), wsId: homes.get(bot.id) ?? '', chatId: chat.id, botId: bot.id,
        at: chat.lastActivityAt, say: clean(chat.lastSaid, 160), tabId: ''
      })
    }
  })
  for (const tree of trees) {
    const place = places.get(tree.worktreeId)
    if (!place) continue
    for (const agent of tree.agents ?? []) {
      const at = agent.updatedAt || agent.stateStartedAt
      if (!at || !agent.orcaSessionId) continue
      const chat = chatById.get(agent.orcaSessionId)
      const title = chat ? clean(chat.title, 80) : tabTitle(agent)
      seen.push({
        id: agent.orcaSessionId, ...place, title, auto: isRun(title), main: Boolean(chat?.home), wsId: tree.worktreeId,
        chatId: chat?.id ?? '', botId: chat ? place.groupKey.slice(4) : '',
        at, say: clean(agent.lastAssistantMessage, 160), tabId: agent.paneKey
      })
    }
  }

  // 历史里的工作区 id 有两种写法，按路径对回标签列表的那种。
  const bare = (path: string) => normal(path)
  const idByPath = new Map(trees.map((w) => [bare(w.path), w.worktreeId]))
  const alias = new Map(spaces.map((w) => [w.id, idByPath.get(bare(w.path))]))

  const past: Past[] = history.flatMap((s) => {
    if (s.hostId !== 'local') return []
    const wsId = alias.get(s.workspaceId) ?? s.workspaceId
    const place = places.get(wsId) ?? OTHER()
    const title = clean(s.title, 80)
    return [{
      hid: String(s.sessionId), ...place, title, main: false, wsId: places.has(wsId) ? wsId : '',
      auto: isRun(title) || (place.groupKey.startsWith('bot:') && ROUTINES.includes(title)),
      chatId: '', botId: '', createdAt: s.createdAt ?? 0, updatedAt: s.updatedAt ?? 0
    }]
  })
  return { seen, past, errors }
}

/** 合并当天看到的和以前存下的，有变化才写回。存档坏了就不覆盖它。 */
export async function readLog(run: Run, host: Host, dir: string, sweep = newSweep(), now = Date.now()): Promise<LogData> {
  const dates = lastDays(now)
  const { seen, past, errors } = await readSources(run, host, dir, new Date(`${dates.at(-1)}T00:00:00`).getTime(), sweep)
  const fileOf = (date: string) => join(dir, 'log', `${date}.json`)
  const stored: Record<string, Entry[]> = {}
  const broken = new Set<string>()
  // 一条坏记录只跳过它自己。
  const usable = (e: any) => e && ['key', 'groupKey', 'title'].every((k) => typeof e[k] === 'string') && Number.isFinite(e.at)
  for (const date of dates) {
    try {
      const data = await readJson<{ entries: Entry[] }>(fileOf(date))
      if (data && !Array.isArray(data.entries)) throw new Error(t.worker.badShape)
      stored[date] = (data?.entries ?? []).filter(usable)
      if (stored[date]!.length < (data?.entries.length ?? 0)) {
        // 有坏记录就不覆盖原文件。
        broken.add(date)
        errors.push(t.worker.logSkipped(date, fileOf(date)))
      }
    } catch {
      broken.add(date)
      errors.push(t.worker.logBroken(date, fileOf(date)))
    }
  }
  const days = buildDays(dates, stored, seen, past)
  for (const date of dates) {
    if (broken.has(date) || !days[date]!.length || JSON.stringify(days[date]) === JSON.stringify(stored[date])) continue
    // 另一个窗口可能刚写过：锁住，重读再合并，免得盖掉只有它看到的记录。
    await locked(fileOf(date), async () => {
      const found = (await readJson<{ entries: Entry[] }>(fileOf(date)))?.entries ?? []
      const latest = found.filter(usable)
      // 锁里重读才看到坏记录：同样不覆盖。
      if (latest.length < found.length) return void errors.push(t.worker.logSkipped(date, fileOf(date)))
      days[date] = buildDays(dates, { [date]: latest }, seen, past)[date]!
      await writeJson(fileOf(date), { version: 1, entries: days[date] })
    }).catch((error) => errors.push(t.worker.logNotSaved(error.message)))
  }
  const tabs = Object.fromEntries(seen.filter((s) => s.tabId).map((s) => [`s:${s.id}`, s.tabId]))
  return { days: dates.map((date) => ({ date, entries: days[date]! })), tabs, errors, readAt: now }
}
