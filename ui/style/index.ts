// 版式和颜色照批准的设计稿；不跟随 Orca 主题。
import board from './board.ts'
import content from './content.ts'
import extra from './extra.ts'
import media from './media.ts'
import shell from './shell.ts'

export default [shell, content, extra, board, media].join('\n')
