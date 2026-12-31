import { assert, test } from 'orca/testing'
import { mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createPanelView } from '../src/cache/panel.ts'
import { openAt, PAGE } from '../src/home.ts'
import { createLook } from '../src/look/store.ts'
import { flushView, keepView, restoreView } from '../ui/keep.ts'
import { state } from '../ui/state.ts'
import media from '../ui/style/media.ts'
import { tools } from '../ui/views/parts.ts'
import { setLang } from '../src/i18n/index.ts'
import { until } from './support/until.ts'

// 这个文件按中文界面断言。
setLang('zh')

const dir = () => mkdtemp(join(tmpdir(), 'wb-'))

function fake(root: string, sidebar: boolean) {
  const calls: string[] = []
  const run = async (args: string[]) => {
    calls.push(args.join(' '))
    if (!sidebar) throw new Error('no_workspace')
    return {}
  }
  const host = async (method: string) => {
    calls.push(method)
    if (method === 'project.list') return { projects: [{ id: 'p', path: root, hostId: 'local', hidden: true }] }
    if (method === 'workspace.list') return { workspaces: [{ id: 'w', path: root }] }
    return {}
  }
  return { calls, run, host }
}

test('选的位置和深浅存在一起，重分颜色不丢；默认开在工作区', async () => {
  const look = createLook(await dir())
  assert.equal(await look.place(), 'tab')
  await look.setPlace('side')
  await look.setTheme('light')
  await look.paint([], true)
  assert.equal(await look.place(), 'side')
})

test('开右侧栏只调命令行；打不开退回整页并说明', async () => {
  const root = await dir()
  const ok = fake(root, true)
  assert.equal(await openAt('side', ok.run, ok.host, root), '')
  assert.deepEqual(ok.calls, ['plugin open local.yaynay --panel home'])

  const bad = fake(root, false)
  assert.match(await openAt('side', bad.run, bad.host, root), /右侧栏打不开/)
  assert.ok(bad.calls.includes('editor.open') && bad.calls.includes('workspace.open'))
  assert.equal(PAGE, 'YayNay')
  assert.ok(await readFile(join(root, PAGE), 'utf8'))
})

test('面板的位置和草稿存成文件；坏了就当没有', async () => {
  const root = await dir()
  const view = createPanelView(root)
  assert.equal(await view.load(), null)
  await Promise.all([view.save({ view: 'log' }), view.save({ view: 'items', todoText: '半句' })])
  assert.deepEqual(await createPanelView(root).load(), { view: 'items', todoText: '半句' })
  await writeFile(join(root, 'panel.json'), '半截')
  assert.equal(await createPanelView(root).load(), null)
})

test('面板读回上次之前不存；读回后恢复并继续存', async () => {
  const saved: any[] = []
  const input = { value: '' }
  Object.assign(globalThis, {
    window: { scrollY: 0 },
    document: { body: { scrollTop: 0 }, querySelector: () => input },
    orca: {
      host: {
        call: async (_: string, { name, input }: any) => {
          if (name === 'panelSave') saved.push(input)
          return { output: name === 'panelLoad' ? { view: 'items', todoText: '半句', drafts: { k: { step: 1 } } } : {} }
        }
      }
    }
  })
  state.panel = true
  keepView()
  flushView()
  assert.equal(saved.length, 0)
  await restoreView()
  assert.deepEqual([state.view, state.todoText, state.drafts.k!.step], ['items', '半句', 1])
  state.todoText = '一整句'
  keepView()
  assert.equal(saved.at(-1).todoText, '一整句')
  Object.assign(state, { panel: false, view: 'home', todoText: '', drafts: {} })
})

test('两百条空草稿不会把写了字的那条挤掉', async () => {
  let saved: any
  Object.assign(globalThis, {
    window: { scrollY: 0 },
    document: { body: { scrollTop: 0 }, querySelector: () => ({ value: '' }) },
    orca: { host: { call: async (_: string, { name, input }: any) => (name === 'panelSave' ? ((saved = structuredClone(input)), { output: {} }) : { output: saved }) } }
  })
  state.panel = true
  const empty = () => ({ step: 0, answers: [], picked: [], text: '' })
  state.drafts = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`item-${i}:question-${i}:bot:someone`, empty()]))
  state.drafts.mine = { ...empty(), text: '写到一半的话' }
  keepView()
  flushView()
  await new Promise((resolve) => setTimeout(resolve, 0))
  state.drafts = {}
  await restoreView()
  assert.deepEqual(Object.keys(state.drafts), ['mine'])
  assert.equal(state.drafts.mine!.text, '写到一半的话')
  Object.assign(state, { panel: false, view: 'home', todoText: '', drafts: {} })
})

