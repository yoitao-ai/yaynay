import { state } from '../ui/state.ts'
import { bindActions } from '../ui/actions.ts'
import { assert, test } from 'orca/testing'
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createTodos } from '../src/todos.ts'
import { setLang } from '../src/i18n/index.ts'
import { todoStamp } from '../src/types.ts'
import { until } from './support/until.ts'

// 这个文件按中文界面断言。
setLang('zh')

const dir = () => mkdtemp(join(tmpdir(), 'wb-'))

test('加、改、勾、删，并发写不丢', async () => {
  const todos = createTodos(await dir())
  await Promise.all([todos.change({ op: 'add', text: '甲', link: 'bot:A' }), todos.change({ op: 'add', text: '乙' })])
  let { todos: list } = await todos.read()
  assert.deepEqual(list.map((t) => t.text), ['乙', '甲'])
  const id = list[1]!.id
  const on = async () => ({ id, was: todoStamp((await todos.read()).todos.find((x) => x.id === id)!) })
  await todos.change({ op: 'edit', ...(await on()), text: '丙' })
  await todos.change({ op: 'toggle', ...(await on()), done: true })
  list = (await todos.read()).todos
  assert.deepEqual([list[1]!.text, list[1]!.done, list[1]!.link], ['丙', true, 'bot:A'])
  await todos.change({ op: 'remove', ...(await on()) })
  assert.equal((await todos.read()).todos.length, 1)
})

test('文件损坏先备份再提示，原内容不丢', async () => {
  const root = await dir()
  await writeFile(join(root, 'todos.json'), '{"todos":[半截')
  const { todos, warning } = await createTodos(root).read()
  assert.equal(todos.length, 0)
  assert.match(warning, /已备份/)
  const backup = (await readdir(root)).find((f) => f.includes('.broken-'))!
  assert.equal(await readFile(join(root, backup), 'utf8'), '{"todos":[半截')
})

test('删掉的待办能撤销，原样回到原来的位置', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  const todos = createTodos(dir)
  await todos.change({ op: 'add', text: '在下面' })
  let list = (await todos.change({ op: 'add', text: '要删的', link: 'proj:甲' })).todos
  list = (await todos.change({ op: 'move', id: list[0]!.id, to: 'doing', was: todoStamp(list[0]!) })).todos
  list = (await todos.change({ op: 'add', text: '在上面' })).todos
  const handlers: Record<string, (event: any) => void> = {}
  let undo: (() => void) | undefined
  Object.assign(globalThis, {
    document: { addEventListener: (name: string, f: any) => (handlers[name] = f), querySelector: () => null },
    orca: { host: { call: async (_: string, p: any) => ({ output: await todos.change(structuredClone(p.input)) }) } }
  })
  bindActions({ render() {}, keepView() {}, refresh: async () => {}, toast: (_, back) => (undo = back), relang() {}, setSample() {} })
  state.data = { todos: { todos: list, warning: '' }, needs: [] } as any
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
  // 列表和看板菜单上的「删」都是这个按钮。
  handlers.click!({ target: { closest: () => ({ dataset: { act: 'remove', id: list[1]!.id, was: todoStamp(list[1]!) } }) } })
  await until(() => undo)
  assert.equal((await todos.read()).todos.length, 2)
  undo!()
  await until(async () => (await todos.read()).todos.length === 3)
  assert.deepEqual((await todos.read()).todos, list)
  // 再点一次撤销不会多出一条。
  undo!()
  await settle()
  assert.deepEqual((await todos.read()).todos, list)
  state.data = null
})
