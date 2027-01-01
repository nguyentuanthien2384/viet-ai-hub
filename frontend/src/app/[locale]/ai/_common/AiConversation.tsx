'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from 'next-auth/react';
import Image from 'next/image';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import FieldWrap from '@/components/form/FieldWrap';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import WaveSurferPlayer from '@/components/WaveSurferPlayer';
import { getAiModuleById } from '@/config/aiCatalog.config';
import { Answer, Tool, requestAnswer } from '@/apiCalls/ai-demos/conversation';
import useAiRequest from '@/hooks/useAiRequest';
import Chat from './AIChatContainer.common';
import Message from './AIChatItemContainer.common';
import Composer from './AIChatInputContainer.common';
import AiPageHeader from './AiPageHeader.common';
import AiErrorAlert from './AiErrorAlert.common';
import AiPromptSuggestions from './AiPromptSuggestions.common';
import JdPreviewCommon from './jds/JdPreview.common';

const copy = {
	'chat-bot': [
		[
			'Xin chào! Tôi có thể giúp gì cho bạn hôm nay?',
			'Nhập câu hỏi của bạn...',
			'Cuộc trò chuyện mới',
			'Gửi',
		],
		['Hello! How can I help you today?', 'Ask a question...', 'New conversation', 'Send'],
	],
	'rag-chat-bot': [
		[
			'Bạn cần tư vấn điện thoại nào?',
			'Hỏi về sản phẩm, giá bán hoặc ưu đãi...',
			'Cuộc trò chuyện mới',
			'Gửi',
		],
		[
			'Ask about phones in our Vietnamese catalog. Answers are in Vietnamese.',
			'Ask about products, prices or offers...',
			'New conversation',
			'Send',
		],
	],
	code: [
		[
			'Mô tả bài toán hoặc đoạn mã cần hỗ trợ.',
			'Nhập yêu cầu lập trình...',
			'Phiên code mới',
			'Gửi',
		],
		[
			'Describe a problem or share the code you need help with.',
			'Ask a coding question...',
			'New session',
			'Send',
		],
	],
	photo: [
		['Mô tả hình ảnh bạn muốn tạo.', 'Mô tả hình ảnh...', 'Phiên mới', 'Tạo ảnh'],
		[
			'Describe the image you want to create.',
			'Describe your image...',
			'New session',
			'Create image',
		],
	],
	'smart-hr': [
		[
			'Nhập vị trí tuyển dụng để soạn mô tả công việc.',
			'Tên vị trí tuyển dụng...',
			'Tạo JD mới',
			'Tạo JD',
		],
		['Enter a job title to draft job descriptions.', 'Job title...', 'New draft', 'Generate'],
	],
	'text-to-speech': [
		[
			'Âm thanh được tạo bằng AI. Nhập nội dung cần đọc.',
			'Nhập nội dung cần chuyển thành giọng nói...',
			'Phiên mới',
			'Đọc văn bản',
		],
		[
			'This tool generates synthetic speech. Enter the text to read aloud.',
			'Enter text...',
			'New session',
			'Read aloud',
		],
	],
};
interface Entry extends Answer {
	id: number;
	user?: boolean;
	url?: string;
}
const AiConversation = ({ tool }: { tool: Tool }) => {
	const { i18n } = useTranslation();
	const { data: session } = useSession();
	const en = i18n.language === 'en';
	const mod = getAiModuleById(tool);
	const userLabel = en ? 'You' : 'Bạn';
	const [welcome, placeholder, resetLabel, submit] = copy[tool][en ? 1 : 0];
	const [text, setText] = useState('');
	const [entries, setEntries] = useState<Entry[]>([]);
	const history = useRef<IChat[]>([]);
	const sequence = useRef(0);
	const urls = useRef<string[]>([]);
	const { pending, error, run, cancel, setError } = useAiRequest();
	const release = useCallback(() => {
		urls.current.forEach((url) => URL.revokeObjectURL(url));
		urls.current = [];
	}, []);
	useEffect(() => release, [release]);

	const reset = () => {
		cancel();
		release();
		history.current = [];
		setEntries([]);
		setText('');
	};
	const send = useCallback(
		(value: string, source?: string) => {
			const question = value.trim();
			if (!question || pending) return;
			setText('');
			sequence.current += 1;
			const id = sequence.current;
			setEntries((prev) => [...prev, { id, content: question, user: true }]);
			run(
				(signal) => requestAnswer(tool, question, history.current, en, signal, source),
				(answer) => {
					if (answer.content)
						history.current = [
							...history.current,
							{ role: 'user', content: question },
							{ role: 'assistant', content: answer.content },
						].slice(-96);
					const url = answer.audio ? URL.createObjectURL(answer.audio) : undefined;
					if (url) urls.current.push(url);
					setEntries((prev) => [...prev, { ...answer, id: -id, url }]);
				},
			).catch(() => {});
		},
		[pending, tool, en, run],
	);
	useEffect(() => {
		if (tool !== 'chat-bot') return undefined;
		// Defer consuming the one-time prompt until the mounted instance is active.
		const timer = window.setTimeout(() => {
			const raw = sessionStorage.getItem('hub.quickPrompt');
			sessionStorage.removeItem('hub.quickPrompt');
			if (!raw) return;
			try {
				const entry = JSON.parse(raw) as { created: number; prompt: string; user: string };
				if (entry.user === session?.user?.name && Date.now() - entry.created < 30000)
					send(entry.prompt);
			} catch {
				sessionStorage.removeItem('hub.quickPrompt');
			}
		}, 0);
		return () => window.clearTimeout(timer);
	}, [tool, session?.user?.name, send]);
	return (
		<PageWrapper>
			<AiPageHeader moduleId={tool} onReset={reset} resetLabel={resetLabel} />
			{error && (
				<AiErrorAlert
					message={error}
					service={mod.service}
					onDismiss={() => setError('')}
				/>
			)}
			<Container className='flex shrink-0 grow basis-auto flex-col pb-0'>
				<Chat>
					<Message isAnswer content={welcome} />
					{entries.map(({ id, content, user, url, image, jobs }) => (
						<Message
							key={id}
							isAnswer={!user}
							userName={user ? userLabel : 'AI'}
							content={content}>
							{url && <WaveSurferPlayer url={url} container='div' />}
							{jobs && <JdPreviewCommon sequences={jobs} />}
							{image && (
								<div className='space-y-4'>
									<Image
										src={`data:image/png;base64,${image}`}
										alt={en ? 'Generated image' : 'Ảnh do AI tạo'}
										className='rounded-xl'
										width={384}
										height={384}
									/>
									<div className='flex flex-wrap items-center gap-3'>
										<a
											download='viet-ai-hub.png'
											className='text-sm underline'
											href={`data:image/png;base64,${image}`}>
											{en ? 'Download' : 'Tải ảnh'}
										</a>
										<Button
											icon='HeroDocumentDuplicate'
											variant='outline'
											size='sm'
											isDisable={pending}
											onClick={() =>
												send(
													en
														? 'Create a variation'
														: 'Tạo biến thể từ ảnh này',
													image,
												)
											}>
											{en ? 'Create variation' : 'Tạo biến thể'}
										</Button>
									</div>
								</div>
							)}
						</Message>
					))}
					{pending && (
						<Message isAnswer>
							<div className='flex items-center gap-3'>
								<LoaderDotsCommon />
								<Button size='xs' color='red' icon='HeroStop' onClick={cancel}>
									{en ? 'Stop' : 'Dừng tạo'}
								</Button>
							</div>
						</Message>
					)}
				</Chat>
				<Composer>
					<AiPromptSuggestions
						label={en ? 'Suggestions' : 'Gợi ý'}
						prompts={en ? mod.enStarterPrompts : mod.starterPrompts}
						onSelect={(value) => send(value)}
					/>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							send(text);
						}}>
						<FieldWrap
							lastSuffix={
								<Button
									type='submit'
									isDisable={!text.trim() || pending}
									variant='solid'
									icon='HeroPaperAirplane'>
									{submit}
								</Button>
							}>
							<Input
								name='textField'
								dimension='xl'
								aria-label={placeholder}
								placeholder={placeholder}
								value={text}
								onChange={(e) => setText(e.target.value)}
							/>
						</FieldWrap>
					</form>
				</Composer>
			</Container>
		</PageWrapper>
	);
};
export default AiConversation;
