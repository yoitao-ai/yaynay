// 设计稿没画到的：日志、交给…、错误提示、定时任务折叠、新窗口按钮。
export default String.raw`
/* 设计稿没画到的部分，沿用同一套样式 */
.sub{display:block}
.rw{position:relative;display:flex;align-items:center}
.rw>.row{flex:1;min-width:0}
.rw>.win{margin-right:10px}
.win{flex:none;color:var(--soft);padding:2px 6px;border-radius:8px;opacity:0}
.rw:hover>.win,.rw:focus-within>.win,.tw:hover>.win,.tw:focus-within>.win,.big>.win{opacity:1}
.tw{position:relative;display:grid}
.tw>.win{position:absolute;right:8px;bottom:8px;background:var(--c,#10161f);background:rgba(10,14,20,.55);color:#fff}
.tile .tp .ago{margin-left:auto;white-space:nowrap}.tile .tp .need{margin-left:auto}
.tile{min-width:0;overflow-wrap:anywhere}
.acts button>span{min-width:0;overflow-wrap:anywhere}
.acts .detail{display:block;font-size:12.5px;font-weight:400;opacity:.85}
.acts button[aria-pressed=true]{box-shadow:inset 0 0 0 2px #fff}
.acts button.rec[aria-pressed=true]{box-shadow:inset 0 0 0 2px #151b24}
.now .who b{font-weight:600}
.row+.row,.rw+.rw>.row,details .rw:first-of-type>.row{background:linear-gradient(var(--hair),var(--hair)) 58px 0/calc(100% - 76px) 1px no-repeat}
details>.row:first-of-type{background:linear-gradient(var(--hair),var(--hair)) 58px 0/calc(100% - 76px) 1px no-repeat}
.box .rw:last-child,.box>details:last-child{margin-bottom:6px}
details[open]>summary{display:list-item;list-style:none}
details .opened,details[open] .closed{display:none}details[open] .opened{display:inline}
.row.my{align-items:start}.row.my>.bd{padding:9px 0}.row.my>.ck{margin-top:12px}.row.my>.tr{padding-top:9px;display:flex;flex-direction:column;align-items:flex-end}
.row.my b{overflow-wrap:anywhere}
.row.my>.bd:has(~.dp){padding-bottom:2px}
button.lk{margin-right:10px}button.lk:hover{color:var(--tx)}
.ops{display:inline-flex;gap:8px;font-size:12.5px;color:var(--soft);opacity:0}
.ops button:hover{color:var(--tx)}
.row.my:hover .ops,.row.my:focus-within .ops{opacity:1}
.dp{grid-column:2/4;display:flex;gap:2px 8px;flex-wrap:wrap;align-items:baseline;font-size:12.5px;color:var(--soft);padding-bottom:9px}
.link{font-size:12.5px;color:var(--soft);text-decoration:underline;text-underline-offset:3px}
.todoform .add{margin-bottom:6px}
.linkrow{display:flex;align-items:center;gap:8px;margin:0 18px 8px;font-size:12.5px;white-space:nowrap}
.linkrow select{min-width:0;max-width:100%;border:0;border-radius:9px;padding:3px 8px;background:var(--raise);color:var(--tx)}
.todoform:not(:focus-within):has(input:placeholder-shown) .linkrow{display:none}
.head>div{min-width:0}
.give{white-space:nowrap}.give:disabled{opacity:.5;cursor:default}
.hand{display:flex;flex-direction:column;gap:8px;background:var(--raise);border-radius:14px;padding:12px;margin:2px 14px 10px}
.hand select,.hand textarea{width:100%;border:0;border-radius:10px;padding:7px 10px;background:var(--card)}
.hand textarea{resize:vertical;min-height:90px}
.hand .rep{display:flex;flex-wrap:wrap;gap:8px}
.hand button{background:var(--card);border-radius:9px;padding:5px 13px}
.hand button.rec{background:var(--tx);color:var(--page);font-weight:600}
.hand button:disabled{opacity:.5;cursor:default}
.gh button{display:flex;align-items:center;gap:10px;font-weight:600}
.gh .num{font-size:14px;font-weight:400}
.gt>.tiles{margin-top:12px}
.big>.nm{min-width:0;overflow-wrap:anywhere}
.big .win{font-size:16px}
.err{background:var(--card);border-radius:14px;padding:10px 16px;margin:0 0 16px;color:var(--soft);overflow-wrap:anywhere}
.box .err{background:var(--raise);margin:4px 14px 8px}.now .err{margin-top:10px}
.err .rep{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}.err .rep button{box-shadow:inset 0 0 0 1px var(--soft);color:var(--tx);border-radius:9px;padding:5px 12px}
.small{font-size:12.5px}
.log{max-width:920px}
.days{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
.days button{background:var(--card);border-radius:13px;padding:7px 14px;min-width:84px}
.days button span{display:block;font-size:12px}
.days button[aria-pressed=true]{background:var(--raise);font-weight:600;box-shadow:inset 0 0 0 1px var(--soft)}
.bar{display:flex;flex-wrap:wrap;gap:8px 10px;align-items:center;margin-bottom:12px}
.bar select{border:0;border-radius:9px;padding:4px 8px;background:var(--raise);max-width:100%}
.log>.bar select,.log>.bar .give{background:var(--card)}
.log>.box{margin:0 0 16px}
.pad{padding:0 18px 6px}
.sent{background:var(--raise);border-radius:11px;padding:10px 12px;margin:0 0 10px;max-height:320px;overflow:auto;font-size:12px;white-space:pre-wrap;overflow-wrap:anywhere}
.pad>.more{padding-left:0}
.sumtext{overflow-wrap:anywhere;padding-bottom:8px;max-width:80ch}
.sumtext h3{font-size:14px;font-weight:600;margin:16px 0 6px}
.sumtext p{margin:8px 0}
.sumtext ul{margin:0;padding-left:1.2em}.sumtext li{margin:4px 0}.sumtext b{font-weight:600}
.more{display:block;width:100%;font-size:13px;color:var(--soft);padding:9px 18px 11px 58px}.more:hover{color:var(--tx)}
#toast span{overflow-wrap:anywhere;min-width:0}
.lang{font-size:13px;font-weight:600}
.welcome{display:grid;gap:22px;max-width:640px}.welcome p{margin:12px 0}.welcome ol{padding-left:1.3em;margin:0 0 16px}.welcome li{margin:6px 0}
.try{background:var(--amber);color:var(--amber-ink);font-weight:600;border-radius:10px;padding:8px 16px;margin-bottom:12px}
.problem{background:var(--card);box-shadow:inset 4px 0 0 var(--amber);border-radius:14px;padding:12px 18px;margin:0 0 16px;overflow-wrap:anywhere}.problem p{margin:4px 0 0;color:var(--soft)}
.sample{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between;background:var(--amber);color:var(--amber-ink);border-radius:14px;padding:9px 16px;margin:0 0 16px;font-weight:600}
.sample button{background:var(--amber-ink);color:#fff;border-radius:9px;padding:4px 12px;white-space:nowrap}.sample :focus-visible{outline-color:var(--amber-ink)}
`
