// 产品名只写在 src/brand；清单和说明页没法引用它，这里对齐。
import { assert, test } from 'orca/testing'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { BRAND } from '../../src/brand/index.ts'

const read = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')

test('清单、许可证和说明页用的是同一个名字，引用的图片都在', () => {
  const manifest = JSON.parse(read('orca-plugin.json'))
  assert.equal(manifest.id, BRAND.id)
  assert.equal(manifest.name, BRAND.name)
  assert.equal(manifest.license, 'MIT')
  assert.equal(manifest.engines.orca, '>=1.4.328')
  const editor = manifest.contributes.customEditors[0]
  assert.deepEqual([editor.filenames, editor.extensions], [[BRAND.page], [BRAND.dir]])
  const images = [manifest.icon, manifest.cover.path, ...manifest.screenshots.map((s: any) => s.path)]
  for (const image of images) assert.ok(existsSync(new URL(`../../${image}`, import.meta.url)) && statSync(new URL(`../../${image}`, import.meta.url)).size > 0, image)
  // 从目录页或目录编号安装才计入 Orca 的安装数，用 Git 地址装的不计。
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const text = read(file)
    assert.ok(text.includes(BRAND.name) && text.includes(`https://orca.dev/plugins/${BRAND.repo}`) && text.includes(`orca plugin install ${BRAND.repo.replace('/', '.')}\n`), file)
  }
  assert.ok(read('README.zh-CN.md').includes(BRAND.nameZh))
})
