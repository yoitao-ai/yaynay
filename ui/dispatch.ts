// 「交给…」：选对象、看清楚内容、确认，之后显示交给了谁、现在怎样。
import { t } from '../src/i18n/index.ts'
import type { DispatchOptions } from '../src/types.ts'
import { request, type Ui } from './actions.ts'
import { ago, esc, state } from './state.ts'

let choices: DispatchOptions | null = null
let failed = ''

/** 换语言或进出示例时清掉读过的清单。 */
export const forgetChoices = () => void (choices = null)

export function dispatchLine(todoId: string): string {
  const d = state.data!.dispatches?.[todoId]
  if (!d) return ''
  const id = esc(todoId)
  if (d.phase === 'pending') {
    return `<span class="dp">${esc(t.todos.countdown(Math.ceil(d.sendsIn / 1000), d.to))}<button class="link" data-d="undo" data-id="${id}">${t.shell.undo}</button></span>`
  }
  if (d.phase === 'sending') return `<span class="dp">${esc(t.todos.sending(d.to))}</span>`
  const tail = d.phase === 'unknown' ? `<button class="link" data-d="forget" data-id="${id}" data-attempt="${esc(d.attempt ?? '')}">${t.todos.forget}</button>` : ''
  return `<span class="dp"><span>${esc(t.todos.handedTo(d.to, ago(d.at)))}</span><b>${esc(d.status)}</b><button class="link" data-d="jump" data-id="${id}" data-attempt="${esc(d.attempt ?? '')}">${t.todos.goSee}</button>${tail}</span>`
}

const todoText = () => state.data!.todos.todos.find((x) => x.id === state.dispatch.todoId)?.text ?? ''
const suggested = () => (state.dispatch.kind === 'bot' ? todoText() + t.todos.botSuffix : todoText())

const options = (list: { id: string; name: string }[], picked: string, empty: string) =>
  `<option value="">${empty}</option>${list.map((x) => `<option value="${esc(x.id)}"${x.id === picked ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}`

/** 发出前把交给谁、在哪做、会发生什么写清楚；缺东西就返回空串。 */
function plan(): string {
  const f = state.dispatch
  if (f.kind === 'bot') {
    const bot = choices?.bots.find((b) => b.id === f.botId)
    return bot ? t.todos.botNote(bot.name) : ''
  }
  const project = choices?.projects.find((p) => p.id === f.projectId)
  const agent = choices?.agents.find((a) => a.id === f.agent)
  if (!project || !agent) return ''
  return project.kind === 'git'
    ? t.todos.newWorkspace(project.name, todoText().slice(0, 56), agent.name)
    : t.todos.inPlace(project.name, agent.name, project.path)
}

export function dispatchForm(): string {
  const f = state.dispatch
  if (!choices) return `<div class="hand soft">${esc(failed || t.todos.reading)}<div><button data-d="close">${t.todos.cancel}</button></div></div>`
  const who =
    f.kind === 'bot'
      ? `<select data-d="botId" data-k="d:bot" aria-label="${t.todos.pickBotLabel}">${options(choices.bots, f.botId, t.todos.pickBot)}</select>`
      : `<select data-d="projectId" data-k="d:project" aria-label="${t.todos.pickProjectLabel}">${options(choices.projects, f.projectId, t.todos.pickProject)}</select><select data-d="agent" data-k="d:agent" aria-label="${t.todos.pickAgentLabel}">${options(choices.agents, f.agent, t.todos.pickAgent)}</select>`
  const ready = plan()
  // 点确认时带上看到的待办和对象，后台发现变了就不派。
  const project = f.kind === 'agent' ? choices.projects.find((p) => p.id === f.projectId) : undefined
  const seen = f.kind === 'bot'
    ? { text: todoText(), name: choices.bots.find((b) => b.id === f.botId)?.name }
    : { text: todoText(), name: project?.name, kind: project?.kind, path: project?.path }
  return `<div class="hand"><select data-d="kind" data-k="d:kind" aria-label="${t.todos.kindLabel}"><option value="bot">${t.todos.toBot}</option><option value="agent"${f.kind === 'agent' ? ' selected' : ''}>${t.todos.toAgent}</option></select>${who}
