// 颜色、深浅和语言选择：存在数据目录的 look.json。
import { join } from 'node:path'
import { locked, readJson, writeJson } from '../files.ts'
import type { Lang } from '../i18n/index.ts'
import type { BoardPrefs, Group, Look, Place, Theme } from '../types.ts'
import { assign } from './colors.ts'

const EMPTY: Look = { theme: 'dark', groups: {}, tabs: {} }

/** 页面传来的只认这几个值；至少留一列。 */
function boardPrefs(input: any): BoardPrefs {
  const hidden = (['todo', 'doing', 'done'] as const).filter((c) => input?.hidden?.includes?.(c))
  return {
    view: input?.view === 'board' ? 'board' : 'list',
    hidden: hidden.length < 3 ? hidden : [],
    wait: input?.wait === 'col' || input?.wait === 'off' ? input.wait : 'fold'
  }
}

export function createLook(dir: string) {
  const file = join(dir, 'look.json')
  let queue: Promise<unknown> = Promise.resolve()

  async function change(work: (old: Look) => Look): Promise<Look> {
    const turn = queue.then(() => locked(file, async () => {
      const read = await readJson<Partial<Look>>(file)
      const old: Look = { ...EMPTY, ...read }
      const next = work(old)
      if (!read || JSON.stringify(next) !== JSON.stringify(old)) await writeJson(file, next)
      return next
    }))
    queue = turn.catch(() => undefined)
    return turn
  }

  return {
    paint: (groups: Group[], complete: boolean) => change((old) => ({ ...old, ...assign(groups, old, complete) })),
    saved: (): Promise<Partial<Look>> => readJson<Partial<Look>>(file).then((look) => look ?? {}, () => ({})),
    /** lang：主人手动选的；locale：页面看到的 Orca 语言，重启后状态栏先用它。 */
    setLang: (lang: unknown) => change((old) => ({ ...old, lang: (lang === 'zh' ? 'zh' : 'en') as Lang })),
    seen: (locale: string) => change((old) => ({ ...old, locale: locale.slice(0, 35) })),
    setTheme: (theme: unknown) => change((old) => ({ ...old, theme: (theme === 'light' ? 'light' : 'dark') as Theme })),
    setBoard: (board: unknown) => change((old) => ({ ...old, board: boardPrefs(board) })),
    /** 没记过、或文件读不了，都开在工作区。 */
    place: (): Promise<Place> => readJson<Partial<Look>>(file).then((look) => (look?.place === 'side' ? 'side' : 'tab'), () => 'tab' as const),
    setPlace: (place: Place) => change((old) => ({ ...old, place })),
    /** 文件读不了时只用于显示，不落盘。 */
    fallback: (groups: Group[]): Look => ({ theme: 'dark', ...assign(groups, EMPTY, false) })
  }
}
