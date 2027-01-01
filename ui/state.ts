// 页面状态和小工具。
import { t, type Lang } from '../src/i18n/index.ts'
import { waitsOwner, type BoardPrefs, type DoneItem, type Group, type Need, type Snapshot, type Tab, type Theme } from '../src/types.ts'

export type Draft = { step: number; answers: string[]; picked: string[]; text: string; sent?: string }
export type View = 'home' | 'items' | 'tabs' | 'log' | 'group'

export const state = {
  data: null as Snapshot | null,
  /** 主人手动选的语言；空 = 跟随 Orca。 */
  lang: '' as Lang | '',
  langClicks: 0,
  /** 正在看示例：所有请求都走页面里的假后台。 */
  sample: false,
  view: 'home' as View,
  /** 单页看的是哪个 bot 或项目。 */
  group: '',
  theme: 'dark' as Theme,
  themeClicks: 0,
  /** 开在右侧栏面板里（false：工作区里的整页）。 */
  panel: false,
  /** 当前这件钉住不换，免得刷新来了新事项打断正在写的回答。 */
  pin: '',
  /** 「先放一放」和点到前面的顺序：只影响界面。 */
  rank: {} as Record<string, number>,
  /** 日志视图：选的日期（空 = 今天）、bot/项目、总结范围。 */
  logDate: '',
  logGroup: '',
  logScope: 'day' as 'day' | 'week',
  query: '',
  open: new Set<string>(),
  drafts: {} as Record<string, Draft>,
  todoText: '',
  todoLink: '',
  /** 正在填的「交给…」；todoId 为空表示没打开。edited：主人改过内容就不再自动换。 */
  dispatch: { todoId: '', kind: 'bot' as 'bot' | 'agent', botId: '', projectId: '', agent: '', content: '', edited: false, draftFor: '' },
  editing: '',
  /** 正在存的待办输入框。 */
  saving: new Set<string>(),
  editText: '',
  editLink: '',
  /** 开始改的时候那条的样子（todoStamp）。 */
  editWas: '',
  /** 事项页的看法和显示选择，跟深浅一样存在 look.json。 */
  board: { view: 'list', hidden: [], wait: 'fold' } as BoardPrefs,
  boardClicks: 0,
  /** 看板上看谁的；每次打开回到全部，不记住。 */
  who: 'all' as 'all' | 'me' | 'bot',
  /** 窄宽度一次看一列。 */
  boardTab: 'doing',
  /** 看板上打开完整答复卡的那件。 */
  boardNeed: '',
  /** 开着的菜单：卡片 id，或 '#show'。开着时刷新不重画。 */
  menu: '',
  /** 拖到「进行中」后等主人确认「叫它开始做」的那件。 */
  confirm: '',
  /** 确认框上写的 bot 和标题；点的时候和现在的比。 */
  confirmSeen: { bot: '', title: '' },
  /** 正在拖的卡片 id。拖着时不重画。 */
  dragging: '',
  /** read：读到过一次。没读到之前不能当作「没有」。 */
  done: { items: [], errors: [] } as { items: DoneItem[]; errors: string[]; read?: boolean },
  /** 页面自己的错误（刷新或操作失败）。 */
  failure: '',
  /** 插件自己没跑起来（权限没批准等）。 */
  blocked: false
}

export const HOUR = 36e5
export const DAY = 864e5
export const AGENT_NAMES: Record<string, string> = { claude: 'Claude', codex: 'Codex', antigravity: 'Agy' }

export const esc = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const elapsed = (at: number) => (state.data?.now ?? Date.now()) - at

/** 多久了（不带「前」）。 */
export const waitedFor = (at: number) => t.shell.dur(elapsed(at))

/** 多久以前。 */
export const ago = (at: number) => (!at ? t.shell.longAgo : elapsed(at) < 6e4 ? t.shell.justNow : t.shell.ago(waitedFor(at)))

export const hit = (...parts: string[]) => !state.query || parts.join(' ').toLowerCase().includes(state.query.toLowerCase())

/** 带上 bot：改派后旧按钮和写了一半的回答都对不上。 */
export const draftKey = (need: Need) => `${need.uid}:${need.questionId}:${need.groupKey}`
export const draftOf = (key: string): Draft => (state.drafts[key] ??= { step: 0, answers: [], picked: [], text: '' })

/** 只清本窗口提交过、之后没改、发出去的也正是它的草稿。 */
export function dropSentDrafts(needs: Need[]) {
  for (const n of needs) {
    const d = state.drafts[draftKey(n)]
    if ((n.state === 'sent' || n.state === 'unheard') && d && d.sent === JSON.stringify([n.answers, d.text, d.picked])) delete state.drafts[draftKey(n)]
  }
}

export const linkOf = (g: Group) => (g.kind === 'bot' ? `bot:${g.name}` : `proj:${g.name}`)
export const groupOf = (key: string) => state.data?.groups.find((g) => g.key === key)

/** 没读到 bot 和标签，也没有上次的数据：不能说「没事」，也不能报 0。 */
export const unread = () => !state.data!.groups.length && Boolean(state.data!.problem || state.data!.errors.length)
/** 有 bot 的事项还一次都没读完（配对电脑在后台读）：空着的地方不能说「没有」。 */
export const pending = () => state.data!.groups.some((g) => g.unread)

/** 还等主人的事项（没答的、答了 bot 没认的、说不清发没发出去的），按界面里的顺序。 */
export const openNeeds = (groupKey = '') =>
  state.data!.needs
    .filter((n) => waitsOwner(n.state) && (!groupKey || n.groupKey === groupKey))
    .sort((a, b) => (state.rank[a.uid] ?? 0) - (state.rank[b.uid] ?? 0))

export const asking = (g: Group) => g.tabs.filter((t) => t.ask)
export const needCount = (g: Group) => openNeeds(g.key).length + asking(g).length
/** 默认列出来的标签：定时任务开的只在跑的时候列。 */
export const visible = (g: Group) => g.tabs.filter((t) => !t.auto || t.state === 'working' || t.ask)
export const tabName = (tab: Tab) => (tab.main ? t.shell.mainChat : tab.title)
export const byActivity = (a: Tab, b: Tab) => Number(b.state === 'working') - Number(a.state === 'working') || b.at - a.at
export const byNeed = (groups: Group[]) => [...groups].sort((a, b) => Number(needCount(b) > 0) - Number(needCount(a) > 0) || b.last - a.last)
