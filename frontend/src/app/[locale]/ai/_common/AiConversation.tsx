'use client';

import type { Input as ApiInput } from '@/apiCalls/ai-demos/client';
import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from 'next-auth/react';
import useServiceHealth from '@/hooks/useServiceHealth';
import type { Progress } from '@/apiCalls/ai-demos/stream';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import FieldWrap from '@/components/form/FieldWrap';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';

import { getAiModuleById } from '@/config/aiCatalog.config';
import { Tool, requestAnswer } from '@/apiCalls/ai-demos/conversation';
import useAiRequest from '@/hooks/useAiRequest';
import Knowledge from './Knowledge';
import MediaAnswer, { mp3 } from './MediaAnswer';
import CodeResult from './CodeResult';
import ThreadTools, { Rating } from './ThreadTools';
import useLibrary, { Turn } from './useLibrary';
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
			'Hỏi về sản phẩm hoặc chọn một bộ tri thức.',
			'Hỏi về sản phẩm, giá bán hoặc ưu đãi...',
			'Cuộc trò chuyện mới',
			'Gửi',
		],
		[
			'Ask about the catalog or select a knowledge base.',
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
const AiConversation = ({ tool }: { tool: Tool }) => {
	const { i18n } = useTranslation();
	const { data: session } = useSession();
	const en = i18n.language === 'en';
	const mod = getAiModuleById(tool);
	const userLabel = en ? 'You' : 'Bạn';
	const [welcome, placeholder, resetLabel, submit] = copy[tool][en ? 1 : 0];
	const [text, setText] = useState('');
	const lib = useLibrary(tool, en);
	const { pending, error, run, cancel, setError } = useAiRequest();
	const { backend } = useServiceHealth();
	const [question, ask] = useState('');
	const [progress, update] = useState<Progress>();
	const [file, attach] = useState<{ name: string; content: string }>();
	const [voice, setVoice] = useState<NonNullable<ApiInput<'audio'>['voice']>>('neutral');
	const [speed, setSpeed] = useState(1);
	const [size, setSize] = useState<NonNullable<ApiInput<'generate-image'>['size']>>('1024x1024');
	const [count, setCount] = useState(1);
	const [seed, setSeed] = useState('');
	const [collection, choose] = useState('');
	const [jd, draft] = useState('');
	const [saving, save] = useState(false);
	const locked = pending || saving || lib.busy;
	const turns = lib.active?.turns || [];
	const previous = turns.at(-1)?.collection;
	useEffect(() => {
		choose(previous || '');
	}, [previous, lib.active?._id]);
	const clear = () => {
		cancel();
		ask('');
		update(undefined);
		attach(undefined);
		setText('');
		draft('');
	};
	const reset = () => {
		clear();
		lib.reset();
	};
	const stats = (p: Progress) =>
		`${(p.estimated ? '≈ ' : '') + p.tokens} token · ${p.speed} token/s`;
	const send = (value: string, source?: string, action?: 'remove') => {
		if (!value.trim() || locked) return;
		const input = value.trim() + (file ? `\n${file.name}\n--- FILE ---\n${file.content}` : '');
		if (input.length > 20000) {
			setError(en ? 'Maximum 20,000 characters.' : 'Tối đa 20.000 ký tự.');
			return;
		}
		const history = turns
			.filter(
				(t) =>
					t.content && (tool !== 'rag-chat-bot' || (t.collection || '') === collection),
			)
			.slice(-48)
			.flatMap<IChat>((t) => [
				{ role: 'user', content: t.question },
				{ role: 'assistant', content: t.content!.slice(0, 20000) },
			]);
		setText('');
		ask(input);
		update(undefined);
		let status: string | undefined;
		run(
			async (signal) => {
				const answer = await requestAnswer(
					tool,
					input,
					history,
					en,
					signal,
					(p) => {
						if (!signal.aborted) {
							update(p);
							status = stats(p);
						}
					},
					{
						source,
						collection,
						voice,
						size,
						count,
						action,
						seed: seed ? Number(seed) : undefined,
					},
				);
				if (answer.audio && speed !== 1) answer.audio = await mp3(answer.audio, speed);
				return answer;
			},
			(answer) => {
				save(true);
				const turn: Turn = {
					...answer,
					question: input,
					stats: status,
					filename: file?.name,
				};
				lib.append(turn)
					.finally(() => {
						save(false);
						ask('');
						update(undefined);
						attach(undefined);
					})
					.catch(() => setError(en ? 'Save failed' : 'Lỗi lưu'));
			},
		).catch(() => {});
	};
	const quick = useRef(send);
	quick.current = send;
	useEffect(() => {
		if (tool !== 'chat-bot' || lib.busy || !session?.user) return undefined;
		const timer = window.setTimeout(() => {
			const raw = sessionStorage.getItem('hub.quickPrompt');
			sessionStorage.removeItem('hub.quickPrompt');
			if (!raw) return;
			try {
				const entry = JSON.parse(raw) as { created: number; prompt: string; user: string };
				if (entry.user === session.user?.name && Date.now() - entry.created < 30000)
					quick.current(entry.prompt);
			} catch {
				sessionStorage.removeItem('hub.quickPrompt');
			}
		}, 0);
		return () => window.clearTimeout(timer);
	}, [tool, session, lib.busy]);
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
				<ThreadTools
					lib={lib}
					pending={locked}
					text={text}
					applyTemplate={(t) => {
						if (t.kind === 'jd') draft(t.content);
						else setText(t.content);
					}}
					onSwitch={clear}
				/>
				{tool === 'rag-chat-bot' && (
					<Knowledge
						admin={!!lib.page?.admin}
						en={en}
						value={collection}
						choose={choose}
						disabled={locked}
					/>
				)}
				<Chat>
					<Message isAnswer content={welcome} />
					{turns.map((turn, i) => (
						<React.Fragment
							key={(lib.active?._id || '') + String(i) + turn.question.slice(0, 20)}>
							<Message userName={userLabel} content={turn.question} />
							<Message isAnswer content={turn.content}>
								{lib.media && (
									<MediaAnswer en={en} turn={turn} pending={locked} send={send} />
								)}
								{turn.jobs && <JdPreviewCommon sequences={turn.jobs} lib={lib} />}
								{turn.citations?.length ? (
									<details className='mt-3 text-sm'>
										<summary className='cursor-pointer font-semibold'>
											{en ? 'Sources' : 'Nguồn tham khảo'} ·{' '}
											{turn.citations.length}
										</summary>
										{turn.citations.map((c) => (
											<p key={c} className='my-2 break-words'>
												{c}
											</p>
										))}
									</details>
								) : null}
								{tool === 'code' && <CodeResult turn={turn} en={en} />}
								{turn.stats && (
									<p className='mt-3 text-xs text-zinc-500'>{turn.stats}</p>
								)}
								<Rating lib={lib} turn={turn} index={i} />
							</Message>
						</React.Fragment>
					))}
					{jd && (
						<Message isAnswer>
							<JdPreviewCommon
								key={jd}
								lib={lib}
								sequences={[{ _id: 'draft', content: jd }]}
							/>
						</Message>
					)}
					{question && <Message userName={userLabel} content={question} />}
					{(pending || saving || progress) && (
						<Message isAnswer content={progress?.text}>
							<div className='flex items-center gap-3'>
								{progress ? (
									<span className='text-xs'>{stats(progress)}</span>
								) : (
									<LoaderDotsCommon />
								)}
								{pending && (
									<Button size='xs' color='red' icon='HeroStop' onClick={cancel}>
										{en ? 'Stop' : 'Dừng tạo'}
									</Button>
								)}
								{!pending && !saving && (
									<span>
										{en ? 'Incomplete · unsaved' : 'Chưa hoàn tất · chưa lưu'}
									</span>
								)}
							</div>
						</Message>
					)}
				</Chat>
				<Composer>
					{tool === 'code' && (
						<label className='mb-2 inline-block cursor-pointer rounded-lg border px-3 py-1 text-sm'>
							{en ? 'Attach text file' : 'Đính kèm mã nguồn'} · {file?.name}
							<input
								className='hidden'
								type='file'
								disabled={locked}
								onChange={async (e) => {
									const selected = e.target.files?.[0];
									attach(undefined);
									if (!selected) return;
									if (selected.size > 60000) {
										setError(en ? 'File too large' : 'Tệp quá lớn');
										return;
									}
									const content = await selected.text();
									if (content.length > 19900 || content.includes('\0')) {
										setError(
											en
												? 'Invalid source file'
												: 'Tệp mã nguồn không hợp lệ',
										);
										return;
									}
									attach({ name: selected.name, content });
									e.target.value = '';
								}}
							/>
						</label>
					)}
					{tool === 'photo' && (
						<div className='mb-3 flex flex-wrap gap-3 text-sm'>
							<label>
								{en ? 'Size' : 'Kích thước'}{' '}
								<select
									value={size}
									onChange={(e) => setSize(e.target.value as typeof size)}>
									{['1024x1024', '1536x1024', '1024x1536'].map((v) => (
										<option key={v}>{v}</option>
									))}
								</select>
							</label>
							<label>
								{en ? 'Images' : 'Số ảnh'}{' '}
								<select
									value={count}
									onChange={(e) => setCount(Number(e.target.value))}>
									{[1, 2, 3, 4].map((n) => (
										<option key={n}>{n}</option>
									))}
								</select>
							</label>
							{backend.features?.seed && (
								<label>
									Seed{' '}
									<input
										type='number'
										min={0}
										max={2147483647}
										value={seed}
										onChange={(e) => setSeed(e.target.value)}
									/>
								</label>
							)}
						</div>
					)}
					{tool === 'text-to-speech' && (
						<div className='mb-3 flex flex-wrap gap-3 text-sm'>
							<label>
								{en ? 'Voice' : 'Giọng'}{' '}
								<select
									value={voice}
									onChange={(e) => setVoice(e.target.value as typeof voice)}>
									<option value='neutral'>{en ? 'Neutral' : 'Trung tính'}</option>
									<option value='bright'>{en ? 'Bright' : 'Tươi sáng'}</option>
									<option value='calm'>{en ? 'Calm' : 'Êm dịu'}</option>
								</select>
							</label>
							<label>
								{en ? 'Speed' : 'Tốc độ'}{' '}
								<select
									value={speed}
									onChange={(e) => setSpeed(Number(e.target.value))}>
									{[0.8, 1, 1.2].map((n) => (
										<option value={n} key={n}>
											{n}×
										</option>
									))}
								</select>
							</label>
						</div>
					)}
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
									isDisable={!text.trim() || locked}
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
