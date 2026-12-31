// 页面本体：骨架、刷新、渲染。两个入口（main.ts 整页、panel.ts 面板）都从这里启动。
import { langOf, setLang, t } from '../src/i18n/index.ts'
import type { Snapshot } from '../src/types.ts'
import { bindActions, request } from './actions.ts'
import { bindBoard } from './board/actions.ts'
import { DEFAULTS } from './board/model.ts'
import { bindDispatch, forgetChoices } from './dispatch.ts'
import { svg } from './icons.ts'
import { flushView, keepView, restoreView, scrollDone, scrolled, scrollTo } from './keep.ts'
import { bindLog, readLogView } from './log/actions.ts'
import { log } from './log/data.ts'
import { logView, summarizing } from './log/view.ts'
import { resetSample } from './sample/backend.ts'
import { problemCard, sampleBanner } from './setup/cards.ts'
import { esc, state, type View, dropSentDrafts } from './state.ts'
import css from './style/index.ts'
import { findPage, groupPage, home, itemsPage, tabsPage } from './views/pages.ts'
import { head } from './views/parts.ts'
import { side } from './views/side.ts'

const REFRESH_MS = 15_000
const PAGES: Record<View, () => string> = { home, items: itemsPage, tabs: tabsPage, group: groupPage, log: logView }

const style = document.createElement('style')
style.textContent = css
document.head.append(style)
document.body.innerHTML = `<aside><label class="find">${svg('search')}<input type="search" id="q"></label><nav id="nav"></nav></aside>
<main id="main"></main><div id="toast" role="status"><span></span><button></button></div>`

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const search = $<HTMLInputElement>('#q')

/** 手动选的优先，其次 Orca 的语言，再次系统（浏览器）语言。 */
function applyLang() {
  setLang(state.lang || langOf(orca.locale || navigator.language))
  document.documentElement.lang = t.shell.locale
  search.placeholder = t.shell.search
  search.ariaLabel = t.shell.searchLabel
}

// 提示条：优先显示刚发生的事；没有时，若有答复还在倒计时就给一个撤销。
let message = ''
let toastTimer: ReturnType<typeof setTimeout>
let undo: (() => void) | undefined
function paintToast() {
  const pending = state.data?.needs.filter((n) => n.state === 'pending').at(-1)
  const text = message || (pending ? t.shell.picked(t.shell.list(pending.answers), Math.ceil(pending.sendsIn / 1000)) : '')
  const label = $('#toast span')
  if (label.textContent !== text) label.textContent = text
  const button = $('#toast button')
  button.hidden = message ? !undo : !pending
  button.textContent = t.shell.undo
  if (message) button.dataset.act = 'toastUndo'
  else if (pending) Object.assign(button.dataset, { act: 'undo', uid: pending.uid, q: pending.questionId })
  $('#toast').classList.toggle('on', Boolean(text))
}
/** 带 undo 的提示留满 4 秒，和撤销期一样长。 */
function toast(text: string, back?: () => void) {
  message = text
  undo = back
  paintToast()
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    message = ''
    paintToast()
  }, back ? 4000 : 3200)
}
$('#toast button').addEventListener('click', (event) => {
  if ((event.currentTarget as HTMLElement).dataset.act !== 'toastUndo' || !undo) return
  const back = undo
  undo = undefined
  message = ''
  paintToast()
  back()
})

// 重画后把焦点放回原处：输入框认 data-k，按钮认它身上的 data-*。
// 按钮上带的「画出来时的内容」会变，认按钮时不算它。
const CARRIED = new Set(['was', 'bot', 'title', 'seen', 'attempt', 'at'])
const signature = (el: HTMLElement) =>
  el.dataset.k ? `k:${el.dataset.k}` : `${el.tagName}${JSON.stringify(Object.entries(el.dataset).filter(([k]) => !CARRIED.has(k)))}${el.tagName === 'SUMMARY' ? el.parentElement!.dataset.fold : ''}`
const focusables = () => Array.from(document.querySelectorAll<HTMLElement>('#nav button, #main :is(button, input, select, textarea, summary)'))

// 打字（含中文输入法选字）时整块重画会打断输入，所以选字中先不画。
let composing = false
const drawn: Record<string, string> = {}
function paint(id: string, html: string) {
  if (drawn[id] === html) return false
  drawn[id] = html
  return true
}

