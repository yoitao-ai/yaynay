// 上一次读到的页面数据：打开时先拿它垫着。只用于显示，发答复前照样重读事项。
import { join } from 'node:path'
import { readJson, writeJson } from '../files.ts'
import type { DispatchView, Group, Need } from '../types.ts'

export type Saved = { groups: Group[]; needs: Omit<Need, 'state' | 'sendsIn' | 'answers'>[]; dispatches: Record<string, DispatchView> }

export function createCache(dir: string) {
  const file = join(dir, 'snapshot.json')
  let queue: Promise<unknown> = Promise.resolve()
  return {
    /** 没有或读不了都当没有。 */
    read: (): Promise<Saved | null> => readJson<Saved>(file).catch(() => null),
    write(value: Saved) {
      // 倒计时中的派发下次打开时早过期了，不存。
      const dispatches = Object.fromEntries(Object.entries(value.dispatches).filter(([, d]) => d.phase !== 'pending' && d.phase !== 'sending'))
      queue = queue.then(() => writeJson(file, { ...value, dispatches })).catch(() => undefined)
      return queue
    }
  }
}
