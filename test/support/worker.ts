// 起一个用假命令行、假宿主的 worker。
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import activate, { type Deps } from '../../src/worker.ts'

export async function startWorker(deps: Deps) {
  const handlers = new Map<string, (input?: any) => Promise<any>>()
  const statuses: string[] = []
  const logs: string[] = []
  activate(
    { host: { call: async (m: string, p: any) => (m === 'statusBar.update' && statuses.push(p.text), m === 'project.list' ? { projects: [] } : {}) }, panels: { handle: (n: string, h: any) => handlers.set(n, h) }, commands: { register() {} }, log: (line: string) => logs.push(line) } as any,
    { dir: await mkdtemp(join(tmpdir(), 'wb-')), locale: 'zh-CN', ...deps }
  )
  return { call: (name: string, input: any = {}) => handlers.get(name)!(input), statuses, logs }
}
