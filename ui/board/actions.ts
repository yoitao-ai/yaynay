// 看板上的点击、拖动和菜单。移动自己的事走 todo，叫 bot 开始做走 start。
import { t } from '../../src/i18n/index.ts'
import { todoStamp, type StartView, type Todos } from '../../src/types.ts'
import { request, type Ui } from '../actions.ts'
import { draftKey, draftOf, state } from '../state.ts'
import { canStart, cards, refuse, suggestion, type Bot, type Card, type Col } from './model.ts'
import { botOf, fullOf } from './view.ts'

/** 自定义类型：Orca 不会把它当文件或文字接走。 */
const TYPE = 'application/x-yaynay-card'

export type BoardUi = Ui & {
  toast: (message: string, undo?: () => void) => void
  answer: (uid: string, label: string) => void
  /** 页面上的内容过时了：重画并说一声。 */
  outdated: (message?: string) => void
  openItem: (uid: string, key: string) => void
}

export function bindBoard(ui: BoardUi) {
  const attempt = (work: () => Promise<unknown>) => void work().catch((error) => ui.toast(t.shell.failed((error as Error).message)))
  const find = (id: string) => cards(state.data!, state.done.items).find((c) => c.id === id)
  const draw = () => {
    ui.keepView()
    ui.render()
  }
  /** 重画后把焦点给到指定的按钮，键盘操作不丢位置。 */
  const focus = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus()
  const opener = (id: string) => (id === '#show' ? '[data-act=showMenu]' : `[data-act=cardMenu][data-id="${CSS.escape(id)}"]`)

  function savePrefs() {
    state.boardClicks++
    draw()
    attempt(() => request('board', state.board))
    void ui.refresh()
  }

  const todo = async (change: unknown) => {
    const next = await request<Todos>('todo', change)
    state.data!.todos = next
    ui.render()
    if (next.changed) ui.toast(t.todos.changed)
    return next
  }

  /** 按钮画出来后归属或标题换了：不发；开着的确认框换成现在的内容再问。 */
  function tell(card: Bot, seen: DOMStringMap) {
    if (seen.bot !== botOf(card) || seen.title !== fullOf(card)) {
      if (state.confirm === card.id) state.confirmSeen = { bot: botOf(card), title: fullOf(card) }
      return ui.outdated(t.board.changed)
    }
    state.confirm = ''
    const uid = card.id
    return attempt(async () => {
      const { ok, reason } = await request<{ ok: boolean; reason?: string }>('start', { uid, botId: seen.bot, title: seen.title })
      if (!ok) ui.toast(reason ?? t.needs.notSent)
      else {
        ;(state.data!.starts ??= {})[uid] = { phase: 'pending', at: state.data!.now, sendsIn: 4000, note: '' } satisfies StartView
        draw()
        ui.toast(t.board.willTell(card.group.name), () => undoStart(uid))
      }
      await ui.refresh()
    })
  }

  /** seen：按钮或被拖的卡片上带着的内容。 */
  function move(card: Card, to: Col, seen: DOMStringMap) {
    const reason = refuse(card, to)
    if (reason === null) return
    if (reason) return ui.toast(reason)
    if (card.kind === 'mine') {
      const { id, done, board } = card.todo
      return attempt(async () => {
        const next = await todo({ op: 'move', id, to, was: seen.was })
        if (next.changed) return
        const after = next.todos.find((x) => x.id === id)!
        ui.toast(t.board.moved(t.board.col[to]), () => attempt(() => todo({ op: 'restore', id, done, board, was: todoStamp(after) })))
      })
    }
    // 拖动不直接通知，先把确认摆出来。
    state.confirm = card.id
    state.confirmSeen = { bot: seen.bot ?? botOf(card), title: seen.title ?? fullOf(card) }
    ui.render()
    focus(`[data-act=tell][data-id="${CSS.escape(card.id)}"]`)
  }

  const undoStart = (uid: string) =>
    attempt(async () => {
      const { ok } = await request<{ ok: boolean }>('startUndo', { uid })
      ui.toast(ok ? t.needs.undone : t.needs.tooLate)
      if (ok) delete state.data!.starts![uid]
      draw()
      await ui.refresh()
    })

  document.addEventListener('click', (event) => {
    const element = event.target as HTMLElement
    // 点在菜单外面就收起来。
    const wasOpen = state.menu
    if (wasOpen && !element.closest('[data-menu]')) state.menu = ''
    const target = element.closest('button')
    const data = target?.dataset ?? {}
    const act = data.act
    if (act === 'cardMenu' || act === 'showMenu') {
      const id = act === 'showMenu' ? '#show' : data.id!
      state.menu = state.menu === id ? '' : id
      ui.render()
      return focus(state.menu ? '[data-menu] .pop :is(button, input)' : opener(id))
    }
    // 菜单里点了一项：收起菜单。改、删、打开对话、交给…由各自原有的处理接手。
    if (wasOpen && target?.closest('[data-menu] .pop')) state.menu = ''
    if (act === 'boardView') {
      state.board.view = data.to === 'board' ? 'board' : 'list'
      state.who = 'all'
      savePrefs()
    } else if (act === 'who') {
      state.who = data.to as typeof state.who
      draw()
    } else if (act === 'boardTab') {
      state.boardTab = data.to!
      draw()
    } else if (act === 'needsAll') {
      state.open.has('board:needs') ? state.open.delete('board:needs') : state.open.add('board:needs')
      draw()
    } else if (act === 'full') {
      state.boardNeed = state.boardNeed === data.uid ? '' : data.uid!
      draw()
    } else if (act === 'suggest') {
      const need = state.data!.needs.find((n) => n.uid === data.uid)
      const reply = need && suggestion(need)
      // 按钮画出来以后问题或建议换过了：不发。
      if (!need || !reply || draftKey(need) !== data.key || need.questionId !== data.q || reply.label !== data.o) return ui.outdated()
      draftOf(draftKey(need)).text = ''
      ui.answer(need.uid, reply.label)
    } else if (act === 'move') {
      const card = find(data.id!)
      if (card) move(card, data.to as Col, data)
      ui.render()
      focus(opener(data.id!))
    } else if (act === 'startUndo') undoStart(data.id!)
    else if (act === 'tell') {
      const card = find(data.id!)
      if (!card || card.kind !== 'bot' || !canStart(card)) {
        state.confirm = ''
        return ui.outdated(t.board.changed)
      }
      tell(card, data)
    } else if (act === 'tellCancel') {
      state.confirm = ''
      draw()
      focus(opener(data.id!))
    }
    else {
      // bot 的卡片整张都能点（按钮、表单除外）。
      const id = !target && !wasOpen && !element.closest('a,input,label,select,textarea,summary') && element.closest<HTMLElement>('.kcard[data-card]')?.dataset.card
      const card = id ? find(id) : undefined
      if (card?.kind === 'bot') ui.openItem(card.id, card.group.key)
      if (wasOpen !== state.menu) ui.render()
    }
  })

  document.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    const { show, wait } = target.dataset
    if (show) {
      const hidden = new Set(state.board.hidden)
      target.checked ? hidden.delete(show as 'todo') : hidden.add(show as 'todo')
      if (hidden.size > 2) {
        target.checked = true
        return ui.toast(t.board.keepOne)
      }
      state.board.hidden = [...hidden]
      savePrefs()
    } else if (wait) {
      state.board.wait = wait as typeof state.board.wait
      savePrefs()
    }
  })

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !(state.menu || state.confirm)) return
    const id = state.menu || state.confirm
    state.menu = state.confirm = ''
    // 这一下只关菜单，不再清搜索。
    event.stopImmediatePropagation()
    ui.render()
    focus(opener(id))
  }, true)

  const columnOf = (event: Event) => (event.target as HTMLElement).closest?.<HTMLElement>('[data-col]')
  const clearOver = (keep?: Element | null) => document.querySelectorAll('.kcol.over').forEach((c) => c !== keep && c.classList.remove('over'))

  /** 拖起来时卡片上带着的内容。 */
  let dragged: DOMStringMap = {}
  document.addEventListener('dragstart', (event) => {
    const card = (event.target as HTMLElement).closest?.<HTMLElement>('[data-card]')
    if (!card || !event.dataTransfer) return
    state.dragging = card.dataset.card!
    dragged = { ...card.dataset }
    event.dataTransfer.setData(TYPE, state.dragging)
    event.dataTransfer.effectAllowed = 'move'
    card.classList.add('drag')
  })
  document.addEventListener('dragover', (event) => {
    const column = columnOf(event)
    clearOver(column)
    if (!state.dragging || !column) return
    event.preventDefault()
    column.classList.add('over')
  })
  document.addEventListener('drop', (event) => {
    const id = state.dragging
    if (!id) return
    event.preventDefault()
    const to = columnOf(event)?.dataset.col as Col | undefined
    state.dragging = ''
    clearOver()
    const card = find(id)
    ui.render()
    if (card && to) move(card, to, dragged)
    dragged = {}
  })
  // 没放到任何一列：把拖动期间压着的刷新画出来。
  document.addEventListener('dragend', (event) => {
    ;(event.target as HTMLElement).classList?.remove('drag')
    clearOver()
    if (!state.dragging) return
    state.dragging = ''
    ui.render()
  })
}
