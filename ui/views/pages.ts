// 总览、事项、标签、bot/项目单页、搜索。
import { t } from '../../src/i18n/index.ts'
import type { Group, ItemStatus } from '../../src/types.ts'
import { boardPage, viewSwitch } from '../board/view.ts'
import { ago, byActivity, byNeed, DAY, esc, groupOf, hit, linkOf, openNeeds, pending, state, tabName, unread, visible } from '../state.ts'
import { welcome } from '../setup/cards.ts'
import { answeredBox, askBox, matchedNeeds, needRow, nowCard } from './needs.ts'
import { box, head, icon, openItem, row, status, tile, tiles, tools, windowButton } from './parts.ts'
import { ordered, todoRow, todosBox } from './todos.ts'

const items = (status: ItemStatus, only?: Group) => (only ? [only] : state.data!.groups).flatMap((g) => (g.items[status] ?? []).map((x) => [g, x] as const))
const itemRows = (status: ItemStatus, only?: Group) => items(status, only).map(([g, x]) => row(g, x.title, x.wait || (only ? '' : g.name), '', openItem(x.uid, g.key, x.title)))
const itemBox = (title: string, status: ItemStatus, only?: Group) => box(title, items(status, only).length, itemRows(status, only), status)
const allAsks = () => state.data!.groups.reduce((a, g) => a + g.tabs.filter((x) => x.ask).length, 0)

/** 配对电脑没读到时，件数可能不全，要在标题下说一声。 */
const remoteNote = () => [...new Set(state.data!.groups.filter((g) => g.server && g.error).map((g) => esc(g.error)))].join(' · ')

/** 第一次打开、什么都还没有。缺东西时不算：页面另有说明。 */
export function isEmpty(): boolean {
  const data = state.data!
  return !data.problem && !data.errors.length && !data.todos.todos.length && !data.needs.length && data.groups.every((g) => g.kind !== 'bot' && !g.tabs.length)
}

export function home(): string {
  if (isEmpty()) return welcome()
  const { groups, now } = state.data!
  const waiting = openNeeds()
  const current = waiting.find((n) => n.uid === state.pin) ?? waiting[0]
  state.pin = current?.uid ?? ''
  const rest = waiting.filter((n) => n !== current)
  const running = groups.reduce((a, g) => a + g.tabs.filter((x) => x.state === 'working').length, 0)
  const asks = allAsks()
  const day = new Date(now).toLocaleDateString(t.shell.locale, { month: 'long', day: 'numeric', weekday: 'long' })
  const title = waiting.length ? t.shell.headNeeds(waiting.length) : asks ? t.shell.headAsks(asks) : pending() ? t.shell.loading : t.shell.headClear
  if (unread()) return `${head(t.shell.headUnread, day, remoteNote())}<div class="stack">${todosBox()}</div>`
  const recent = groups.flatMap((g) => visible(g).map((x) => [g, x] as const)).sort((a, b) => byActivity(a[1], b[1])).slice(0, 8)
  return `${head(title, t.shell.line([day, t.shell.sessionsRunning(running)]), remoteNote())}<div class="cols"><div class="stack">${nowCard(current)}${rest.length ? box(t.needs.upNext, rest.length, rest.map(needRow), 'next') : ''}${askBox()}${answeredBox()}</div>
    <div class="stack">${todosBox()}${itemBox(t.board.botsWorking, 'in_progress')}</div></div>
    <div class="sec"><h2>${t.shell.recentTabs}</h2><span class="sp"></span><button class="lnk" data-v="tabs">${t.shell.seeAll}</button></div>
    ${recent.length ? `<div class="tiles">${recent.map(([g, x]) => tile(g, x, true)).join('')}</div>` : `<div class="soft">${t.shell.noTabsYet}</div>`}`
}

export function itemsPage(): string {
  if (state.board.view === 'board') return boardPage(remoteNote())
  if (unread()) return `${head(t.board.allItems, t.shell.headUnread, '', viewSwitch())}<div class="board">${todosBox()}</div>`
  return `${head(t.board.allItems, t.board.yoursAndBots, remoteNote(), viewSwitch())}<div class="board">${box(t.needs.yourTurn, openNeeds().length, openNeeds().map(needRow), 'turn')}${askBox()}${answeredBox()}${todosBox()}${itemBox(t.board.botsWorking, 'in_progress')}${itemBox(t.board.waiting, 'waiting')}${itemBox(t.board.planned, 'planned')}</div>`
}

/** 默认列出的排前面，定时任务的收在后面。 */
function groupTiles(g: Group, key: string): string {
  const shown = visible(g)
  const rest = g.tabs.filter((x) => !shown.includes(x))
  if (!g.tabs.length) return `<div class="soft">${t.shell.noTabs}</div>`
  // 只有定时任务的会话时，也要有地方点开。
  return tiles([...shown, ...rest].map((x) => tile(g, x)), Math.min(8, shown.length), key, rest.length)
}

