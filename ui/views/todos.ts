// 「我的事项」：记、勾、改、删、挂到 bot 或项目、交出去。
import { t } from '../../src/i18n/index.ts'
import { todoStamp, type Todo } from '../../src/types.ts'
import { dispatchForm, dispatchLine } from '../dispatch.ts'
import { esc, linkOf, state } from '../state.ts'
import { box, colorOf } from './parts.ts'

/** 勾、改、删、移都带着画出来时的样子，对不上就不改。 */
export const was = (todo: Todo) => `data-was="${esc(todoStamp(todo))}"`

const linkName = (link: string) => link.replace(/^(bot|proj):/, '')

export function linkTag(link: string): string {
  if (!link) return ''
  const g = state.data!.groups.find((g) => linkOf(g) === link)
  return g
    ? `<button class="lk" data-g="${esc(g.key)}"><i style="--c:${colorOf(g.key)}"></i>${esc(g.name)}</button>`
    : `<span class="lk">${esc(linkName(link))}</span>`
}

/** 「关联到」：不关联、某个 bot、某个项目。输入框没焦点也没内容时由样式收起。 */
function linkRow(attrs: string, picked: string): string {
  const { groups } = state.data!
  const option = (value: string, label: string) => `<option value="${esc(value)}"${value === picked ? ' selected' : ''}>${esc(label)}</option>`
  const kind = (k: 'bot' | 'proj', label: string) => `<optgroup label="${label}">${groups.filter((g) => g.kind === k).map((g) => option(linkOf(g), g.name)).join('')}</optgroup>`
  // 挂着的 bot 或项目现在不在列表里，保存时不能把它弄丢。
  const gone = picked && !groups.some((g) => linkOf(g) === picked) ? option(picked, linkName(picked)) : ''
  return `<label class="linkrow soft">${t.todos.linkTo}<select ${attrs}>${option('', t.todos.noLink)}${gone}${kind('bot', t.todos.botGroup)}${kind('proj', t.todos.projectGroup)}</select></label>`
}

/** 打开着的编辑框。文字只认 state，别处怎么改都不动它。 */
function editForm(id: string, kind: 'edit' | 'again', notice: string): string {
  const busy = state.saving.has(state.editing)
  return `<form class="todoform" data-form="${kind}" data-id="${id}">${notice}<div class="add"><input type="text" data-k="edit" data-edit value="${esc(state.editText)}" aria-label="${t.todos.editLabel}"${busy ? ' readonly' : ''}><button>${kind === 'edit' ? t.todos.save : t.todos.addAgain}</button></div>${linkRow(`data-editlink data-k="editlink"${busy ? ' disabled' : ''}`, state.editLink)}</form>`
}

/** 编辑期间别处改过：摆出现在的内容，让主人选。 */
function conflict(todo: Todo): string {
  if (todoStamp(todo) === state.editWas) return ''
  return `<div class="err">${esc(t.todos.nowText(todo.text, linkName(todo.link)))}<div class="rep"><button type="button" data-act="editKeep" ${was(todo)}>${t.todos.keepMine}</button><button type="button" data-act="editTake">${t.todos.takeTheirs}</button></div></div>`
}

/** 正在编辑或写派活内容的那条在别处删掉了：写的字还要看得见。 */
export function orphans(): string {
  const { todos, warning } = state.data!.todos
  const missing = (id: string) => Boolean(id) && !todos.some((x) => x.id === id)
  const f = state.dispatch
  // 清单没读成或没读全时不能说「删掉了」：编辑框照旧是「保存」。
  const edit = !missing(state.editing) ? '' : editForm(esc(state.editing), warning ? 'edit' : 'again', warning ? '' : `<div class="err">${t.todos.editGone}</div>`)
  const hand = !warning && missing(f.todoId) && f.edited ? `<div class="hand"><div class="err">${t.todos.editGone}</div><textarea readonly aria-label="${t.todos.contentLabel}">${esc(f.content)}</textarea><div class="rep"><button data-d="close">${t.todos.cancel}</button></div></div>` : ''
  return edit + hand
}

export function todoRow(todo: Todo): string {
  const id = esc(todo.id)
  if (state.editing === todo.id) return editForm(id, 'edit', conflict(todo))
  const give = todo.done || state.data!.dispatches?.[todo.id] ? '' : `<button class="give" data-d="open" data-id="${id}" aria-label="${esc(t.todos.handOffLabel(todo.text))}">${t.todos.handOff}</button>`
  return `<div class="row my ${todo.done ? 'ok' : ''}"><input type="checkbox" class="ck" data-todo="${id}" ${was(todo)} ${todo.done ? 'checked' : ''} aria-label="${esc(t.todos.doneLabel(todo.text))}"><span class="bd"><b>${esc(todo.text)}</b>${linkTag(todo.link)}</span><span class="tr">${give}<span class="ops"><button data-act="edit" data-id="${id}" ${was(todo)}>${t.todos.edit}</button><button data-act="remove" data-id="${id}" ${was(todo)}>${t.todos.remove}</button></span></span>${dispatchLine(todo.id)}</div>${state.dispatch.todoId === todo.id ? dispatchForm() : ''}`
}

const ordered = (list: Todo[]) => [...list].sort((a, b) => Number(a.done) - Number(b.done))

export function todosBox(): string {
  const { todos } = state.data!
  const form = `<form class="todoform" data-form="add"><div class="add"><input type="text" data-k="add" data-add value="${esc(state.todoText)}" placeholder="${t.todos.placeholder}" aria-label="${t.todos.newLabel}"${state.saving.has('add') ? ' readonly' : ''}><button>${t.todos.add}</button></div>${linkRow(`data-link data-k="link"${state.saving.has('add') ? ' disabled' : ''}`, state.todoLink)}</form>`
  const warning = todos.warning ? `<div class="err">${esc(todos.warning)}</div>` : ''
  return box(t.todos.mine, todos.todos.filter((x) => !x.done).length, `${warning}${form}${orphans()}${ordered(todos.todos).map(todoRow).join('')}<div class="hint">${t.todos.localOnly}</div>`, 'mine')
}

export { ordered }
