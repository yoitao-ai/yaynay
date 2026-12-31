// 线条图标（24×24），以及按名称和职责给 bot 配图标。纯函数。
const PATHS: Record<string, string> = {
  home: '<path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4.500v-5.500h-5V20H5a1 1 0 0 1-1-1z"/>',
  list: '<path d="M9.500 6.500H20M9.500 12H20M9.500 17.500H20"/><circle cx="5" cy="6.500" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17.500" r="1"/>',
  tabs: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
  folder: '<path d="M3.500 7.500a2 2 0 0 1 2-2h4l2 2.500h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/>',
  brief: '<rect x="3.500" y="7.500" width="17" height="12" rx="2.500"/><path d="M9 7.500V6a1.500 1.500 0 0 1 1.500-1.500h3A1.500 1.500 0 0 1 15 6v1.500M3.500 12.500h17"/>',
  build: '<path d="M5 20V5.500A1.500 1.500 0 0 1 6.500 4h6A1.500 1.500 0 0 1 14 5.500V20M14 10h3.500A1.500 1.500 0 0 1 19 11.500V20M3.500 20h17M8 8h3M8 12h3M8 16h3"/>',
  box: '<path d="m12 3.500 7.500 4.200v8.600L12 20.500l-7.500-4.200V7.700zM4.500 7.700 12 12l7.500-4.300M12 12v8.500"/>',
  hub: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="5.500" r="1.800"/><circle cx="19" cy="5.500" r="1.800"/><circle cx="5" cy="18.500" r="1.800"/><circle cx="19" cy="18.500" r="1.800"/><path d="m6.400 6.800 3.300 3M17.600 6.800l-3.300 3M6.400 17.200l3.300-3M17.600 17.200l-3.300-3"/>',
  tool: '<path d="M14.500 6.500a4 4 0 0 1 5-1.500l-2.700 2.700 1.500 1.500L21 6.500a4 4 0 0 1-5.500 5L8 19a2 2 0 0 1-3-3l7.500-7.500a4 4 0 0 1 2-2z"/>',
  book: '<path d="M5 5.500A1.500 1.500 0 0 1 6.500 4H19v13.500H6.500A1.500 1.500 0 0 0 5 19zM5 19a1.500 1.500 0 0 0 1.500 1.500H19V17.500M9 8h6"/>',
  horn: '<path d="M4 10v4h3l8 4.500v-13L7 10zM18.500 9.500a4 4 0 0 1 0 5M8 14.500l1 5h2.500l-1-3.700"/>',
  globe: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4c5 5 5 11 0 16M12 4c-5 5-5 11 0 16"/>',
  chat: '<path d="M5.500 5h13A1.500 1.500 0 0 1 20 6.500v8.500a1.500 1.500 0 0 1-1.500 1.500H11L6.500 20v-3.500h-1A1.500 1.500 0 0 1 4 15V6.500A1.500 1.500 0 0 1 5.500 5z"/>',
  term: '<path d="m6 8 4 4-4 4M12.500 16.500H18"/>',
  sun: '<circle cx="12" cy="12" r="3.800"/><path d="M12 3.500v1.500M12 19v1.500M3.500 12H5M19 12h1.500M6 6l1 1M17 17l1 1M18 6l-1 1M7 17l-1 1"/>',
  moon: '<path d="M19.500 14A8 8 0 0 1 10 4.500a8 8 0 1 0 9.500 9.500z"/>',
  menu: '<path d="M4.500 8h15M4.500 15.500h15"/>',
  dock: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><path d="M14.500 5v14"/>',
  expand: '<path d="M13.500 5H19v5.500M19 5l-6 6M10.500 19H5v-5.500M5 19l6-6"/>'
}

const ROLES: [RegExp, string][] = [
  [/总管|调度，|dispatch|coordinat|orchestrat|\bplan(?:s|ner)?\b|\bchief\b|\blead\b/i, 'hub'],
  [/接单|freelanc|\bsales\b|client work|\bjobs?\b/i, 'brief'],
  [/研究|research/i, 'search'],
  [/运维|\b(?:dev)?ops\b|\binfra|maint|release/i, 'tool'],
  [/笔记|\bnotes?\b|\bwiki\b|\bdocs?\b|writ(?:e|er|ing)\b/i, 'book'],
  [/媒体|推广|market|media|social|content/i, 'horn'],
  [/公司|company|business|finance|\badmin/i, 'build'],
  [/网页|\bweb|browser/i, 'globe'],
  [/客户|客服|customer|client|support/i, 'box']
]

export const iconOf = (kind: 'bot' | 'proj', name: string, spec = ''): string =>
  kind === 'proj' ? 'folder' : (ROLES.find(([pattern]) => pattern.test(name + spec))?.[1] ?? 'chat')

export const svg = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${PATHS[name] ?? ''}</svg>`
