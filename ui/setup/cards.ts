// 第一次打开、缺东西、看示例时的说明。
import type { Problem } from '../../src/cli.ts'
import { t } from '../../src/i18n/index.ts'
import { head } from '../views/parts.ts'
import { todosBox } from '../views/todos.ts'

export function welcome(): string {
  const w = t.shell.welcome
  return `${head(w.title, w.slogan)}<div class="welcome"><section class="box"><div class="pad"><p>${w.what}</p><p class="soft">${w.next}</p><ol>${w.steps.map((s) => `<li>${s}</li>`).join('')}</ol><p class="soft small">${w.remote}</p><button class="try" data-act="sample">${w.sample}</button></div></section>${todosBox()}</div>`
}

export function problemCard(problem: Problem | 'denied'): string {
  const { title, body } = t.shell.setup[problem]
  return `<section class="problem" role="alert"><b>${title}</b><p>${body}</p></section>`
}

export const sampleBanner = () => `<div class="sample" role="note"><span>${t.shell.sampleBanner}</span><button data-act="exitSample">${t.shell.exitSample}</button></div>`
