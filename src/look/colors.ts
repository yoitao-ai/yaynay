// bot、项目、标签的身份颜色：第一次见到时分好，之后不变。纯函数。
import type { Group, Tab } from '../types.ts'

/** 白字对比度都不低于 5:1，别改亮。灰色排最后。 */
export const PAL = ['#2b66c4', '#a65a1e', '#0f7a80', '#b03a6e', '#2f7a4c', '#5250b8', '#b5423a', '#84479f', '#6b7426', '#566579']
export const GREY = PAL.length - 1
/** 标签尽量不和前后这么多个同色。 */
const NEAR = 7

export type Colors = { groups: Record<string, number>; tabs: Record<string, number> }

const hash = (text: string) => {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619)
  return h >>> 0
}
const visible = (t: Tab) => !t.auto || t.state === 'working'

/** prune：这次数据读全了，才能把已经消失的标签清掉。 */
export function assign(groups: Group[], saved: Colors, prune: boolean): Colors {
  const byGroup = { ...saved.groups }
  const give = (kind: Group['kind'], list: Group[]) => {
    const used = PAL.map(() => 0)
    for (const [key, color] of Object.entries(byGroup)) if (key.startsWith(`${kind}:`)) used[color]!++
    for (const g of list.filter((g) => g.kind === kind && byGroup[g.key] === undefined)) {
      const color = used.indexOf(Math.min(...used))
      byGroup[g.key] = color
      used[color]!++
    }
  }
  give('bot', [...groups].sort((a, b) => a.key.localeCompare(b.key)))
  give('proj', [...groups].sort((a, b) => b.last - a.last))

  const all = groups
    .flatMap((g) => g.tabs.map((t) => [g, t] as const))
    .sort(([, a], [, b]) => Number(visible(b)) - Number(visible(a)) || Number(b.state === 'working') - Number(a.state === 'working') || b.at - a.at)
  const tabs: Record<string, number> = prune ? {} : { ...saved.tabs }
  const used = new Map(groups.map((g) => [g.key, new Set([byGroup[g.key]!])]))
  for (const [g, t] of all) {
    const color = t.main ? byGroup[g.key] : saved.tabs[t.id]
    if (color === undefined) continue
    tabs[t.id] = color
    used.get(g.key)!.add(color)
  }
  all.forEach(([g, t], i) => {
    if (tabs[t.id] !== undefined) return
    const taken = used.get(g.key)!
    if (taken.size >= PAL.length) taken.clear()
    const near = new Set(all.slice(Math.max(0, i - NEAR), i + NEAR + 1).map(([, x]) => tabs[x.id]))
    const from = hash(t.id) % PAL.length
    const order = PAL.map((_, k) => (from + k) % PAL.length)
    const color = order.find((c) => !near.has(c) && !taken.has(c)) ?? order.find((c) => !taken.has(c)) ?? from
    tabs[t.id] = color
    taken.add(color)
  })
  return { groups: byGroup, tabs }
}
