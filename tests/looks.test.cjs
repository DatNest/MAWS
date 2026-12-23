'use strict';
// The three looks: the setting itself, and that the two new ones do not lean on anything of the ordinary one.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8').replace(/\r\n/g,'\n'),engine=read('engine.js'),css=read('style.css');
const box={window:{__MAWS_UNIVERSAL_TEST_ONLY__:true},console,setTimeout,clearTimeout,structuredClone,TextEncoder,TextDecoder,URL};box.window.window=box.window;box.globalThis=box;
vm.runInNewContext(engine,box);
const A=box.window.__MAWS_UNIVERSAL_API__;

// The setting: ordinary by default, unknown values fall back, the shared set carries it to every chat.
assert.equal(A.defaultState().look,'plain');
assert.equal(A.normalize({version:43}).look,'plain','a chat saved before the looks opens in the ordinary one');
for(const look of ['plain','glass','min'])assert.equal(A.normalize({version:43,look}).look,look);
for(const broken of ['neon','',null,7,{},['glass'],'constructor'])assert.equal(A.normalize({version:43,look:broken}).look,'plain');
const shared=A.pickSettings({...A.defaultState(),look:'min'});
assert.equal(shared.look,'min');
assert.equal(A.withSharedSettings(A.defaultState(),shared).look,'min');
assert.equal(A.withSharedSettings({...A.defaultState(),look:'glass',ownSettings:true},shared).look,'glass','a chat with its own settings keeps its look');

// The drawing code of the looks.
const from=engine.indexOf('// ── Two more looks'),to=engine.indexOf('// ── End of the looks ──');
assert.ok(from>0&&to>from);
const looks=engine.slice(from,to);
assert.ok(!/\b(?:window|document)\./.test(looks),'the looks draw in the page of the Tavern');
// Every action a look offers has a handler outside the looks.
const rest=engine.slice(0,from)+engine.slice(to),actions=new Set([...looks.matchAll(/lookAct\('([A-Za-z]+)'/g)].map(x=>x[1]).concat([...looks.matchAll(/data-action="([A-Za-z]+)"/g)].map(x=>x[1])));
assert.ok(actions.size>30);
for(const action of actions)assert.ok(new RegExp("(?:a|action|act|dataset\\.action)===?'"+action+"'|'"+action+"'[,\\]]|\""+action+"\"").test(rest),'no handler for '+action);
// Both looks draw every section of the panel.
for(const body of ['MG_BODY','MM_BODY']){const text=looks.slice(looks.indexOf('const '+body),looks.indexOf('\n',looks.indexOf('const '+body)+1)+400);for(const tab of ['scene','people','quests','mysteries','achievements'])assert.ok(text.includes(tab),body+' has no '+tab);}

// Styles: each rule of the looks stays inside its own look, letters are never smaller than 12px.
const own=css.slice(css.indexOf('/* Two more looks of the panel'));
assert.ok(own.length>10000);
for(const [,size] of own.matchAll(/font(?:-size)?:[^;{}]*?\b(\d+(?:\.\d+)?)px/g))assert.ok(+size>=12,'small letters: '+size);
assert.ok(!/url\(|@import/.test(own));
assert.ok(!css.slice(0,css.indexOf('/* Two more looks of the panel')).match(/\.m[gm]-[a-z]/),'the ordinary styles know nothing about the looks');
assert.match(own,/prefers-reduced-motion/);
// No rule reaches the cards of other extensions: every selector names something of MAWS.
{
 const bare=own.replace(/\/\*[\s\S]*?\*\//g,''),lost=[];
 for(const [,list] of bare.matchAll(/([^{};]+)\{/g)){
  const sel=list.trim();if(!sel||sel.startsWith('@')||/^(?:from|to|[\d.%,\s]+)$/.test(sel))continue;
  let depth=0,one='';const parts=[];for(const ch of sel){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&!depth){parts.push(one);one='';}else one+=ch;}parts.push(one);
  for(const part of parts)if(!/\.m[gmw](?:l?-|\b)|data-mw-look/.test(part))lost.push(part.trim());
 }
 assert.deepEqual(lost,[],'rules without an owner');
}
// Every variable used by the movement is set somewhere.
assert.ok(!own.includes('var(--from)'));
// The plan of a story that waits is told by neither look: the same list as in the ordinary card.
const told=engine.match(/if\((\[[^\]]+\])\.includes\(q\.status\)\)\{\n  const arcs=q\.arcs/)[1],planned=looks.match(/const LOOK_PLANNED=(\[[^\]]+\])/)[1];
assert.equal(planned,told);
const plainEmoji=[...looks.matchAll(/\p{Extended_Pictographic}/gu)].map(x=>x[0]);
for(const sign of plainEmoji)assert.ok(sign.codePointAt(0)<0x1FA70,'too new for Windows 10: '+sign);
console.log('PASS: the look setting, handlers of every action, both looks complete, isolated styles');