export function tabsPage(): string {
  if (unread()) return head(t.shell.allTabs, t.shell.headUnread)
  const list = byNeed(state.data!.groups).filter((g) => g.tabs.length)
  const total = list.reduce((a, g) => a + visible(g).length, 0)
  return `${head(t.shell.allTabs, t.shell.tabTotal(total))}${list
    .map((g) => `<div class="gh"><button data-g="${esc(g.key)}">${icon(g)}${esc(g.name)}<span class="soft num">${visible(g).length}</span></button></div>${groupTiles(g, `tabs:${g.key}`)}`)
    .join('') || `<div class="soft">${t.shell.noTabsYet}</div>`}`
}

export function groupPage(): string {
  const g = groupOf(state.group)
  if (!g) return `${head(t.shell.notFound, t.shell.notInList)}`
  const main = g.tabs.find((x) => x.main) ?? [...g.tabs].sort(byActivity)[0]
  const key = esc(g.key)
  const opener = g.server
    ? ''
    : `<button class="open" ${main ? `data-act="jump" data-tab="${esc(main.id)}"` : `data-act="openGroup" data-key="${key}"`}>${t.shell.openBtn}</button>${windowButton(`data-act="openGroup" data-key="${key}"`, '')}`
  const needs = openNeeds(g.key)
  const todos = ordered(state.data!.todos.todos.filter((x) => x.link === linkOf(g)))
  const boxes = [
    needs.length ? box(t.needs.yourTurn, needs.length, needs.map(needRow), 'turn') : '',
    askBox(g),
    answeredBox(g.key),
    todos.length ? box(t.todos.mine, todos.filter((x) => !x.done).length, todos.map(todoRow).join(''), 'mine') : '',
    ...([[t.board.doingNow, 'in_progress'], [t.board.waiting, 'waiting'], [t.board.planned, 'planned']] as const).map(([title, status]) => (items(status, g).length ? itemBox(title, status, g) : ''))
  ].join('')
  const about = g.server ? t.shell.onServer(g.server) : g.spec || (g.last ? t.shell.activeAgo(ago(g.last)) : '')
  const sub = [status(), about].filter(Boolean).join(' · ')
  return `<div class="big">${icon(g, 60)}<div class="nm"><h1>${esc(g.name)}</h1><p class="soft one" title="${esc(sub)}">${esc(sub)}</p></div><span class="sp"></span>${opener}${tools()}</div>
    ${g.error ? `<div class="err">${esc(g.error)}</div>` : ''}${boxes ? `<div class="board">${boxes}</div>` : ''}
    <div class="sec"><h2>${t.shell.tabs}</h2><span class="soft num">${visible(g).length}</span></div>${groupTiles(g, `group:${g.key}`)}`
}

export function findPage(): string {
  const { groups, todos } = state.data!
  const found = groups.filter((g) => hit(g.name, g.spec))
  const needs = matchedNeeds()
  const its = (['in_progress', 'waiting', 'planned'] as const).flatMap((s) => items(s)).filter(([g, x]) => hit(x.title, x.wait, g.name))
  const mine = ordered(todos.todos.filter((x) => hit(x.text, x.link.replace(/^(bot|proj):/, ''))))
  const tabs = groups
    .flatMap((g) => g.tabs.filter((x) => hit(tabName(x), x.say, x.where, g.name)).map((x) => [g, x] as const))
    .sort((a, b) => b[1].at - a[1].at)
  const boxes = [
    found.length ? box(t.shell.botsAndProjects, found.length, found.map((g) => row(g, g.name, g.spec || t.shell.project, t.shell.tabCount(visible(g).length), `data-g="${esc(g.key)}"`)), 'found') : '',
    needs.length ? box(t.needs.yourTurn, needs.length, needs.map(needRow), 'turn') : '',
    askBox(),
    mine.length ? box(t.todos.mine, mine.length, mine.map(todoRow).join(''), 'mine') : '',
    its.length ? box(t.shell.items, its.length, its.map(([g, x]) => row(g, x.title, g.name, '', openItem(x.uid, g.key, x.title))), 'items') : ''
  ].join('')
  return `${head(esc(t.shell.quoted(state.query)), boxes || tabs.length ? t.shell.searchResults : t.shell.noResults)}${boxes ? `<div class="board">${boxes}</div>` : ''}${
    tabs.length ? `<div class="sec"><h2>${t.shell.tabs}</h2><span class="soft num">${tabs.length}</span></div>${tiles(tabs.map(([g, x]) => tile(g, x, true)), 40, 'find')}` : ''
  }`
}

export const stale = (g: Group) => state.data!.now - g.last > 7 * DAY
