// 把「我的事项」交给 bot 或 Agent。只有主人确认才派：4 秒后发（可撤销），
// 一条事项只派一次，先记账再派，记录在 dispatch.json。
import { join } from 'node:path'
import { CliError, value, type Run } from '../cli.ts'
import { alive, locked, readRecords, writeJson } from '../files.ts'
import { t } from '../i18n/index.ts'
import { normal, samePath } from '../platform/paths.ts'
import { receipt, SENDER } from '../send/once.ts'
import { openChat, jumpTo, type Host } from '../jump.ts'
import { clean } from '../shape.ts'
import type { createTodos } from '../todos.ts'
import type { DispatchOptions, DispatchRequest, DispatchView } from '../types.ts'
import { agentStatus, botStatus } from './status.ts'

const UNDO_MS = 4000
/** 新开的会话要过一会儿才出现在列表里。 */
const STARTING_MS = 120_000

export type DispatchRecord = {
  todoId: string
  title: string
  at: number
  to: string
  kind: 'bot' | 'agent'
  state: 'sending' | 'sent' | 'unknown'
  /** 这一次派发的编号；清记录时必须对得上。 */
  attempt?: string
  /** 只在 sending 时有意义：正在交的那个进程。 */
  pid?: number
  botId?: string
  chatId?: string
  itemUid?: string
  workspaceId?: string
  path?: string
  terminalId?: string
  sessionId?: string
  /** 工作区是这次新开的，里面唯一的会话就是它。 */
  created?: boolean
  named?: boolean
  /** 工作区建好了，但 Agent 没启动起来。 */
  noAgent?: boolean
}

const bare = (path?: string) => normal(path)

const valid = (r: any) => typeof r.todoId === 'string' && typeof r.title === 'string' && typeof r.to === 'string' && typeof r.at === 'number' && ['bot', 'agent'].includes(r.kind) && ['sending', 'sent', 'unknown'].includes(r.state)

/** 本进程里正在交的尝试。 */
const sending = new Set<string>()
/** 正在交的记录不能清。持有进程没了，才算「无法确认」。 */
const inFlight = (r: DispatchRecord) => r.state === 'sending' && r.pid !== undefined && (r.pid === process.pid ? sending.has(r.attempt!) : alive(r.pid))

