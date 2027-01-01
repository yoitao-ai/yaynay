// 事项页的看板：等你拍板、三列（在等别人可单独一列）、卡片和菜单。
import { t } from '../../src/i18n/index.ts'
import type { Need } from '../../src/types.ts'
import { dispatchForm, dispatchLine } from '../dispatch.ts'
import { DAY, ago, draftKey, draftOf, esc, groupOf, openNeeds, pending, state, unread, waitedFor } from '../state.ts'
import { nowCard, orcaButton, stuck } from '../views/needs.ts'
import { colorOf, fold, head, icon, openItem } from '../views/parts.ts'
import { linkTag, orphans, todoRow, was } from '../views/todos.ts'
import { cards, canStart, suggestion, type Bot, type Card, type Col, type Mine } from './model.ts'

const COL_SHOWN = 12
const DAY_SHOWN = 8

const seg = (label: string, act: string, on: string, options: [string, string][]) =>
  `<span class="seg" role="group" aria-label="${label}">${options.map(([v, name]) => `<button data-act="${act}" data-to="${v}" aria-pressed="${v === on}">${name}</button>`).join('')}</span>`

/** 列表页和看板页头上共用的切换。 */
export const viewSwitch = () => seg(t.board.view, 'boardView', state.board.view, [['list', t.board.list], ['board', t.board.board]])

function showMenu(): string {
  const { hidden, wait } = state.board
  const off = hidden.length + (wait === 'off' ? 1 : 0)
  const open = state.menu === '#show'
  const column = (c: 'todo' | 'doing' | 'done') =>
    `<label><input type="checkbox" data-show="${c}" data-k="show:${c}"${hidden.includes(c) ? '' : ' checked'}>${t.board.col[c]}</label>`
  const place = (value: string, name: string) =>
    `<label><input type="radio" name="wait" data-wait="${value}" data-k="wait:${value}"${wait === value ? ' checked' : ''}>${name}</label>`
  return `<span class="showm" data-menu><button class="pill" data-act="showMenu" aria-expanded="${open}">${t.board.show}${off ? t.board.hidden(off) : ''}</button>${
    open
      ? `<span class="pop"><b>${t.board.columns}</b>${column('todo')}${column('doing')}${column('done')}<hr><b>${t.board.waitTitle}</b>${place('fold', t.board.waitFold)}${place('col', t.board.waitCol)}${place('off', t.board.waitOff)}</span>`
      : ''
  }</span>`
}

function ask(n: Need): string {
  const reply = suggestion(n)
  const uid = esc(n.uid)
  const said = stuck(n)
  const act = said ? `<span>${esc(said)}</span>${n.server ? `<span>${esc(t.board.answerThere(n.server))}</span>` : orcaButton(n, 'yes')}` : [
    reply ? `<button class="yes" data-act="suggest" data-uid="${uid}" data-key="${esc(draftKey(n))}" data-q="${esc(n.questionId)}" data-o="${esc(reply.label)}">${esc(reply.label)}<small>${t.needs.recommended}</small></button>` : '',
    n.server ? `<span>${esc(t.board.answerThere(n.server))}</span>` : '',
    `<button class="oth" data-act="full" data-uid="${uid}" aria-expanded="${state.boardNeed === n.uid}">${reply ? t.board.other : t.board.options}</button>`,
    orcaButton(n, 'oth')
  ].join('')
  return `<article class="kask" style="--c:${colorOf(n.groupKey)}"><div class="who">${icon(groupOf(n.groupKey), 24)}<span class="one">${esc(n.bot)}</span><span class="num">${t.needs.waited(waitedFor(n.at))}</span></div><p>${esc(n.decisions[draftOf(draftKey(n)).step]?.question || n.title)}</p><div class="act">${act}</div></article>`
}

function needsStrip(): string {
  const list = state.who === 'me' ? [] : openNeeds()
  if (!list.length) return ''
  const all = state.open.has('board:needs')
  const full = list.find((n) => n.uid === state.boardNeed)
  // 整个区只说一次；展开的大卡自己带着这句时就不重复。
  const hint = list.some((n) => suggestion(n) && !stuck(n)) && (!full || stuck(full))
  return `<section class="needs"><div class="khd"><h2>${t.needs.yourTurn}</h2><span class="need num">${list.length}</span>${
    list.length > 1 ? `<button class="kmore${list.length > 3 ? '' : ' narrow'}" data-act="needsAll">${all ? t.board.collapse : t.board.allCount(list.length)}</button>` : ''
  }</div><div class="strip${all ? ' all' : ''}">${(all ? list : list.slice(0, 3)).map(ask).join('')}</div>${hint ? `<small class="khint">${t.needs.viaHint}</small>` : ''}${
    full ? `<div class="kfull">${nowCard(full)}<button class="lnk" data-act="full" data-uid="${esc(full.uid)}">${t.board.collapseCard}</button></div>` : ''
  }</section>`
}

const dayStart = (at: number) => new Date(at).setHours(0, 0, 0, 0)
/** 今天、昨天、N 天前：按日历日算。 */
const daysAgo = (at: number) => Math.round((dayStart(state.data!.now) - dayStart(at)) / DAY)
const dayName = (at: number) => [t.board.today, t.board.yesterday][daysAgo(at)] ?? t.board.day(at)

