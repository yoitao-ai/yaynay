// 交给模型的文字怎么拼。纯函数：worker 发送和页面示例预览用同一份。
import { t } from '../i18n/index.ts'
import { clock, dayKey, entryTitle, groupName, type Entry } from './day.ts'

export const MAX_RECORDS = 300

// 明显像密钥、口令的内容在离开本机前遮掉。
// 替换文字里的 # 之后换成当前语言的「已遮盖」。
const SECRETS: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g, '#'],
  [/\b(sk|pk|rk)[-_][A-Za-z0-9_-]{12,}/g, '#'],
  [/\b(gh[pousr]_|github_pat_|xox[abposr]-|AKIA|AIza|ya29\.)[A-Za-z0-9_.-]{10,}/g, '#'],
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_.-]{10,}/g, '#'],
  [/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 #'],
  [/(:\/\/[^/\s:@]+:)[^/\s@]+@/g, '$1#@'],
  [/((?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|密码|口令|密钥|验证码)["']?\s*(?:[:=：]|是|为)\s*)["']?[^\s"'，。；,;]{4,}/gi, '$1#'],
  [/\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[a-z])(?=[A-Za-z0-9+/_-]*[A-Z])[A-Za-z0-9+/_-]{32,}\b/g, '#'],
  [/\b[a-f0-9]{40,}\b/gi, '#']
]

export const redact = (text: string) => SECRETS.reduce((out, [pattern, to]) => out.replace(pattern, to.replace('#', t.bot.redacted)), text)

/** 超过上限时先保人开的会话，再补定时任务；各自取最新的。 */
export function recordsFor(entries: Entry[]): Entry[] {
  const ordered = [...entries].sort((a, b) => Number(a.auto) - Number(b.auto) || b.at - a.at)
  return ordered.slice(0, MAX_RECORDS).sort((a, b) => b.at - a.at)
}

// 尖括号换掉，记录内容没法提前结束 <records>。
const flat = (text: string) => redact(text).replace(/\s+/g, ' ').replace(/</g, '‹').replace(/>/g, '›')

export function promptFor(records: Entry[], total: number): string {
  const lines = records.map((e) => `${dayKey(e.at).slice(5)} ${clock(e.at)} | ${flat(groupName(e))} | ${flat(entryTitle(e))}${e.auto ? t.bot.scheduled : ''} | ${flat(e.say) || t.bot.noSay}`)
  const note = records.length < total ? t.bot.truncated(total, records.length) : ''
  return `${note}<records>\n${lines.join('\n')}\n</records>\n`
}
