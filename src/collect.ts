// 读本机（和配对电脑）的数据。哪一项读失败就沿用上次的，并记下原因。
import { join } from 'node:path'
import { CliError, type Problem, type Run } from './cli.ts'
import { readJson, writeJson } from './files.ts'
import { t } from './i18n/index.ts'
import { samePath } from './platform/paths.ts'
import { askOf, buildGroups, clean, decisionsOf, type BotData } from './shape.ts'
import type { Group, Need } from './types.ts'

export type Collected = { groups: Group[]; needs: Omit<Need, 'state' | 'sendsIn' | 'answers'>[]; errors: string[]; problem?: Problem; missed: boolean }

export function createCollector(run: Run, homeDir: string) {
  const last = new Map<string, unknown>()
  const remote = new Map<string, { items: any[]; had: boolean; read: boolean; error: string; busy: Promise<unknown> | null }>()
  let targets: ReturnType<typeof buildGroups>['targets'] = new Map()
  let places: ReturnType<typeof buildGroups>['places'] = new Map()
  let problem: Problem | undefined
  let missed = false
  const chatsOfItems = new Map<string, { chatId: string; botId: string }>()

  async function keep<T>(key: string, label: string, errors: string[], read: () => Promise<T>, empty: T): Promise<T> {
    try {
      const value = await read()
      last.set(key, value)
      return value
    } catch (error) {
      // 缺命令行或版本太旧时每一项都会失败：页面只说一次原因。
      if (error instanceof CliError && error.problem) problem = error.problem
      missed = true
      errors.push(t.worker.missed(label, clean((error as Error).message, 120)))
      return (last.get(key) as T) ?? empty
    }
  }

  async function itemsOf(botId: string, extra: string[] = [], timeoutMs?: number): Promise<any[]> {
    const items: any[] = []
    let cursor = ''
    do {
      const page = await run(['bot', 'item', 'list', '--bot', botId, '--limit', '100', ...(cursor ? ['--cursor', cursor] : []), ...extra], timeoutMs)
      items.push(...(page.items ?? []))
      cursor = page.nextCursor ?? page.cursor ?? ''
    } while (cursor && items.length < 1000)
    return items
  }

  // 配对电脑在后台读，不等它。读到的存一份，重启后、读不到时还有上次的可看。
  const remoteFile = join(homeDir, 'remote.json')
  const stored = readJson<Record<string, any[]>>(remoteFile).then((v) => v ?? {}, (): Record<string, any[]> => ({}))
  let saving: Promise<unknown> = Promise.resolve()

  function remoteData(botId: string, server: string, old: Record<string, any[]>) {
    let entry = remote.get(botId)
    if (!entry) {
      entry = { items: old[botId] ?? [], had: botId in old, read: false, error: t.worker.remoteNotYet(server), busy: null }
      remote.set(botId, entry)
    }
    const current = entry
    current.busy ??= itemsOf(botId, ['--environment', server], 8000)
      .then((items) => {
        Object.assign(current, { items, had: true, read: true, error: '' })
        const all = Object.fromEntries([...remote].filter(([, e]) => e.had).map(([id, e]) => [id, e.items]))
        saving = saving.then(() => writeJson(remoteFile, { ...old, ...all })).catch(() => undefined)
      })
      .catch(() => {
        Object.assign(current, { read: true, error: current.had ? t.worker.remoteStale(server) : t.worker.remoteFailed(server) })
      })
      .finally(() => (current.busy = null))
    return current
  }

  const botList = (errors: string[]) => keep('bots', t.worker.label.bots, errors, async () => (await run(['bot', 'list'])).bots as any[], [])

  async function botData(errors: string[], withChats: boolean): Promise<BotData[]> {
    const bots = await botList(errors)
    const old = await stored
    const list = await Promise.all(
      bots.map(async (bot): Promise<BotData> => {
        const base = { id: bot.id, name: bot.name, specialty: bot.specialty ?? '', server: bot.server?.on ?? '' }
        if (base.server) {
          remoteData(bot.id, base.server, old)
          return { ...base, items: [], chats: [], error: '' }
        }
        const [items, chats] = await Promise.all([
          keep(`items:${bot.id}`, t.worker.label.items(bot.name), errors, () => itemsOf(bot.id), []),
          withChats ? keep(`chats:${bot.id}`, t.worker.label.chats(bot.name), errors, async () => (await run(['bot', 'chats', '--bot', bot.id])).chats as any[], []) : []
        ])
        return { ...base, items, chats, error: '' }
      })
    )
    // 本机的读完再取配对电脑的：这会儿多半已经读到了。
    return list.map((bot) => {
      const entry = bot.server ? remote.get(bot.id) : undefined
      return entry ? { ...bot, items: entry.items, error: entry.error, unread: !entry.read } : bot
    })
  }

  function needsOf(bots: BotData[]): Collected['needs'] {
    chatsOfItems.clear()
    for (const bot of bots) {
      if (!bot.server) for (const item of bot.items) if (item.chat?.id) chatsOfItems.set(item.uid, { chatId: item.chat.id, botId: bot.id })
    }
    return bots
      .flatMap((bot) =>
        bot.items
          .filter((item) => item.status === 'needs_you')
          .map((item) => {
            return {
              uid: item.uid,
              number: item.number,
              questionId: item.question?.eventId ?? '',
              groupKey: `bot:${bot.id}`,
              bot: bot.name,
              server: bot.server,
              title: clean(item.title, 120),
              gist: clean(item.question?.gist || item.question?.text, 200),
              at: item.question?.asked?.at ?? item.updatedAt ?? 0,
              partial: Boolean(item.question?.partiallyAnswered),
              activityAt: item.lastActivityAt ?? item.updatedAt ?? 0,
              decisions: decisionsOf(item.question)
            }
          })
      )
      .sort((a, b) => b.at - a.at)
  }

  return {
    async collect(): Promise<Collected> {
      const errors: string[] = []
      problem = undefined
      missed = false
      const [worktrees, bots] = await Promise.all([
        keep('ps', t.worker.label.tabs, errors, async () => {
          const result = await run(['worktree', 'ps', '--limit', '1000'])
          if (result.truncated) errors.push(t.worker.tooManySpaces)
          return result.worktrees as any[]
        }, []),
        botData(errors, true)
      ])
      // 承载页面的那个隐藏项目不算在内。
      const built = buildGroups(worktrees.filter((w) => !samePath(w.path, homeDir)), bots)
      targets = built.targets
      places = built.places
      return { groups: built.groups, needs: needsOf(bots), errors, problem, missed }
    },

    /** 状态栏用：等你拍板的事项加停下等你的会话。waits 和页面同一口径。读不全返回 null，别显示错的数。 */
    async needsCount(waits: (need: Collected['needs'][number]) => boolean = () => true): Promise<number | null> {
      const errors: string[] = []
      const [bots, trees] = await Promise.all([
        botData(errors, false),
        keep('ps', t.worker.label.tabs, errors, async () => (await run(['worktree', 'ps', '--limit', '1000'])).worktrees as any[], [])
      ])
      const asking = trees.filter((w) => !samePath(w.path, homeDir)).flatMap((w) => w.agents ?? []).filter(askOf)
      return errors.length ? null : needsOf(bots).filter(waits).length + asking.length
    },

    /** 等正在读的配对电脑读完（成不成都算）。 */
    settled: async () => void (await Promise.all([...remote.values()].map((e) => e.busy))),

    /** 上一次读到的工作区列表。 */
    trees: () => (last.get('ps') as any[] | undefined) ?? [],
    /** 上一次读到的 bot；还没读过就现读。 */
    bots: async () =>
      (((last.get('bots') as any[] | undefined) ?? (await run(['bot', 'list'])).bots) as any[]).map((b) => ({ id: String(b.id), name: String(b.name), server: String(b.server?.on ?? '') })),
    target: (tabId: string) => targets.get(tabId),
    place: (groupKey: string) => places.get(groupKey),
    itemChat: (uid: string) => chatsOfItems.get(uid)
  }
}
