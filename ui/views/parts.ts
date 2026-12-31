// 各视图共用的小块：图标、行、卡片、折叠、标签色块、页头。
import { t } from '../../src/i18n/index.ts'
import { GREY, PAL } from '../../src/look/colors.ts'
import { plain } from '../../src/look/text.ts'
import type { Group, Tab } from '../../src/types.ts'
import { iconOf, svg } from '../icons.ts'
import { AGENT_NAMES, ago, esc, state, tabName, pending } from '../state.ts'

export const colorOf = (groupKey: string) => PAL[state.data?.look.groups[groupKey] ?? GREY]!

export const icon = (g: Group | undefined, size = 28) =>
  `<span class="ic" style="--c:${colorOf(g?.key ?? '')};--s:${size}px">${svg(g ? iconOf(g.kind, g.name, g.spec) : 'folder')}</span>`

/** title、sub 是原文，这里转义；tail 和 attrs 是拼好的。给了 attrs 就是按钮。 */
export function row(g: Group | undefined, title: string, sub: string, tail = '', attrs = ''): string {
  const tag = attrs ? 'button' : 'div'
  return `<${tag} class="row"${attrs ? ` ${attrs}` : ''}>${icon(g)}<span class="bd"><b class="two">${esc(title)}</b><span class="soft one sub">${esc(sub)}</span></span><span class="tr">${tail}</span></${tag}>`
}

/** 事项的行和卡片：点了打开负责它的那个对话。 */
export const openItem = (uid: string, groupKey: string, title: string) =>
  `data-act="item" data-uid="${esc(uid)}" data-key="${esc(groupKey)}" aria-label="${esc(`${t.board.openChat}${t.log.colon}${title}`)}"`

export const windowButton = (attrs: string, what: string) =>
  `<button class="win" ${attrs} title="${t.shell.newWindow(what)}" aria-label="${t.shell.newWindow(what)}">⧉</button>`

/** 超过 n 条的收起来，展开状态记在页面上。 */
export function fold(list: string[], n: number, label: (rest: number) => string, key: string, wrap = (html: string) => html, cls = ''): string {
  const head = wrap(list.slice(0, n).join(''))
  if (list.length <= n) return head
  return `${head}<details class="${cls}" data-fold="${esc(key)}"${state.open.has(key) ? ' open' : ''}><summary><span class="closed">${label(list.length - n)}</span><span class="opened">${t.shell.collapse}</span></summary>${wrap(list.slice(n).join(''))}</details>`
}

export function box(title: string, count: number | string, body: string | string[], key = title): string {
  const inner = Array.isArray(body) ? fold(body, 7, t.shell.more, `box:${key}`) : body
  const early = !inner && pending()
  return `<section class="box"><div class="bt"><h2>${title}</h2><span class="soft num">${early ? '' : count}</span></div>${inner || `<div class="hint">${early ? t.shell.loading : t.shell.none}</div>`}</section>`
}

export const askLabel = (tab: Tab) => (tab.ask ? t.shell.ask[tab.ask] : '')

export function tile(g: Group, tab: Tab, named = false): string {
  const id = esc(tab.id)
  const mark = tab.ask
    ? `<span class="need">${askLabel(tab)}</span>`
    : tab.state === 'working' ? `<span class="live">${t.shell.running}</span>` : `<span class="ago num">${ago(tab.at)}</span>`
  const say = plain(tab.say)
  const color = PAL[state.data!.look.tabs[tab.id] ?? GREY]
  return `<div class="tw"><button class="tile" style="--c:${color}" data-act="jump" data-tab="${id}" title="${esc([tab.where, AGENT_NAMES[tab.agent] ?? tab.agent, say].filter(Boolean).join(' · '))}"><span class="tp">${svg(tab.main ? 'chat' : 'term')}${named ? `<span class="one">${esc(g.name)}</span>` : ''}${mark}</span><b class="two">${esc(tabName(tab))}</b><span class="say two">${esc(say)}</span></button>${windowButton(`data-act="window" data-tab="${id}"`, t.shell.itsPlace)}</div>`
}

export const tiles = (list: string[], limit: number, key: string, autos = 0) =>
  fold(list, limit, (rest) => t.shell.moreTabs(rest, autos), key, (html) => `<div class="tiles">${html}</div>`, 'gt')

export function tools(): string {
  const move = state.panel ? t.shell.moveToTab : t.shell.moveToSide
  const why = state.panel ? t.shell.moveToTabWhy : t.shell.moveToSideWhy
  return `<span class="tools"><button class="round place" data-act="place" title="${why}" aria-label="${move}">${svg(state.panel ? 'expand' : 'dock')}<span>${move}</span></button><button class="round lang" data-act="lang" title="${t.shell.switchLang}" aria-label="${t.shell.switchLang}">${t.shell.otherLang}</button><button class="round" data-act="theme" aria-label="${t.shell.toggleTheme}">${svg(state.theme === 'dark' ? 'sun' : 'moon')}</button><button class="round" id="menu" data-act="menu" aria-label="${t.shell.openSide}">${svg('menu')}</button></span>`
}

/** 「正在更新」这类会自己消失的话只能并进已有的行，不另起一行，免得下面的内容跳动。 */
export const status = () => (state.data?.stale ? (state.failure ? t.shell.lastData : t.shell.updating) : '')

export function head(title: string, sub: string, note = '', controls = ''): string {
  const line = t.shell.line([sub, note, status()].filter(Boolean))
  return `<div class="head${controls ? ' vh' : ''}"><div><div class="soft one" title="${line}">${line}</div><h1>${title}</h1></div><span class="sp"></span>${controls ? `<span class="ctl">${controls}</span>` : ''}${tools()}</div>`
}
