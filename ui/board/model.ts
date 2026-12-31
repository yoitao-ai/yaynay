// 哪件事归哪一列、能往哪移、什么时候给「建议」按钮。纯函数。
import { t } from '../../src/i18n/index.ts'
import { needsText } from '../actions.ts'
import type { BoardPrefs, DoneItem, Group, Item, Need, Reply, Snapshot, StartView, Todo } from '../../src/types.ts'

export type Col = 'todo' | 'doing' | 'wait' | 'done'
export type Who = 'all' | 'me' | 'bot'
export const DEFAULTS: BoardPrefs = { view: 'list', hidden: [], wait: 'fold' }

/** 通知过这么久还没开始，就退回待办。 */
export const START_WAIT_MS = 30 * 60_000
const WEEK_MS = 7 * 864e5

export type Mine = { kind: 'mine'; id: string; col: Col; title: string; at: number; todo: Todo }
export type Bot = {
  kind: 'bot'
  id: string
  col: Col
  title: string
  full?: string
  at: number
  group: Group
  status: 'planned' | 'in_progress' | 'waiting' | 'done'
  item?: Item
  start?: StartView
}
export type Card = Mine | Bot

export function todoColumn(todo: Todo): Col {
  return todo.done ? 'done' : todo.board?.doing ? 'doing' : 'todo'
}

/** 刚通知的算进行中；超过 30 分钟没动静、或没发成，回到待办。 */
export function botColumn(status: Bot['status'], start: StartView | undefined, now: number): Col {
  if (status === 'waiting') return 'wait'
  if (status === 'done') return 'done'
  if (status === 'in_progress') return 'doing'
  if (!start || start.phase === 'failed') return 'todo'
  return start.phase === 'pending' || now - start.at < START_WAIT_MS ? 'doing' : 'todo'
}

export function cards(data: Snapshot, done: DoneItem[]): Card[] {
  const since = data.now - WEEK_MS
  const mine: Card[] = data.todos.todos.flatMap((todo) => {
    // 旧版本勾掉的没有完成时间，按记下的时间算。
    const at = todo.done ? (todo.board?.doneAt ?? todo.at) : (todo.board?.doing ?? todo.at)
    if (todo.done && at < since) return []
    return [{ kind: 'mine' as const, id: todo.id, col: todoColumn(todo), title: todo.text, at, todo }]
  })
  const bots: Card[] = data.groups.flatMap((group) =>
    (['planned', 'in_progress', 'waiting'] as const).flatMap((status) =>
      // 0.5.5 存下的上次数据里事项没有 uid，等新的读到再画。
      (group.items[status] ?? []).filter((item) => item.uid).map((item) => {
        const start = status === 'planned' ? data.starts?.[item.uid] : undefined
        return { kind: 'bot' as const, id: item.uid, col: botColumn(status, start, data.now), title: item.title, full: item.full, at: item.at, group, status, item, start }
      })
    )
  )
  const open = new Set(bots.map((c) => c.id))
  const finished: Card[] = done.flatMap((d) => {
    const group = data.groups.find((g) => g.key === d.groupKey)
    if (!group || d.at < since || open.has(d.uid)) return []
    return [{ kind: 'bot' as const, id: d.uid, col: 'done' as const, title: d.title, at: d.at, group, status: 'done' as const }]
  })
  return [...mine.sort((a, b) => b.at - a.at), ...bots.sort((a, b) => b.at - a.at), ...finished].sort((a, b) =>
    a.col === 'done' && b.col === 'done' ? b.at - a.at : 0
  )
}

/** 能从本机叫它开始做：本机的 bot、还在计划中、没通知过（没发成的可以再试）。 */
export function canStart(card: Card): boolean {
  return card.kind === 'bot' && card.group.kind === 'bot' && !card.group.server && card.status === 'planned' && (!card.start || card.start.phase === 'failed')
}

/** 空串表示可以移；否则是要告诉主人的话。null 表示原地不动。 */
export function refuse(card: Card, to: Col): string | null {
  if (card.col === to) return null
  if (card.kind === 'mine') return to === 'wait' ? t.board.mineOnly : ''
  if (to === 'doing' && canStart(card)) return ''
  if (card.group.server && to === 'doing' && card.status === 'planned') return t.board.onServer(card.group.name, card.group.server)
  return t.board.botOwns(card.group.name)
}

/** 一个单选问题、有建议项、能在本机回答，才给一键「建议」。 */
export function suggestion(need: Need): Reply | undefined {
  if (need.server || need.state !== 'open' || need.decisions.length !== 1 || need.decisions[0]!.multi) return
  // 要自己写内容的选项，一键发不出去。
  return need.decisions[0]!.replies.find((r) => r.recommended && !needsText(r.label))
}
