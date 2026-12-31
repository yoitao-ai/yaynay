// 路径的小事：数据目录、跨平台比较、自己在 Orca 里的插件 key。
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BRAND } from '../brand/index.ts'

export const dataDir = (home = homedir()) => join(home, BRAND.dir)

/** 去掉末尾的分隔符；Windows 上不分大小写和斜杠方向。 */
export function normal(path: unknown, platform: NodeJS.Platform = process.platform): string {
  const text = String(path ?? '')
  const win = platform === 'win32'
  const unified = win ? text.replace(/\//g, '\\').toLowerCase() : text
  return unified.replace(win ? /\\+$/ : /\/+$/, '')
}

export const samePath = (a: unknown, b: unknown, platform: NodeJS.Platform = process.platform) =>
  normal(a, platform) === normal(b, platform)

/**
 * 装好的插件在 …/plugins/<publisher>.<id>/<hash>/ 下，publisher 由仓库所有者决定；
 * 从本地文件夹加载的叫 local.<id>。命令行和发件人要用真实的 key。
 */
export function pluginKey(file = fileURLToPath(import.meta.url)): string {
  const found = new RegExp(`[\\\\/]plugins[\\\\/]([a-z0-9-]+\\.${BRAND.id})[\\\\/]`, 'i').exec(file)
  return found?.[1] ?? `local.${BRAND.id}`
}
