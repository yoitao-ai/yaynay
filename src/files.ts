// 数据目录下的 JSON 读写。里面有会话片段和答复：目录只给自己看（0700），文件 0600。
import { chmod, lstat, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { t } from './i18n/index.ts'

const DIR = 0o700
const FILE = 0o600

export const makeDir = (dir: string) => mkdir(dir, { recursive: true, mode: DIR })

/**
 * 只收紧数据根目录：别的账号进不去，里面旧版本按默认权限写的文件也就读不到。
 * 根目录是链接、或不是当前用户的，一律不动。Windows 上 chmod 不起作用。
 */
export async function tighten(dir: string): Promise<void> {
  const info = await lstat(dir).catch((error) => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (info?.isDirectory() && (!process.getuid || info.uid === process.getuid())) await chmod(dir, DIR)
}

/** 文件不存在返回 null；读不了或不是 JSON 就抛错，绝不当成空的。 */
export async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return null
    throw error
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/**
 * 「键 → 记录」的文件，靠它决定能不能对外发：形状不对就抛错（原文件不动），
 * 只有文件不存在才当成空的。
 */
export async function readRecords<T>(file: string, valid: (entry: any) => boolean): Promise<Record<string, T>> {
  let data: unknown
  try {
    data = JSON.parse(await readFile(file, 'utf8'))
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return {}
    if (!(error instanceof SyntaxError)) throw error
  }
  if (!isObject(data) || !Object.values(data).every((entry) => isObject(entry) && valid(entry))) {
    throw new Error(t.worker.badRecords(file))
  }
  return data as Record<string, T>
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const random = () => Math.random().toString(36).slice(2, 10)

/** 先写临时文件再改名，中途断掉不会留半个文件；没写成就把临时文件删掉。 */
export async function writeJson(file: string, value: unknown): Promise<void> {
  await makeDir(dirname(file))
  const temp = `${file}.${process.pid}.${random()}.tmp`
  try {
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', mode: FILE })
    // Windows 上目标正被别人读时改名会暂时失败，重试几次。
    for (let i = 0; ; i++) {
      try {
        return await rename(temp, file)
      } catch (error) {
        if (i >= 5 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as { code?: string }).code ?? '')) throw error
        await wait(20 * (i + 1))
      }
    }
  } catch (error) {
    await rm(temp, { force: true })
    throw error
  }
}

/** 这个进程还在不在。没权限发信号也说明它在。 */
export function alive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as { code?: string }).code === 'EPERM'
  }
}

// 锁用 SQLite 的写事务：拿着锁的进程没了，系统自动放开，不用认进程号，也不用清理。
// Orca 用自带的 Bun 跑插件 worker，测试用 Node：各用自带的 SQLite。
const SQLITE = process.versions.bun ? 'bun:sqlite' : 'node:sqlite'

async function openLock(dir: string): Promise<{ exec(sql: string): void; close(): void }> {
  const path = join(dir, 'lock.db')
  // 只在没有时建（wx）：打开再关掉一个已有的文件，会把本进程在它上面的锁一起放掉。
  await writeFile(path, '', { flag: 'wx', mode: FILE }).catch((error) => {
    if (error.code !== 'EEXIST') throw error
  })
  const sqlite: any = await import(SQLITE)
  return new (sqlite.DatabaseSync ?? sqlite.Database)(path)
}

const queues = new Map<string, Promise<unknown>>()

/**
 * 同一份文件的「读—改—写」一次只让一个做：本进程排队，别的进程（比如另一个 Orca）用锁库挡。
 * 一个目录一把锁，锁里只做很短的读写，不能再套一层 locked。
 */
export function locked<T>(file: string, work: () => Promise<T>): Promise<T> {
  const turn = (queues.get(file) ?? Promise.resolve()).then(async () => {
    await makeDir(dirname(file))
    const db = await openLock(dirname(file))
    try {
      for (let i = 0; ; i++) {
        try {
          db.exec('BEGIN IMMEDIATE')
          break
        } catch (error) {
          if (!/locked|busy/i.test((error as Error).message)) throw error
          if (i >= 200) throw new Error(t.worker.busyFile(file))
          await wait(25)
        }
      }
      return await work()
    } finally {
      // 关掉就放开了锁。
      db.close()
    }
  })
  queues.set(file, turn.catch(() => undefined))
  return turn
}
