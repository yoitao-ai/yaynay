// 动效和窄窗口。必须放在最后。
export default String.raw`
@media (prefers-reduced-motion:no-preference){.now.fresh{animation:in .28s ease-out}@keyframes in{from{opacity:.4;transform:translateY(8px)}}}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}
@media (max-width:940px){.cols{grid-template-columns:minmax(0,1fr)}}
@media (max-width:760px){.place{width:36px;padding:0;justify-content:center}.place span{display:none}body{grid-template-columns:minmax(0,1fr);padding:14px 16px 48px}#menu{display:grid}aside{display:none;position:absolute;z-index:5;left:12px;right:12px;top:62px}body.m aside{display:block;background:var(--card);max-height:calc(100vh - 80px);position:fixed}main{padding-top:0}.head h1{font-size:26px}.now h3{font-size:21px}.big{flex-wrap:wrap}.tiles{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}}
@media (max-width:520px){body{padding:12px 12px 48px}aside{left:8px;right:8px}.head{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px 8px}.head>div{display:contents}.head .soft{margin:0}.head h1{grid-row:2;grid-column:1/-1}.head .sp{display:none}.head .tools{grid-row:1;grid-column:2}.head .ctl{grid-row:3;grid-column:1/-1}.ctl{position:relative}.showm{position:static}.showm .pop{right:auto;left:0}.tools{gap:6px}.now{padding:16px 14px 14px}.board{columns:1}}
`
