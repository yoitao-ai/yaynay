// 「我的事项」：存在数据目录的 todos.json，卸载插件也还在。
import { chmod, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { locked, readJson, writeJson } from './files.ts'
import { t } from './i18n/index.ts'
import { todoStamp, type Column, type Todo, type TodoBoard, type Todos } from './types.ts'

/** was：页面上看到的样子（todoStamp），对不上就不改。 */
type On = { id: string; was: string }
export type TodoChange =
  | { op: 'add'; text: string; link?: string }
  | ({ op: 'edit'; text: string; link?: string } & On)
  | ({ op: 'toggle'; done: boolean } & On)
  | ({ op: 'remove' } & On)
  | ({ op: 'move'; to: Column } & On)
  /** 撤销移动：放回移动前的样子。 */
  | ({ op: 'restore'; done: boolean; board?: TodoBoard } & On)
  /** 撤销删除：删之前的那条原样放回原来的位置。 */
  | { op: 'undelete'; todo: Todo; index: number }

const valid = (t: any) => t && typeof t.id === 'string' && typeof t.text === 'string'

/** 放进某一列：完成记下时间，进行中记下开始时间，别的字段不动。 */
function put(todo: Todo, to: Column): Todo {
  const { board: _, ...rest } = todo
  const now = Date.now()
  return { ...rest, done: to === 'done', ...(to === 'done' ? { board: { doneAt: now } } : to === 'doing' ? { board: { doing: now } } : {}) }
}

export function createTodos(dir: string) {
  const file = join(dir, 'todos.json')
  let warning = ''
  let queue: Promise<unknown> = Promise.resolve()

  /** 返回 null 表示内容坏了；读不了（权限等）直接抛错。只读不改。 */
  async function parse(): Promise<Todo[] | null> {
    try {
      const data: any = await readJson(file)
      if (data === null) return []
      return Array.isArray(data.todos) && data.todos.every(valid) ? data.todos : null
    } catch (error) {
      if (error instanceof SyntaxError) return null
      throw error
    }
  }

  /** 只能在 locked 里调：拿到锁后重读，还是坏的才备份重置。备份成功才允许从空列表继续。 */
  async function load(): Promise<Todo[]> {
    const todos = await parse()
    if (todos) return todos
    const backup = `${file}.broken-${Date.now()}`
    await copyFile(file, backup)
    await chmod(backup, 0o600)
    await writeJson(file, { version: 1, todos: [] })
    warning = t.worker.todosBroken(backup)
    return []
  }

  // 一次只处理一个读写，避免互相覆盖。
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const turn = queue.then(work)
    queue = turn.catch(() => undefined)
    return turn
  }

  return {
    read: (): Promise<Todos> => inTurn(async () => ({ todos: (await parse()) ?? (await locked(file, load)), warning })),

    change: (change: TodoChange): Promise<Todos> =>
      inTurn(() => locked(file, async () => {
        let todos = await load()
        const text = 'text' in change ? String(change.text).trim().slice(0, 500) : ''
        if (change.op !== 'add' && change.op !== 'undelete') {
          const now = todos.find((x) => x.id === change.id)
          if (!now || todoStamp(now) !== change.was) return { todos, warning, changed: true }
        }
        if (change.op === 'add' && text) {
          const now = Date.now()
          todos.unshift({ id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 8)}`, text, done: false, link: String(change.link ?? ''), at: now })
        } else if (change.op === 'edit' && text) {
          todos = todos.map((x) => (x.id === change.id ? { ...x, text, link: String(change.link ?? x.link) } : x))
        } else if (change.op === 'toggle') {
          todos = todos.map((x) => (x.id === change.id ? put(x, change.done ? 'done' : 'todo') : x))
        } else if (change.op === 'move' && ['todo', 'doing', 'done'].includes(change.to)) {
          todos = todos.map((x) => (x.id === change.id ? put(x, change.to) : x))
        } else if (change.op === 'restore') {
          const { doing, doneAt } = change.board ?? {}
          const board = { ...(Number(doing) ? { doing: Number(doing) } : {}), ...(Number(doneAt) ? { doneAt: Number(doneAt) } : {}) }
          todos = todos.map((x) => {
            if (x.id !== change.id) return x
            const { board: _, ...rest } = x
            return { ...rest, done: Boolean(change.done), ...(Object.keys(board).length ? { board } : {}) }
          })
        } else if (change.op === 'undelete') {
          if (valid(change.todo) && !todos.some((x) => x.id === change.todo.id)) todos.splice(change.index, 0, change.todo)
        } else if (change.op === 'remove') {
          todos = todos.filter((x) => x.id !== change.id)
        }
        await writeJson(file, { version: 1, todos })
        return { todos, warning }
      }))
  }
}
