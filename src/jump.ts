// 点一下过去。只用公开接口。
import type { Run } from './cli.ts'
import { t } from './i18n/index.ts'
import type { JumpTarget } from './shape.ts'

export type Host = (method: any, params?: any) => Promise<any>

export const openChat = (run: Run, chatId: string, botId: string) =>
  run(['bot', 'chats', 'open', chatId, '--bot', botId, '--focus'])

/** 另开一个窗口，当前窗口不动。只能开到 bot 或工作区，不保证停在某个标签上。 */
export const openWindow = (run: Run, { botId, workspaceId }: { botId: string; workspaceId: string }) =>
  run(['open', '--new-window', ...(botId ? ['--bot', botId] : ['--worktree', `id:${workspaceId}`])])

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
