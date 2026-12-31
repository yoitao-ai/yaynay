// 测试里等异步结果：等到条件成立，不按固定时长猜。
// 先存下原来的 setTimeout：有的测试会替换全局的。
const later = setTimeout

export async function until(done: () => unknown, ms = 15_000) {
  const end = Date.now() + ms
  while (!(await done())) {
    if (Date.now() > end) throw new Error(`等超时：${done}`)
    await new Promise((resolve) => later(resolve, 5))
  }
}
