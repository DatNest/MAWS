// Raw [NAME] tags must be hidden again after another extension rewrites a post.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const engine=fs.readFileSync(path.join(__dirname,'../engine.js'),'utf8').replace(/\r\n/g,'\n');
const slice=(from,to)=>{const a=engine.indexOf(from),b=engine.indexOf(to,a);assert(a>=0&&b>a,from);return engine.slice(a,b);};

// Minimal stand-ins: one .mes_text body per message.
const message=()=>{
 const body={nodeType:1,__mwDecorated:'signature'};
 body.closest=selector=>selector==='.mes_text,.mes-text'?body:null;
 return body;
};
const rewrite=body=>({type:'childList',target:body,addedNodes:[],removedNodes:[]});
const stop={style:{display:'none'}};
const live=message();
let now=1_000_000,renders=0,onMutations;
const env={
 stopped:false,busy:false,Set,Map,
 Date:{now:()=>now},
 doc:{getElementById:id=>id==='mes_stop'?stop:null},
 mawsObservedRoot:{querySelector:()=>({contains:node=>node===live})},
 schedule(){renders++;},
 host:{MutationObserver:class{constructor(callback){onMutations=callback;}}},
 generationRunning:false,
};
vm.createContext(env);
vm.runInContext(slice('let generatingAt=null','\n}\n')+'\n}\n'+slice('function mawsMutationNeedsRender(','function mawsWatchCurrentChat()')+
 '\nthis.start=()=>{generationRunning=true;generationStartedAt=Date.now();};this.generating=mawsGenerating;',env);
const send=(...records)=>{renders=0;onMutations(records);return renders;};

// Several posts rewritten in one task: every one loses its stale mark.
const a=message(),b=message();
assert.equal(send(rewrite(a),rewrite(b)),1);
assert.equal(a.__mwDecorated,undefined);
assert.equal(b.__mwDecorated,undefined);

// While a reply streams, only other posts are redrawn, but no mark stays stale.
env.start();stop.style.display='flex';
live.__mwDecorated='signature';
assert.equal(send(rewrite(live)),0);
assert.equal(live.__mwDecorated,undefined);
assert.equal(send(rewrite(message())),1);

// Started without GENERATION_ENDED (slash command, no connection): not stuck.
stop.style.display='none';
assert.equal(env.generating(),true);
now+=6000;
assert.equal(env.generating(),false);
assert.equal(send(rewrite(live)),1);

// A prompt-token dry run is never treated as a generation.
assert.match(engine,/if\(name==='GENERATION_STARTED'&&args\[2\]===true\)\{redraw\(\);return;\}/);

console.log('PASS: dialogue tags restored after outside rewrites, dry runs and unfinished generations');