function render() {
  document.documentElement.dataset.theme = state.theme
  if (composing || state.dragging) return
  const { data } = state
  let main: string
  if (!data) {
    const first = state.failure ? '' : `<p class="soft">${t.shell.firstLoad}</p>`
    main = `${head(t.shell.name, state.failure ? t.shell.notLoaded : t.shell.loading)}${first}${state.blocked ? problemCard('denied') : ''}${state.failure ? `<div class="err">${esc(state.failure)}</div>` : ''}`
  } else {
    const errors = [state.failure, ...data.errors].filter(Boolean)
    const warning = errors.length ? `<div class="err">${errors.map(esc).join('<br>')}${data.groups.length ? `<br>${t.shell.stillOld}` : ''}</div>` : ''
    const problem = state.blocked ? 'denied' : data.problem
    main = (state.sample ? sampleBanner() : '') + (problem ? problemCard(problem) : '') + warning + (state.query && state.view !== 'log' ? findPage() : PAGES[state.view]())
  }
  const nav = side()

  const focused = document.activeElement as HTMLInputElement | null
  const inside = focused && $('#main').contains(focused) ? focused : focused && $('#nav').contains(focused) ? focused : null
  const key = inside ? signature(inside) : ''
  const nth = inside ? focusables().filter((el) => signature(el) === key).indexOf(inside) : -1
  const caret = inside?.dataset.k && inside.selectionStart != null ? [inside.selectionStart, inside.selectionEnd!] : null

  // 内容没变就不动页面：焦点、下拉框、输入框里的滚动都保持原样。
  let changed = false
  if (paint('#nav', nav)) {
    $('#nav').innerHTML = nav
    changed = true
  }
  if (paint('#main', main)) {
    const y = scrolled()
    $('#main').innerHTML = main
    window.scrollTo(0, y)
    changed = true
  }
  if (changed && inside) {
    const again = focusables().filter((el) => signature(el) === key)[Math.max(0, nth)] as HTMLInputElement | undefined
    again?.focus({ preventScroll: true })
    if (caret) again?.setSelectionRange(caret[0]!, caret[1]!)
  }
  paintToast()
  // 内容画出来了才能滚回原位。
  if (data && scrollTo !== null && (state.view !== 'log' || log.data)) {
    window.scrollTo(0, scrollTo)
    scrollDone()
  }
}

/** 深浅和看板选择以存档为准（另一处可能改过）；读的这段时间里自己刚点过，就以点的为准。 */
function applyLook(data: Snapshot, themeClicks: number, boardClicks: number, langClicks: number) {
  if (state.sample) return
  if (langClicks === state.langClicks && data.look.lang !== undefined && state.lang !== data.look.lang) {
    state.lang = data.look.lang
    applyLang()
  }
  if (themeClicks === state.themeClicks) state.theme = data.look.theme
  if (boardClicks === state.boardClicks) state.board = { ...DEFAULTS, ...data.look.board }
}

/** 定时刷新画页面：菜单开着时先压着，收起菜单时会画出最新的。 */
const redraw = () => void (state.menu || render())

/** bot 做完的事项只在看板上要看时读。 */
async function readDone() {
  if (state.view !== 'items' || state.board.view !== 'board' || state.board.hidden.includes('done')) return
  state.done = await request<typeof state.done>('doneItems').then(
    (done) => ({ ...done, read: true }),
    () => ({ ...state.done, errors: [t.worker.doneFailedAll] })
  )
  redraw()
}

/** 新数据到之前先把上次的摆出来。 */
async function showCached() {
  const data = await request<Snapshot | null>('cached').catch(() => null)
  if (!data || state.data || state.sample) return
  state.data = data
  applyLook(data, 0, 0, 0)
  render()
}

