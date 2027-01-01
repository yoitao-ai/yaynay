// 等你的事：当前要拍板的一件、排队的、刚答过的、停下等你的会话。
import { t } from '../../src/i18n/index.ts'
import { waitsOwner, type Group, type Need, type Tab } from '../../src/types.ts'
import { asking, draftKey, draftOf, esc, groupOf, hit, openNeeds, state, tabName, waitedFor, pending } from '../state.ts'
import { askLabel, box, colorOf, icon, openItem, row, windowButton } from './parts.ts'

let shown = ''

/** 去 Orca 里那张事项卡上答。事项在配对电脑上时链接打不开，不给。 */
export const orcaButton = (need: Need, cls = '') => (need.server ? '' : `<button${cls && ` class="${cls}"`} data-act="orca" data-uid="${esc(need.uid)}" data-n="${need.number}">${t.needs.inOrca}</button>`)

/** 答过了、但还得主人出面：说明答了什么、卡在哪。 */
export const stuck = (need: Need) =>
  need.state === 'unheard' ? t.needs.unheard(t.shell.list(need.answers)) : need.state === 'unknown' ? t.needs.unsure(t.shell.list(need.answers)) : ''

function body(need: Need): string {
  const said = stuck(need)
  if (said) {
    // 同一个问题只发一次：这里不再给发送的地方。
    return `<p class="said">${esc(said)}</p>${need.server ? `<p class="dim">${esc(t.needs.onServer(need.server))}</p>` : `<div class="acts">${orcaButton(need, 'rec')}</div>`}`
  }
  if (need.server) {
    const rest = need.decisions.slice(1).map((d) => `<div class="dim">${esc(d.question)}</div>`).join('')
    return `${rest}<p class="dim">${esc(t.needs.onServer(need.server))}</p>`
  }
  const key = esc(draftKey(need))
  const draft = draftOf(draftKey(need))
  const total = Math.max(1, need.decisions.length)
  const decision = need.decisions[draft.step]
  const options = (decision?.replies ?? [])
    .map(
      (r, i) =>
        `<button class="${r.recommended ? 'rec' : ''}" data-act="pick" data-key="${key}" data-step="${draft.step}" data-i="${i}" data-label="${esc(r.label)}"${decision?.multi ? ` aria-pressed="${draft.picked.includes(r.label)}"` : ''}><span>${esc(r.label)}${r.detail ? `<span class="detail">${esc(r.detail)}</span>` : ''}</span>${r.recommended ? `<small>${t.needs.recommended}</small>` : ''}</button>`
    )
    .join('')
  return `<div class="acts">${options}</div>
    <form class="own" data-form="own" data-key="${key}" data-step="${draft.step}">
      <input type="text" data-k="own:${key}" data-draft="${key}" value="${esc(draft.text)}" placeholder="${decision?.multi ? t.needs.multiHint : t.needs.ownHint}" aria-label="${t.needs.ownLabel}">
      <button>${draft.step < total - 1 ? t.needs.next : t.needs.send}</button>
    </form>
    <p class="via">${t.needs.viaHint}${orcaButton(need)}</p>`
}

/** 这件事上还留着的字：问题换过、或别处先答了，都不带过去，但要看得见。 */
function leftover(uid: string, current = ''): string {
  for (const [key, d] of Object.entries(state.drafts)) {
    if (key === current || !key.startsWith(`${uid}:`)) continue
    const text = d.text.trim()
    const words = (d.answers.some((a) => a.includes(text)) ? d.answers : [...d.answers, text]).filter(Boolean).join(' / ')
    if (words) return `<div class="err">${esc(t.needs.lastWritten(words))}<div class="rep"><button data-act="dropDraft" data-key="${esc(key)}">${t.needs.gotIt}</button></div></div>`
  }
  return ''
}

