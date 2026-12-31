// 日志视图的读取和点击。
import { t } from '../../src/i18n/index.ts'
import { request, type Ui } from '../actions.ts'
import { state } from '../state.ts'
import { log } from './data.ts'
import { currentDate } from './view.ts'

const scope = () => ({ scope: state.logScope, date: currentDate(), group: state.logGroup })

async function readSummary() {
  const asked = JSON.stringify(scope())
  const next = await request('summaryRead', scope())
  // 回来前范围又换了就丢掉。
  if (asked !== JSON.stringify(scope())) return
  log.summary = next
}

async function readPreview() {
  const asked = JSON.stringify(scope())
  const next = await request('summaryPreview', scope())
  if (asked === JSON.stringify(scope())) log.preview = next
}

export async function readLogView(render: () => void, force = false) {
  try {
    log.data = await request('logRead', { force })
    log.error = ''
    render()
    await readSummary()
  } catch (error) {
    log.error = t.log.readFailed((error as Error).message)
  }
  render()
}

export function bindLog(ui: Ui) {
  const attempt = (work: () => Promise<unknown>) => void work().catch((error) => ui.toast(t.shell.failed((error as Error).message)))

  /** 换了范围：旧总结先拿掉，免得对错号。 */
  function rescope() {
    log.summary = null
    // 旧范围的内容也拿掉。
    log.preview = null
    ui.keepView()
    ui.render()
    attempt(async () => {
      await readSummary()
      ui.render()
    })
  }

  document.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('button[data-log]')
    if (!target) return
    const { log: act, date, key } = target.dataset
    if (act === 'day') {
      state.logDate = date!
      rescope()
    } else if (act === 'auto' || act === 'other') {
      const fold = `#${act}`
      state.open.has(fold) ? state.open.delete(fold) : state.open.add(fold)
      ui.keepView()
      ui.render()
    } else if (act === 'preview') {
      if (log.preview) {
        log.preview = null
        ui.render()
      } else
        attempt(async () => {
          await readPreview()
          ui.render()
        })
    } else if (act === 'reload') {
      attempt(() => readLogView(ui.render, true))
    } else if (act === 'gone') {
      ui.toast(t.log.cantOpen)
    } else if (act === 'jump') {
      attempt(async () => {
        const { message } = await request<{ message: string }>('logJump', { date: currentDate(), key })
        if (message) ui.toast(message)
      })
    } else if (act === 'window') {
      attempt(async () => {
        await request('logWindow', { date: currentDate(), key })
        ui.toast(t.shell.openedWindow)
      })
    } else if (act === 'copy') {
      attempt(async () => {
        const result = await request('logCopy', { date: currentDate(), group: state.logGroup, query: state.query, withAuto: state.open.has('#auto'), withOther: state.open.has('#other') })
        ui.toast(t.log.copied(result.count, result.withSummary))
      })
    } else if (act === 'copySummary') {
      attempt(async () => {
        await request('summaryCopy', { ...scope(), at: Number(target.dataset.at) })
        ui.toast(t.log.copiedSummary)
      })
    } else if (act === 'summarize') {
      // 按下就先禁用，防连点。
      ;(target as HTMLButtonElement).disabled = true
      attempt(async () => {
        // 看着预览点的：带上看到的那份的标识。
        const { ok, reason, preview } = await request<{ ok: boolean; reason?: string; preview?: typeof log.preview }>('summaryStart', { ...scope(), seen: target.dataset.seen })
        if (!ok) ui.toast(reason ?? t.log.notStarted)
        if (preview) {
          log.preview = preview
          ui.render()
        }
        await ui.refresh()
      })
    } else if (act === 'cancel') {
      attempt(async () => {
        await request('summaryCancel')
        await ui.refresh()
      })
    }
  })

  document.addEventListener('change', (event) => {
    const target = event.target as HTMLSelectElement
    if (target.dataset.log === 'group') state.logGroup = target.value
    else if (target.dataset.log === 'scope') state.logScope = target.value === 'week' ? 'week' : 'day'
    else return
    rescope()
  })
}
