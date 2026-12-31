// 用本机已登录的 claude 跑一次性提问：不给工具和 MCP、不存会话、在空目录里。
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BRAND } from '../brand/index.ts'
import { t } from '../i18n/index.ts'
import { findClaude } from '../platform/find.ts'

export const MODEL = 'claude-sonnet-5-6'

export const claudeArgs = (system: string) => [
  '-p', '--model', MODEL, '--tools', '', '--strict-mcp-config', '--safe-mode',
  '--no-session-persistence', '--disable-slash-commands', '--no-chrome', '--system-prompt', system
]

export type Ask = (system: string, input: string, signal: AbortSignal) => Promise<string>

export const askClaude: Ask = async (system, input, signal) => {
  const claude = findClaude()
  if (!claude) throw new Error(t.worker.claudeMissing)
  const cwd = await mkdtemp(join(tmpdir(), `${BRAND.id}-summary-`))
  // 只认本机登录的账号；外面继承来的会话身份和接口设置都去掉。
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ORCA_|ANTHROPIC_|CLAUDECODE|CLAUDE_CODE_)/.test(k)))
  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn(claude, claudeArgs(system), { cwd, env, signal, windowsHide: true })
      let out = ''
      let err = ''
      child.stdout.setEncoding('utf8').on('data', (d) => (out += d))
      child.stderr.setEncoding('utf8').on('data', (d) => (err += d))
      child.on('error', reject)
      child.on('close', (code) => {
        if (code === 0 && out.trim()) resolve(out.trim())
        else reject(new Error((err || out).trim().slice(0, 300) || t.worker.claudeExit(code)))
      })
      child.stdin.on('error', () => {})
      child.stdin.end(input)
    })
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