<textarea data-d="content" data-k="d:content" aria-label="${t.todos.contentLabel}">${esc(f.content)}</textarea>
<div class="soft small">${esc(ready || t.todos.pickFirst)}<br>${esc(t.todos.sessionTitle(todoText().slice(0, 56)))}</div>
<div class="rep"><button class="rec" data-d="send" data-seen="${esc(JSON.stringify(seen))}"${ready && f.content.trim() ? '' : ' disabled'}>${t.todos.confirm}</button><button data-d="close">${t.todos.cancel}</button></div></div>`
}

export function bindDispatch(ui: Ui) {
  const attempt = (work: () => Promise<unknown>) => void work().catch((error) => ui.toast(t.shell.failed((error as Error).message)))
  const draw = () => {
    ui.keepView()
    ui.render()
  }
  async function readChoices() {
    failed = ''
    try {
      choices = await request<DispatchOptions>('dispatchOptions')
    } catch (error) {
      failed = t.todos.readFailed((error as Error).message)
    }
    ui.render()
  }
  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('button[data-d]')
    if (!target) return
    const { d, id } = target.dataset
    const f = state.dispatch
    if (d === 'open') {
      // 同一条上次改过、还没派成的内容接着用。
      const kept = f.edited && f.draftFor === id
      Object.assign(f, { todoId: id, draftFor: id, edited: kept })
      if (!kept) f.content = suggested()
      draw()
      void readChoices()
    } else if (d === 'close') {
      Object.assign(f, { todoId: '', draftFor: '' })
      draw()
    } else if (d === 'send') {
      // 按下就先禁用，防连点。
      ;(target as HTMLButtonElement).disabled = true
      const input = {
        todoId: f.todoId,
        content: f.content,
        seen: JSON.parse(target.dataset.seen!),
        target: f.kind === 'bot' ? { kind: 'bot', botId: f.botId } : { kind: 'agent', projectId: f.projectId, agent: f.agent }
      }
      attempt(async () => {
        const { ok, reason } = await request<{ ok: boolean; reason?: string }>('dispatchSubmit', input)
        if (ok) f.todoId = ''
        else {
          ui.toast(reason ?? t.todos.notHanded)
          // 对象可能换过了：重读清单。
          void readChoices()
        }
        ui.keepView()
        await ui.refresh()
      })
    } else if (d === 'undo' || d === 'forget') {
      attempt(async () => {
        const { ok } = await request<{ ok: boolean }>(d === 'undo' ? 'dispatchUndo' : 'dispatchForget', { todoId: id, attempt: target.dataset.attempt })
        ui.toast(ok ? (d === 'undo' ? t.todos.undone : t.todos.cleared) : d === 'undo' ? t.todos.tooLate : t.todos.notCleared)
        await ui.refresh()
      })
    } else if (d === 'jump') {
      attempt(async () => {
        const { message } = await request<{ message: string }>('dispatchJump', { todoId: id, attempt: target.dataset.attempt })
        if (message) ui.toast(message)
      })
    }
  })

  const changed = (event: Event) => {
    const target = event.target as HTMLInputElement
    const key = target.dataset.d as 'kind' | 'botId' | 'projectId' | 'agent' | 'content' | undefined
    if (!key) return
    const f = state.dispatch
    ;(f as any)[key] = target.value
    if (key === 'content') f.edited = true
    else if (key === 'kind' && !f.edited) f.content = suggested()
    draw()
  }
  document.addEventListener('input', (event) => (event.target as HTMLElement).tagName === 'TEXTAREA' && changed(event))
  document.addEventListener('change', (event) => (event.target as HTMLElement).tagName === 'SELECT' && changed(event))
  // 恢复了上次没填完的表单时，调用方再读一次清单。
  return () => (state.dispatch.todoId ? readChoices() : undefined)
}
