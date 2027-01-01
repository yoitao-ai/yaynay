import type { OrcaWorkerApi } from 'orca/worker'
import { createAnswerer, type AnswerRequest } from './answer.ts'
import { createDone } from './board/done.ts'
import { createStarter, type StartRequest } from './board/start.ts'
import { createCache } from './cache/snapshot.ts'
import { createPanelView } from './cache/panel.ts'
import { CliError, run as runOrca, type Run } from './cli.ts'
import { lang, langOf, setLang, systemLocale, t } from './i18n/index.ts'
import { copyText, type Copy } from './platform/clipboard.ts'
import { dataDir } from './platform/paths.ts'
import { createCollector } from './collect.ts'
import { createDispatcher } from './dispatch/dispatcher.ts'
import { tighten } from './files.ts'
import { openAt } from './home.ts'
import { createLook } from './look/store.ts'
import { askClaude, type Ask } from './log/claude.ts'
import { createLogHandlers } from './log/handlers.ts'
import { jumpTo, openCard, openChat, openWindow, type Host } from './jump.ts'
import { openUrl as openWithSystem, type OpenUrl } from './platform/open.ts'
import { createTodos, type TodoChange } from './todos.ts'
import { waitsOwner, type DispatchRequest, type Place, type Snapshot, type Todos } from './types.ts'

const STATUS_EVERY_MS = 60_000
const HINT_MS = 15_000

/** Orca 只收纯 JSON：结果里有一个 undefined 字段，整次请求就失败。 */
const plain = <T>(value: T): any => JSON.parse(JSON.stringify(value))

let stop = () => {}

/** 测试时换掉对外的东西；Orca 只传第一个参数。 */
export type Deps = { run?: Run; ask?: Ask; copy?: Copy; dir?: string; hasClaude?: () => boolean; locale?: string; openUrl?: OpenUrl }

