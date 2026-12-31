// 标题和「最后说了什么」的清洗。纯函数，页面和 worker 共用。
export const plain = (text: string) => text.replace(/\[([^\]]+)\]\([^)]*\)?/g, '$1').replace(/[*`#]+/g, '').trim()

/** Orca 塞在提问和会话名开头的内部头，可能被截断。 */
export const unheaded = (text: unknown) =>
  String(text ?? '').trim().replace(/^orcaTabId:\s*\S*(\s+tabKind:\s*\S*)?(\s+orcaSessionId:\s*\S*)?/, '').trim()

/** 去掉标题开头的网址；整个标题就是网址时只去掉协议头。 */
export function headless(title: string): string {
  const text = plain(title)
  return text.replace(/^https?:\/\/\S+\s*/, '').trim() || text.replace(/^https?:\/\//, '')
}
