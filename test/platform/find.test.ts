// 三个系统上找命令、比路径、写剪贴板。
import { assert, test } from 'orca/testing'
import { clipboardTools } from '../../src/platform/clipboard.ts'
import { findClaude, findOrca } from '../../src/platform/find.ts'
import { dataDir, pluginKey, samePath } from '../../src/platform/paths.ts'

const only = (...files: string[]) => (file: string) => files.includes(file)

test('找 orca：环境变量优先；Linux 上绝不调 `orca`；Windows 不用 .cmd', () => {
  const mac = '/Applications/Orca.app/Contents/Resources/bin/orca'
  assert.equal(findOrca({ platform: 'darwin', env: {}, home: '/h', exists: only(mac) }), mac)
  assert.equal(findOrca({ platform: 'darwin', env: { ORCA_CLI_COMMAND: '/x/orca' }, home: '/h', exists: only('/x/orca', mac) }), '/x/orca')
  assert.equal(findOrca({ platform: 'linux', env: { PATH: '/usr/bin' }, home: '/h', exists: only('/usr/bin/orca') }), null)
  assert.equal(findOrca({ platform: 'linux', env: { PATH: '/usr/bin' }, home: '/h', exists: only('/usr/bin/orca-ide') }), '/usr/bin/orca-ide')
  const exe = 'C:\\L\\Programs\\orca\\resources\\bin\\orca.exe'
  assert.equal(findOrca({ platform: 'win32', env: { LocalAppData: 'C:\\L', ORCA_CLI_COMMAND: 'C:\\o\\orca.cmd' }, home: 'C:\\h', exists: only(exe, 'C:\\o\\orca.cmd') }), exe)
})

test('找 claude：三个系统各自的位置，找不到返回 null', () => {
  assert.equal(findClaude({ platform: 'darwin', env: {}, home: '/h', exists: only('/h/.local/bin/claude') }), '/h/.local/bin/claude')
  assert.equal(findClaude({ platform: 'linux', env: { PATH: '/p' }, home: '/h', exists: only('/p/claude') }), '/p/claude')
  assert.equal(findClaude({ platform: 'win32', env: { Path: '"C:\\bin"' }, home: 'C:\\h', exists: only('C:\\bin\\claude.exe') }), 'C:\\bin\\claude.exe')
  assert.equal(findClaude({ platform: 'win32', env: { PATH: 'C:\\bin' }, home: 'C:\\h', exists: only('C:\\bin\\claude.cmd') }), null)
})

test('路径比较、数据目录和插件 key', () => {
  assert.ok(samePath('C:\\Users\\A\\x\\', 'c:/users/a/x', 'win32'))
  assert.ok(samePath('/a/b/', '/a/b', 'linux') && !samePath('/a/B', '/a/b', 'linux'))
  assert.ok(dataDir('/h').endsWith('.yaynay'))
  assert.equal(pluginKey('/u/plugins/yoitao-ai.yaynay/abc/src/platform/paths.ts'), 'yoitao-ai.yaynay')
  assert.equal(pluginKey('C:\\u\\plugins\\yoitao-ai.yaynay\\abc\\src\\x.ts'), 'yoitao-ai.yaynay')
  assert.equal(pluginKey('/u/code/yaynay/src/x.ts'), 'local.yaynay')
})

test('剪贴板：Windows 带 BOM 的 UTF-16，Linux 依次试三个', () => {
  assert.deepEqual([...clipboardTools('win32')[0]!.encode!('a')], [0xff, 0xfe, 0x61, 0])
  assert.deepEqual(clipboardTools('linux').map((x) => x.command), ['wl-copy', 'xclip', 'xsel'])
})
