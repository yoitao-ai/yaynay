// 页面与 worker 之间传递的数据结构。
import type { Problem } from './cli.ts'
import type { Lang } from './i18n/index.ts'
export type ItemStatus = 'in_progress' | 'waiting' | 'planned'

export type Tab = {
  id: string
  title: string
  state: 'working' | 'done' | string
  at: number
  say: string
  where: string
  agent: string
  main: boolean
  /** 定时任务开出来的会话：卡片默认不列出来。 */
  auto: boolean
  /** 停下来等主人：回答问题、授权，或 Orca 没说是哪种（act）。 */
  ask: 'answer' | 'approve' | 'act' | ''
}

export type Item = {
  uid: string
  n: number
  title: string
  /** 完整标题：确认框显示它，发之前按它核对。 */
  full?: string
  wait: string
  /** 最近一次动静。 */
  at: number
  /** 它的对话里正有会话在跑。 */
  live: boolean
}

/** 看板「已完成」里 bot 的一行。 */
export type DoneItem = { uid: string; title: string; groupKey: string; at: number }

/** 「叫它开始做」发到哪一步了。 */
export type StartView = { phase: 'pending' | 'sent' | 'unknown' | 'failed'; at: number; sendsIn: number; note: string }

/** 只给看板用：旧版本读到会原样留着。 */
export type TodoBoard = { doing?: number; doneAt?: number }

export type Group = {
  key: string
  kind: 'bot' | 'proj'
  name: string
  spec: string
  /** 配对电脑的名字；本机为空。 */
  server: string
  last: number
  tabs: Tab[]
  auto: number
  /** 配对电脑的事项这次打开后还没读到过。 */
  unread?: boolean
  items: Partial<Record<ItemStatus, Item[]>>
  error: string
}

export type Reply = { label: string; detail: string; recommended: boolean }
export type Decision = { question: string; multi: boolean; replies: Reply[] }

export type Need = {
  /** 事项 uid；答复、撤销都按它认。 */
  uid: string
  number: number
  questionId: string
  groupKey: string
  bot: string
  server: string
  title: string
  gist: string
  at: number
  partial: boolean
  decisions: Decision[]
  /** 事项最近一次动静：发出答复之后又动过，说明 bot 看到了却没认。 */
  activityAt?: number
  /** unheard：发出去了，但 bot 还没认。 */
  state: 'open' | 'pending' | 'sent' | 'unheard' | 'unknown'
  /** pending 时：几毫秒后发出。 */
  sendsIn: number
  answers: string[]
}

/** 还要主人出面的：页面、状态栏、看板和分组的数都只认它。 */
export const waitsOwner = (state: Need['state']) => state === 'open' || state === 'unheard' || state === 'unknown'

export type Todo = { id: string; text: string; done: boolean; link: string; at: number; board?: TodoBoard }
/** changed：页面上看到的那条和现在的对不上，这次没改。 */
export type Todos = { todos: Todo[]; warning: string; changed?: boolean }

/** 按钮画出来时这条待办的样子；改、删前比一下。 */
export const todoStamp = (x: Pick<Todo, 'text' | 'link' | 'done' | 'board'>) => JSON.stringify([x.text, x.link, x.done, x.board?.doing ?? 0, x.board?.doneAt ?? 0])

export type DispatchTarget = { kind: 'bot'; botId: string } | { kind: 'agent'; projectId: string; agent: string }
/** 确认时看到的：待办文字、对象名字；Agent 还有项目的种类和路径。 */
export type DispatchSeen = { text: string; name: string; kind?: string; path?: string }
export type DispatchRequest = { todoId: string; target: DispatchTarget; content: string; seen: DispatchSeen }
export type DispatchOptions = {
  bots: { id: string; name: string }[]
  projects: { id: string; name: string; kind: 'git' | 'folder'; path: string }[]
  agents: { id: string; name: string }[]
}
/** sending：有进程正在交，不能清；unknown：不确定，主人核对后可以按尝试编号清掉。 */
export type DispatchView = { to: string; at: number; status: string; phase: 'pending' | 'sending' | 'sent' | 'unknown'; sendsIn: number; attempt?: string }

export type Theme = 'dark' | 'light'
export type Column = 'todo' | 'doing' | 'done'
/** 事项页怎么看；看板的显示选择。 */
export type BoardPrefs = { view: 'list' | 'board'; hidden: Column[]; wait: 'fold' | 'col' | 'off' }
/** 颜色是 PAL 的下标。 */
/** 从状态栏和命令打开时开在哪：工作区的整页，或右侧栏面板。 */
export type Place = 'tab' | 'side'
export type Look = { place?: Place; board?: BoardPrefs; lang?: Lang; locale?: string; theme: Theme; groups: Record<string, number>; tabs: Record<string, number> }

export type Snapshot = {
  /** 上次存下的数据，新的还在读。 */
  stale?: boolean
  look: Look
  now: number
  groups: Group[]
  needs: Need[]
  todos: Todos
  /** 事项 id → 交给了谁、现在怎样。 */
  dispatches: Record<string, DispatchView>
  /** 事项 uid → 通知开始做的进度。 */
  starts?: Record<string, StartView>
  errors: string[]
  /** 缺东西导致整块读不到：页面单独说明。 */
  problem?: Problem
}
