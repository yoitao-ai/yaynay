// 让系统打开一个链接。参数按数组传，不经过任何 shell。
import { execFile } from 'node:child_process'
import { win32 } from 'node:path'

export type OpenUrl = (url: string) => Promise<void>

export function openCommand(url: string, platform = process.platform, env: Record<string, string | undefined> = process.env): [string, string[]] {
  if (platform === 'darwin') return ['/usr/bin/open', [url]]
  // cmd 的 start 会把 & 当成命令分隔；rundll32 原样交给链接处理程序。
  if (platform === 'win32') return [win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'rundll32.exe'), ['url.dll,FileProtocolHandler', url]]
  return ['xdg-open', [url]]
}

export const openUrl: OpenUrl = (url) =>
  new Promise((resolve, reject) => {
    execFile(...openCommand(url), { timeout: 10_000, windowsHide: true }, (error) => (error ? reject(error) : resolve()))
  })
