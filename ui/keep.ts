// 记住看到哪、写到一半的字：整页记在标签上，右侧栏面板交给 worker 存成 panel.json。
import { request } from './actions.ts'
import { state } from './state.ts'

const GAP_MS = 250
const DOCUMENT_WAIT_MS = 1000
const VIEWS = ['home', 'items', 'tabs', 'log', 'group']

export let scrollTo: number | null = null
export const scrolled = () => window.scrollY || document.body.scrollTop
export const scrollDone = () => (scrollTo = null)

const search = () => document.querySelector<HTMLInputElement>('#q')!

let kept = ''
/** 面板：读回来之前不能存，免得拿空的盖掉上次写的字。 */
let ready = false
let next: string | null = null
let busy = false

async function send() {
  if (next === null) return
  const view = next
  next = null
  await request('panelSave', JSON.parse(view)).catch(() => (kept = ''))
}

/** 同时只发一个、只发最新的。面板关掉时收不到通知，所以一有变化就存。 */
async function pump() {
  if (busy) return
  busy = true
  while (next !== null) {
    await send()
    await new Promise((resolve) => setTimeout(resolve, GAP_MS))
  }
  busy = false
}

export function keepView() {
  // 示例里的位置和草稿不记。
  if (state.sample) return
  const view = {
    view: state.view, group: state.group, theme: state.theme, pin: state.pin, rank: state.rank,
    query: search().value, logDate: state.logDate, logGroup: state.logGroup, logScope: state.logScope,
    scroll: Math.round(scrollTo ?? scrolled()), open: [...state.open].slice(0, 100),
    // 画过的每道题都有一条空草稿，只存写过、选过的，免得把上限占满。
    drafts: Object.fromEntries(Object.entries(state.drafts).filter(([, d]) => d.text || d.answers?.length || d.picked?.length)),
    todoText: state.todoText, boardTab: state.boardTab, dispatch: state.dispatch, todoLink: state.todoLink, editing: state.editing, editText: state.editText, editLink: state.editLink, editWas: state.editWas
  }
  let text = JSON.stringify(view)
  // 标签上最多记 16384 个字符。太长时先丢折叠状态，写的字最后丢。
  if (text.length > 16_000) text = JSON.stringify({ ...view, open: [], rank: {} })
  if (text.length > 16_000) text = JSON.stringify({ ...view, open: [], rank: {}, drafts: {} })
  if (text === kept) return
  if (state.panel) {
    if (!ready) return
    kept = next = text
    void pump()
  } else {
    kept = text
    orca.document?.setViewState?.(JSON.parse(text))
  }
}

// 点到别处（比如右侧栏的另一个图标）时，不等间隔，马上存。
export const flushView = () => void send()

function apply(was: any) {
  if (!was) return
  // 0.3 记下的视图名换成现在的。
  state.view = was.view === 'cards' ? 'home' : was.view === 'list' ? 'tabs' : VIEWS.includes(was.view) ? was.view : 'home'
  state.group = was.group ?? ''
  state.theme = was.theme === 'light' ? 'light' : 'dark'
  state.pin = was.pin ?? ''
  state.rank = was.rank ?? {}
  search().value = was.query ?? ''
  state.query = search().value.trim()
  state.logDate = was.logDate ?? ''
  state.logGroup = was.logGroup ?? ''
  state.logScope = was.logScope === 'week' ? 'week' : 'day'
  state.open = new Set(was.open ?? [])
  state.drafts = was.drafts ?? {}
  state.todoText = was.todoText ?? ''
  state.todoLink = was.todoLink ?? ''
  state.boardTab = was.boardTab ?? 'doing'
  Object.assign(state.dispatch, was.dispatch ?? {})
  state.editing = was.editing ?? ''
  state.editText = was.editText ?? ''
  state.editLink = was.editLink ?? ''
  state.editWas = was.editWas ?? ''
  scrollTo = was.scroll || null
}

export async function restoreView(): Promise<void> {
  if (state.panel) {
    try {
      apply(await request('panelLoad'))
      ready = true
    } catch {
      // 读不到就这次不存。
    }
    return
  }
  if (!orca.document) return
  const restored = orca.document.get().then(
    // 晚到的：主人已经动过页面就不再盖回去。
    () => void (kept || apply(orca.document!.getViewState?.())),
    () => undefined
  )
  // 文档迟迟不来也要往下走，不能让整页一直空着。
  await Promise.race([restored, new Promise((resolve) => setTimeout(resolve, DOCUMENT_WAIT_MS))])
}
