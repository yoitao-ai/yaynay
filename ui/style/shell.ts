// 设计稿的颜色变量、底色和侧栏。
export default String.raw`
:root{--font:-apple-system,"SF Pro Text","PingFang SC",system-ui,sans-serif;--amber:#f2a93b;--amber-ink:#241a08}
[data-theme=dark]{color-scheme:dark;--page:#222b39;--card:#2e3949;--raise:#3b4759;--tx:#f0f3f7;--soft:#b3bdcb;--hair:rgba(255,255,255,.085);--glass:rgba(74,89,112,.45);--edge:rgba(255,255,255,.13);--shadow:0 18px 40px -18px rgba(5,10,18,.55)}
[data-theme=light]{color-scheme:light;--page:#dfe3e9;--card:#f8f9fb;--raise:#e8ebf0;--tx:#1a2029;--soft:#56606e;--hair:rgba(26,32,41,.1);--glass:rgba(246,248,251,.62);--edge:rgba(255,255,255,.85);--shadow:0 18px 40px -20px rgba(40,52,70,.35)}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--tx);font:14px/1.5 var(--font);-webkit-font-smoothing:antialiased;display:grid;grid-template-columns:236px minmax(0,1fr);gap:32px;padding:16px 32px 56px 16px;align-items:start}
button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer;border:0;background:none;padding:0;text-align:left}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}
.one{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.two{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.soft{color:var(--soft)}.num{font-variant-numeric:tabular-nums}
svg{display:block;width:1em;height:1em;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.ic{flex:none;display:grid;place-items:center;width:var(--s,28px);height:var(--s,28px);border-radius:27%;background:var(--c);color:#fff;font-size:calc(var(--s,28px)*.64)}
.need{background:var(--amber);color:var(--amber-ink);border-radius:99px;font-size:12px;font-weight:600;padding:1px 8px;white-space:nowrap}
.live{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.live::before{content:"";width:7px;height:7px;border-radius:50%;background:#4cc38a}
/* 侧栏：唯一用玻璃质感的地方 */
aside{position:sticky;top:16px;max-height:calc(100vh - 32px);overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--hair) transparent;background:var(--glass);-webkit-backdrop-filter:blur(28px) saturate(1.5);backdrop-filter:blur(28px) saturate(1.5);border-radius:22px;box-shadow:inset 0 0 0 1px var(--edge),var(--shadow);padding:12px 10px 14px}
.find{display:flex;align-items:center;gap:8px;background:var(--hair);border-radius:12px;padding:0 10px;margin:0 0 10px;color:var(--soft)}
.find input{flex:1;min-width:0;border:0;background:none;outline:0;padding:8px 0;color:var(--tx)}
.find:focus-within{box-shadow:0 0 0 2px var(--amber)}
::placeholder{color:var(--soft);opacity:1}
.nav{display:flex;align-items:center;gap:9px;width:100%;padding:4px 9px;border-radius:11px}
.nav>svg{font-size:19px;margin:3px 2px;color:var(--soft)}
.nav .one{flex:1}.nav .n{font-size:12px;color:var(--soft)}
.nav:hover{background:var(--hair)}.nav[aria-current=true]{background:var(--raise);font-weight:600}
.cap{font-size:12px;font-weight:600;color:var(--soft);padding:14px 10px 4px}
`
