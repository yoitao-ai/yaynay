// 事项页的看板，照 0.6.0 预览稿；颜色和图标沿用现有的变量和组件。
export default String.raw`
/* 看板 */
.head.vh>div>.soft{white-space:normal}.head>.ctl+.tools{margin-left:0}
.ctl{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.seg{display:flex;background:var(--card);border-radius:99px;padding:3px}
.seg button{padding:4px 14px;border-radius:99px;color:var(--soft);white-space:nowrap;text-align:center}
.seg button[aria-pressed=true]{background:var(--raise);color:var(--tx);font-weight:500}
.pill{background:var(--card);border-radius:99px;padding:7px 15px;white-space:nowrap}
.showm,.mvw{position:relative;display:inline-flex}
.pop{position:absolute;right:0;top:calc(100% + 6px);z-index:6;background:var(--raise);border-radius:16px;box-shadow:0 0 0 1px var(--edge),var(--shadow);color:var(--tx);font-size:14px}
.showm .pop{width:236px;padding:12px 16px}
.pop label{display:flex;align-items:center;gap:9px;padding:4px 0;cursor:pointer}.pop input{accent-color:#2b66c4;width:16px;height:16px;margin:0}
.pop b{display:block;font-weight:500;font-size:12.5px;color:var(--soft);margin-bottom:3px}.pop hr{border:0;border-top:1px solid var(--hair);margin:9px 0}
.mvw .pop{display:flex;flex-direction:column;min-width:136px;padding:5px}
.mvw .pop button{padding:6px 11px;border-radius:11px;white-space:nowrap}.mvw .pop button:hover{background:var(--hair)}
.kb{container-type:inline-size}
.needs{margin-bottom:30px}.needs>.box{margin-top:12px}
.khd{display:flex;align-items:baseline;gap:8px;margin:0 2px 12px}
.kmore{margin-left:auto;font-size:13px;color:var(--soft);text-decoration:underline 1px;text-underline-offset:4px}.kmore.narrow{display:none}
.strip{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.kask{background:color-mix(in oklab,var(--c) 84%,#0c1118);color:#fff;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:12px;min-width:0}
.kask .who{display:flex;align-items:center;gap:8px;font-size:12.5px;color:rgba(255,255,255,.86)}.kask .who>span:last-child{white-space:nowrap}.kask .ic{background:rgba(255,255,255,.17)}
.kask p{margin:0;font-size:17px;font-weight:600;line-height:1.35;flex:1;overflow-wrap:anywhere}
.kask .act{display:flex;flex-wrap:wrap;align-items:center;gap:8px 14px;font-size:13px}
.kask .yes{background:#fff;color:#1a2029;border-radius:10px;padding:7px 13px;font-weight:600;font-size:14px;overflow-wrap:anywhere}.kask .yes small{font-weight:400;color:#56606e;margin-left:7px;font-size:12px}
.kask .oth{text-decoration:underline 1px rgba(255,255,255,.55);text-underline-offset:4px}.kask small{font-size:12px;color:rgba(255,255,255,.85)}.kask .yes small{color:#56606e}
.kfull{margin-top:12px;max-width:640px}.kfull>.lnk{margin:8px 2px 0}
.ktabs{display:none}
.kcols{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:20px;align-items:start}
.kcol{min-width:0;border-radius:20px;min-height:220px;transition:box-shadow .15s,background .15s}
.kcol.over{background:var(--hair);box-shadow:0 0 0 8px var(--hair)}
.kcard{background:var(--card);border-radius:16px;padding:14px 14px 12px;margin-bottom:10px}
[data-card]{cursor:grab}.drag{opacity:.35}
.kt{display:flex;gap:10px;font-size:15px;font-weight:500;line-height:1.42;overflow-wrap:anywhere}.kt>:last-child{min-width:0}
.kck{width:20px;height:20px;border-radius:50%;flex:none;margin-top:1px;box-shadow:inset 0 0 0 1.6px var(--soft);display:grid;place-items:center;font-size:12px;color:transparent}.kck:hover{color:var(--soft)}
.kft{display:flex;align-items:center;gap:8px;margin-top:12px;font-size:12.5px;color:var(--soft)}.mine .kft{margin:5px 0 0 30px}
.kft .nm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}.kft .tm{margin-left:auto;white-space:nowrap;display:flex;align-items:center;gap:6px}
.mine .kft .nm{flex:none}.kft .lk{margin:0;white-space:nowrap;min-width:0;overflow:hidden}
.mv{width:24px;height:22px;text-align:center;border-radius:7px;font-size:15px;line-height:1;color:var(--soft)}.mv:hover{background:var(--hair)}
.ask{background:var(--raise);border-radius:11px;padding:9px 11px;margin-top:8px;font-size:13px;overflow-wrap:anywhere}.ask p{margin:0 0 8px}.ask .rep{display:flex;flex-wrap:wrap;gap:8px}.ask button{background:var(--card);border-radius:9px;padding:5px 12px}.ask button.rec{background:var(--tx);color:var(--page);font-weight:600}
.why{font-size:12.5px;color:var(--soft);margin-top:6px;overflow-wrap:anywhere}.why .link{margin-left:10px}
.kcard .dp{display:flex;padding:8px 0 0}.kcard .hand{margin:10px 0 0}
.kcard>.todoform .add{margin:0 0 6px}.kcard>.todoform .linkrow{margin:0}
.knew{display:flex;background:var(--card);border-radius:16px;margin-bottom:10px}.knew:focus-within{box-shadow:0 0 0 2px var(--amber)}
.knew input{flex:1;min-width:0;border:0;background:none;outline:0;padding:11px 14px}
.kcols summary{padding:6px 2px 12px}
.kcols details.wfold{border-top:1px solid var(--hair);margin-top:4px}
.kcols details.wfold>summary{display:flex;align-items:center;gap:8px;padding:12px 2px}
.wfold>summary::after{content:"";width:6px;height:6px;border:solid currentColor;border-width:0 1.6px 1.6px 0;transform:rotate(45deg);margin:-3px 4px 0 auto}.wfold[open]>summary::after{transform:rotate(-135deg);margin-top:3px}
.day{font-size:12.5px;color:var(--soft);margin:14px 2px 4px}.khd+.day{margin-top:2px}
.drow{display:flex;gap:10px;align-items:center;padding:9px 2px;border-bottom:1px solid var(--hair);color:var(--soft)}.drow .nm{flex:1;min-width:0;overflow-wrap:anywhere}
.drow .ic{font-size:12px}.drow .ok{flex:none;width:20px;height:20px;border-radius:50%;background:var(--card);display:grid;place-items:center;font-size:12px;font-style:normal}
.empty{color:var(--soft);padding:10px 2px}
@container (max-width:620px){
.strip{grid-template-columns:minmax(0,1fr)}.strip:not(.all) .kask:nth-child(n+2){display:none}.kmore.narrow{display:block}
.ktabs{display:flex;margin-bottom:14px}.ktabs button{flex:1;padding:6px 4px}.kcols{display:block}.kcol:not(.on){display:none}.kcol>.khd{display:none}.kcol>.khd+.day{margin-top:2px}}
`