export default function activate(orca: OrcaWorkerApi, deps: Deps = {}) {
  const { run = runOrca, ask = askClaude, copy = copyText, dir = dataDir(), hasClaude, openUrl = openWithSystem } = deps
  const host: Host = (method, params) =>
    orca.host.call(method, params).catch((error) => {
      throw (error as { code?: string }).code === 'capability_denied' ? new Error(t.worker.denied((error as Error).message)) : error
    })
  const collector = createCollector(run, dir)
  const todos = createTodos(dir)
  const look = createLook(dir)
  const cache = createCache(dir)
  let note = ''
  const onDone = (text: string) => {
    note = text
    orca.log(text)
    void refreshStatus()
  }
  const dispatcher = createDispatcher({ run, host, dir, todos, onDone })
  const answerer = createAnswerer({ run, dir, onDone })
  const starter = createStarter({ run, dir, onDone })
  const finished = createDone(run)

  let count: number | null = null
  let hint = ''
  const paint = () => {
    const text = hint || (count ? t.worker.statusNeeds(count) : t.shell.name)
    return host('statusBar.update', { id: 'needs', text: [...text].slice(0, 64).join(''), tooltip: t.shell.name, tone: hint || count ? 'warning' : 'neutral' }).catch((error) => orca.log(error.message))
  }
  async function refreshStatus() {
    const stateOf = await answerer.states().catch(() => null)
    const next = await collector.needsCount((n) => !stateOf || waitsOwner(stateOf(n.uid, n.questionId, n.activityAt).state)).catch(() => null)
    if (next === null) return
    count = next
    await paint()
  }
  const timer = setInterval(() => void refreshStatus(), STATUS_EVERY_MS)
  const log = createLogHandlers({ run, host, dir, ask, copy, hasClaude })
  const system = () => deps.locale ?? systemLocale()
  /** 手动选的优先，其次页面看到的 Orca 语言，再次系统语言。 */
  async function applyLang(locale?: string) {
    const saved = await look.saved()
    if (locale && locale !== saved.locale) await look.seen(locale).catch(() => undefined)
    const next = saved.lang ?? langOf(locale ?? saved.locale ?? system())
    if (next === lang) return
    setLang(next)
    log.forget()
    void paint()
  }
  setLang(langOf(system()))
  void tighten(dir).catch((error) => orca.log(error.message))
  void applyLang().then(refreshStatus)
  for (const [name, handler] of Object.entries(log.requests)) orca.panels.handle(name, async (input) => plain(await handler(input as any)))
  stop = () => {
    clearInterval(timer)
    answerer.dispose()
    starter.dispose()
    dispatcher.dispose()
    log.dispose()
  }

  const open = (place: Place) => openAt(place, run, host, dir)
  orca.commands.register('open', async () => {
    try {
      const message = await open(await look.place())
      // 页面打开后会读到这句话。
      if (message) note = message
    } catch (error) {
      if (!(error instanceof CliError && error.problem === 'noCli')) throw error
      // 页面开不出来，页面里的提示卡就看不到：命令结果和状态栏上说清怎么办。
      hint = t.shell.setup.noCli.title
      void paint()
      return t.worker.cliMissingOpen
    }
  })
  orca.panels.handle('place', async (input) => {
    const place: Place = (input as any).place === 'side' ? 'side' : 'tab'
    await look.setPlace(place)
    return { message: await open(place) }
  })
  const panelView = createPanelView(dir)
  orca.panels.handle('panelLoad', () => panelView.load() as any)
  orca.panels.handle('panelSave', async (input) => (await panelView.save(input), {}))

  let reading: Promise<Snapshot> | null = null
  async function snapshot(): Promise<Snapshot> {
    let sentError = ''
    const asOf = Date.now()
    const [data, stateOf, list] = await Promise.all([
      collector.collect(),
      answerer.states().catch((error) => {
        sentError = t.worker.answersUnreadable(error.message)
        return (_uid: string, _question: string, _activityAt?: number) => ({ state: 'open' as const, sendsIn: 0, answers: [] })
      }),
      todos.read().catch((error): Todos => ({ todos: [], warning: t.worker.todosUnreadable(error.message) }))
    ])
    const needs = data.needs.map((n) => ({ ...n, ...stateOf(n.uid, n.questionId, n.activityAt) }))
    if (!data.errors.length) {
      count = needs.filter((n) => waitsOwner(n.state)).length + data.groups.reduce((a, g) => a + g.tabs.filter((t) => t.ask).length, 0)
      void paint()
    }
    // 缺命令行这类问题每一项都会报错，页面只说一次原因。
    const errors = [...(data.problem ? [] : data.errors), ...(sentError ? [sentError] : [])]
    const dispatches = await dispatcher.views(collector.trees()).catch((error) => {
      errors.push(t.worker.dispatchUnreadable(error.message))
      return {}
    })
    const painted = await look.paint(data.groups, !data.errors.length).catch((error) => {
      errors.push(t.worker.colorsFailed(error.message))
      return look.fallback(data.groups)
    })
    // 已经离开「计划中」的，通知记录作废。
    const moved = data.groups.flatMap((g) => [...(g.items.in_progress ?? []), ...(g.items.waiting ?? [])].map((i) => i.uid))
    // 没读全时手里是上一次的清单，不能拿它清记录。
    const starts = await starter.views(data.missed ? [] : [...moved, ...data.needs.map((n) => n.uid)], asOf).catch((error) => {
      errors.push(t.worker.startsFailed(error.message))
      return {}
    })
    // 没读全的不存，免得下次打开先看到缺一块的。
    if (data.groups.length && !data.missed) void cache.write({ groups: data.groups, needs: data.needs, dispatches })
    return { now: Date.now(), look: painted, groups: data.groups, needs, todos: list, dispatches, starts, errors, problem: data.problem }
  }

  async function cached(): Promise<Snapshot | null> {
    const saved = await cache.read()
    if (!saved) return null
    const [stateOf, list, painted, starts] = await Promise.all([answerer.states(), todos.read(), look.paint(saved.groups, false), starter.views()])
    const needs = saved.needs.map((n) => ({ ...n, ...stateOf(n.uid, n.questionId, n.activityAt) }))
    return { ...saved, needs, look: painted, todos: list, starts, now: Date.now(), stale: true, errors: [] }
  }

  /** 按上次读到的找不到时，等正在进行的这次读完再找一次（刚打开就点旧数据）。 */
  async function found<T>(look: () => T | undefined): Promise<T | undefined> {
    return look() ?? (await reading?.catch(() => undefined), look())
  }

  // 旧数据读不出来就当没有，照常等新的。
  orca.panels.handle('cached', () => cached().then(plain, () => null))
  orca.panels.handle('remoteSettled', async () => (await collector.settled(), {}))
  orca.panels.handle('lang', async (input) => {
    await look.setLang((input as any)?.lang)
    await applyLang()
    return {}
  })
  orca.panels.handle('snapshot', async (input) => {
    await applyLang(typeof (input as any)?.locale === 'string' ? (input as any).locale : undefined)
    reading ??= snapshot().finally(() => (reading = null))
    const result = plain({ ...(await reading), note })
    note = ''
    return result
  })
  orca.panels.handle('theme', async (input) => ({ theme: (await look.setTheme((input as any).theme)).theme }))
  orca.panels.handle('openGroup', async (input) => {
    const place = await found(() => collector.place(String((input as any).key)))
    if (!place) throw new Error(t.worker.cantOpenGroup)
    await openWindow(run, place)
    return {}
  })
  orca.panels.handle('answer', (input) => answerer.submit(input as unknown as AnswerRequest))
  orca.panels.handle('undo', (input) => {
    const { uid, questionId } = input as { uid: string; questionId: string }
    return { ok: answerer.undo(uid, questionId) }
  })
  orca.panels.handle('openInOrca', async (input) => ({ message: await openCard(run, openUrl, String((input as any).uid), Number((input as any).number), orca.log) }))
  orca.panels.handle('start', (input) => starter.submit(input as unknown as StartRequest))
  orca.panels.handle('startUndo', (input) => ({ ok: starter.undo(String((input as any).uid)) }))
  orca.panels.handle('doneItems', async () => plain(await finished.read(await collector.bots())))
  orca.panels.handle('board', async (input) => plain({ board: (await look.setBoard(input)).board }))
  orca.panels.handle('dispatchOptions', () => dispatcher.choices() as any)
  orca.panels.handle('dispatchSubmit', (input) => dispatcher.submit(input as unknown as DispatchRequest))
  orca.panels.handle('dispatchUndo', (input) => ({ ok: dispatcher.undo(String((input as any).todoId)) }))
  orca.panels.handle('dispatchForget', async (input) => ({ ok: await dispatcher.forget(String((input as any).todoId), String((input as any).attempt ?? '')) }))
  orca.panels.handle('dispatchJump', (input) => dispatcher.jump(String((input as any).todoId), String((input as any).attempt ?? ''), collector.trees()))
  orca.panels.handle('todo', (input) => todos.change(input as unknown as TodoChange) as any)
  orca.panels.handle('jump', async (input) => {
    const target = await found(() => collector.target(String((input as any).tab)))
    if (!target) throw new Error(t.worker.tabGone)
    const message = await jumpTo(run, host, target)
    if (message) {
      // 页面已经被切走，提示挂在状态栏上。
      hint = message
      void paint()
      setTimeout(() => {
        hint = ''
        void paint()
      }, HINT_MS)
    }
    return { message }
  })
  orca.panels.handle('window', async (input) => {
    const target = await found(() => collector.target(String((input as any).tab)))
    if (!target) throw new Error(t.worker.tabGone)
    await openWindow(run, target)
    return {}
  })
  orca.panels.handle('openItem', async (input) => {
    const { uid, key } = input as { uid: string; key: string }
    const botId = String(key).replace(/^bot:/, '')
    const chat = finished.chat(uid) ?? (await found(() => collector.itemChat(uid)))
    if (chat) {
      await openChat(run, chat.chatId, chat.botId).catch((error) => {
        throw new Error(t.worker.chatGone(error.message))
      })
      return { message: '' }
    }
    const home = ((await run(['bot', 'chats', '--bot', botId])).chats as any[]).find((c) => c.home)
    if (!home) return { message: t.worker.noItemChat }
    await openChat(run, home.id, botId)
    return { message: t.worker.openedHome }
  })
  orca.panels.handle('chat', async (input) => {
    const chat = await found(() => collector.itemChat(String((input as any).uid)))
    if (!chat) throw new Error(t.worker.cantOpenChat)
    await openChat(run, chat.chatId, chat.botId)
    return {}
  })
}

export function deactivate() {
  stop()
}
