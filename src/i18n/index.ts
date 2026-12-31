// 当前语言和文案。页面和 worker 共用，不能引用 node 模块。
import en from './en/index.ts'
import zh from './zh/index.ts'

export type Lang = 'en' | 'zh'
export type Dict = typeof en

/** 当前语言的文案。setLang 之后，引用方读到的就是新的。 */
export let t: Dict = en
export let lang: Lang = 'en'

export const langOf = (locale?: string): Lang => (/^zh\b/i.test(locale ?? '') ? 'zh' : 'en')

export function setLang(next: Lang): void {
  lang = next
  t = next === 'zh' ? zh : en
}

export const systemLocale = () => Intl.DateTimeFormat().resolvedOptions().locale
