// 找本机的 orca 和 claude。只认可以直接启动的程序：不经过 shell，所以不用 .cmd。
import { accessSync, constants, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { posix, win32 } from 'node:path'

export type Lookup = {
  platform?: NodeJS.Platform
  env?: Record<string, string | undefined>
  home?: string
  exists?: (file: string) => boolean
}

/** 能直接启动的普通文件。Windows 上 X_OK 等于「存在」。 */
function runnable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

function setup({ platform = process.platform, env = process.env, home = homedir(), exists = runnable }: Lookup) {
  const win = platform === 'win32'
  const path = win ? win32 : posix
  // Windows 的环境变量名不分大小写。
  const read = (name: string) => env[name] ?? (win ? env[Object.keys(env).find((k) => k.toUpperCase() === name.toUpperCase()) ?? ''] : undefined) ?? ''
  const onPath = (name: string) => read('PATH').split(win ? ';' : ':').map((d) => d.replace(/^"|"$/g, '')).filter(Boolean).map((d) => path.join(d, name))
  return { platform, home, exists, path, read, onPath }
}

/**
 * ORCA_CLI_COMMAND（Orca 给的全路径）优先，再看 PATH 和安装位置。
 * Linux 上命令叫 orca-ide：那里的 `orca` 是 GNOME 的读屏软件，绝不能去调它。
 * 找不到返回 null。
 */
export function findOrca(lookup: Lookup = {}): string | null {
  const { platform, home, exists, path, read, onPath } = setup(lookup)
  const given = read('ORCA_CLI_COMMAND')
  if (path.isAbsolute(given) && !/\.(cmd|bat)$/i.test(given) && exists(given)) return given
  const files =
    platform === 'win32'
      ? [...onPath('orca.exe'), path.join(read('LOCALAPPDATA') || home, 'Programs', 'orca', 'resources', 'bin', 'orca.exe'), path.join(read('ProgramFiles') || 'C:\\Program Files', 'orca', 'resources', 'bin', 'orca.exe')]
      : platform === 'darwin'
        ? [...onPath('orca'), '/Applications/Orca.app/Contents/Resources/bin/orca', path.join(home, 'Applications/Orca.app/Contents/Resources/bin/orca'), '/usr/local/bin/orca', '/opt/homebrew/bin/orca']
        : [...onPath('orca-ide'), path.join(home, '.local/bin/orca-ide'), '/usr/local/bin/orca-ide', '/opt/Orca/resources/bin/orca-ide']
  return files.find((file) => path.isAbsolute(file) && exists(file)) ?? null
}

/** 找不到返回 null。 */
export function findClaude(lookup: Lookup = {}): string | null {
  const { platform, home, exists, path, read, onPath } = setup(lookup)
  const files =
    platform === 'win32'
      ? [path.join(home, '.local', 'bin', 'claude.exe'), ...onPath('claude.exe'), path.join(read('APPDATA') || home, 'npm', 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe')]
      : [path.join(home, '.local/bin/claude'), path.join(home, '.claude/local/claude'), ...onPath('claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude']
  return files.find((file) => path.isAbsolute(file) && exists(file)) ?? null
}
