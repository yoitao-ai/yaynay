// 派出去的事现在怎样了。只看 Orca 给的状态字段，不看说了什么。纯函数。
import { t } from '../i18n/index.ts'

const asking = (state?: string) => state === 'blocked' || state === 'waiting'

/** bot：它建的事项优先说明「做完没有」；会话停了而事项没关，只能算停下了。 */
export function botStatus(item: { status: string } | undefined, agent: string | undefined, chat: boolean): string {
  const s = t.worker.status
  if (item?.status === 'done') return s.finished
  if (item?.status === 'needs_you' || asking(agent)) return s.waiting
  if (agent === 'working') return s.working
  if (!chat) return s.gone
  if (item?.status === 'in_progress' && !agent) return s.working
  return s.stopped
}

export function agentStatus(state: string | undefined, workspace: boolean): string {
  const s = t.worker.status
  if (!workspace) return s.spaceGone
  if (!state) return s.gone
  return state === 'working' ? s.working : asking(state) ? s.waiting : s.stopped
}