test('清单：面板藏起来就关掉（不用 keep），权限仍是五项', async () => {
  const manifest = JSON.parse(await readFile(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  // Orca 按入口路径认页面种类：和编辑器共用入口的面板会被当成编辑器页。
  assert.notEqual(manifest.contributes.panels[0].entry, manifest.contributes.customEditors[0].entry)
  assert.ok(manifest.contributes.panels[0].whenHidden !== 'keep')
  assert.equal(manifest.capabilities.length, 5)
})

test('按钮按所在位置换名字；窄宽度只留图标', () => {
  assert.match(tools(), /aria-label="放到右侧"/)
  state.panel = true
  assert.match(tools(), /aria-label="放到工作区"/)
  state.panel = false
  assert.match(media, /max-width:760px\)\{\.place\{width:36px[^}]*\}\.place span\{display:none\}/)
})

/** 像真实 Orca 那样：页面里有 orca.document，但在面板里 get() 永远不返回。 */
const silent = { get: () => new Promise<never>(() => {}), getViewState: () => null, setViewState: () => {} }

test('整页等不到文档也往下走，不会一直空着', async () => {
  Object.assign(globalThis, { orca: { document: silent } })
  state.panel = false
  await restoreView()
})

test('面板入口不靠 orca.document 认自己，能读到草稿和数据', async () => {
  const element = () => ({
    innerHTML: '', textContent: '', value: '', hidden: false, dataset: {},
    classList: { add() {}, remove() {}, toggle() {} }, contains: () => false, append() {}, addEventListener() {}
  })
  const found = new Map<string, ReturnType<typeof element>>()
  const asked: string[] = []
  const realTimeout = globalThis.setTimeout
  // 页面的定时刷新不该拖住测试进程。
  globalThis.setTimeout = ((work: () => void, ms: number) => realTimeout(work, ms).unref()) as any
  Object.assign(globalThis, {
    window: { scrollY: 0, scrollTo() {}, addEventListener() {} },
    document: {
      visibilityState: 'visible', activeElement: null, documentElement: element(), head: element(), body: element(), createElement: element,
      addEventListener() {}, querySelectorAll: () => [],
      querySelector: (selector: string) => found.get(selector) ?? found.set(selector, element()).get(selector)
    },
    orca: {
      document: silent,
      host: { call: async (_: string, { name }: { name: string }) => (asked.push(name), { output: null }) }
    }
  })
  state.panel = false
  const manifest = JSON.parse(await readFile(new URL('../orca-plugin.json', import.meta.url), 'utf8'))
  void import(new URL(`../${manifest.contributes.panels[0].entry}`, import.meta.url).href)
  await until(() => asked.includes('snapshot'))
  globalThis.setTimeout = realTimeout
  assert.ok(asked.includes('panelLoad') && asked.includes('snapshot'), `只发了：${asked.join(', ')}`)
  assert.equal(state.panel, true)
})

test('没有模块导入入口文件：Orca 对入口路径返回的是 HTML 页面，不是脚本', async () => {
  const root = new URL('../', import.meta.url)
  const { panels, customEditors } = JSON.parse(await readFile(new URL('orca-plugin.json', root), 'utf8')).contributes
  const entries = [...panels, ...customEditors].map((c) => new URL(c.entry, root).href)
  for (const file of await readdir(new URL('ui/', root), { recursive: true })) {
    if (!file.endsWith('.ts')) continue
    const url = new URL(`ui/${file}`, root)
    for (const [, path] of (await readFile(url, 'utf8')).matchAll(/(?:from|import)\s*\(?\s*'(\.[^']+)'/g)) {
      assert.ok(!entries.includes(new URL(path!, url).href), `ui/${file} 导入了入口 ${path}`)
    }
  }
})
