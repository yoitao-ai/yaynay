// 侧栏：总览、事项、标签、日志，然后 bot 和项目。
import { t } from '../../src/i18n/index.ts'
import type { Group } from '../../src/types.ts'
import { svg } from '../icons.ts'
import { byNeed, esc, needCount, openNeeds, state, visible, type View } from '../state.ts'
import { stale } from './pages.ts'
import { icon } from './parts.ts'

export function side(): string {
  const groups = state.data?.groups ?? []
  const current = (view: View, group = '') => (state.view === view && (!state.query || view === 'log') && (!group || state.group === group) ? ' aria-current="true"' : '')
  const nav = (view: View, name: string, label: string, tail = '') =>
    `<button class="nav" data-v="${view}"${current(view)}>${svg(name)}<span class="one">${label}</span>${tail}</button>`
  const entry = (g: Group) => {
    const needs = needCount(g)
    const live = g.tabs.some((x) => x.state === 'working')
    return `<button class="nav" data-g="${esc(g.key)}"${current('group', g.key)} title="${esc(g.server ? t.shell.onServer(g.server) : g.spec)}">${icon(g, 23)}<span class="one">${esc(g.name)}</span>${live ? `<span class="live" title="${t.shell.running}"></span>` : ''}${g.server && g.error ? `<span class="n" title="${esc(g.error)}">${t.shell.unreadRemote}</span>` : ''}${needs ? `<span class="need num">${needs}</span>` : `<span class="n num">${visible(g).length || ''}</span>`}</button>`
  }
  const waiting = state.data ? openNeeds().length : 0
  const bots = byNeed(groups.filter((g) => g.kind === 'bot'))
  const projects = byNeed(groups.filter((g) => g.kind === 'proj'))
  const active = projects.filter((g) => needCount(g) || !stale(g))
  const old = projects.filter((g) => !active.includes(g))
  const openOld = state.open.has('#old')
  return `${nav('home', 'home', t.shell.nav.home, waiting ? `<span class="need num">${waiting}</span>` : '')}${nav('items', 'list', t.shell.nav.items)}${nav('tabs', 'tabs', t.shell.nav.tabs)}${nav('log', 'book', t.shell.nav.log)}
    ${bots.length ? `<div class="cap">${t.shell.bots}</div>${bots.map(entry).join('')}` : ''}
    ${projects.length ? `<div class="cap">${t.shell.projects}</div>${active.map(entry).join('')}` : ''}
    ${old.length ? `<button class="nav" data-act="old" aria-expanded="${openOld}"><span class="one soft">${openOld ? t.shell.collapse : t.shell.quietWeek(old.length)}</span></button>${openOld ? old.map(entry).join('') : ''}` : ''}`
}
