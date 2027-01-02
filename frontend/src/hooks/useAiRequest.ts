import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';

export default function useAiRequest() {
	const active = useRef<AbortController | null>(null);
	const [pending, setPending] = useState(false);
	const [error, setError] = useState('');
	const { i18n } = useTranslation();
	const en = i18n.language === 'en';
	const cancel = useCallback(() => {
		active.current?.abort();
		active.current = null;
		setPending(false);
		setError('');
	}, []);
	useEffect(
		() => () => {
			active.current?.abort();
			active.current = null;
		},
		[],
	);
	const run = useCallback(
		async <T>(task: (signal: AbortSignal) => Promise<T>, onSuccess: (value: T) => void) => {
			if (active.current) return;
			const controller = new AbortController();
			active.current = controller;
			setPending(true);
			setError('');
			try {
				const result = await task(controller.signal);
				if (!controller.signal.aborted) onSuccess(result);
			} catch (e) {
				if (controller.signal.aborted) return;
				const status = axios.isAxiosError(e) ? e.response?.status : undefined;
				const code = axios.isAxiosError<{ code?: string }>(e)
					? e.response?.data?.code
					: undefined;
				const providerErrors: Record<string, string> = {
					CIRCUIT_OPEN: en
						? 'AI is temporarily unavailable. Try again shortly.'
						: 'Dịch vụ AI tạm ngưng. Vui lòng thử lại sau.',
					PROVIDER_TIMEOUT: en
						? 'AI response timed out.'
						: 'Đã hết thời gian chờ phản hồi AI.',
					KNOWLEDGE_DENIED: en
						? 'You no longer have access to this knowledge base. Choose another one.'
						: 'Bạn không có quyền truy cập bộ tri thức này. Hãy chọn bộ khác.',
					PERIOD_LIMIT: en
						? 'Request quota or monthly budget reached.'
						: 'Đã đạt hạn mức yêu cầu hoặc ngân sách tháng.',
					SERVICE_BUSY: en
						? 'The server is at capacity. Please try again shortly.'
						: 'Máy chủ đang xử lý nhiều yêu cầu. Vui lòng thử lại sau ít giây.',
					VIDEO_RENDER_FAILED: en
						? 'Video export failed. Check FFmpeg on the server.'
						: 'Xuất video thất bại. Hãy kiểm tra FFmpeg trên máy chủ.',
					VIDEO_BUSY: en
						? 'Another video is being created. Please wait.'
						: 'Máy chủ đang dựng một video khác. Vui lòng chờ.',
					GWAI_COST_LIMIT: en
						? 'This UniversalAI key has reached its spending limit. Check the key budget before retrying.'
						: 'Khóa UniversalAI đã đạt hạn mức chi phí. Hãy kiểm tra ngân sách của khóa trước khi thử lại.',
					GWAI_BILLING: en
						? 'Check your UniversalAI balance.'
						: 'Cần kiểm tra số dư tài khoản UniversalAI.',
					ANTHROPIC_BILLING: en
						? 'Check your Claude API billing and credit balance.'
						: 'Cần kiểm tra thanh toán và số dư API Claude.',
					PROVIDER_MODEL: en
						? 'Check the selected model.'
						: 'Cần kiểm tra mô hình đã chọn.',
					PROVIDER_BUSY: en
						? 'The AI service is busy.'
						: 'Dịch vụ AI đang bận. Hãy thử lại sau.',
					PROVIDER_REFUSAL: en
						? 'Please rephrase your request.'
						: 'Hãy thử diễn đạt lại yêu cầu.',
					PROVIDER_INCOMPLETE: en
						? 'The answer is incomplete.'
						: 'Mô hình trả về câu trả lời chưa đầy đủ.',
					OPENAI_CREDIT_EXHAUSTED: en
						? 'OpenAI API credits are exhausted. Contact the project administrator.'
						: 'Dự án OpenAI đã hết số dư API. Vui lòng liên hệ quản trị viên.',
					GEMINI_QUOTA_UNAVAILABLE: en
						? 'This Gemini project has no quota for the selected model.'
						: 'Dự án Gemini chưa có hạn mức cho mô hình này.',
					PROVIDER_ACCESS: en
						? 'Check the API key and model permissions.'
						: 'Cần kiểm tra khóa API và quyền sử dụng mô hình.',
				};
				const errors: Record<number, string> = {
					400: en
						? 'Check the input and try again.'
						: 'Kiểm tra lại nội dung bạn đã nhập.',
					401: en ? 'Sign in again to continue.' : 'Vui lòng đăng nhập lại để tiếp tục.',
					409: en
						? 'A reply is pending. Please wait.'
						: 'Đang xử lý lượt trước, vui lòng chờ.',
					413: en ? 'The file is too large.' : 'Tệp quá lớn.',
					429: en
						? 'Request limit reached. Please try again later.'
						: 'Đã đạt hạn mức. Vui lòng thử lại sau.',
					503: en
						? 'Service not configured. Contact your administrator.'
						: 'Dịch vụ chưa được cấu hình. Vui lòng liên hệ quản trị viên.',
				};
				setError(
					(typeof code === 'string' &&
						Object.hasOwn(providerErrors, code) &&
						providerErrors[code]) ||
						errors[status || 0] ||
						(en
							? 'Request failed. Please try again.'
							: 'Yêu cầu chưa hoàn tất. Vui lòng thử lại.'),
				);
			} finally {
				if (active.current === controller) {
					active.current = null;
					setPending(false);
				}
			}
		},
		[en],
	);
	return { pending, error, run, cancel, setError };
}
