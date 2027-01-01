import base64
from io import BytesIO
from unittest import TestCase
from unittest.mock import Mock, patch

from PIL import Image
import media


class MediaTests(TestCase):
    def test_point_validation(self):
        for value in (None, {}, {'image': 'no', 'x': 2, 'y': 0}, {'image': '###', 'x': .4, 'y': .3}):
            with self.assertRaises(ValueError):
                media.read_input(value)

    def test_real_image_format(self):
        buf = BytesIO()
        Image.new('RGB', (64, 32), 'red').save(buf, 'PNG')
        img, point = media.read_input({'image': base64.b64encode(buf.getvalue()).decode(), 'x': 0, 'y': 1})
        self.assertEqual(img.size, (64, 32))
        self.assertEqual(point, (0, 1))

    def test_video_payload_and_result(self):
        response = Mock()
        data = base64.b64encode(b'1234ftyp-video').decode()
        part = {'type': 'video', 'mime_type': 'video/mp4', 'data': data}
        response.json.return_value = {'steps': [{'type':'model_output', 'content':[part]}]}
        with patch.object(media.httpx, 'post', return_value=response) as call:
            self.assertEqual(media.generate_video('test clip', 'test'), data)
            self.assertEqual(call.call_args.kwargs['json']['response_format']['duration'], '3s')
            response.json.return_value = {'steps': []}
            with self.assertRaises(RuntimeError):
                media.generate_video('test clip', 'test')

    def test_quota_classification_and_redaction(self):
        import httpx
        import serve
        request = httpx.Request('POST', 'https://example.invalid')
        for error, code in [
            ({'message': 'free_tier limit: 0, private'}, 'GEMINI_QUOTA_UNAVAILABLE'),
            ({'message': 'private', 'code': 'credit_balance_exhausted'}, 'OPENAI_CREDIT_EXHAUSTED'),
            ({'message': 'limit: 40, private'}, 'PROVIDER_RATE_LIMIT'),
            ({'message': 'private', 'code': 'cost_limit_exceeded', 'type': 'rate_limit_exceeded'}, 'GWAI_COST_LIMIT'),
        ]:
            http = httpx.Response(429, json={'error': error}, request=request)
            cause = httpx.HTTPStatusError('private', request=request, response=http)
            wrapper = ValueError('wrapped')
            wrapper.__cause__ = cause
            with serve.app.app_context():
                response, status = serve.provider_failure(wrapper, 'fallback')
                self.assertEqual(status, 429)
                self.assertEqual(response.json['code'], code)
                self.assertNotIn('private', response.get_data(as_text=True))

    def test_followup_uses_only_user_queries(self):
        import serve
        history = [{'role': role, 'parts': [{'text': text}]} for role, text in [
            ('user', 'Điện thoại Demo A 128GB'), ('model', 'irrelevant'), ('user', 'Có màu gì?')]]
        self.assertEqual(serve.local_query(history), 'Có màu gì? Điện thoại Demo A 128GB')
