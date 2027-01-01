// 发答复：插件里唯一会影响 bot 的动作。
// 发送的做法参考了 orca-bot-inbox（MIT，Copyright (c) 2026 ablause），见 NOTICE.md。
// 4 秒后才发（可撤销）；发前重读事项；同一个问题只发一次（记在 sent.json，重启、重装都记得）。
import { join } from 'node:path'
import { value, type Run } from './cli.ts'
import { createCheck } from './send/chat.ts'
import { t } from './i18n/index.ts'
import { createOnce, UNDO_MS } from './send/once.ts'

export { UNDO_MS }

/** 发出去这么久事项还挂着，就算 bot 还没认。 */
export const GRACE_MS = 120_000

export type AnswerRequest = { uid: string; questionId: string; botId: string; number: number; answers: string[] }
export type AnswerState = { state: 'open' | 'pending' | 'sent' | 'unheard' | 'unknown'; sendsIn: number; answers: string[] }
type Sent = { at: number; answers: string[]; unsure?: boolean }

const clip = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, 1000)
const keyOf = (uid: string, questionId: string) => `${uid}:${questionId}`

export function answerBody(number: number, title: string, questions: string[], answers: string[]): string {
  const pairs = questions.map((question, i) => t.bot.qa(question || title, answers[i]!))
  return [t.bot.answerIntro(number, title), ...pairs, t.bot.answerOutro(number)].join('\n\n')
}

export function createAnswerer(options: { run: Run; dir: string; onDone?: (note: string) => void; delayMs?: number }) {
  const { run, dir, onDone = () => {}, delayMs = UNDO_MS } = options
  const once = createOnce<Sent, string[]>(run, join(dir, 'sent.json'), (e) => Array.isArray(e.answers), delayMs)

  const check = createCheck(run, async (request: AnswerRequest) => {
    const { item } = await run(['bot', 'item', 'show', request.uid])
    if (item?.status !== 'needs_you') return { reason: t.worker.notWaiting }
    if (item.question?.eventId !== request.questionId) return { reason: t.worker.changedQuestion }
    if (item.owner?.botId !== request.botId) return { reason: t.worker.changedOwner }
    return { item }
  }, true)

  async function deliver(request: AnswerRequest, answers: string[]): Promise<string> {
    const key = keyOf(request.uid, request.questionId)
    if ((await once.load())[key]) return t.worker.noRepeat
    const { item, reason } = await check(request)
    if (!item) return reason!
    // 引用问题原文：没有单列的问题就引正文，正文也没有才由标题顶上。
    const asked = String(item.question.text || item.question.gist || '')
    const questions: string[] = (item.question.decisions ?? []).map((d: any) => String(d.question || asked).slice(0, 500))
    const failed = await once.send(key, { at: 0, answers }, [
      '--to', `bot:${request.botId}`,
      '--type', 'handoff',
      '--item', String(item.number),
      '--subject', t.bot.answerSubject(item.number),
      '--body', value(answerBody(item.number, String(item.title ?? '').slice(0, 200), questions.length ? questions : [asked.slice(0, 500)], answers))
    ], async () => (await check(request)).reason)
    return failed || t.worker.answerSent(item.number)
  }

  return {
    async submit(request: AnswerRequest): Promise<{ ok: boolean; reason?: string }> {
      const key = keyOf(request.uid, request.questionId)
      const answers = (request.answers ?? []).map((a) => clip(String(a)))
      if (!answers.length || answers.some((a) => !a)) return { ok: false, reason: t.worker.needAll }
      if (once.waiting(key) || (await once.load())[key]) return { ok: false, reason: t.worker.alreadyAnswered }
      const { item, reason } = await check(request)
      if (!item) return { ok: false, reason }
      if (answers.length !== Math.max(1, item.question.decisions?.length ?? 0)) return { ok: false, reason: t.worker.countChanged }
      if (once.waiting(key)) return { ok: false, reason: t.worker.alreadyAnswered }
      once.schedule(key, answers, () => deliver(request, answers), onDone)
      return { ok: true }
    },

    undo: (uid: string, questionId: string): boolean => once.undo(keyOf(uid, questionId)),

    /** 只对仍在 needs_you 的事项问；activityAt 是它最近一次动静。 */
    async states(): Promise<(uid: string, questionId: string, activityAt?: number) => AnswerState> {
      const log = await once.load()
      return (uid, questionId, activityAt = 0) => {
        const key = keyOf(uid, questionId)
        const waiting = once.waiting(key)
        if (waiting) return { state: 'pending', sendsIn: Math.max(0, waiting.due - Date.now()), answers: waiting.data }
        const sent = log[key]
        if (sent) {
          const unheard = activityAt > sent.at || Date.now() - sent.at >= GRACE_MS
          return { state: sent.unsure ? 'unknown' : unheard ? 'unheard' : 'sent', sendsIn: 0, answers: sent.answers }
        }
        return { state: 'open', sendsIn: 0, answers: [] }
      }
    },

    dispose: once.dispose
  }
}
