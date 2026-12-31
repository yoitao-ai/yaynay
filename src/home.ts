// 打开插件页面：右侧栏面板，或整页标签。整页的承载处是数据目录，作为隐藏的文件夹项目加进 Orca。
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { BRAND } from './brand/index.ts'
import type { Run } from './cli.ts'
import { makeDir } from './files.ts'
import { t } from './i18n/index.ts'
import { pluginKey, samePath } from './platform/paths.ts'
import type { Host } from './jump.ts'
import type { Place } from './types.ts'

/** 标签上显示的就是文件名。 */
export const PAGE = BRAND.page

/** 开在指定位置；右侧栏打不开就退回整页，返回要告诉主人的话。 */
export async function openAt(place: Place, run: Run, host: Host, dir: string): Promise<string> {
  if (place === 'side') {
    // Orca 没有给插件打开自己面板的接口，走命令行；它不抢焦点。
    const opened = await run(['plugin', 'open', pluginKey(), '--panel', 'home']).then(() => true, () => false)
    if (opened) return ''
  }
  await openHome(run, host, dir)
  return place === 'side' ? t.worker.sideFailed : ''
}

export async function openHome(run: Run, host: Host, dir: string): Promise<void> {
  await makeDir(dir)
  await writeFile(join(dir, PAGE), t.worker.pageFile, { flag: 'wx', mode: 0o600 }).catch((error) => {
    if (error.code !== 'EEXIST') throw error
  })
  const find = async () => (await host('project.list')).projects.find((p: any) => samePath(p.path, dir) && p.hostId === 'local')
  let project = await find()
  if (!project) {
    await run(['repo', 'add', '--path', dir, '--kind', 'folder'])
    project = await find()
  }
  if (!project) throw new Error(t.worker.cantAdd(dir))
  if (!project.hidden) await host('project.setHidden', { projectId: project.id, hidden: true })
  const workspace = (await host('workspace.list')).workspaces.find((w: any) => samePath(w.path, dir))
  if (!workspace) throw new Error(t.worker.noWorkspace(dir))
  await host('editor.open', { workspaceId: workspace.id, path: PAGE })
  await host('workspace.open', { workspaceId: workspace.id })
}
