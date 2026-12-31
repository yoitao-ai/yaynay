// 把命令行数据整理成页面数据（纯函数，不读写任何东西）。会话内容都当普通文本。
import { t } from './i18n/index.ts'
import { headless, unheaded } from './look/text.ts'
import type { Decision, Group, ItemStatus, Tab } from './types.ts'

/** 看板卡片上事项标题最多几个字；只用来显示。 */
export const ITEM_TITLE = 52
/** 确认和核对用完整标题，只把空白并起来。 */
export const fullTitle = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim()

export function clean(value: unknown, max: number): string {
  const text = String(value ?? '')
    .replace(/─+[^─]*─+/g, ' ')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`#>|]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  const chars = [...text]
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : text
}

// 没有信息量的标题：空、内部 id、终端默认名、agent 名。
const MEANINGLESS = /^(orcaTabId:.*|terminal( \d+)?|claude( code)?|codex|antigravity|agy|new (chat|session)|untitled)?$/i

export function tabTitle(agent: any, tidy = (text: string) => text): string {
  const named = [agent.displayName, agent.conversationName, agent.taskTitle]
    .map(unheaded)
    .find((t) => !MEANINGLESS.test(t))
  const prompt = unheaded(String(agent.prompt ?? '').replace(/^.*?Subject:\s*/s, ''))
  return clean(tidy(named ?? ''), 46) || clean(tidy(prompt), 46) || clean(tidy(String(agent.lastAssistantMessage ?? '')), 30) || t.shell.untitled
}

/** 跳转需要的东西只留在 worker 里，页面只回传标签 id。 */
export type JumpTarget = { title: string; workspaceId: string; chatId: string; botId: string; terminal: string }

export type BotData = {
  id: string
  name: string
  specialty: string
  server: string
  items: any[]
  chats: any[]
  error: string
  unread?: boolean
}

// 「停下等人」只认 Orca 给的状态；是问还是要授权只看它给的工具名，不看文字内容。
const QUESTION_TOOLS = ['AskUserQuestion', 'request_user_input']

export function askOf(agent: any): Tab['ask'] {
  if (agent.state !== 'blocked' && agent.state !== 'waiting') return ''
  const tool = String(agent.toolName ?? '')
  return !tool ? 'act' : QUESTION_TOOLS.includes(tool) ? 'answer' : 'approve'
}

// 定时任务会话的标题以「run 序号」结尾。
export const isRun = (title: unknown) => / run \d+$/.test(String(title ?? ''))

const OPEN_STATUSES: ItemStatus[] = ['in_progress', 'waiting', 'planned']

export function buildGroups(worktrees: any[], bots: BotData[]) {
  const groups = new Map<string, Group>()
  const targets = new Map<string, JumpTarget>()
  // bot 或项目自己开在哪：单页的「打开」用。
  const places = new Map<string, { botId: string; workspaceId: string }>()
  const make = (key: string, kind: Group['kind'], name: string): Group => {
    let group = groups.get(key)
    if (!group) {
      group = { key, kind, name, spec: '', server: '', last: 0, tabs: [], auto: 0, items: {}, error: '' }
      groups.set(key, group)
    }
    return group
  }
  const working = new Set(worktrees.flatMap((w) => w.agents ?? []).filter((a) => a.state === 'working').map((a) => a.orcaSessionId).filter(Boolean))
  const localBots = new Map(bots.filter((b) => !b.server).map((b) => [b.name, b]))

  for (const bot of bots) {
    if (!bot.server) places.set(`bot:${bot.id}`, { botId: bot.id, workspaceId: '' })
    const group = make(`bot:${bot.id}`, 'bot', bot.name)
    group.spec = clean(bot.specialty, 60)
    group.server = bot.server
    group.error = bot.error
    group.unread = bot.unread
    group.auto = bot.chats.filter((c) => isRun(c.title)).length
    group.last = Math.max(0, ...bot.chats.map((c) => c.lastActivityAt || 0), ...bot.items.map((i) => i.lastActivityAt || 0))
    for (const item of bot.items) {
      const status = item.status as ItemStatus
      if (!OPEN_STATUSES.includes(status)) continue
      ;(group.items[status] ??= []).push({
        uid: String(item.uid ?? ''),
        n: item.number,
        title: clean(item.title, ITEM_TITLE),
        full: fullTitle(item.title),
        wait: clean(item.wait?.text, 60),
        at: item.lastActivityAt ?? item.updatedAt ?? 0,
        live: !bot.server && working.has(item.chat?.id)
      })
    }
  }

  for (const tree of worktrees) {
    const bot = tree.bot ? localBots.get(tree.bot) : undefined
    const group = bot ? make(`bot:${bot.id}`, 'bot', bot.name) : make(`proj:${tree.repo || tree.displayName}`, 'proj', tree.repo || tree.displayName)
    if (!bot && (!places.has(group.key) || (tree.lastActivityAt || 0) > group.last)) places.set(group.key, { botId: '', workspaceId: tree.worktreeId })
    group.last = Math.max(group.last, tree.lastActivityAt || 0)
    const chats = new Map((bot?.chats ?? []).map((c) => [c.id, c]))
    for (const agent of tree.agents ?? []) {
      const chat = chats.get(agent.orcaSessionId)
      const tab: Tab = {
        id: agent.paneKey,
        title: tabTitle(agent, headless),
        state: agent.state,
        at: agent.updatedAt || agent.stateStartedAt || 0,
        say: clean(agent.lastAssistantMessage, 110),
        where: tree.botHome ? '' : clean(tree.displayName, 34),
        agent: agent.agentType ?? '',
        main: Boolean(chat?.home) || tabTitle(agent) === group.name,
        auto: isRun(chat?.title ?? agent.conversationName),
        ask: askOf(agent)
      }
      group.tabs.push(tab)
      targets.set(tab.id, {
        title: tab.title,
        workspaceId: tree.worktreeId,
        chatId: chat?.id ?? '',
        botId: chat ? bot!.id : '',
        terminal: String(agent.address ?? '').startsWith('term_') ? agent.address : ''
      })
    }
  }

  const list = [...groups.values()].sort((a, b) => b.last - a.last)
  for (const group of list) {
    group.tabs.sort((a, b) => Number(b.state === 'working') - Number(a.state === 'working') || b.at - a.at)
  }
  return { groups: list, targets, places }
}

// bot 写来的文字限长：正常的问题和选项远到不了这些上限。
const cap = (value: unknown, max: number) => String(value ?? '').slice(0, max)

export function decisionsOf(question: any): Decision[] {
  return (question?.decisions ?? []).slice(0, 10).map((d: any) => ({
    question: cap(d.question, 500),
    multi: Boolean(d.multi),
    replies: (d.replies ?? []).slice(0, 12).map((r: any) => ({
      label: cap(r.label, 300),
      detail: cap(r.detail, 500),
      recommended: Boolean(r.recommended)
    }))
  }))
}
