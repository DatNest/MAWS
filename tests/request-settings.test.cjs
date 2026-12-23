const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const engine = fs.readFileSync(path.join(__dirname,'..','engine.js'),'utf8');
const env = {window:{__MAWS_UNIVERSAL_TEST_ONLY__:true},console};
let tokenCalls=0, serviceCalls=[];
env.fetch=async (url,options)=>{
 assert.equal(url,'/api/tokenizers/qwen2/encode');
 assert.equal(options.credentials,'same-origin');
 tokenCalls++;
 return {ok:true,json:async()=>({ids:Array.from(JSON.parse(options.body).text)})};
};
vm.runInNewContext(engine,env,{filename:'engine.js'});
const A=env.window.__MAWS_UNIVERSAL_API__;
const plain=value=>JSON.parse(JSON.stringify(value));
const preset={openai_max_tokens:800,openai_max_context:4000,temperature:0.7,top_p:0.8};
const c={
 getRequestHeaders:()=>({}),
 ConnectionManagerRequestService:{
  getProfile:()=>({id:'selected',api:'chat',preset:'p'}),
  getSupportedProfiles:()=>[{id:'selected'}],
  sendRequest:async (...args)=>{serviceCalls.push(args);return 'OK';}
 },
 CONNECT_API_MAP:{chat:{selected:'openai'}},
 getPresetManager:()=>({getCompletionPresetByName:()=>preset})
};
const state={...A.defaultState(),auditorProfileId:'selected',requestOverrides:{'scene-scan':{outputTokens:1200,temperature:0,topP:0.5,inputTokens:0}}};
(async()=>{
 assert.equal(Object.keys(A.MAWS_REQUESTS).length,15);
 for(const [id,[label,first,second]] of Object.entries(A.MAWS_REQUESTS)){assert.ok(label);if(id!=='all')assert.ok(first>=1000&&second>=first,id);}
 assert.deepEqual(plain(A.defaultState().requestOverrides),{});
 let r=A.mawsResolveRequestSettings(c,state,'scene-scan',6500);
 assert.equal(r.outputTokens,1200);assert.equal(r.inputTokens,0);
 assert.deepEqual(plain(r.payload),{temperature:0,top_p:0.5});
 r=A.mawsResolveRequestSettings(c,state,'audit',3000);
 assert.equal(r.outputTokens,800);assert.equal(r.inputTokens,3200);
 assert.deepEqual(plain(r.payload),{temperature:0.7,top_p:0.8});
 r=A.mawsResolveRequestSettings({},state,'audit',3000);
 assert.equal(r.outputTokens,3000);assert.equal(r.inputTokens,undefined);
 const normalized=A.normalize({...state,requestOverrides:{audit:{inputTokens:'0',outputTokens:-1,temperature:3,topP:'0.5',unknown:5},unknown:{outputTokens:5}}});
 assert.deepEqual(plain(normalized.requestOverrides),{audit:{inputTokens:0,topP:0.5}});
 assert.equal(A.normalize(state).requestOverrides['scene-scan'].outputTokens,1200);
 const tc={...c,CONNECT_API_MAP:{chat:{selected:'textgenerationwebui'}},getPresetManager:()=>({getCompletionPresetByName:()=>({genamt:100,max_length:1000,temp:0.3,top_p:0.9})})};
 r=A.mawsResolveRequestSettings(tc,state,'summary',6500);
 assert.equal(r.outputTokens,100);assert.equal(r.inputTokens,900);assert.equal(r.payload.temperature,0.3);
 const recent='rules\nRecent posts: '+JSON.stringify([{text:'a'.repeat(200)},{text:'b'}]);
 const fitted=await A.mawsFitRequestInput(c,'system',recent,{inputTokens:100},'main-plan');
 assert.equal(fitted,'rules\nRecent posts: [{"text":"b"}]');
 await assert.rejects(A.mawsFitRequestInput(c,'system','x'.repeat(200),{inputTokens:50},'summary'),e=>e.code==='MAWS_INPUT_LIMIT');
 await assert.rejects(A.mawsFitRequestInput(c,'system','x',{noInputBudget:true,inputTokens:0},'audit'),/не оставляет места/);
 assert.equal(tokenCalls,3);
 assert.equal(await A.mawsServiceRequest(c,state,'request body',6500,'scene-scan'),'OK');
 const [profile,messages,maxTokens,options,payload]=serviceCalls[0];
 assert.equal(profile,'selected');assert.equal(maxTokens,1200);
 assert.equal(messages[1].content,'request body');
 assert.equal(options.includePreset,false);assert.equal(options.includeInstruct,false);
 assert.deepEqual(plain(payload),{temperature:0,top_p:0.5});
 assert.deepEqual(preset,{openai_max_tokens:800,openai_max_context:4000,temperature:0.7,top_p:0.8});
 // One number for every request: weaker than the request's own one, stronger than the preset.
 const shared={...state,requestOverrides:{...state.requestOverrides,all:{outputTokens:20000,temperature:1}}};
 assert.deepEqual(plain(A.normalize(shared).requestOverrides.all),{outputTokens:20000,temperature:1});
 for(const id of Object.keys(A.MAWS_REQUESTS).filter(id=>id!=='all'&&id!=='scene-scan')){
  r=A.mawsResolveRequestSettings(c,shared,id,5);
  assert.equal(r.outputTokens,20000,id);assert.equal(r.outputLimitFixed,true);assert.equal(r.payload.temperature,1);assert.equal(r.payload.top_p,0.8);
 }
 r=A.mawsResolveRequestSettings(c,shared,'scene-scan',5);
 assert.equal(r.outputTokens,1200);assert.equal(r.payload.temperature,0);

 // A cut-off text is asked for once more with more room; a number set by the player is never exceeded.
 const replies=[],asked=[],reply=(content,reason='stop')=>({choices:[{message:{content},finish_reason:reason}]});
 const free={...c,getPresetManager:()=>({getCompletionPresetByName:()=>({})}),ConnectionManagerRequestService:{...c.ConnectionManagerRequestService,
  sendRequest:async (_id,_messages,limit)=>{asked.push(limit);const next=replies.shift();if(next instanceof Error)throw next;return next;}}};
 const open={...A.defaultState(),auditorProfileId:'selected'},alive=()=>true;
 const text=async (list,st=open,pending=alive)=>{replies.splice(0,9,...list);asked.length=0;return {...await A.wholeText(free,st,'prompt','summary',pending),asked:[...asked]};};
 let got=await text([reply('Весь итог')]);assert.equal(got.text,'Весь итог');assert.equal(got.cut,false);assert.deepEqual(got.asked,[6500]);
 got=await text([reply('Половина','length'),reply('Весь итог')]);assert.equal(got.text,'Весь итог');assert.equal(got.cut,false);assert.deepEqual(got.asked,[6500,13000]);
 got=await text([reply('','length'),reply('Весь итог')]);assert.equal(got.text,'Весь итог');assert.deepEqual(got.asked,[6500,13000]);
 got=await text([reply('','length'),reply('Половина','max_tokens')]);assert.equal(got.cut,true);assert.equal(got.limit,13000);assert.deepEqual(got.asked,[6500,13000]);
 got=await text([reply('Половина','length'),Error('limit is too large')]);assert.equal(got.text,'Половина');assert.equal(got.cut,true);assert.equal(got.limit,6500);
 const own={...open,requestOverrides:{summary:{outputTokens:900}}};
 got=await text([reply('Половина','length')],own);assert.equal(got.cut,true);assert.equal(got.limit,900);assert.deepEqual(got.asked,[900]);
 await assert.rejects(text([reply('','length')],own),/исчерпал/);assert.deepEqual(asked,[900]);
 got=await text([reply('Половина','length')],open,()=>false);assert.deepEqual(got.asked,[6500],'a closed window asks nothing');
 // Side stories: an empty reply and a half of the plan both get their second try.
 const plan=JSON.stringify({arcs:[{title:'А',goals:[{title:'Ц',complete_when:'ц'}],endings:[{title:'И',complete_when:'и'}]}]});
 const side=async list=>{replies.splice(0,9,...list);asked.length=0;return A.sideReply(free,open,'prompt','side-plan','plan',alive);};
 assert.equal(await side([reply('','length'),reply(plan)]),plan);assert.deepEqual(asked,[8000,16000]);
 assert.equal(await side([reply(plan.slice(0,40),'length'),reply(plan)]),plan);assert.deepEqual(asked,[8000,16000]);
 await assert.rejects(side([reply('','stop')]));assert.deepEqual(asked,[8000]);
 // Repeating a summary: a half without its ending is replaced, a good or hand-filled half stays.
 const merge=(draft,result)=>plain(A.mergeSummaryDraft(draft,result));
 const cutDraft={partial:true,cut:'memoryText',summary:'тезисы',memoryText:'Обрыв на полусл'};
 assert.deepEqual(merge(cutDraft,{summary:'новые',memoryText:'Целый итог.'}),{summary:'тезисы',memoryText:'Целый итог.',error:'',memoryError:'',cut:''});
 assert.deepEqual(merge(cutDraft,{summary:'новые',memoryText:'Снова обр',cut:true,memoryError:'лимит'}),{summary:'тезисы',memoryText:'Снова обр',error:'',memoryError:'лимит',cut:'memoryText'});
 assert.deepEqual(merge(cutDraft,{error:'сбой',memoryError:'не получен'}),{summary:'тезисы',memoryText:'Обрыв на полусл',error:'',memoryError:'не получен',cut:'memoryText'});
 assert.deepEqual(merge({partial:true,cut:'summary',summary:'• Наш',memoryText:'вписано рукой'},{summary:'• Нашли зонт.',memoryText:'память'}),{summary:'• Нашли зонт.',memoryText:'вписано рукой',error:'',memoryError:'',cut:''});
 assert.deepEqual(merge({partial:true,cut:'',summary:'тезисы',memoryText:''},{summary:'новые',memoryText:'память'}),{summary:'тезисы',memoryText:'память',error:'',memoryError:'',cut:''});
 assert.equal(merge({partial:false,cut:'',summary:'а',memoryText:'б'},{summary:'в',memoryText:'г'}).memoryText,'г');
 assert.equal(merge({},{summary:'',memoryText:'',error:'сбой',memoryError:'нет'}).error,'сбой');
 console.log('PASS: request-level overrides, preset inheritance, input guard, local token count, actual service payload and isolated state');
})().catch(error=>{console.error(error);process.exitCode=1;});
