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
 assert.equal(Object.keys(A.MAWS_REQUESTS).length,9);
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
 const recent='rules\nПоследние посты: '+JSON.stringify([{text:'a'.repeat(200)},{text:'b'}]);
 const fitted=await A.mawsFitRequestInput(c,'system',recent,{inputTokens:100},'main-plan');
 assert.equal(fitted,'rules\nПоследние посты: [{"text":"b"}]');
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
 console.log('PASS: request-level overrides, preset inheritance, input guard, local token count, actual service payload and isolated state');
})().catch(error=>{console.error(error);process.exitCode=1;});
