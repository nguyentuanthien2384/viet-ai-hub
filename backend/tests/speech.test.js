import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { synthesize } from '../controllers/aiDemo/generateAudioForAiDemo.js';

class Socket extends EventEmitter {
    constructor() {
        super();
        queueMicrotask(() => this.emit('open'));
    }
    send(request) {
        this.request = JSON.parse(request);
        this.emit('message', JSON.stringify({ type: 'response.output_audio.delta', delta: 'AQI=' }));
        this.emit('message', JSON.stringify({ type: 'response.done', response: { status: 'completed' } }));
    }
    terminate() { this.emit('close'); }
}

test('Realtime PCM is returned as mono 24kHz WAV', async () => {
    const wav = await synthesize('Xin chào', 'gpt-realtime-2.1-mini', 'local-placeholder', Socket);
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
    assert.equal(wav.readUInt32LE(24), 24000);
    assert.deepEqual([...wav.subarray(44)], [1, 2]);
});
test('Realtime errors and missing credentials do not yield empty audio', async () => {
    assert.throws(() => synthesize('test', 'model', ''), { status: 503 });
    class Failing extends Socket {
        send() { this.emit('message', JSON.stringify({ type: 'error' })); }
    }
    await assert.rejects(synthesize('test', 'model', 'placeholder', Failing), { status: 502 });
});

test('Realtime failures preserve billing classification for the client', async () => {
    class NoCredits extends Socket {
        send() {
            this.emit('message', JSON.stringify({ type: 'response.done', response: {
                status: 'failed', status_details: { error: { code: 'credit_balance_exhausted' } },
            } }));
        }
    }
    await assert.rejects(synthesize('test', 'model', 'placeholder', NoCredits),
        { status: 429, code: 'OPENAI_CREDIT_EXHAUSTED' });
});