/** 当前这件，放大显示。 */
export function nowCard(need: Need | undefined): string {
  if (!need) {
    const [title, sub] = pending() ? [t.shell.loading, ''] : [t.needs.nothing, t.needs.nothingSub]
    return `<article class="now" style="--c:#2f7a4c"><h3>${title}</h3><div class="dim">${sub}</div></article>`
  }
  const draft = draftOf(draftKey(need))
  const open = need.state === 'open'
  const total = open ? Math.max(1, need.decisions.length) : 1
  const question = need.decisions[open ? draft.step : 0]?.question || need.title
  const context = question === need.title ? need.gist : need.title
  // 只在换了一件或换了一问时做进场动画，定时重画不闪。
  const stamp = `${need.uid}:${draft.step}:${open}`
  const fresh = stamp === shown ? '' : ' fresh'
  shown = stamp
  return `<article class="now${fresh}" style="--c:${colorOf(need.groupKey)}"><div class="who">${icon(groupOf(need.groupKey), 30)}<b>${esc(need.bot)}</b><span class="dim">${t.needs.waited(waitedFor(need.at))}</span><span class="sp"></span>${total > 1 ? `<span class="dim num">${t.needs.step(draft.step + 1, total)}</span>` : ''}</div>
    <h3>${esc(question)}</h3>${context ? `<div class="dim two">${esc(context)}</div>` : ''}${leftover(need.uid, open ? draftKey(need) : '')}${body(need)}
    <div class="foot">${need.server ? '' : `<button data-act="chat" data-uid="${esc(need.uid)}">${t.needs.openChat}</button>`}${draft.step && open ? `<button data-act="back" data-key="${esc(draftKey(need))}">${t.needs.prev}</button>` : ''}${need.partial ? `<span>${t.needs.partial}</span>` : ''}<span class="sp"></span><button data-act="later" data-uid="${esc(need.uid)}">${t.needs.later}</button></div></article>`
}

export const needRow = (n: Need) =>
  row(groupOf(n.groupKey), n.decisions[0]?.question || n.title, [n.server ? t.needs.botOnServer(n.bot, n.server) : n.bot, stuck(n)].filter(Boolean).join(' · '), waitedFor(n.at), `data-act="front" data-uid="${esc(n.uid)}"`)

const seconds = (ms: number) => Math.ceil(ms / 1000)

/** 刚答过、还在等 bot 的。过了时限或说不清的回到「等你拍板」。 */
export function answeredBox(groupKey = ''): string {
  const list = state.data!.needs.filter((n) => !waitsOwner(n.state) && (!groupKey || n.groupKey === groupKey) && hit(n.bot, n.title))
  if (!list.length) return ''
  const rows = list.map((n) => {
    const said = t.shell.list(n.answers)
    const note = n.state === 'pending' ? t.needs.picked(said) : t.needs.sent(said)
    const tail =
      n.state === 'pending' ? `<button class="give" data-act="undo" data-uid="${esc(n.uid)}" data-q="${esc(n.questionId)}">${t.shell.undoIn(seconds(n.sendsIn))}</button>`
      : orcaButton(n, 'give') || `<button class="give" data-act="chat" data-uid="${esc(n.uid)}">${t.needs.openChat}</button>`
    return `<div class="row">${icon(groupOf(n.groupKey))}<button class="bd" ${openItem(n.uid, n.groupKey, n.title)}><b class="two">${esc(n.title)}</b><span class="soft sub">${esc(note)}</span></button><span class="tr">${tail}</span></div>${n.state === 'sent' ? leftover(n.uid) : ''}`
  })
  return box(t.needs.justAnswered, list.length, rows, 'answered')
}

// 会话自己停下来等人的：只带过去处理，不代答也不代授权。
const askRow = (g: Group, tab: Tab) => {
  const id = esc(tab.id)
  return `<div class="rw">${row(g, tabName(tab), `${g.name} · ${askLabel(tab)}${tab.say ? ` · ${tab.say}` : ''}`, waitedFor(tab.at), `data-act="jump" data-tab="${id}"`)}${windowButton(`data-act="window" data-tab="${id}"`, t.shell.itsPlace)}</div>`
}

export function askBox(only?: Group): string {
  const rows = (only ? [only] : state.data!.groups).flatMap((g) => asking(g).filter((x) => hit(g.name, x.title, x.say)).map((x) => askRow(g, x)))
  return rows.length ? box(t.needs.waitingSessions, rows.length, rows, 'asks') : ''
}

export const matchedNeeds = (groupKey = '') => openNeeds(groupKey).filter((n) => hit(n.bot, n.title, n.gist, ...n.decisions.map((d) => d.question)))
