import { assert, test } from 'orca/testing'
import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assign, GREY, PAL } from '../src/look/colors.ts'
import { createLook } from '../src/look/store.ts'
import { headless, plain } from '../src/look/text.ts'
import { buildGroups } from '../src/shape.ts'
import type { Group, Tab } from '../src/types.ts'
import { iconOf } from '../ui/icons.ts'
import { setLang } from '../src/i18n/index.ts'

// 这个文件按中文界面断言。
setLang('zh')

const tab = (id: string, extra: Partial<Tab> = {}): Tab => ({ id, title: id, state: 'done', at: 1, say: '', where: '', agent: '', main: false, auto: false, ask: '', ...extra })
const group = (key: string, tabs: Tab[] = [], last = 0): Group => ({ key, kind: key.startsWith('bot:') ? 'bot' : 'proj', name: key, spec: '', server: '', last, tabs, auto: 0, items: {}, error: '' })
const none = { groups: {}, tabs: {} }

test('bot 和项目各自按没用过的颜色分，灰色最后，超过 10 个才重复', () => {
  const bots = Array.from({ length: 11 }, (_, i) => group(`bot:${String(i).padStart(2, '0')}`))
  const { groups } = assign([...bots, group('proj:旧', [], 1), group('proj:新', [], 2)], none, true)
  assert.deepEqual(bots.map((g) => groups[g.key]), [0, 1, 2, 3, 4, 5, 6, 7, 8, GREY, 0])
  assert.deepEqual([groups['proj:新'], groups['proj:旧']], [0, 1])
  // 分过的不再变，新来的拿还没用过的。
  const next = assign([group('bot:!'), ...bots], { groups: { 'bot:00': 5 }, tabs: {} }, true)
  assert.equal(next.groups['bot:00'], 5)
  assert.equal(next.groups['bot:!'], 0)
})

test('主对话跟着 bot；相邻和同组的标签不撞色；存过的不变', () => {
  const tabs = [tab('home', { main: true, at: 100 }), ...Array.from({ length: 8 }, (_, i) => tab(`t${i}`, { at: 90 - i }))]
  const first = assign([group('bot:a', tabs)], none, true)
  assert.equal(first.tabs.home, first.groups['bot:a'])
  assert.equal(new Set(Object.values(first.tabs)).size, tabs.length)
  const again = assign([group('bot:a', [tab('新的', { at: 999 }), ...tabs])], first, true)
  for (const t of tabs) assert.equal(again.tabs[t.id], first.tabs[t.id])
  assert.ok(Object.values(again.tabs).every((c) => c >= 0 && c < PAL.length))
})

test('消失的标签清掉；数据没读全时先留着', () => {
  const saved = { groups: { 'bot:a': 0 }, tabs: { 没了: 3 } }
  assert.equal(assign([group('bot:a', [tab('在')])], saved, false).tabs['没了'], 3)
  assert.equal(assign([group('bot:a', [tab('在')])], saved, true).tabs['没了'], undefined)
})

test('颜色和深浅存进文件，换一个实例读出来一样', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'wb-'))
  const groups = [group('bot:a', [tab('x')])]
  const first = await createLook(dir).paint(groups, true)
  assert.equal(first.theme, 'dark')
  await createLook(dir).setTheme('light')
  const later = await createLook(dir).paint(groups, true)
  assert.deepEqual(later, { ...first, theme: 'light' })
  assert.equal(JSON.parse(await readFile(join(dir, 'look.json'), 'utf8')).theme, 'light')
  await writeFile(join(dir, 'look.json'), '半截')
  await assert.rejects(createLook(dir).paint(groups, true))
  assert.equal(await readFile(join(dir, 'look.json'), 'utf8'), '半截')
})

test('标题去掉开头的网址和 markdown 符号', () => {
  assert.equal(headless('https://example.com/a?b=1 看看这个'), '看看这个')
  assert.equal(headless('https://example.com/a'), 'example.com/a')
  assert.equal(headless('**重点** 见 [文档](https://example.com)'), '重点 见 文档')
  assert.equal(plain('`npm test` 过了，见 [记录](https://exam'), 'npm test 过了，见 记录')
  const { groups } = buildGroups([{ repo: 'p', worktreeId: 'w', agents: [{ paneKey: 'k', displayName: `https://example.com/${'x'.repeat(60)} 排查登录` }] }], [])
  assert.equal(groups[0]!.tabs[0]!.title, '排查登录')
})

test('图标按名称和职责匹配，匹配不到用对话，项目用文件夹', () => {
  assert.equal(iconOf('bot', '甲', '负责调度，分派任务'), 'hub')
  assert.equal(iconOf('bot', '运维 bot'), 'tool')
  assert.equal(iconOf('bot', 'Freelance 接单'), 'brief')
  assert.equal(iconOf('bot', '甲', '闲聊'), 'chat')
  assert.equal(iconOf('proj', '运维脚本'), 'folder')
})
