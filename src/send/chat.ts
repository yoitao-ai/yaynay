// 发出前确认原会话还在。`--item` 在原会话关掉后会改投主对话，所以不在就不发，带主人去看。
import type { Run } from '../cli.ts'
import { t } from '../i18n/index.ts'
import { openChat } from '../jump.ts'

type Checked = { item?: any; reason?: string }

/**
 * verify 读事项并核对状态。required：事项必须记着一个会话（答复）；
 * 否则只在记着会话时核对（还没开过会话的计划事项本来就发到主对话）。
 * 事项放在最后读，让「查完到发出」之间尽量短。
 */
export function createCheck<R extends { uid: string; botId: string }>(run: Run, verify: (request: R) => Promise<Checked>, required: boolean) {
  return async (request: R): Promise<Checked> => {
    const chats: any[] = (await run(['bot', 'chats', '--bot', request.botId])).chats ?? []
    const checked = await verify(request)
    if (!checked.item) return checked
    const chatId = checked.item.chat?.id
    if (chatId ? chats.some((c) => c.id === chatId && !c.closed) : !required) return checked
    // 能打开就打开原对话；打不开只说原因。
    const opened = chatId ? await openChat(run, chatId, request.botId).then(() => true, () => false) : false
    return { reason: opened ? t.worker.chatClosedOpened : t.worker.chatClosed }
  }
}
