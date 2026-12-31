// 日志视图向 worker 要的东西。
import type { Run } from '../cli.ts'
import { t } from '../i18n/index.ts'
import type { Copy } from '../platform/clipboard.ts'
import { findClaude } from '../platform/find.ts'
import { openChat, openWindow, jumpTo, type Host } from '../jump.ts'
import type { JumpTarget } from '../shape.ts'
import type { Ask } from './claude.ts'
import { entryTitle, filterEntries, reportMarkdown, type Entry } from './day.ts'
import { newSweep, readLog, type LogData } from './read.ts'
import { createSummaries, type Scope } from './summary.ts'

const CACHE_MS = 60_000

export function createLogHandlers(options: { run: Run; host: Host; dir: string; ask: Ask; copy: Copy; hasClaude?: () => boolean }) {
  const { run, host, dir, ask, copy, hasClaude = () => Boolean(findClaude()) } = options
  const summaries = createSummaries(dir, ask)
  let data: LogData | null = null
  let reading: Promise<LogData> | null = null
  let sweep = newSweep()

  async function load(force = false): Promise<LogData> {
    // 主人点「刷新日志」就全部重读。
    if (force) sweep = newSweep()
    if (!force && data && Date.now() - data.readAt < CACHE_MS) return data
    reading ??= readLog(run, host, dir, sweep)
      .then((next) => (data = next))
      .finally(() => (reading = null))
    return reading
  }

  async function entriesFor({ scope, date, group }: Scope) {
    const { days } = await load()
    const picked = scope === 'week' ? days : days.filter((d) => d.date === date)
    const entries = filterEntries(picked.flatMap((d) => d.entries), { group, query: '' })
    return { entries, from: picked.at(-1)?.date ?? date, to: picked[0]?.date ?? date }
  }

  const find = async (date: string, key: string): Promise<Entry | undefined> =>
    (await load()).days.find((d) => d.date === date)?.entries.find((e) => e.key === key)

  const requests = {
    logRead: async (input: { force?: boolean }) => load(Boolean(input?.force)),

    async logJump(input: { date: string; key: string }) {
      const entry = await find(input.date, input.key)
      if (!entry) throw new Error(t.worker.entryGone)
      const tabId = data!.tabs[entry.key]
      if (!tabId && entry.chatId) {
        await openChat(run, entry.chatId, entry.botId)
        return { message: '' }
      }
      if (!entry.wsId) throw new Error(t.worker.notInSpace)
      const live: JumpTarget = { title: entryTitle(entry), workspaceId: entry.wsId, chatId: entry.chatId, botId: entry.botId, terminal: '' }
      if (tabId) {
        // 终端标签要它的句柄。
        const trees = (await run(['worktree', 'ps', '--limit', '1000'])).worktrees as any[]
        const agent = trees.flatMap((w) => w.agents ?? []).find((a) => a.paneKey === tabId)
        if (String(agent?.address ?? '').startsWith('term_')) live.terminal = agent.address
        return { message: await jumpTo(run, host, live) }
      }
      await host('workspace.open', { workspaceId: entry.wsId })
      return { message: t.worker.tabClosed(entryTitle(entry)) }
    },

    async logWindow(input: { date: string; key: string }) {
      const entry = await find(input.date, input.key)
      if (!entry?.wsId && !entry?.botId) throw new Error(t.worker.notInSpace)
      await openWindow(run, { botId: entry.botId, workspaceId: entry.wsId })
      return {}
    },

    async logCopy(input: { date: string; group: string; query: string; withAuto: boolean; withOther?: boolean }) {
      const { entries } = await entriesFor({ scope: 'day', date: input.date, group: input.group })
      const shown = filterEntries(entries, { group: '', query: String(input.query ?? '') })
      const summary = await summaries.saved({ scope: 'day', date: input.date, group: input.group }).catch(() => null)
      await copy(reportMarkdown(input.date, shown, { withAuto: Boolean(input.withAuto), withOther: Boolean(input.withOther) || input.group === 'other', summary: summary?.text }))
      return { count: shown.length, withSummary: Boolean(summary) }
    },

    async summaryCopy(input: Scope & { at: number }) {
      const summary = await summaries.saved(input)
      if (!summary) throw new Error(t.worker.noSummary)
      if (summary.at !== input.at) throw new Error(t.worker.summaryChanged)
      await copy(summary.text)
      return {}
    },

    async summaryRead(input: Scope) {
      return { ...(await summaries.state(input, (await entriesFor(input)).entries)), claude: hasClaude() }
    },

    async summaryPreview(input: Scope) {
      return summaries.preview((await entriesFor(input)).entries)
    },

    // 全插件只有这里会调用模型。
    async summaryStart(input: Scope & { seen?: string }) {
      const { entries, from, to } = await entriesFor(input)
      // seen：主人看过的那份预览。和现在要发的不一样就不发，把新的给他看。
      const preview = summaries.preview(entries)
      if (input.seen && input.seen !== preview.id) return { ok: false, reason: t.worker.previewChanged, preview }
      const { ok, reason } = summaries.start(input, entries, from, to)
      return { ok, reason }
    },

    summaryCancel: async () => (summaries.cancel(), {})
  }

  /** 换了语言：缓存里带着旧语言的提示，下次重读。 */
  const forget = () => void (data = null)

  return { requests, forget, dispose: () => summaries.cancel() }
}
