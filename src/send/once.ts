// 只发一次：几秒后才发（可撤销）；先记账再发，记录落盘，重启、重装都记得。
// 发送的做法参考了 orca-bot-inbox（MIT，Copyright (c) 2026 ablause），见 NOTICE.md。
import { CliError, type Run } from '../cli.ts'
import { alive, locked, readRecords, writeJson } from '../files.ts'
import { t } from '../i18n/index.ts'
import { pluginKey } from '../platform/paths.ts'

export const UNDO_MS = 4000
export const SENDER = `plugin:${pluginKey()}`

/**
 * pid 只在「正在发」时有：持有它的进程还活着，这条记录就不能清。
 * attempt 是这一次发送的编号：只有它自己能改、撤这条记录。
 */
export type Entry = { at: number; unsure?: boolean; pid?: number; attempt?: string }

export const inFlight = (entry: Entry) => entry.pid !== undefined && alive(entry.pid)

/**
 * orca 发信的回执：默认是精简的（messageId / recordedOnItem / recordedOnTask），带 --full 的是 message / recorded。
 * 只记账的对方没收到；两样都没有就是说不清。
 */
export function receipt(result: any): 'sent' | 'recorded' | 'unknown' {
  if (result?.recorded || result?.recordedOnItem !== undefined || result?.recordedOnTask !== undefined) return 'recorded'
  return result?.messageId || result?.message?.id ? 'sent' : 'unknown'
}

export function createOnce<E extends Entry, P = undefined>(run: Run, file: string, valid: (entry: any) => boolean, delayMs = UNDO_MS) {
  const pending = new Map<string, { timer: ReturnType<typeof setTimeout>; due: number; data: P }>()
  const load = () => readRecords<E>(file, (entry) => typeof entry.at === 'number' && valid(entry))

  /** 读、改、写锁在一起。next 看着现在的记录决定：undefined 不动，null 删掉。 */
  const update = (key: string, next: (current: E | undefined) => E | null | undefined) =>
    locked(file, async () => {
      const log = await load()
      const value = next(log[key])
      if (value === undefined) return false
      if (value) log[key] = value
      else delete log[key]
      await writeJson(file, log)
      return true
    })

  return {
    load,
    /** 清掉看到过的那条：锁里再核对是同一次、且不在途，别人后来写的不动。 */
    drop: (key: string, seen: E) =>
      update(key, (now) => (now && now.at === seen.at && now.attempt === seen.attempt && !inFlight(now) ? null : undefined)),
    waiting: (key: string) => pending.get(key),
    queued: () => [...pending],

    /** 倒计时完才发；发完才从 pending 里去掉，期间再点一次会被挡住。 */
    schedule(key: string, data: P, deliver: () => Promise<string>, onDone: (note: string) => void) {
      const timer = setTimeout(() => {
        deliver()
          .catch((error) => t.worker.notSentError(error.message))
          .then((note) => {
            pending.delete(key)
            onDone(note)
          })
      }, delayMs)
      pending.set(key, { timer, due: Date.now() + delayMs, data })
    },

    undo(key: string): boolean {
      const entry = pending.get(key)
      if (!entry || Date.now() >= entry.due) return false
      clearTimeout(entry.timer)
      pending.delete(key)
      return true
    },

    /**
     * handoff 才会叫醒对方；status 只记在事项上。返回空串表示发到了。
     * check 是发出前的最后一步，返回原因就不发。
     */
    async send(key: string, entry: E, args: string[], check: () => Promise<string | undefined>): Promise<string> {
      // 先记账再发：宁可漏发让人知道，也不能重复发。
      const attempt = Math.random().toString(36).slice(2, 10)
      if (!(await update(key, (now) => (now ? undefined : { ...entry, at: Date.now(), unsure: true, pid: process.pid, attempt })))) return t.worker.noRepeat
      /** 只改、只撤自己记的那条。 */
      const own = (value: E | null) => update(key, (now) => (now?.attempt === attempt ? value : undefined))
      /** 留下「不确定」的记录，不带进程号。 */
      const unsure = () => own({ ...entry, at: Date.now(), unsure: true, attempt }).catch(() => undefined)
      let reason: string | undefined
      try {
        reason = await check()
      } catch (error) {
        reason = t.worker.notSentError((error as Error).message)
      }
      if (reason) {
        await own(null)
        return reason
      }
      try {
        const result = await run(['orchestration', 'send', '--from', SENDER, ...args], 30_000)
        const got = receipt(result)
        if (got === 'recorded') {
          await own(null)
          return t.worker.onlyRecorded
        }
        if (got === 'unknown') {
          await unsure()
          return t.worker.maybeSent
        }
      } catch (error) {
        if (error instanceof CliError && !error.ran) {
          await own(null)
          return t.worker.sendFailed(error.message)
        }
        await unsure()
        return t.worker.maybeSent
      }
      try {
        await own({ ...entry, at: Date.now(), attempt })
      } catch {
        return t.worker.maybeSent
      }
      return ''
    },

    dispose() {
      for (const entry of pending.values()) clearTimeout(entry.timer)
      pending.clear()
    }
  }
}
