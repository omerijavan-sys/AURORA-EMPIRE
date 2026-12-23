import{c as u}from"./index-D4bHYrwC.js";/**
 * @license lucide-react v0.462.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const _=u("ExternalLink",[["path",{d:"M15 3h6v6",key:"1q9fwt"}],["path",{d:"M10 14 21 3",key:"gplh6r"}],["path",{d:"M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",key:"a6xqqp"}]]);/**
 * @license lucide-react v0.462.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const $=u("FileCode",[["path",{d:"M10 12.5 8 15l2 2.5",key:"1tg20x"}],["path",{d:"m14 12.5 2 2.5-2 2.5",key:"yinavb"}],["path",{d:"M14 2v4a2 2 0 0 0 2 2h4",key:"tnqrlb"}],["path",{d:"M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z",key:"1mlx9k"}]]),m=/<aura_file\s+path="([^"]+)"\s*>\n?([\s\S]*?)<\/aura_file>/g,f=/<aura_delete\s+path="([^"]+)"\s*\/?>(?:<\/aura_delete>)?/g,g=/<aura_read\s+path="([^"]+)"\s*\/?>(?:<\/aura_read>)?/g,k=/<aura_commit>([\s\S]*?)<\/aura_commit>/,p=t=>{const e=t.trim().replace(/^\.?\//,"");return e&&!e.startsWith("/")&&!e.split("/").some(a=>a===".."||a===""||a===".git")&&e.length<300?e:null},y=t=>{const e=t.match(/^\s*```[\w.+-]*\n([\s\S]*?)\n```\s*$/);return e?e[1]+`
`:t};function M(t){var r;const e=[];for(const n of t.matchAll(m)){const s=p(n[1]);s&&e.push({path:s,content:y(n[2])})}for(const n of t.matchAll(f)){const s=p(n[1]);s&&e.push({path:s,content:null})}const a=[...t.matchAll(g)].map(n=>p(n[1])).filter(n=>!!n),o=(((r=t.match(k))==null?void 0:r[1])??"").trim().slice(0,300);return{edits:e,reads:a,commit:o,prose:w(t)}}const w=t=>t.replace(m,"").replace(f,"").replace(g,"").replace(k,"").replace(/<aura_(file|commit)[\s\S]*$/,"").replace(/\n{3,}/g,`

`).trim();function b(t,e){const a=t.split(`
`),o=e.split(`
`);if(a.length*o.length>4e6)return[...a.map(i=>({kind:"del",text:i})),...o.map(i=>({kind:"add",text:i}))];const r=a.length,n=o.length,s=Array.from({length:r+1},()=>new Uint32Array(n+1));for(let i=r-1;i>=0;i--)for(let c=n-1;c>=0;c--)s[i][c]=a[i]===o[c]?s[i+1][c+1]+1:Math.max(s[i+1][c],s[i][c+1]);const d=[];let l=0,h=0;for(;l<r&&h<n;)a[l]===o[h]?(d.push({kind:"same",text:a[l]}),l++,h++):s[l+1][h]>=s[l][h+1]?d.push({kind:"del",text:a[l++]}):d.push({kind:"add",text:o[h++]});for(;l<r;)d.push({kind:"del",text:a[l++]});for(;h<n;)d.push({kind:"add",text:o[h++]});return d}const v=t=>({add:t.filter(e=>e.kind==="add").length,del:t.filter(e=>e.kind==="del").length}),A=(t,e,a,o,r)=>`You are Aurora in Aura Code, a coding assistant working on the GitHub repository ${t} (branch ${e}). You can read and change its files. The person reviews every change before it is committed and pushed.

How to work:
- To change or create a file, output its COMPLETE new content in one block, exactly like this (no other wrapping):
<aura_file path="path/from/repo/root.ext">
...the whole file...
</aura_file>
- To delete a file: <aura_delete path="path/to/file"/>
- If you need to see a file you don't have below, ask for it and stop: <aura_read path="path/to/file"/> (up to 5 at a time). Don't guess at the contents of files you haven't seen.
- When you change files, also suggest a short commit message: <aura_commit>Fix the login button on small screens</aura_commit>
- Outside the blocks, explain briefly what you changed and why, and anything the person must do (secrets, settings, commands). Keep code style consistent with the repository.
- Never put passwords, tokens or keys into files.

Files in the repository (${a.length}${a.length>600?", first 600 shown":""}):
${a.slice(0,600).join(`
`)}
${r.length?`
Files already changed in this session (not yet committed): ${r.join(", ")}
`:""}
${o.map(n=>`
--- ${n.path} ---
${n.content}`).join(`
`)}`;export{_ as E,$ as F,A as S,v as a,b as d,M as p,w as s};