let waitingRemote = false
let timer: ReturnType<typeof setTimeout>
let reading = false
let again = false
async function refresh() {
  clearTimeout(timer)
  if (document.visibilityState === 'hidden') return
  // 正在读时又要刷新（刚答完、刚交出去），读完再读一次。
  if (reading) return void (again = true)
  reading = true
  const themeClicks = state.themeClicks
  const boardClicks = state.boardClicks
  const langClicks = state.langClicks
  const sample = state.sample
  try {
    const data = await request<Snapshot & { note?: string }>('snapshot', { locale: orca.locale || navigator.language })
    // 读的时候进了或退了示例：这份不要了。
    if (sample !== state.sample) {
      reading = false
      return refresh()
    }
    state.data = data
    dropSentDrafts(data.needs)
    state.failure = ''
    state.blocked = false
    applyLook(data, themeClicks, boardClicks, langClicks)
    redraw()
    if (data.note) toast(data.note)
    // 配对电脑一读完就再刷一次，不等下一轮。
    if (!waitingRemote && data.groups.some((g) => g.unread)) {
      waitingRemote = true
      void request('remoteSettled')
        .then(refresh)
        .catch(() => undefined)
        .finally(() => (waitingRemote = false))
    }
  } catch (error) {
    // 保留上次的内容，只说明没刷新成。
    state.failure = t.shell.refreshFailed((error as Error).message)
    state.blocked = ['not_permitted', 'capability_denied', 'approval_required'].includes((error as { code?: string }).code ?? '')
    redraw()
  }
  reading = false
  if (again) {
    again = false
    return refresh()
  }
  // 日志只在看着它的时候读。
  if (state.view === 'log') await readLogView(render)
  // 不等它：配对电脑慢的时候不能拖住倒计时。
  void readDone()
  // 有答复在倒计时就每秒刷新。
  const counting = state.data?.needs.some((n) => n.state === 'pending') || Object.values(state.data?.dispatches ?? {}).some((d) => d.phase === 'pending') || Object.values(state.data?.starts ?? {}).some((s) => s.phase === 'pending') || (state.view === 'log' && summarizing())
  clearTimeout(timer)
  timer = setTimeout(refresh, counting ? 1000 : REFRESH_MS)
}

document.addEventListener('compositionstart', () => (composing = true))
document.addEventListener('compositionend', () => {
  composing = false
  render()
})
document.addEventListener('visibilitychange', () => void refresh())
window.addEventListener('blur', flushView)
document.addEventListener('keydown', (event) => {
  if (event.isComposing) return
  const typing = (event.target as HTMLElement).closest('input,select,textarea')
  if (event.key === '/' && !typing) {
    event.preventDefault()
    // 窄窗口里侧栏是收着的。
    document.body.classList.add('m')
    search.focus()
  } else if (event.key === 'Escape') {
    if (state.editing) state.editing = ''
    else {
      search.value = state.query = ''
      search.blur()
      document.body.classList.remove('m')
    }
    render()
  }
})
document.addEventListener(
  'toggle',
  (event) => {
    const details = event.target as HTMLDetailsElement
    const key = details.dataset.fold
    if (!key || !details.isConnected || state.open.has(key) === details.open) return
    details.open ? state.open.add(key) : state.open.delete(key)
    render()
    keepView()
  },
  true
)

document.addEventListener('scroll', () => scrollTo === null && keepView(), true)

/** 换了语言：读过的文字全部作废，重画。 */
function relang() {
  applyLang()
  forgetChoices()
  log.data = log.summary = log.preview = null
  // 读过的事项留着，重读完再换，不闪回「正在读取」。
  state.done = { ...state.done, errors: [] }
  if (state.sample) resetSample()
  for (const key of Object.keys(drawn)) delete drawn[key]
  render()
}

/** 进出示例：另起一份数据，真实的那份不受影响。 */
function setSample(on: boolean) {
  state.sample = on
  state.data = null
  Object.assign(state, { view: 'home', group: '', pin: '', rank: {}, drafts: {}, editing: '', query: '', boardNeed: '', menu: '', failure: '' })
  state.dispatch.todoId = ''
  search.value = ''
  message = ''
  if (!on) state.board = { ...DEFAULTS }
  relang()
  // 示例和真实数据是两份，做完的事项不能串。
  state.done = { items: [], errors: [], read: false }
  window.scrollTo(0, 0)
  void refresh()
}

applyLang()
const { answer, openItem, outdated } = bindActions({ render, refresh, toast, keepView, relang, setSample })
bindBoard({ render, refresh, toast, keepView, answer, openItem, outdated })
bindLog({ render, refresh, toast, keepView })
const restoreDispatch = bindDispatch({ render, refresh, toast, keepView })
render()

await restoreView()
await showCached()
void refresh()
void restoreDispatch()
