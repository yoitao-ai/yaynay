// AI 总结：只有 start() 会调用模型，且只由主人点按钮触发。失败不重试。
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readJson, writeJson } from '../files.ts'
import { t } from '../i18n/index.ts'
import { MODEL, type Ask } from './claude.ts'
import type { Entry } from './day.ts'
import { MAX_RECORDS, promptFor, recordsFor } from './prompt.ts'

export { MAX_RECORDS, promptFor, recordsFor, redact } from './prompt.ts'

const TIMEOUT_MS = 180_000

export type Scope = { scope: 'day' | 'week'; date: string; group: string }
export type Summary = { text: string; at: number; from: string; to: string; used: number; total: number; seconds: number; model: string; fingerprint: string }

const fingerprint = (entries: Entry[]) => createHash('sha256').update(entries.map((e) => `${e.key}@${e.at}`).sort().join('\n')).digest('hex').slice(0, 16)

export function createSummaries(dir: string, ask: Ask, timeoutMs = TIMEOUT_MS) {
  // 周总结只留最新一份，里面写着日期范围。
  const fileOf = ({ scope, date, group }: Scope) =>
    join(dir, 'summaries', `${scope === 'day' ? `day-${date.replace(/[^\d-]/g, '')}` : 'week'}${group ? `-${createHash('sha256').update(group).digest('hex').slice(0, 10)}` : ''}.json`)
  let job: { id: string; startedAt: number; abort: AbortController } | null = null
  const errors = new Map<string, string>()

  const saved = (scope: Scope) => readJson<Summary>(fileOf(scope))

  return {
    saved,

    /** 点生成时发给 claude 的全部文字，和 start 用的是同一份拼法。 */
    preview(entries: Entry[]) {
      const system = t.bot.summarySystem
      const input = entries.length ? promptFor(recordsFor(entries), entries.length) : ''
      return { system, input, id: createHash('sha256').update(`${system}\n${input}`).digest('hex').slice(0, 16) }
    },

    async state(scope: Scope, entries: Entry[]) {
      const id = fileOf(scope)
      let summary: Summary | null = null
      let error = errors.get(id) ?? ''
      try {
        summary = await saved(scope)
      } catch {
        error = t.worker.summaryUnreadable(id)
      }
      return {
        model: MODEL,
        summary,
        stale: Boolean(summary) && summary!.fingerprint !== fingerprint(entries),
        send: Math.min(entries.length, MAX_RECORDS),
        total: entries.length,
        running: job ? { here: job.id === id, seconds: Math.round((Date.now() - job.startedAt) / 1000) } : null,
        error
      }
    },

    /** 立即返回；结果写进文件。已经在生成就什么都不做。 */
    start(scope: Scope, entries: Entry[], from: string, to: string): { ok: boolean; reason?: string; done?: Promise<void> } {
      if (job) return { ok: false, reason: t.worker.summaryBusy }
      if (!entries.length) return { ok: false, reason: t.worker.summaryEmpty }
      const id = fileOf(scope)
      const abort = new AbortController()
      const current = (job = { id, startedAt: Date.now(), abort })
      errors.delete(id)
      const timer = setTimeout(() => abort.abort(new Error(t.worker.summaryTimeout(Math.round(timeoutMs / 1000)))), timeoutMs)
      const records = recordsFor(entries)
      const done = ask(t.bot.summarySystem, promptFor(records, entries.length), abort.signal)
        .then(async (text) => {
          abort.signal.throwIfAborted()
          const now = Date.now()
          await writeJson(id, {
            text, at: now, from, to, used: records.length, total: entries.length,
            seconds: Math.round((now - current.startedAt) / 1000), model: MODEL, fingerprint: fingerprint(entries)
          } satisfies Summary)
        })
        .catch((error) => {
          const why = abort.signal.aborted ? (abort.signal.reason as Error)?.message : (error as Error).message
          errors.set(id, t.worker.summaryFailed(why || t.worker.cancelled))
        })
        .finally(() => {
          clearTimeout(timer)
          job = null
        })
      return { ok: true, done }
    },

    cancel() {
      job?.abort.abort(new Error(t.worker.cancelled))
    }
  }
}
