// AI 总结按行分段：小标题、列表、正文。全部转义，只认这三种。
import { lang } from '../../src/i18n/index.ts'
import { esc } from '../state.ts'

const ITEM = /^\s*[-•]\s+/
// 小标题的长度上限；英文的小标题比中文长。
const HEADING_MAX = { en: 40, zh: 16 }

/** 行首连着的 bot 或项目名（可用 / 、 并列）加粗。 */
function boldNames(line: string, names: string[]): string {
  let end = 0
  for (;;) {
    const gap = end ? (/^(?:\s*[/、和,&]\s*|\s+and\s+)/.exec(line.slice(end))?.[0] ?? '') : ''
    if (end && !gap) break
    const name = names.find((n) => line.startsWith(n, end + gap.length))
    if (!name) break
    end += gap.length + name.length
  }
  return end ? `<b>${esc(line.slice(0, end))}</b>${esc(line.slice(end))}` : esc(line)
}

export function summaryHtml(text: string, names: string[]): string {
  // 长名字先匹配，免得「甲」抢了「甲Bot」。
  const known = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length)
  let html = ''
  let listing = false
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const item = ITEM.test(line)
    if (item !== listing) html += item ? '<ul>' : '</ul>'
    listing = item
    if (item) html += `<li>${boldNames(line.replace(ITEM, ''), known)}</li>`
    else if ([...line].length <= HEADING_MAX[lang] && !/[。！？.!?]$/.test(line)) html += `<h3>${esc(line.replace(/[:：]$/, ''))}</h3>`
    else html += `<p>${esc(line)}</p>`
  }
  return listing ? `${html}</ul>` : html
}
