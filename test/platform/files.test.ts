// 数据不能丢：坏文件不覆盖、写不进去要报错、同时写不互相吃掉。
import { assert, test } from 'orca/testing'
import { chmod, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { locked, readJson, writeJson } from '../../src/files.ts'
import { createOnce } from '../../src/send/once.ts'
import { createTodos } from '../../src/todos.ts'

const temp = () => mkdtemp(join(tmpdir(), 'wb-'))

test('两处同时改同一份文件，一条都不丢，不留锁和临时文件', async () => {
  const dir = await temp()
  const file = join(dir, 'n.json')
  const add = (i: number) => locked(file, async () => writeJson(file, [...((await readJson<number[]>(file)) ?? []), i]))
  await Promise.all(Array.from({ length: 30 }, (_, i) => add(i)))
  assert.equal((await readJson<number[]>(file))!.length, 30)
  assert.deepEqual((await readdir(dir)).sort(), ['lock.db', 'n.json'])
})

test('以前版本留下的 .lock 文件（空的也算）不挡路', async () => {
  const file = join(await temp(), 'n.json')
  await writeFile(`${file}.lock`, '')
  assert.equal(await locked(file, async () => 1), 1)
})

test('同一件事只认第一次发送', async () => {
  const dir = await temp()
  let sends = 0
  const make = () => createOnce(async () => (sends++, { message: { id: 'm' } }), join(dir, 'sent.json'), () => true)
  const results = await Promise.all([make().send('k', { at: 0 }, [], async () => undefined), make().send('k', { at: 0 }, [], async () => undefined)])
  assert.equal(results.filter((note) => note === '').length, 1)
  assert.equal(sends, 1)
})

test('文件坏了或没有写权限：报错，原内容不动', async () => {
  const dir = await temp()
  const file = join(dir, 'todos.json')
  await writeFile(file, '{坏的')
  await assert.rejects(() => readJson(file))
  await createTodos(dir).change({ op: 'add', text: 'x' }).catch(() => undefined)
  const kept = await Promise.all((await readdir(dir)).map((name) => readFile(join(dir, name), 'utf8')))
  assert.ok(kept.includes('{坏的'), '原来的内容没了')
  // Windows 上 chmod 挡不住写目录。
  if (process.platform === 'win32' || process.getuid?.() === 0) return
  const locked_ = await temp()
  await chmod(locked_, 0o500)
  try {
    await assert.rejects(() => writeJson(join(locked_, 'a.json'), {}))
    await assert.rejects(() => locked(join(locked_, 'a.json'), async () => 1))
  } finally {
    await chmod(locked_, 0o700)
  }
})
