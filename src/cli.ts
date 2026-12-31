// 调 orca 命令行。参数一律走数组，不经过 shell。
// 找命令行和发答复的做法参考了 orca-bot-inbox（MIT，Copyright (c) 2026 ablause），见 NOTICE.md。
import { execFile } from 'node:child_process'
import { t } from './i18n/index.ts'
import { findOrca } from './platform/find.ts'

export type Run = (args: string[], timeoutMs?: number) => Promise<any>

/** 整个功能缺东西：没有命令行，或 Orca 太旧。 */
export type Problem = 'noCli' | 'oldCli'

/** `ran` 为 false 只用于能证明没执行的错误；为 true 表示不知道有没有生效。 */
export class CliError extends Error {
  ran: boolean
  problem?: Problem
  constructor(message: string, ran: boolean, problem?: Problem) {
    super(message)
    this.ran = ran
    this.problem = problem
  }
}

/** 命令行不认识这条命令或参数：版本比插件要求的旧。 */
export const tooOld = (message: string) => /unknown (command|flag|option)/i.test(message)

// 这些错误码是 Orca 在动手之前就拒绝的：参数、权限、对象不存在。
const REFUSED = ['invalid_argument', 'invalid_params', 'not_permitted', 'permission_denied', 'bot_chat_not_found', 'item_closed']
// 程序根本没启动起来。
const NOT_STARTED = ['EACCES', 'EPERM', 'ENOEXEC']

/** 没有证据就当作可能已经做了。 */
const refused = (error: { code?: string; data?: { effectsApplied?: boolean } } | undefined) =>
  error?.data?.effectsApplied === false || REFUSED.includes(error?.code ?? '')

export const run: Run = (args, timeoutMs = 15_000) =>
  new Promise((resolve, reject) => {
    const orca = findOrca()
    const missing = () => new CliError(t.worker.cliMissing, false, 'noCli')
    if (!orca) return reject(missing())
    // 继承到的 ORCA_* 会让命令跑到别的电脑，或冒用别的会话身份（那样 --from plugin: 会被拒）。
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('ORCA_') || k === 'ORCA_USER_DATA_PATH'))
    execFile(orca, [...args, '--json'], { env, timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      let reply: any
      try {
        reply = JSON.parse(stdout)
      } catch {
        if ((error as { code?: unknown } | null)?.code === 'ENOENT') return reject(missing())
        const timedOut = Boolean(error?.killed)
        const said = `${stderr}${stdout}`
        if (!timedOut && tooOld(said)) return reject(new CliError(t.worker.cliOld, false, 'oldCli'))
        const started = !NOT_STARTED.includes(String((error as { code?: unknown } | null)?.code))
        return reject(new CliError(timedOut ? t.worker.cliTimeout : (error?.message ?? t.worker.cliNotJson), started))
      }
      // 是 JSON 但不是回执（比如 null）：说不清做没做。
      if (!reply || typeof reply !== 'object' || Array.isArray(reply)) return reject(new CliError(t.worker.cliFailed, true))
      if (reply.ok === false) {
        const message = reply.error?.message ?? t.worker.cliFailed
        // 明说做过了的，什么文案都不能改判成没做。
        if (reply.error?.data?.effectsApplied === true) return reject(new CliError(message, true))
        return reject(tooOld(message) ? new CliError(t.worker.cliOld, false, 'oldCli') : new CliError(message, !refused(reply.error)))
      }
      resolve(reply.result)
    })
  })

/** 来自别处的文字当参数值时，不能让它被认成另一个开关。 */
export const value = (text: string) => (text.startsWith('-') ? ` ${text}` : text)
