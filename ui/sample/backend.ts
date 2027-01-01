// 看示例时的假后台：只改页面内存，什么都不发、不写、不打开。
import { t } from '../../src/i18n/index.ts'
import { promptFor } from '../../src/log/prompt.ts'
import type { Snapshot, Todo } from '../../src/types.ts'
import { sampleData, sampleDone, sampleLog } from './data.ts'

const UNDO_MS = 4000

let data: Snapshot | null = null
const due = new Map<string, number>()

export function resetSample() {
  data = null
  due.clear()
}

function snapshot(now: number): Snapshot {
  data ??= sampleData(now)
  data.now = now
  for (const need of data.needs) {
    const at = due.get(need.uid)
    if (need.state !== 'pending' || at === undefined) continue
    need.sendsIn = Math.max(0, at - now)
    if (now >= at) need.state = 'sent'
  }
  for (const [uid, start] of Object.entries(data.starts!)) {
    const at = due.get(uid)!
    start.sendsIn = Math.max(0, at - now)
    if (start.phase === 'pending' && now >= at) Object.assign(start, { phase: 'sent', at: now })
  }
  for (const [id, view] of Object.entries(data.dispatches)) {
    if (view.phase !== 'pending') continue
    view.sendsIn = Math.max(0, due.get(id)! - now)
    if (now >= due.get(id)!) Object.assign(view, { phase: 'sent', at: now, status: t.worker.status.working })
  }
  return structuredClone(data)
}

function changeTodo(input: any, now: number) {
  const list = data!.todos.todos
  const found = list.find((x) => x.id === input.id)
  const column = (todo: Todo, to: string) => {
    todo.done = to === 'done'
    todo.board = to === 'done' ? { doneAt: now } : to === 'doing' ? { doing: now } : undefined
  }
  if (input.op === 'add' && input.text?.trim()) list.unshift({ id: `s${now}`, text: String(input.text).trim(), done: false, link: input.link ?? '', at: now })
  else if (input.op === 'remove') data!.todos.todos = list.filter((x) => x.id !== input.id)
  else if (input.op === 'undelete') data!.todos.todos.splice(input.index, 0, input.todo)
  else if (!found) return
  else if (input.op === 'edit') Object.assign(found, { text: input.text, link: input.link ?? found.link })
  else if (input.op === 'toggle') column(found, input.done ? 'done' : 'todo')
  else if (input.op === 'move') column(found, input.to)
  else if (input.op === 'restore') Object.assign(found, { done: input.done, board: input.board })
}

export async function sampleRequest(name: string, input?: any, now = Date.now()): Promise<any> {
  const current = () => (data ??= sampleData(now))
  const need = () => current().needs.find((n) => n.uid === input.uid)!
  switch (name) {
    case 'snapshot':
      return snapshot(now)
    case 'cached':
      return null
    case 'answer': {
      due.set(input.uid, now + UNDO_MS)
      Object.assign(need(), { state: 'pending', sendsIn: UNDO_MS, answers: input.answers })
      return { ok: true }
    }
    case 'undo':
      Object.assign(need(), { state: 'open', answers: [] })
      return { ok: true }
    case 'start':
      due.set(input.uid, now + UNDO_MS)
      current().starts![input.uid] = { phase: 'pending', at: now, sendsIn: UNDO_MS, note: '' }
      return { ok: true }
    case 'startUndo':
      delete current().starts![input.uid]
      return { ok: true }
    case 'todo':
      current()
      changeTodo(input, now)
      return structuredClone(data!.todos)
    case 'openInOrca':
      return { message: t.sample.noOrca }
    case 'doneItems':
      return { items: sampleDone(now), errors: [] }
    case 'dispatchOptions':
      return {
        bots: [{ id: 'writer', name: t.sample.writer }],
        projects: [{ id: 'p', name: t.sample.project, kind: 'git', path: `~/${t.sample.project}` }],
        agents: [{ id: 'claude', name: 'Claude' }]
      }
    case 'dispatchSubmit':
      due.set(input.todoId, now + UNDO_MS)
      current().dispatches[input.todoId] = { to: input.target.kind === 'bot' ? t.sample.writer : t.sample.project, at: 0, status: '', phase: 'pending', sendsIn: UNDO_MS }
      return { ok: true }
    case 'dispatchUndo':
      delete current().dispatches[input.todoId]
      return { ok: true }
    case 'logRead':
      return sampleLog(now)
    case 'summaryRead': {
      const day = sampleLog(now).days[0]!
      return {
        model: 'claude', claude: true, stale: false, send: day.entries.length, total: day.entries.length, running: null, error: '',
        summary: { text: t.sample.summary, at: now, from: day.date, to: day.date, used: day.entries.length, total: day.entries.length, seconds: 12, model: 'claude', fingerprint: '' }
      }
    }
    case 'summaryPreview': {
      const day = sampleLog(now).days[0]!
      return { system: t.bot.summarySystem, input: promptFor(day.entries, day.entries.length) }
    }
    case 'board':
      return {}
    default:
      // 打开对话、跳转、复制、生成总结、放到右侧……示例里一律不做。
      throw new Error(t.sample.noOpen)
  }
}
