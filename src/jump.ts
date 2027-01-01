// 点一下过去。只用公开接口。
import type { Run } from './cli.ts'
import { t } from './i18n/index.ts'
import type { OpenUrl } from './platform/open.ts'
import type { JumpTarget } from './shape.ts'

export type Host = (method: any, params?: any) => Promise<any>

export const openChat = (run: Run, chatId: string, botId: string) =>
  run(['bot', 'chats', 'open', chatId, '--bot', botId, '--focus'])

/** 另开一个窗口，当前窗口不动。只能开到 bot 或工作区，不保证停在某个标签上。 */
export const openWindow = (run: Run, { botId, workspaceId }: { botId: string; workspaceId: string }) =>
  run(['open', '--new-window', ...(botId ? ['--bot', botId] : ['--worktree', `id:${workspaceId}`])])

/** 进链接和命令行参数的编号，只收这些字符。 */
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

/**
 * 在 Orca 里打开那张事项卡，主人在那儿答才正式生效。
 * botId 和编号只认这里自己读到的事项；打不开就退回打开那段对话。返回要给人看的提示。
 * number 是页面上显示的编号，只在打不开时写进提示里。
 */
export async function openCard(run: Run, openUrl: OpenUrl, uid: string, number: number, log: (why: string) => void = () => {}): Promise<string> {
  const failed = (why: unknown, n: unknown = number) => {
    log((why as Error)?.message ?? String(why))
    return new Error(t.worker.openFailed(Number.isSafeInteger(n) ? String(n) : '?'))
  }
  if (!SAFE_ID.test(uid)) throw failed('bad uid')
  const { item } = await run(['bot', 'item', 'show', uid]).catch((error) => {
    throw failed(error)
  })
  const botId = String(item?.owner?.botId ?? '')
  const linkable = SAFE_ID.test(botId) && Number.isSafeInteger(item?.number) && item.number > 0
  let why: unknown = 'bad botId or number'
  if (linkable) {
    try {
      await openUrl(`orca://bot/${botId}?botItem=${item.number}`)
      return ''
    } catch (error) {
      why = error
    }
  }
  const chat = String(item?.chat?.id ?? '')
  if (!SAFE_ID.test(chat) || !SAFE_ID.test(botId)) throw failed(why, item?.number)
  await openChat(run, chat, botId).catch(() => {
    throw failed(why, item?.number)
  })
  log((why as Error)?.message ?? String(why))
  return t.worker.openedChatInstead
}

/** 返回要给人看的提示；直接跳到了就返回空串。 */
export async function jumpTo(run: Run, host: Host, target: JumpTarget): Promise<string> {
  if (target.chatId) {
    await openChat(run, target.chatId, target.botId)
    return ''
  }
  await host('workspace.open', { workspaceId: target.workspaceId })
  if (target.terminal) {
    // 实测插件的 terminal.focus 切不过去；命令行的 switch 会说有没有真的跳到。
    const result = await run(['terminal', 'switch', '--terminal', target.terminal])
    if (result?.focus?.navigated) return ''
  }
  return t.worker.clickTab(target.title)
}
