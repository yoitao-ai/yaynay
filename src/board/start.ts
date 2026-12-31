// 叫 bot 开始做：只发一条消息，不改事项状态。4 秒后发（可撤销），发前确认仍是 planned，每件只发一次。
import { join } from 'node:path'
import type { Run } from '../cli.ts'
import { t } from '../i18n/index.ts'
import { createCheck } from '../send/chat.ts'
import { fullTitle } from '../shape.ts'
import { createOnce, UNDO_MS, type Entry } from '../send/once.ts'
import type { StartView } from '../types.ts'

/** title：确认时看到的完整标题，和现在的对不上就不发。 */
export type StartRequest = { uid: string; botId: string; title: string }

export function createStarter(options: { run: Run; dir: string; onDone?: (note: string) => void; delayMs?: number }) {
  const { run, dir, onDone = () => {}, delayMs = UNDO_MS } = options
  const once = createOnce<Entry>(run, join(dir, 'started.json'), () => true, delayMs)
  /** 上次没发成的原因；只留在内存里。 */
  const failed = new Map<string, string>()

  const check = createCheck(run, async ({ uid, botId, title }: StartRequest) => {
    const { item } = await run(['bot', 'item', 'show', uid])
    if (item?.status !== 'planned') return { reason: t.worker.notPlanned }
    if (item.owner?.botId !== botId) return { reason: t.worker.changedOwner }
    if (fullTitle(item.title) !== title) return { reason: t.worker.changedTitle }
    return { item }
  }, false)

  async function deliver(request: StartRequest): Promise<string> {
    if ((await once.load())[request.uid]) return t.worker.alreadyTold
    const { item, reason } = await check(request)
    if (!item) return reason!
    const n = item.number
    const note = await once.send(request.uid, { at: 0 }, [
      '--to', `bot:${request.botId}`,
      '--type', 'handoff',
      '--item', String(n),
      '--subject', t.bot.startSubject(n),
      '--body', t.bot.startBody(n, String(item.title ?? '').slice(0, 200))
    ], async () => (await check(request)).reason)
    return note || t.worker.toldBot(n)
  }

  return {
    async submit(request: StartRequest): Promise<{ ok: boolean; reason?: string }> {
      const { uid } = request
      const busy = { ok: false, reason: t.worker.alreadyTold }
      if (once.waiting(uid) || (await once.load())[uid]) return busy
      const { item, reason } = await check(request)
      if (!item) return { ok: false, reason }
      if (once.waiting(uid)) return busy
      failed.delete(uid)
      once.schedule(uid, undefined, () => deliver(request), (note) => {
        // 没记上账就是没发出去，卡片上要说原因。
        void once.load().then((log) => {
          if (!log[uid]) failed.set(uid, note)
          onDone(note)
        }, () => onDone(note))
      })
      return { ok: true }
    },

    undo: (uid: string): boolean => once.undo(uid),

    /**
     * moved：已经看到离开 planned 的事项，记录作废，以后退回计划中还能再叫。
     * asOf：这份清单是什么时候开始读的；之后才记的不算。
     */
    async views(moved: Iterable<string> = [], asOf = Infinity): Promise<Record<string, StartView>> {
      let log = await once.load()
      const gone = [...moved].filter((uid) => log[uid] && log[uid].at < asOf && !once.waiting(uid))
      for (const uid of gone) await once.drop(uid, log[uid]!)
      if (gone.length) log = await once.load()
      const views: Record<string, StartView> = {}
      for (const [uid, note] of failed) views[uid] = { phase: 'failed', at: 0, sendsIn: 0, note }
      for (const [uid, entry] of Object.entries(log)) views[uid] = { phase: entry.unsure ? 'unknown' : 'sent', at: entry.at, sendsIn: 0, note: '' }
      for (const [uid, slot] of once.queued()) views[uid] = { phase: 'pending', at: Date.now(), sendsIn: Math.max(0, slot.due - Date.now()), note: '' }
      return views
    },

    dispose: once.dispose
  }
}
