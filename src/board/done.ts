// bot 最近 7 天做完的事项：只在看板要看时才读，读完缓存一分钟。
import type { Run } from '../cli.ts'
import { t } from '../i18n/index.ts'
import { clean } from '../shape.ts'
import type { DoneItem } from '../types.ts'

export const WEEK_MS = 7 * 864e5
const TTL_MS = 60_000

type Bot = { id: string; name: string; server: string }
type Entry = { at: number; items: any[]; error: string; busy: Promise<void> | null }

export function createDone(run: Run, now = Date.now) {
  const cache = new Map<string, Entry>()

  /** 列表按最近改动从新到旧；关掉也算改动，所以翻到 7 天前就可以停。 */
  async function fetch(bot: Bot): Promise<any[]> {
    const since = now() - WEEK_MS
    const items: any[] = []
    let cursor = ''
    do {
      const args = ['bot', 'item', 'list', '--bot', bot.id, '--status', 'done', '--limit', '100', ...(cursor ? ['--cursor', cursor] : []), ...(bot.server ? ['--environment', bot.server] : [])]
      const page = await run(args, 8000)
      const list: any[] = page.items ?? []
      items.push(...list.filter((i) => i.closedAt >= since))
      cursor = list.length && list.at(-1).updatedAt >= since ? (page.nextCursor ?? '') : ''
    } while (cursor && items.length < 1000)
    return items
  }

  function entryOf(bot: Bot): Entry {
    const entry = cache.get(bot.id) ?? { at: 0, items: [], error: '', busy: null }
    cache.set(bot.id, entry)
    if (now() - entry.at >= TTL_MS) {
      entry.busy ??= fetch(bot)
        .then(
          (items) => void Object.assign(entry, { items, error: '' }),
          () => void (entry.error = t.worker.doneFailed(bot.name))
        )
        .finally(() => Object.assign(entry, { at: now(), busy: null }))
    }
    return entry
  }

  return {
    async read(bots: Bot[]): Promise<{ items: DoneItem[]; errors: string[] }> {
      const entries = bots.map((bot) => [bot, entryOf(bot)] as const)
      await Promise.all(entries.map(([, e]) => e.busy))
      const since = now() - WEEK_MS
      const items = entries.flatMap(([bot, e]) =>
        e.items.filter((i) => i.closedAt >= since).map((i) => ({ uid: String(i.uid), title: clean(i.title, 52), groupKey: `bot:${bot.id}`, at: Number(i.closedAt) }))
      )
      return { items: items.sort((a, b) => b.at - a.at), errors: entries.flatMap(([, e]) => (e.error ? [e.error] : [])) }
    },

    chat(uid: string): { chatId: string; botId: string } | undefined {
      for (const [botId, e] of cache) {
        const item = e.items.find((i) => i.uid === uid)
        if (item?.chat?.id) return { chatId: item.chat.id, botId }
      }
    }
  }
}
