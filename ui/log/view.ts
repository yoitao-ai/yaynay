// 工作日志视图：最近 7 天、当天记录、AI 总结。
import { t } from '../../src/i18n/index.ts'
import { clock, entryTitle, filterEntries, groupName, type Entry } from '../../src/log/day.ts'
import { plain } from '../../src/look/text.ts'
import { esc, groupOf, state } from '../state.ts'
import { head, icon, windowButton } from '../views/parts.ts'
import { log } from './data.ts'
import { summaryHtml } from './format.ts'

export const currentDate = () =>
  log.data?.days.some((d) => d.date === state.logDate) ? state.logDate : (log.data?.days[0]?.date ?? '')

export const summarizing = () => Boolean(log.summary?.running)

const shown = (entries: Entry[]) => filterEntries(entries, { group: state.logGroup, query: state.query })

function dayLabel(date: string, i: number): string {
  if (i < 2) return [t.log.today, t.log.yesterday][i]!
  return t.log.dayLabel(date)
}

function row(e: Entry): string {
  const body = `${icon(groupOf(e.groupKey))}<span class="bd"><b class="two">${esc(entryTitle(e))}</b><span class="soft one sub">${esc(groupName(e))}${e.started ? t.log.startedThatDay : ''}</span>${e.say ? `<span class="soft two sub">${esc(plain(e.say))}</span>` : ''}</span><time class="tr num">${clock(e.at)}</time>`
  const open = e.wsId || e.chatId || log.data!.tabs[e.key]
  if (!open) return `<button class="row" data-log="gone" title="${t.log.cantOpen}">${body}</button>`
  const win = e.wsId || e.botId ? windowButton(`data-log="window" data-key="${esc(e.key)}"`, t.shell.itsPlace) : ''
  return `<div class="rw"><button class="row" data-log="jump" data-key="${esc(e.key)}">${body}</button>${win}</div>`
}

const names = () => [...(state.data?.groups.map((g) => g.name) ?? []), ...(log.data?.days.flatMap((d) => d.entries.map(groupName)) ?? [])]

function summaryBox(): string {
  const s = log.summary
  const scope = `<select data-log="scope" data-k="logscope" aria-label="${t.log.scopeLabel}"><option value="day">${t.log.day}</option><option value="week"${state.logScope === 'week' ? ' selected' : ''}>${t.log.week}</option></select>`
  const wrap = (body: string) => `<section class="box"><div class="bt"><h2>${t.log.summaryTitle}</h2></div><div class="pad">${body}</div></section>`
  if (!s) return wrap(`<div class="bar">${scope}<span class="soft">${t.shell.loading}</span></div>`)
  const busy = s.running
  const button = busy
    ? `<span class="soft">${t.log.generating(busy.seconds)}${busy.here ? '' : t.log.otherScope}</span><button class="give" data-log="cancel">${t.log.cancel}</button>`
    : `<button class="give" data-log="summarize" data-seen="${log.preview?.id ?? ''}"${s.total && s.claude !== false ? '' : ' disabled'}>${s.summary ? t.log.again : t.log.generate}</button>`
  const note = `<span class="soft small">${esc(t.log.note(s.model, s.send, s.total))}${state.query ? t.log.noSearch : ''}</span>`
  const missing = s.claude === false ? `<div class="err">${t.log.noClaude}</div>` : ''
  const got = s.summary
  const meta = got
    ? `<div class="bar soft small"><span>${esc(t.log.meta(got.at, t.log.range(got.from, got.to), got.used, got.total, got.seconds))}</span>${s.stale ? `<b>${t.log.stale}</b>` : ''}<button class="give" data-log="copySummary" data-at="${got.at}">${t.log.copySummary}</button></div><div class="sumtext">${summaryHtml(got.text, names())}</div>`
    : ''
  const p = log.preview
  const look = `<p class="soft small">${t.log.sends(state.logScope === 'week', Boolean(state.logGroup))}</p><button class="more" data-log="preview" aria-expanded="${Boolean(p)}">${p ? '▾' : '▸'} ${t.log.preview}</button>${
    p ? (p.input ? `<pre class="sent" tabindex="0">${esc(`${p.system}\n\n${p.input}`)}</pre>` : `<p class="soft small">${t.log.noRecords}</p>`) : ''
  }`
  return wrap(`<div class="bar">${scope}${button}${note}</div>${look}${missing}${s.error ? `<div class="err">${esc(s.error)}</div>` : ''}${meta}`)
}

export function logView(): string {
  const title = head(t.log.title, t.log.subtitle)
  const { data } = log
  if (!data) return `${title}<div class="soft">${esc(log.error || t.log.loading)}</div>`
  const date = currentDate()
  const days = data.days
    .map((d, i) => `<button data-log="day" data-date="${d.date}" aria-pressed="${d.date === date}">${dayLabel(d.date, i)}<span class="soft num">${t.log.count(shown(d.entries).length)}</span></button>`)
    .join('')
  const groups = new Map(data.days.flatMap((d) => d.entries).map((e) => [e.groupKey, groupName(e)]))
  const options = [...groups]
    .sort((a, b) => a[1].localeCompare(b[1], t.shell.locale))
    .map(([key, name]) => `<option value="${esc(key)}"${key === state.logGroup ? ' selected' : ''}>${esc(name)}</option>`)
    .join('')
  const entries = shown(data.days.find((d) => d.date === date)?.entries ?? [])
  const auto = entries.filter((e) => e.auto)
  const autoOpen = state.open.has('#auto') || Boolean(state.query)
  const other = entries.filter((e) => !e.auto && e.groupKey === 'other')
  const otherOpen = state.open.has('#other') || Boolean(state.query) || state.logGroup === 'other'
  const list = entries.filter((e) => !e.auto && e.groupKey !== 'other').map(row).join('')
  const fold = (act: string, label: string, items: Entry[], open: boolean) =>
    items.length
      ? `<button class="more" data-log="${act}" aria-expanded="${open}">${open ? '▾' : '▸'} ${label} · ${t.log.count(items.length)}</button>${open ? items.map(row).join('') : ''}`
      : ''
  const errors = [log.error, ...data.errors].filter(Boolean)
  const records = `${list || (auto.length || other.length ? '' : `<div class="hint">${t.log.noRecords}</div>`)}${fold('other', t.log.elsewhere, other, otherOpen)}${fold('auto', t.log.scheduled, auto, autoOpen)}`
  return `${title}<div class="log"><div class="days">${days}</div>
<div class="bar"><select data-log="group" data-k="loggroup" aria-label="${t.log.filterLabel}"><option value="">${t.log.allGroups}</option>${options}</select><button class="give" data-log="copy">${t.log.copyDay}</button><button class="give" data-log="reload">${t.log.reload}</button></div>
${errors.length ? `<div class="err">${errors.map(esc).join('<br>')}</div>` : ''}${summaryBox()}
<section class="box"><div class="bt"><h2>${t.log.records}</h2><span class="soft num">${entries.length}</span></div>${records}</section>
<p class="soft small">${t.log.footnote}</p></div>`
}