/** 通知用：按钮画出来时这件事归哪个 bot、标题是什么。 */
const seen = (bot: string, title: string) => `data-bot="${esc(bot)}" data-title="${esc(title)}"`
export const botOf = (c: Bot) => c.group.key.slice('bot:'.length)
export const fullOf = (c: Bot) => c.full ?? c.title

function cardMenu(c: Card): string {
  const id = esc(c.id)
  const items: string[] = []
  if (c.kind === 'mine') {
    for (const to of ['todo', 'doing', 'done'] as const) {
      if (to !== c.col) items.push(`<button data-act="move" data-id="${id}" data-to="${to}" ${was(c.todo)}>${t.board.moveTo(t.board.col[to])}</button>`)
    }
    items.push(`<button data-act="edit" data-id="${id}" ${was(c.todo)}>${t.board.edit}</button>`, `<button data-act="remove" data-id="${id}" ${was(c.todo)}>${t.board.remove}</button>`)
    if (c.col !== 'done' && !state.data!.dispatches[c.id]) items.push(`<button data-d="open" data-id="${id}">${t.board.handOff}</button>`)
  } else {
    if (canStart(c)) items.push(`<button data-act="tell" data-id="${id}" ${seen(botOf(c), fullOf(c))}>${t.board.tellStart}</button>`)
    items.push(`<button ${openItem(c.id, c.group.key, c.title)}>${t.board.openChat}</button>`)
  }
  if (!items.length) return ''
  const open = state.menu === c.id
  return `<span class="mvw" data-menu><button class="mv" data-act="cardMenu" data-id="${id}" aria-expanded="${open}" aria-label="${esc(t.board.menu(c.title))}">⋯</button>${
    open ? `<span class="pop">${items.join('')}</span>` : ''
  }</span>`
}

const drag = (c: Card) => `data-card="${esc(c.id)}" draggable="true" ${c.kind === 'mine' ? was(c.todo) : seen(botOf(c), fullOf(c))}`

function mineCard(c: Mine): string {
  const todo = c.todo
  if (state.editing === todo.id) return `<article class="kcard mine">${todoRow(todo)}</article>`
  const id = esc(todo.id)
  const days = daysAgo(c.at)
  const when = c.col === 'doing' ? t.board.started(dayName(c.at), days) : t.board.noted(dayName(c.at), days)
  return `<article class="kcard mine" ${drag(c)}><div class="kt"><button class="kck" data-act="move" data-id="${id}" data-to="done" ${was(todo)} aria-label="${esc(t.board.done(c.title))}">✓</button><span>${esc(c.title)}</span></div>
    <div class="kft"><span class="nm">${when}</span>${linkTag(todo.link)}<span class="tm">${cardMenu(c)}</span></div>${dispatchLine(todo.id)}${state.dispatch.todoId === todo.id ? dispatchForm() : ''}</article>`
}

/** 通知开始做的进度，写在卡片上。 */
function startLine(c: Bot): string {
  const s = c.start
  if (!s) return ''
  if (s.phase === 'pending') {
    return `<div class="why">${t.board.telling(Math.ceil(s.sendsIn / 1000))}<button class="link" data-act="startUndo" data-id="${esc(c.id)}">${t.shell.undo}</button></div>`
  }
  const text = s.phase === 'failed' ? s.note : s.phase === 'unknown' ? t.board.maybeTold : c.col === 'doing' ? t.board.told : t.board.toldIdle
  return `<div class="why">${esc(text)}</div>`
}

/** 拖过来的卡片：写明通知谁、哪件事，点了才进 4 秒撤销。写的是拖的时候看到的那一版。 */
function confirmStart(c: Bot): string {
  if (state.confirm !== c.id || !canStart(c)) return ''
  const id = esc(c.id)
  const { bot, title } = state.confirmSeen
  const name = state.data!.groups.find((g) => g.key === `bot:${bot}`)?.name ?? c.group.name
  return `<div class="ask" role="group" aria-label="${esc(t.board.tellStart)}"><p>${esc(t.board.confirmStart(name, title))}</p><div class="rep"><button class="rec" data-act="tell" data-id="${id}" ${seen(bot, title)}>${t.board.tellStart}</button><button data-act="tellCancel" data-id="${id}">${t.board.notNow}</button></div></div>`
}

function botCard(c: Bot): string {
  const id = esc(c.id)
  const title = `<button ${openItem(c.id, c.group.key, c.title)}>${esc(c.title)}</button>`
  return `<article class="kcard" ${drag(c)}><div class="kt">${title}</div>${c.col === 'wait' && c.item?.wait ? `<div class="why two">${esc(c.item.wait)}</div>` : ''}${startLine(c)}${confirmStart(c)}
    <div class="kft">${icon(c.group, 24)}<span class="nm">${esc(c.group.server ? t.needs.botOnServer(c.group.name, c.group.server) : c.group.name)}</span><span class="tm">${c.item?.live ? `<span class="live">${t.shell.running}</span>` : ago(c.at)}${cardMenu(c)}</span></div></article>`
}