export function createDispatcher(options: { run: Run; host: Host; dir: string; todos: ReturnType<typeof createTodos>; onDone?: (note: string) => void; delayMs?: number }) {
  const { run, host, dir, todos, onDone = () => {}, delayMs = UNDO_MS } = options
  const file = join(dir, 'dispatch.json')
  const pending = new Map<string, { timer?: ReturnType<typeof setTimeout>; due: number; to: string }>()

  const load = () => readRecords<DispatchRecord>(file, valid)

  /** 读、改、写锁在一起。claim：已经有记录就不写；否则只改同一次尝试的记录。chat：这个对话被别的记录认走了就不写。 */
  const save = (todoId: string, record: DispatchRecord | null, claim = false, chat = false) =>
    locked(file, async () => {
      const all = await load()
      if (claim && all[todoId]) return false
      if (chat && Object.values(all).some((r) => r.chatId === record!.chatId)) return false
      // 记录清掉了、或换成另一次尝试的：不写回去。
      if (record && !claim && (!all[todoId] || all[todoId].attempt !== record.attempt)) return false
      if (record) all[todoId] = record
      else delete all[todoId]
      await writeJson(file, all)
      return true
    })

  async function choices(): Promise<DispatchOptions> {
    const [bots, projects, agents] = await Promise.all([
      run(['bot', 'list']),
      host('project.list'),
      run(['agent', 'installed'])
    ])
    return {
      bots: (bots.bots as any[]).filter((b) => !b.server).map((b) => ({ id: b.id, name: b.name })),
      projects: (projects.projects as any[])
        .filter((p) => (!p.hostId || p.hostId === 'local') && !p.hidden && bare(p.path) !== bare(dir))
        .map((p) => ({ id: p.id, name: p.name, kind: p.kind, path: p.path })),
      agents: (agents.agents as any[]).map((a) => ({ id: a.id, name: a.name }))
    }
  }

  /** 按现在的清单核对对象，页面传来的名字一律不信。 */
  async function resolve({ target }: DispatchRequest) {
    const all = await choices()
    if (target.kind === 'bot') {
      const bot = all.bots.find((b) => b.id === target.botId)
      return bot && { kind: 'bot' as const, bot, to: bot.name }
    }
    const project = all.projects.find((p) => p.id === target.projectId)
    const agent = all.agents.find((a) => a.id === target.agent)
    return project && agent && { kind: 'agent' as const, project, agent, to: t.worker.agentIn(project.name, agent.name) }
  }

  async function launch(record: DispatchRecord, found: Found, content: string, lastLook: () => Promise<unknown>) {
    if (found.kind === 'bot') {
      record.botId = found.bot.id
      await save(record.todoId, record)
      await lastLook()
      // handoff 才会叫醒对方；--chat new 让这件事单独一个会话，之后靠它认事项。
      const result = await run(
        ['orchestration', 'send', '--from', SENDER, '--to', `bot:${found.bot.id}`, '--type', 'handoff', '--chat', 'new', '--subject', value(record.title), '--body', value(content)],
        60_000
      )
      const got = receipt(result)
      if (got === 'recorded') throw new CliError(t.worker.onlyRecorded, false)
      if (got === 'unknown') throw new CliError(t.worker.maybeSent, true)
      record.chatId = String(result.chatId ?? result.message?.chatId ?? '') || undefined
      return
    }
    const { project, agent } = found
    const spaces = async () => ((await host('workspace.list')).workspaces ?? []) as any[]
    if (project.kind === 'git') {
      // 这是插件唯一建工作区的地方，只建不删，也不碰已有的。
      await lastLook()
      try {
        const made = await host('workspace.create', { projectId: project.id, name: record.title, agent: agent.id, prompt: content })
        Object.assign(record, { workspaceId: made.workspaceId, terminalId: made.terminalId, created: true })
      } catch (error) {
        // 工作区建好、Agent 没启动时，Orca 在错误里给出它的编号。只认这个编号，不靠猜。
        const id = /; the workspace was created: (.+)$/.exec((error as Error).message)?.[1]?.trim()
        if (!id) throw error
        const space = (await spaces().catch(() => [])).find((w) => w.id === id)
        Object.assign(record, { workspaceId: id, path: space?.path, created: true, noAgent: true })
        return
      }
    } else {
      const space = (await spaces()).find((w) => bare(w.path) === bare(project.path))
      if (!space) throw new CliError(t.worker.noSpace(project.name), false)
      record.workspaceId = space.id
      await lastLook()
      const made = await host('agent.launch', { workspaceId: space.id, agent: agent.id, prompt: content })
      record.terminalId = made.terminalId
    }
    // 派出去已经成功，后面查路径、改标题失败都不算派发失败。
    record.path = (await spaces().catch(() => [] as any[])).find((w) => w.id === record.workspaceId)?.path
    if (record.terminalId) await rename(record, record.terminalId)
  }

  const rename = (record: DispatchRecord, terminal: string) =>
    run(['terminal', 'rename', '--terminal', terminal, '--title', value(record.title)]).then(
      () => void (record.named = true),
      () => undefined
    )

  type Found = NonNullable<Awaited<ReturnType<typeof resolve>>>

  /** 现在的待办还是确认时看到的那一版、对象还是那个名字才给过，否则抛出原因（一定没发出去）。 */
  async function unchanged(request: DispatchRequest, found: Found) {
    const todo = (await todos.read()).todos.find((x) => x.id === request.todoId)
    if (!todo || todo.done) throw new CliError(t.worker.todoGone, false)
    const now = found.kind === 'bot' ? [todo.text, found.bot.name] : [todo.text, found.project.name, found.project.kind, found.project.path]
    const seen = found.kind === 'bot' ? [request.seen?.text, request.seen?.name] : [request.seen?.text, request.seen?.name, request.seen?.kind, request.seen?.path]
    if (JSON.stringify(now) !== JSON.stringify(seen)) throw new CliError(t.worker.changedHandOff, false)
    return todo
  }

  /** 查对象可能很慢，待办放在查完之后读。 */
  async function confirmed(request: DispatchRequest) {
    const found = await resolve(request)
    if (!found) throw new Error(t.worker.targetGone)
    return { found, todo: await unchanged(request, found) }
  }

  async function deliver(request: DispatchRequest, content: string): Promise<string> {
    const { todoId } = request
    if ((await load())[todoId]) return t.worker.dispatched
    const { todo, found } = await confirmed(request)
    const attempt = Math.random().toString(36).slice(2, 10)
    const record: DispatchRecord = { todoId, title: clean(todo.text, 56), at: Date.now(), to: found.to, kind: found.kind, state: 'sending', attempt, pid: process.pid }
    sending.add(attempt)
    try {
      if (!(await save(todoId, record, true))) return t.worker.dispatched
      try {
        // 查对象和占位都要时间：紧挨着发送或启动之前再看一眼待办。
        await launch(record, found, content, () => unchanged(request, found))
      } catch (error) {
        const { message, code, ran, data } = error as Error & { code?: string; ran?: boolean; data?: { effectsApplied?: boolean } }
        // 明确没做成的才清掉记录，让主人能再派；其余一律当作可能已经派出。有「做过了」的证据时不看别的。
        const nothingSent =
          ran !== true && data?.effectsApplied !== true &&
          (ran === false || ['invalid_params', 'not_permitted', 'not_found'].includes(code ?? '') || /needs a decision|does not have the .* capability/.test(message))
        if (nothingSent) {
          await save(todoId, null)
          return t.worker.notDispatched(clean(message, 160))
        }
        await save(todoId, { ...record, state: 'unknown' })
        return t.worker.maybeDispatched(found.to, clean(message, 120))
      }
      // 派出去了但没记下：记录停在「正在交」，从 sending 里去掉后显示为待核对。
      const saved = await save(todoId, { ...record, state: 'sent' }).then(() => true, () => false)
      if (!saved) return t.worker.maybeDispatched(found.to, '')
      if (record.noAgent) return t.worker.noAgent(record.path ?? '')
      return found.kind === 'bot' ? t.worker.sentToBot(found.to) : t.worker.handed(found.to)
    } finally {
      sending.delete(attempt)
    }
  }

  const agentsIn = (record: DispatchRecord, trees: any[]) => {
    const tree = trees.find((w) => w.worktreeId === record.workspaceId || (record.path && bare(w.path) === bare(record.path)))
    const agents: any[] = tree?.agents ?? []
    // 只认接口给过的编号：工作区里「只有一个会话」不代表就是它。
    const agent =
      agents.find((a) => record.sessionId && a.orcaSessionId === record.sessionId) ??
      agents.find((a) => record.terminalId && a.address === record.terminalId)
    return { tree, agent }
  }

  async function botView(record: DispatchRecord, trees: any[]): Promise<string> {
    let chats: any[] | undefined
    const listChats = async () => (chats ??= (await run(['bot', 'chats', '--bot', record.botId!, '--all'])).chats as any[])
    if (!record.chatId) {
      // 回执里没带会话 id 时，按标题找新开的那个会话。
      // Orca 给标题加了发件方前缀；标题太长还可能被它截短。
      // 标题是截短过的：别的派发认过的不算，剩下不止一个就不猜。
      const taken = new Set(Object.values(await load()).map((r) => r.chatId))
      const matches = (await listChats()).filter((c) => {
        const title = String(c.title ?? '')
        const rest = title.startsWith(`${SENDER}: `) ? clean(title.slice(SENDER.length + 2), 56).replace(/…$/, '') : ''
        return !c.home && !taken.has(c.id) && rest.length > 0 && (rest === record.title || (rest.length >= 20 && record.title.startsWith(rest)))
      })
      const [chat] = matches.length === 1 ? matches : []
      if (!chat) return Date.now() - record.at < STARTING_MS ? t.worker.waitingChat : t.worker.noChat
      record.chatId = chat.id
      if (!(await save(record.todoId, record, false, true))) return t.worker.waitingChat
    }
    const items = (await run(['bot', 'item', 'list', '--bot', record.botId!, '--chat', record.chatId!, '--all'])).items as any[]
    const item = items.find((i) => i.uid === record.itemUid) ?? items.at(-1)
    if (item && item.uid !== record.itemUid) {
      record.itemUid = item.uid
      await save(record.todoId, record)
    }
    const agent = trees.flatMap((w) => w.agents ?? []).find((a) => a.orcaSessionId === record.chatId)
    const status = botStatus(item, agent?.state, Boolean(agent) || item?.status === 'done' || (await listChats()).some((c) => c.id === record.chatId))
    return !item && status !== t.worker.status.finished ? t.worker.noItemYet(status) : status
  }

  async function agentView(record: DispatchRecord, trees: any[]): Promise<string> {
    const { tree, agent } = agentsIn(record, trees)
    const where = record.created && record.path ? t.worker.inSpace(record.path) : ''
    if (!agent && record.noAgent) return tree ? t.worker.spaceNoAgent(where) : agentStatus(undefined, false)
    if (!record.terminalId && !record.sessionId) return tree ? `${t.worker.status.unverified}${where}` : t.worker.status.spaceGone
    if (!agent && !record.sessionId && Date.now() - record.at < STARTING_MS) return t.worker.starting
    if (agent) {
      const changed = agent.orcaSessionId && agent.orcaSessionId !== record.sessionId
      if (changed) record.sessionId = agent.orcaSessionId
      const unnamed = !record.named && agent.address === record.terminalId && String(agent.address ?? '').startsWith('term_')
      if (unnamed) await rename(record, agent.address)
      if (changed || (unnamed && record.named)) await save(record.todoId, record)
    }
    return `${agentStatus(agent?.state, Boolean(tree))}${!agent && tree ? where : ''}`
  }

  return {
    choices,

    async submit(request: DispatchRequest): Promise<{ ok: boolean; reason?: string }> {
      const todoId = String(request?.todoId ?? '')
      const content = String(request?.content ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim()
      if (!content) return { ok: false, reason: t.worker.empty }
      if (content.length > 4000) return { ok: false, reason: t.worker.tooLong }
      if (pending.has(todoId)) return { ok: false, reason: t.worker.dispatching }
      // 先占位，连点的第二下在这里就挡住。
      const slot: { due: number; to: string; timer?: ReturnType<typeof setTimeout> } = { due: Date.now() + delayMs, to: '' }
      pending.set(todoId, slot)
      try {
        if ((await load())[todoId]) throw new Error(t.worker.dispatched)
        slot.to = (await confirmed({ ...request, todoId })).found.to
      } catch (error) {
        pending.delete(todoId)
        return { ok: false, reason: (error as Error).message }
      }
      slot.due = Date.now() + delayMs
      slot.timer = setTimeout(() => {
        slot.due = 0
        deliver({ ...request, todoId }, content)
          .catch((error) => t.worker.notDispatched(error.message))
          .then((note) => {
            pending.delete(todoId)
            onDone(note)
          })
      }, delayMs)
      return { ok: true }
    },

    undo(todoId: string): boolean {
      const slot = pending.get(todoId)
      if (!slot?.timer || Date.now() >= slot.due) return false
      clearTimeout(slot.timer)
      pending.delete(todoId)
      return true
    },

    /** 只有「不确定」的记录能清：主人核对过确实没派出去。状态和尝试编号在锁里核对。 */
    forget: (todoId: string, attempt: string): Promise<boolean> =>
      locked(file, async () => {
        const all = await load()
        const record = all[todoId]
        if (pending.has(todoId) || !record || (record.attempt ?? '') !== attempt || record.state === 'sent' || inFlight(record)) return false
        delete all[todoId]
        await writeJson(file, all)
        return true
      }),

    async views(trees: any[]): Promise<Record<string, DispatchView>> {
      const views: Record<string, DispatchView> = {}
      await Promise.all(
        Object.values(await load()).map(async (record) => {
          const phase = record.state === 'sent' ? 'sent' : inFlight(record) ? 'sending' : 'unknown'
          const status = phase === 'sending'
            ? ''
            : phase === 'unknown'
              ? t.worker.unsure
              : await (record.kind === 'bot' ? botView(record, trees) : agentView(record, trees)).catch(() => t.worker.statusFailed)
          views[record.todoId] = { to: record.to, at: record.at, status, phase, sendsIn: 0, attempt: record.attempt ?? '' }
        })
      )
      for (const [todoId, slot] of pending) {
        views[todoId] = { to: slot.to, at: 0, status: '', phase: 'pending', sendsIn: Math.max(0, slot.due - Date.now()) }
      }
      return views
    },

    async jump(todoId: string, attempt: string, trees: any[]): Promise<{ message: string }> {
      const record = (await load())[todoId]
      if (!record || (record.attempt ?? '') !== attempt) throw new Error(t.worker.noRecord)
      if (record.kind === 'bot') {
        if (!record.chatId) throw new Error(t.worker.chatNotFound)
        await openChat(run, record.chatId, record.botId!)
        return { message: '' }
      }
      const { tree, agent } = agentsIn(record, trees)
      if (!tree) throw new Error(t.worker.spaceGone)
      if (!agent) {
        await host('workspace.open', { workspaceId: tree.worktreeId })
        return { message: t.worker.openedSpace }
      }
      const terminal = String(agent.address ?? '').startsWith('term_') ? agent.address : ''
      return { message: await jumpTo(run, host, { title: record.title, workspaceId: tree.worktreeId, chatId: '', botId: '', terminal }) }
    },

    dispose() {
      for (const slot of pending.values()) clearTimeout(slot.timer)
      pending.clear()
    }
  }
}
