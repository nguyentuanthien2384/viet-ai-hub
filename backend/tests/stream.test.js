import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {readStream} from '../stream.js';
import {transcript} from '../controllers/aiDemo/postSpeechToTextForAiDemo.js';

function frames(...events) {
    const bytes = new TextEncoder().encode(events.map(data =>
        'data: '+(typeof data === 'string'?data:JSON.stringify(data))+'\r\n\r\n').join(''));
    return new Response(new ReadableStream({start(controller){
        for (let i=0;i<bytes.length;i+=3) controller.enqueue(bytes.slice(i,i+3));
        controller.close();
    }}),{headers:{'content-type':'text/event-stream'}});
}

test('OpenAI UTF-8 deltas survive split frames, include usage, reject incomplete answers',async()=>{
    const part={choices:[{delta:{content:'Chào bạn'},finish_reason:'stop'}]};
    const seen=[];
    const stream={usage:{},emit:d=>seen.push(d)};
    const result=await readStream(frames(part,{usage:{prompt_tokens:9,completion_tokens:4}},'[DONE]'),stream,'openai');
    assert.equal(result,'Chào bạn');
    assert.deepEqual(stream.usage,{input:9,output:4});
    assert.deepEqual(seen,[{delta:'Chào bạn'}]);
    await assert.rejects(readStream(frames(part),stream,'openai'),{code:'PROVIDER_INCOMPLETE'});
});

test('Claude and Gemini streams only emit answer text and validate finish reasons',async()=>{
    const delta={type:'content_block_delta',delta:{text:'answer'}};
    const stop={type:'message_stop'};
    for(const engine of ['anthropic','gwai']){
        const stream={usage:{},emit:()=>{}};
        assert.equal(await readStream(frames(delta,{type:'message_delta',delta:{stop_reason:'end_turn'},usage:{output_tokens:3}},stop),stream,engine),'answer');
        assert.equal(stream.usage.output,3);
        await assert.rejects(readStream(frames(delta,{type:'message_delta',delta:{stop_reason:'max_tokens'}},stop),stream,engine),{code:'PROVIDER_INCOMPLETE'});
    }
    const res=frames({candidates:[{content:{parts:[{text:'private',thought:true},{text:'answer'}]},finishReason:'STOP'}]});
    assert.equal(await readStream(res,{usage:{},emit:d=>assert.equal(d.delta,'answer')},'gemini'),'answer');
});

test('client cancellation aborts the provider request while streaming',{timeout:5000},async t=>{
    const original=global.fetch;
    process.env.HUB_SERVICE_TOKEN='s'.repeat(40);
    process.env.HUB_STATE_MONGODB_URI='';
    process.env.OPENAI_TOKEN='test';
    process.env.CHAT_PROVIDER='openai';
    const aborted=Promise.withResolvers();
    global.fetch=async(url,{signal,body})=>{
        assert.equal(JSON.parse(body).stream,true);
        return new Response(new ReadableStream({start(controller){
            controller.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"early"}}]}\n\n'));
            signal.addEventListener('abort',()=>{controller.error(Error('aborted'));aborted.resolve();});
        }}),{headers:{'content-type':'text/event-stream'}});
    };
    const {default:app}=await import('../app.js');
    const server=app.listen(0,'127.0.0.1');
    t.after(()=>{global.fetch=original;server.closeAllConnections();server.close();});
    await once(server,'listening');
    const controller=new AbortController();
    const res=await original('http://127.0.0.1:'+server.address().port+'/ai-demos/chat',{
        method:'POST',signal:controller.signal,headers:{'content-type':'application/json',
        'X-Hub-User':'a'.repeat(64),'X-Hub-Service':process.env.HUB_SERVICE_TOKEN,accept:'text/event-stream'},
        body:JSON.stringify({messages:[{role:'user',content:'hello'}]})});
    assert.match(new TextDecoder().decode((await res.body.getReader().read()).value),/early/);
    controller.abort();
    await aborted.promise;
});

test('speaker labels and timestamps require valid time ranges',()=>{
    const segment={start:0,end:1.3,speaker:'A',text:'Hello'};
    assert.equal(transcript([segment]).text,'A: Hello');
    assert.throws(()=>transcript([{...segment,start:2}]));
});
