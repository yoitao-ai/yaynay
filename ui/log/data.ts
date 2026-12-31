// 日志视图读到的内容。
import type { LogData } from '../../src/log/read.ts'
import type { Summary } from '../../src/log/summary.ts'

export type SummaryState = {
  model: string
  summary: Summary | null
  stale: boolean
  send: number
  total: number
  running: { here: boolean; seconds: number } | null
  error: string
  claude?: boolean
}

export const log = {
  data: null as LogData | null,
  summary: null as SummaryState | null,
  /** 「看看会发什么」展开着时的内容；null = 没展开。 */
  preview: null as { system: string; input: string; id?: string } | null,
  error: ''
}
