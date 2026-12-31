// 写系统剪贴板。
import { spawn } from 'node:child_process'
import { t } from '../i18n/index.ts'

export type Copy = (text: string) => Promise<void>

type Tool = { command: string; args: string[]; encode?: (text: string) => Buffer; env?: Record<string, string> }

export function clipboardTools(platform: NodeJS.Platform = process.platform): Tool[] {
  // 不指定 UTF-8 的话中文会变乱码。
  if (platform === 'darwin') return [{ command: '/usr/bin/pbcopy', args: [], env: { LANG: 'en_US.UTF-8', LC_CTYPE: 'UTF-8' } }]
  if (platform === 'win32') return [{ command: 'clip.exe', args: [], encode: (text) => Buffer.from(`\ufeff${text}`, 'utf16le') }]
  return [
    { command: 'wl-copy', args: [] },
    { command: 'xclip', args: ['-selection', 'clipboard'] },
    { command: 'xsel', args: ['--clipboard', '--input'] }
  ]
}

const write = (tool: Tool, text: string) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(tool.command, tool.args, { env: tool.env ?? process.env, stdio: ['pipe', 'ignore', 'ignore'] })
    child.on('error', reject)
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(t.worker.clipboard))))
    child.stdin!.on('error', () => {})
    child.stdin!.end(tool.encode?.(text) ?? text)
  })

export const copyText: Copy = async (text) => {
  for (const tool of clipboardTools()) {
    if (await write(tool, text).then(() => true, () => false)) return
  }
  throw new Error(t.worker.clipboard)
}
