// 点击、回车、输入的处理。所有对外动作都经 worker。
import { lang, t } from '../src/i18n/index.ts'
import { sampleRequest } from './sample/backend.ts'
import { todoStamp, type Need, type Todos } from '../src/types.ts'
import { draftKey, draftOf, openNeeds, state, type View } from './state.ts'

export type Ui = {
  render: () => void
  refresh: () => Promise<void>
  toast: (message: string, back?: () => void) => void
  keepView: () => void
}

// 看示例时只有这几样（界面偏好和面板位置）还交给 worker，别的全在页面里假装，什么都发不出去。
const PREFS = new Set(['lang', 'theme', 'panelLoad', 'panelSave'])

export async function request<T = any>(name: string, input?: unknown): Promise<T> {
  if (state.sample && !PREFS.has(name)) return sampleRequest(name, input) as T
  const { output } = await orca.host.call('plugin.request', { name, input: input as any, timeoutMs: 30_000 })
  return output as T
}

/** 这类选项不写内容就没有意义。 */
export const needsText = (label: string) => /写|\bI(?:'ll| will) (?:write|type)\b|\b(?:write|type) (?:it|my own|your own)\b|\blet me (?:write|type|explain)\b/i.test(label)

export function bindActions(ui: Ui & { relang: () => void; setSample: (on: boolean) => void }) {
  const attempt = (work: () => Promise<unknown>) =>
    work().catch((error) => ui.toast(t.shell.failed((error as Error).message)))

  const needFor = (key: string) => state.data!.needs.find((n) => draftKey(n) === key)

  /** 返回写完后的清单；没读写成返回 undefined。 */
  const saveTodo = async (change: unknown) => {
    let saved: Todos | undefined
    await attempt(async () => {
      const next = await request<Todos>('todo', change)
      state.data!.todos = saved = next
      ui.render()
      if (next.changed) ui.toast(t.todos.changed)
    })
    return saved
  }

  /** 删了给撤销：按删之前的样子放回原来的位置。 */
  async function removeTodo(id: string, was: string) {
    const list = state.data!.todos.todos
    const index = list.findIndex((x) => x.id === id)
    const todo = list[index]
    const next = await saveTodo({ op: 'remove', id, was })
    if (next && !next.changed && todo) ui.toast(t.todos.removed, () => void saveTodo({ op: 'undelete', todo, index }))
  }

  /** 存的时候输入框只读，回车连按不重复交；存上了才清输入框、收编辑框。 */
  async function submitTodo(key: string, change: unknown, done: () => void) {
    if (state.saving.has(key)) return
    state.saving.add(key)
    ui.render()
    const next = await saveTodo(change)
    state.saving.delete(key)
    if (next && !next.changed) done()
    ui.keepView()
    ui.render()
  }

  /** 记下这一题的回答；答完最后一题就交给 worker（4 秒后发，可撤销）。 */
  function answer(need: Need, picked: string[]) {
    const key = draftKey(need)
    const draft = draftOf(key)
    const text = draft.text.trim()
    const value = t.needs.withNote([t.needs.join(picked), text].filter(Boolean))
    if (!value) return ui.toast(t.needs.pickOrType)
    // 这类选项不写内容就没有意义。
    if (!text && picked.some(needsText)) {
      draft.picked = picked
      ui.render()
      document.querySelector<HTMLInputElement>(`[data-draft="${CSS.escape(key)}"]`)?.focus()
      return ui.toast(t.needs.typeIt)
    }
    draft.answers[draft.step] = value
    const total = Math.max(1, need.decisions.length)
    if (draft.step < total - 1) {
      draft.picked = []
      draft.text = ''
      draft.step++
      ui.keepView()
      return ui.render()
    }
    // 最后一题写的字留着：看到发出去的正是这一版才清。
    const answers = draft.answers.slice(0, total)
    draft.sent = JSON.stringify([answers, draft.text, draft.picked])
    const [botId] = need.groupKey.split(':').slice(1)
    return attempt(async () => {
      const result = await request<{ ok: boolean; reason?: string }>('answer', {
        uid: need.uid, questionId: need.questionId, number: need.number, botId, answers
      })
      if (!result.ok) ui.toast(result.reason ?? t.needs.notSent)
      else {
        // 马上换下一件，不等刷新。
        Object.assign(need, { state: 'pending', sendsIn: 4000, answers })
        state.pin = ''
        ui.keepView()
        ui.render()
      }
      await ui.refresh()
    })
  }

  /** 页面上的按钮或表单是按旧问题画的：收起菜单，重画，说一声。 */
  function outdated(message = t.needs.changed) {
    state.menu = ''
    ui.keepView()
    ui.render()
    ui.toast(message)
  }

  /** 按钮和表单带着画它时的问题和第几问；和现在对得上才返回。 */
  function current(data: DOMStringMap) {
    const need = needFor(data.key!)
    const draft = need && draftOf(data.key!)
    const decision = need?.decisions[draft!.step]
    if (!need || need.state !== 'open' || draft!.step !== Number(data.step)) return
    return { need, draft: draft!, decision }
  }

  /** 打开负责这件事的对话；打不开要说明原因。 */
  function openItem(uid: string, key: string) {
    const group = state.data!.groups.find((g) => g.key === key)
    if (group?.server) return ui.toast(t.needs.onServer(group.server))
    return attempt(async () => {
      const { message } = await request<{ message: string }>('openItem', { uid, key })
      if (message) ui.toast(message)
    })
  }

  /** 换页：收起窄窗口的侧栏，清掉搜索，回到顶部。 */
  function go(view: View, group = '') {
    state.view = view
    state.group = group
    // 看板的筛选每次打开回到「全部」。
    state.who = 'all'
    state.confirm = ''
    state.boardNeed = ''
    state.query = document.querySelector<HTMLInputElement>('#q')!.value = ''
    document.body.classList.remove('m')
    ui.render()
    window.scrollTo(0, 0)
    ui.keepView()
    if (view === 'log') void ui.refresh()
  }

  function switchLang() {
    state.lang = lang === 'zh' ? 'en' : 'zh'
    state.langClicks++
    ui.relang()
    void attempt(async () => {
      await request('lang', { lang: state.lang })
      await ui.refresh()
    })
  }

  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest('button')
    if (!target) return
    const data = target.dataset
    if (data.v) return go(data.v as View)
    if (data.g) return go('group', data.g)
    if (data.act === 'theme') {
      state.theme = state.theme === 'dark' ? 'light' : 'dark'
      state.themeClicks++
      ui.keepView()
      ui.render()
      return void attempt(() => request('theme', { theme: state.theme }))
    } else if (data.act === 'lang') {
      return switchLang()
    } else if (data.act === 'sample' || data.act === 'exitSample') {
      return ui.setSample(data.act === 'sample')
    } else if (data.act === 'place') {
      return void attempt(async () => {
        const { message } = await request<{ message: string }>('place', { place: state.panel ? 'tab' : 'side' })
        if (message) ui.toast(message)
      })
    } else if (data.act === 'menu') {
      return void document.body.classList.toggle('m')
    } else if (data.act === 'old') {
      state.open.has('#old') ? state.open.delete('#old') : state.open.add('#old')
    } else if (data.act === 'later') {
      // 只在界面里换顺序，不改事项状态。
      state.rank[data.uid!] = Math.max(0, ...Object.values(state.rank)) + 1
      state.pin = ''
      if (openNeeds().length < 2) ui.toast(t.needs.lastOne)
    } else if (data.act === 'front') {
      state.rank[data.uid!] = Math.min(0, ...Object.values(state.rank)) - 1
      state.pin = data.uid!
      return go('home')
    } else if (data.act === 'openGroup') {
      return void attempt(async () => {
        await request('openGroup', { key: data.key })
        ui.toast(t.shell.openedWindow)
      })
    } else if (data.act === 'jump') {
      return void attempt(async () => {
        const tab = state.data!.groups.flatMap((g) => g.tabs).find((x) => x.id === data.tab)
        ui.toast(t.shell.openingTab(tab?.title ?? ''))
        const { message } = await request<{ message: string }>('jump', { tab: data.tab })
        if (message) ui.toast(message)
      })
    } else if (data.act === 'window') {
      return void attempt(async () => {
        await request('window', { tab: data.tab })
        ui.toast(t.shell.openedWindow)
      })
    } else if (data.act === 'item') {
      return void openItem(data.uid!, data.key!)
    } else if (data.act === 'orca') {
      return void attempt(async () => {
        const { message } = await request<{ message: string }>('openInOrca', { uid: data.uid, number: Number(data.n) })
        if (message) ui.toast(message)
      })
    } else if (data.act === 'chat') {
      return void attempt(() => request('chat', { uid: data.uid }))
    } else if (data.act === 'undo') {
      return void attempt(async () => {
        const { ok } = await request<{ ok: boolean }>('undo', { uid: data.uid, questionId: data.q })
        ui.toast(ok ? t.needs.undone : t.needs.tooLate)
        if (ok) state.pin = data.uid!
        await ui.refresh()
      })
    } else if (data.act === 'pick') {
      const found = current(data)
      const label = found?.decision?.replies[Number(data.i)]?.label
      if (!found?.decision || label === undefined || label !== data.label) return outdated()
      const { need, decision, draft } = found
      if (!decision.multi) return void answer(need, [label])
      draft.picked = draft.picked.includes(label) ? draft.picked.filter((p) => p !== label) : [...draft.picked, label]
    } else if (data.act === 'back') {
      const draft = draftOf(data.key!)
      draft.step--
      draft.text = ''
      draft.picked = []
    } else if (data.act === 'edit') {
      state.editing = data.id!
      const todo = state.data!.todos.todos.find((x) => x.id === data.id)
      state.editWas = data.was ?? ''
      state.editText = todo?.text ?? ''
      state.editLink = todo?.link ?? ''
    } else if (data.act === 'editKeep') {
      // 看过现在的内容了，仍然用我写的。
      state.editWas = data.was ?? ''
    } else if (data.act === 'editTake') {
      const todo = state.data!.todos.todos.find((x) => x.id === state.editing)
      if (todo) Object.assign(state, { editWas: todoStamp(todo), editText: todo.text, editLink: todo.link })
    } else if (data.act === 'dropDraft') {
      delete state.drafts[data.key!]
    } else if (data.act === 'remove') {
      return void removeTodo(data.id!, data.was!)
    } else return
    ui.keepView()
    ui.render()
  })

  document.addEventListener('submit', (event) => {
    event.preventDefault()
    const form = event.target as HTMLFormElement
    if (form.dataset.form === 'own') {
      const found = current(form.dataset)
      const labels = found?.decision?.replies.map((r) => r.label) ?? []
      // 选过的项现在没有了，也算换了问题。
      if (!found || !found.draft.picked.every((p) => labels.includes(p))) return outdated()
      void answer(found.need, found.draft.picked)
    } else if (form.dataset.form === 'add' && state.todoText.trim()) {
      const text = state.todoText
      // 看板上的输入框没有「关联到」。
      void submitTodo('add', { op: 'add', text, link: form.dataset.plain === undefined ? state.todoLink : '' }, () => (state.todoText = ''))
    } else if ((form.dataset.form === 'edit' || form.dataset.form === 'again') && state.editText.trim()) {
      const { editing: id, editText: text, editLink: link, editWas: was } = state
      // 「保存」和「记成新的一条」按点的那个做，不看现在清单里有没有这条。
      const change = form.dataset.form === 'again' ? { op: 'add', text, link } : { op: 'edit', id, text, link, was }
      void submitTodo(id, change, () => state.editing === id && (state.editing = ''))
    }
  })

  const answerOne = (uid: string, label: string) => {
    const need = state.data!.needs.find((n) => n.uid === uid)
    if (need) void answer(need, [label])
  }

  document.addEventListener('input', (event) => {
    const target = event.target as HTMLInputElement
    if (target.id === 'q') {
      state.query = target.value.trim()
      ui.keepView()
      ui.render()
    } else if (target.dataset.draft) draftOf(target.dataset.draft).text = target.value
    else if (target.dataset.add !== undefined) state.todoText = target.value
    else if (target.dataset.edit !== undefined) state.editText = target.value
    ui.keepView()
  })

  document.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement
    if (target.dataset.todo) void saveTodo({ op: 'toggle', id: target.dataset.todo, done: target.checked, was: target.dataset.was })
    else if (target.dataset.link !== undefined) state.todoLink = target.value
    else if (target.dataset.editlink !== undefined) state.editLink = target.value
    ui.keepView()
  })
  return { answer: answerOne, openItem, outdated }
}
