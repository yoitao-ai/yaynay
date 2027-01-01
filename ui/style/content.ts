// 设计稿的主区：页头、卡片、当前这件、行、标签色块。
export default String.raw`
/* 主区 */
main{min-width:0;padding-top:10px}
.head{display:flex;flex-wrap:wrap;align-items:flex-end;gap:16px;margin-bottom:22px}.head>div{margin-right:auto}.head>.sp{display:none}
.head h1{font-size:32px;line-height:1.2;font-weight:600;letter-spacing:-.012em;margin:0;text-wrap:balance}
.head .soft{margin-bottom:3px}
.sp{flex:1}
.round{display:grid;place-items:center;width:36px;height:36px;border-radius:50%;background:var(--card);font-size:18px;color:var(--soft)}.round:hover{color:var(--tx)}
.tools{display:flex;gap:8px;margin-left:auto}
.place{display:flex;gap:7px;width:auto;border-radius:99px;padding:0 14px;white-space:nowrap}.place span{font-size:13px}
#menu{display:none}
.cols{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,1fr);gap:22px;align-items:start}
.box{background:var(--card);border-radius:22px;overflow:hidden}
.box+.box,.stack>*+*{margin-top:22px}
h2{font-size:17px;font-weight:600;line-height:1.3;margin:0}
.bt{display:flex;align-items:baseline;gap:8px;padding:16px 18px 8px}
.sec{display:flex;align-items:baseline;gap:10px;margin:36px 2px 14px}
.lnk{color:var(--soft);font-size:13px}.lnk:hover{color:var(--tx)}
/* 当前要拍板的一件 */
.now{background:color-mix(in oklab,var(--c) 84%,#0c1118);color:#fff;border-radius:22px;padding:20px 22px 16px;box-shadow:var(--shadow)}
.now .who{display:flex;align-items:center;gap:10px;font-size:13px}
.now .dim{color:rgba(255,255,255,.8)}
.now .who .ic{background:rgba(255,255,255,.17)}
.now h3{font-size:24px;line-height:1.35;font-weight:600;letter-spacing:-.008em;margin:16px 0 4px;overflow-wrap:anywhere;text-wrap:pretty}
.acts{display:grid;gap:7px;margin:18px 0 10px}
.acts button{display:flex;align-items:center;gap:12px;background:rgba(255,255,255,.13);border-radius:13px;padding:11px 15px;font-weight:500;font-size:15px;transition:background .15s}
.acts button:hover{background:rgba(255,255,255,.23)}
.acts button.rec{background:#fff;color:#151b24;font-weight:600}.acts button.rec:hover{background:#e9edf2}
.acts small{margin-left:auto;font-size:12px;font-weight:500;white-space:nowrap;color:#4b5563}
.own{display:flex;gap:8px;background:rgba(8,12,18,.24);border-radius:13px;padding:5px 5px 5px 15px}
.own input{flex:1;min-width:0;border:0;background:none;outline:0;color:#fff}.own input::placeholder{color:rgba(255,255,255,.78)}
.own:focus-within{box-shadow:0 0 0 2px rgba(255,255,255,.75)}
.own button{border-radius:9px;padding:6px 14px;font-weight:500;background:rgba(255,255,255,.17);white-space:nowrap}
.foot{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:13px;margin-top:13px;color:rgba(255,255,255,.85)}.foot button:hover{color:#fff;text-decoration:underline;text-underline-offset:3px}
.foot .sp{min-width:0}
/* 卡片底部一亮一灰。灰的 .76 是所有卡片底色上仍有 4.5:1 的下限，别再调暗。 */
.foot button:is([data-act=chat],[data-act=later]){text-decoration:underline 1px;text-underline-offset:4px}
.foot button[data-act=chat]{color:#fff;font-weight:500;text-decoration-color:rgba(255,255,255,.55)}
.foot button[data-act=chat]:hover{text-decoration-color:#fff}
.foot button[data-act=later]{color:rgba(255,255,255,.76);text-decoration-color:rgba(255,255,255,.4)}
.foot button[data-act=later]:hover,.foot button[data-act=later]:focus-visible{color:#fff;text-decoration-color:#fff}
.now .said{margin:16px 0 0;font-weight:500;overflow-wrap:anywhere}
.now .via{display:flex;flex-wrap:wrap;gap:2px 10px;margin:9px 0 0;font-size:12.5px;color:rgba(255,255,255,.85)}.now .via button{color:#fff;font-weight:600;text-decoration:underline 1px;text-underline-offset:4px}
/* 通用一行 */
.row{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:0 12px;align-items:center;width:100%;padding:0 18px}
.row>.bd{padding:10px 0;min-width:0}.row>.tr{font-size:12.5px;color:var(--soft);white-space:nowrap}
.row b{font-weight:500;display:block}.row .bd .soft{font-size:12.5px}
.row+.row,details .row:first-of-type{background:linear-gradient(var(--hair),var(--hair)) 58px 0/calc(100% - 76px) 1px no-repeat}
.row.my+.row.my{background-position:51px 0;background-size:calc(100% - 69px) 1px}
button.row:hover{background-color:var(--hair)}
summary{list-style:none;cursor:pointer;font-size:13px;color:var(--soft);padding:9px 18px 13px 58px}summary::-webkit-details-marker{display:none}summary:hover{color:var(--tx)}details[open]>summary{display:none}.gt summary{padding:12px 2px 0}
.box .row:last-child{margin-bottom:6px}
.add{display:flex;align-items:center;gap:10px;margin:4px 14px 6px;background:var(--raise);border-radius:12px;padding:4px 4px 4px 13px}
.add input{flex:1;min-width:0;border:0;background:none;outline:0;padding:5px 0}.add:focus-within{box-shadow:0 0 0 2px var(--amber)}
.add button{background:var(--amber);color:var(--amber-ink);font-weight:600;border-radius:9px;padding:5px 13px}
.ck{appearance:none;width:21px;height:21px;margin:0;border:1.8px solid var(--soft);border-radius:50%;cursor:pointer;display:grid;place-items:center}
.ck:checked{background:var(--amber);border-color:var(--amber)}.ck:checked::after{content:"";width:9px;height:4.5px;border:solid var(--amber-ink);border-width:0 0 2px 2px;transform:rotate(-45deg) translate(1px,-1px)}
.ok b{text-decoration:line-through;color:var(--soft);font-weight:400}
.give{font-size:13px;color:var(--tx);background:var(--raise);border-radius:9px;padding:3px 10px}.give:hover{background:var(--hair)}
.lk{display:inline-flex;align-items:center;gap:5px;font-size:12.5px;color:var(--soft)}.lk i{width:9px;height:9px;border-radius:3px;background:var(--c)}
.hint{font-size:12.5px;color:var(--soft);padding:4px 18px 14px}
/* 标签：每个一个颜色 */
.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(178px,1fr));gap:12px}
.tile{background:var(--c);color:#fff;border-radius:18px;padding:13px 14px 12px;min-height:128px;display:flex;flex-direction:column;gap:5px;transition:filter .15s}
.tile:hover{filter:brightness(1.13)}
.tile .tp{display:flex;align-items:center;gap:7px;font-size:12px;margin-bottom:3px}.tile .tp svg{font-size:15px}.tile .tp .live{margin-left:auto}.tile .tp .num{margin-left:auto}
.tile b{font-weight:600;line-height:1.4}.tile .say{font-size:12px;line-height:1.45;margin-top:auto;opacity:.9}
.tile .live::before{background:#fff}
.gh{display:flex;align-items:center;gap:10px;margin:30px 2px 12px;font-size:17px;font-weight:600}.gh:first-child{margin-top:0}
.board{columns:2 320px;column-gap:22px;margin-bottom:-22px}.board .box{margin:0 0 22px;break-inside:avoid}
.big{display:flex;gap:16px;align-items:center;margin-bottom:24px}.big h1{font-size:28px;line-height:1.25;font-weight:600;margin:0;letter-spacing:-.01em}.big p{margin:2px 0 0;max-width:64ch}
.open{background:var(--raise);border-radius:99px;padding:8px 17px;font-weight:500;white-space:nowrap}.open:hover{background:var(--card)}
#toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);display:flex;gap:16px;align-items:center;background:var(--glass);-webkit-backdrop-filter:blur(28px) saturate(1.5);backdrop-filter:blur(28px) saturate(1.5);box-shadow:inset 0 0 0 1px var(--edge),var(--shadow);border-radius:99px;padding:10px 20px;opacity:0;visibility:hidden;transition:.2s;max-width:90vw}
#toast.on{opacity:1;visibility:visible;transform:translate(-50%,0)}#toast button{color:var(--amber);font-weight:600;white-space:nowrap}[data-theme=light] #toast button{color:#8a5200}
`
