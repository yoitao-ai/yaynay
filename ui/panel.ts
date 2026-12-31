// 右侧栏面板的入口。必须和整页分开：Orca 按入口路径认页面种类，和编辑器共用入口的面板
// 会被当成编辑器页，带着一个 get() 永远不返回的 orca.document。顺序不能换：先标记，再启动。
import './in-panel.ts'
import './app.ts'
