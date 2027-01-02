import base64
from io import BytesIO
import json
import os
from unittest import TestCase
from unittest.mock import patch

import httpx
import numpy as np
from PIL import Image

import serve
import storyboard
import video_render


class StoryboardTests(TestCase):
    def setUp(self):
        config = patch.dict(os.environ, VIDEO_PROVIDER='storyboard', RAG_PROVIDER='anthropic',
                            GWAI_API_KEY='gateway-test', GEMINI_KEY='speech-test',
                            HUB_STATE_MONGODB_URI='', HUB_SERVICE_TOKEN='z' * 40)
        config.start()
        self.addCleanup(config.stop)
        self.client = serve.app.test_client()
        self.lines = ['Mở đầu.', 'Chuyển cảnh.', 'Kết thúc.']
        self.shots = {k: {'visual': k, 'line': line} for k, line in zip(storyboard.SHOTS, self.lines)}
        self.headers = {'X-Hub-Service': 'z' * 40, 'X-Hub-User': 'b' * 64}

    def post(self, **fields):
        return self.client.post('/api/video', headers=self.headers, json={'prompt': 'Cà phê', **fields})

    def test_requirements_and_auth_checked_before_billing(self):
        with patch('storyboard.httpx.post') as bill, patch('video_render.executable', return_value=None):
            os.environ['GWAI_API_KEY'] = ''
            self.assertEqual(self.client.get('/health', headers=self.headers).json['video_missing'], ['GWAI_API_KEY', 'FFMPEG'])
            self.assertEqual(self.client.post('/api/video', json={'prompt': 'hi'}).status_code, 401)
            self.assertEqual(self.post(language='bad').status_code, 400)
            self.assertEqual(self.post().status_code, 503)
            bill.assert_not_called()

    def test_busy_request_never_pays_twice(self):
        with serve._video_lock, patch('storyboard.generate') as generate:
            self.assertEqual(self.post().json['code'], 'VIDEO_BUSY')
            generate.assert_not_called()

    def test_provider_errors_are_redacted_and_lock_released(self):
        req = httpx.Request('POST', 'https://1gw.gwai.cloud/v1/images/generations')
        for status, reason in [(402, 'GWAI_BILLING'), (429, 'GWAI_COST_LIMIT'), (403, 'PROVIDER_ACCESS')]:
            error = {'code': 'cost_limit_exceeded', 'message': 'private'}
            response = httpx.Response(status, request=req, json={'error': error})
            failure = httpx.HTTPStatusError('private', request=req, response=response)
            with patch('storyboard.generate', side_effect=failure):
                result = self.post()
                self.assertEqual(result.json['code'], reason)
                self.assertNotIn('private', result.text)
        with patch('storyboard.generate', side_effect=storyboard.RenderError()):
            self.assertEqual(self.post().json['code'], 'VIDEO_RENDER_FAILED')
        self.assertFalse(serve._video_lock.locked())

    def test_invalid_plan_stops_before_tts_and_images(self):
        bad = {k: {'visual': 'duplicate', 'line': 'text'} for k in storyboard.SHOTS}
        with patch('claude.ClaudeAdapter.generate_content') as plan, patch('storyboard.httpx.post') as bill:
            plan.return_value.text = json.dumps(bad)
            self.assertEqual(self.post().status_code, 502)
            bill.assert_not_called()

    def test_invalid_or_silent_speech_does_not_trigger_images(self):
        with patch('storyboard.plan', return_value=(self.lines, list(self.shots))), \
                patch('storyboard.image') as image:
            for pcm in (b'broken', bytes(4 * 2 * video_render.RATE)):
                with patch('storyboard.narrate', return_value=pcm):
                    self.assertEqual(self.post().status_code, 502)
            image.assert_not_called()

    def test_captions_and_pauses(self):
        samples = np.full(9 * video_render.RATE, 1600, dtype='<i2')
        for t in (3.4, 5.7):
            start = int(t * video_render.RATE)
            samples[start:start + video_render.RATE // 4] = 0
        edges = video_render.timings(samples.tobytes(), self.lines)
        self.assertAlmostEqual(edges[1] / 24, 4, delta=.12)
        self.assertAlmostEqual(edges[2] / 24, 6.3, delta=.12)
        vtt = video_render.captions(['<i> &', *self.lines[1:]], edges)
        self.assertIn('&lt;i&gt; &amp;', vtt)
        self.assertEqual(vtt.count(' --> '), 3)

    def test_three_shots_with_real_ffmpeg(self):
        pcm = np.random.default_rng(7).integers(-500, 501, 4 * video_render.RATE, dtype='<i2').tobytes()
        calls = []

        def fake(url, *, json: dict, headers, follow_redirects, **kwargs):
            self.assertFalse(follow_redirects)
            req = httpx.Request('POST', url)
            calls.append(req.url.host)
            if req.url.host == '1gw.gwai.cloud':
                self.assertEqual(headers['authorization'], 'Bearer gateway-test')
                self.assertNotIn('x-goog-api-key', headers)
                if req.url.path == '/v1/messages':
                    self.assertIn('Vietnamese', json['system'])
                    self.assertIn('output_config', json)
                    return httpx.Response(200, request=req, json=story)
                self.assertEqual(req.url.path, '/v1/images/generations')
                buf = BytesIO()
                color = {'opening': 'red', 'detail': 'green', 'closing': 'blue'}[json['prompt'].split()[-1]]
                Image.new('RGB', (512, 320), color).save(buf, 'PNG')
                data = {'data': [{'b64_json': base64.b64encode(buf.getvalue()).decode()}]}
            else:
                self.assertEqual(req.url.host, 'generativelanguage.googleapis.com')
                self.assertEqual(headers, {'x-goog-api-key': 'speech-test'})
                self.assertEqual(json['contents'][0]['parts'], [{'text': '\n\n'.join(self.lines)}])
                clip = {'mimeType': 'audio/L16;rate=24000', 'data': base64.b64encode(pcm).decode()}
                data = {'candidates': [{'content': {'parts': [{'inlineData': clip}]}}]}
            return httpx.Response(200, request=req, json=data)

        story = {'stop_reason': 'end_turn', 'content': [{'type': 'text', 'text': json.dumps(self.shots)}]}
        with patch('storyboard.httpx.post', side_effect=fake):
            result = self.post()
        self.assertEqual(result.status_code, 200)
        self.assertEqual(len(calls), 5)
        self.assertEqual(result.json['narration'].splitlines(), self.lines)
        mp4 = base64.b64decode(result.json['video'], validate=True)
        self.assertEqual(mp4[4:8], b'ftyp')
        self.assertIn(b'avc1', mp4)
        self.assertIn(b'mp4a', mp4)
        scenes = result.json['scenes']
        scenes[0].update(redraw=True, subtitle='New caption', duration=1.5)
        scenes[2].update(line='Last scene', speak=True, voice='Puck')
        with patch('storyboard.httpx.post', side_effect=fake), patch('storyboard.narrate', return_value=pcm[:48000]) as speech:
            edited = self.post(scenes=scenes, music=base64.b64encode(pcm[:48000]).decode())
        speech.assert_called_once_with(['Last scene'], 80, 'Puck')
        self.assertEqual(len(calls), 6)
        self.assertEqual(edited.status_code, 200)
        self.assertIn('New caption', edited.json['captions'])
        self.assertEqual(edited.json['scenes'][1]['frame'], scenes[1]['frame'])
        self.assertIn(b'mp4a', base64.b64decode(edited.json['video']))

    def test_invalid_edits_are_rejected_before_billing(self):
        with patch('storyboard.httpx.post') as bill:
            self.assertEqual(self.post(scenes=[{}] * 3).status_code, 400)
            bill.assert_not_called()
