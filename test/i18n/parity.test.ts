// 两种语言必须一样全：漏一句就失败。
import { assert, test } from 'orca/testing'
import en from '../../src/i18n/en/index.ts'
import zh from '../../src/i18n/zh/index.ts'

/** 展开成「路径 类型」，函数带参数个数。 */
function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'string') return [`${path} string${value.trim() ? '' : ' empty'}`]
  if (typeof value !== 'object' || value === null) return [`${path} ${typeof value}`]
  return Object.entries(value).flatMap(([k, v]) => shape(v, `${path}.${k}`))
}

test('中英文案的键和类型完全一致，没有空串', () => {
  const paths = shape(en)
  assert.deepEqual(shape(zh).sort(), paths.slice().sort())
  assert.ok(paths.length > 200 && !paths.some((p) => p.endsWith(' empty')), paths.filter((p) => p.endsWith(' empty')).join(', '))
})

test('英文文案里没有漏掉的中文', () => {
  const texts: string[] = []
  const walk = (v: unknown): void => {
    if (typeof v === 'string' || typeof v === 'function') texts.push(String(v))
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  walk(en)
  // 切换语言的按钮上写的是对方语言的名字。
  assert.deepEqual(texts.filter((x) => /[\u4e00-\u9fff]/.test(x) && x !== en.shell.otherLang && x !== en.shell.switchLang), [])
})