const card = (c: Card) => (c.kind === 'mine' ? mineCard(c) : botCard(c))

function doneRow(c: Card): string {
  if (c.kind === 'mine' && state.editing === c.id) return mineCard(c)
  const mark = c.kind === 'bot' ? icon(c.group, 20) : '<i class="ok">✓</i>'
  const title = c.kind === 'bot' ? `<button class="nm" ${openItem(c.id, c.group.key, c.title)}>${esc(c.title)}</button>` : `<span class="nm">${esc(c.title)}</span>`
  return `<div class="drow" ${drag(c)}>${mark}${title}${c.kind === 'mine' ? cardMenu(c) : ''}</div>`
}

function doneList(list: Card[]): string {
  const days = new Map<string, string[]>()
  for (const c of list) {
    const name = dayName(c.at)
    days.set(name, [...(days.get(name) ?? []), doneRow(c)])
  }
  return [...days].map(([name, rows]) => `<div class="day">${name}</div>${fold(rows, DAY_SHOWN, t.board.moreItems, `board:day:${name}`)}`).join('')
}

/** 这一列的数还说不准吗。说不准就不报数，也不说「现在没有」。 */
function unsure(key: Col, list: Card[]): 'loading' | 'failed' | '' {
  const bots = state.who !== 'me'
  // 已完成里本机待办只是一部分，读到 bot 的之前不报数。
  if (key === 'done' && bots && !state.done.read) return state.done.errors.length ? 'failed' : 'loading'
  if (list.length) return ''
  if (bots && pending()) return 'loading'
  return unread() || (bots && key === 'done' && state.done.errors.length) ? 'failed' : ''
}
const count = (key: Col, list: Card[]) => (unsure(key, list) ? '' : list.length)

function column(key: Col, list: Card[], waiting: Card[], on: boolean): string {
  const add = key === 'todo' && state.who !== 'bot'
    ? `<form class="knew" data-form="add" data-plain><input type="text" data-k="add" data-add value="${esc(state.todoText)}" placeholder="${t.todos.placeholder}" aria-label="${t.todos.placeholder}"${state.saving.has('add') ? ' readonly' : ''}></form>`
    : ''
  const body = key === 'done' ? doneList(list) : fold(list.map(card), COL_SHOWN, t.board.moreItems, `board:col:${key}`)
  const inside = key === 'doing' && state.board.wait === 'fold' && waiting.length
    ? `<details class="wfold" data-fold="board:wait"${state.open.has('board:wait') ? ' open' : ''}><summary>${t.board.col.wait} ${waiting.length}</summary>${waiting.map(card).join('')}</details>`
    : ''
  const lost = key === 'todo' ? orphans() : ''
  const gap = unsure(key, list)
  const note = gap === 'loading' ? t.shell.loading : body || gap ? '' : t.shell.none
  return `<section class="kcol${on ? ' on' : ''}" data-col="${key}" aria-label="${t.board.col[key]}"><div class="khd"><h2>${t.board.col[key]}</h2><span class="soft num">${count(key, list)}</span></div>${add}${lost}${body}${note && `<div class="empty">${note}</div>`}${inside}</section>`
}

export function boardPage(note: string): string {
  const { hidden, wait } = state.board
  const all = cards(state.data!, state.done.items).filter((c) => state.who === 'all' || (state.who === 'me') === (c.kind === 'mine'))
  const of = (col: Col) => all.filter((c) => c.col === col)
  const keys = (['todo', 'doing', 'wait', 'done'] as const).filter((k) => (k === 'wait' ? wait === 'col' : !hidden.includes(k)))
  const tab = keys.includes(state.boardTab as Col) ? (state.boardTab as Col) : keys[0]!
  const waiting = of('wait')
  // 哪儿都看不到的时候，要在标题下说一声。
  const unseen = waiting.length && (wait === 'off' || (wait === 'fold' && hidden.includes('doing')))
  const needs = state.who === 'me' ? 0 : openNeeds().length
  const early = state.who !== 'me' && pending() && !needs && !of('doing').length
  const sum = unread() ? t.shell.headUnread : early ? t.shell.loading : t.board.summary(needs, of('doing').length, unseen ? waiting.length : 0)
  const controls = `${seg(t.board.who, 'who', state.who, [['all', t.board.all], ['me', t.board.mine], ['bot', t.board.bot]])}${showMenu()}${viewSwitch()}`
  const errors = [state.data!.todos.warning, ...(hidden.includes('done') ? [] : state.done.errors)].filter(Boolean)
  return `${head(t.shell.items, sum, note, controls)}${errors.length ? `<div class="err">${errors.map(esc).join('<br>')}</div>` : ''}<div class="kb">${needsStrip()}
    <div class="seg ktabs">${keys.map((k) => `<button data-act="boardTab" data-to="${k}" aria-pressed="${k === tab}">${t.board.col[k]} ${count(k, of(k))}</button>`).join('')}</div>
    <div class="kcols">${keys.map((k) => column(k, of(k), waiting, k === tab)).join('')}</div></div>`
}
