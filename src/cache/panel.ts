// 右侧栏面板看到哪、写到一半的字。面板没有标签可记，存在数据目录的 panel.json。
import { join } from 'node:path'
import { readJson, writeJson } from '../files.ts'

export function createPanelView(dir: string) {
  const file = join(dir, 'panel.json')
  let queue: Promise<unknown> = Promise.resolve()
  return {
    /** 坏了就当没有：只是界面位置和草稿。 */
    load: () => queue.then(() => readJson<object>(file)).catch(() => null),
    save(view: unknown) {
      const turn = queue.then(() => writeJson(file, view))
      queue = turn.catch(() => undefined)
      return turn
    }
  }
}
