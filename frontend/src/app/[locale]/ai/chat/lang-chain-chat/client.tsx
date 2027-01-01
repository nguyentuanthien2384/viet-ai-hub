'use client';

import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import { postLangChainQuestionsApiCall } from '@/apiCalls/ai-demos/postLangChainQuestionsApiCall';
import useAiRequest from '@/hooks/useAiRequest';
import AiPageHeader from '../../_common/AiPageHeader.common';
import AiErrorAlert from '../../_common/AiErrorAlert.common';
import Message from '../../_common/AIChatItemContainer.common';

const newId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
		b.toString(16).padStart(2, '0'),
	).join('');
const SessionPanel = ({
	slot,
	en,
	sessionId,
	onReset,
}: {
	slot: string;
	en: boolean;
	sessionId: string;
	onReset: () => void;
}) => {
	const [text, setText] = useState('');
	const [messages, setMessages] = useState<(IChat & { id: number })[]>([]);
	const sequence = useRef(0);
	const { pending, run, cancel, error, setError } = useAiRequest();
	const title = en ? `Conversation ${slot}` : `Phiên hội thoại ${slot}`;
	const send = () => {
		if (!text.trim() || pending) return;
		const message = { role: 'user', content: text.trim() };
		sequence.current += 1;
		const id = sequence.current;
		setText('');
		setMessages((prev) => [...prev, { ...message, id }]);
		run(
			async (signal) => {
				const res = await postLangChainQuestionsApiCall({
					signal,
					dataToPost: { sessionId, message },
				});
				return res.data as IChat;
			},
			(reply) => setMessages((prev) => [...prev, { ...reply, id: -id }]),
		).catch(() => {});
	};
	return (
		<section className='flex h-[65vh] min-w-0 flex-col gap-3 rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800'>
			<div className='flex flex-wrap items-center justify-between gap-2'>
				<h2 className='font-semibold'>{title}</h2>
				<Button
					size='sm'
					variant='outline'
					onClick={() => {
						cancel();
						onReset();
					}}>
					{en ? 'Reset session' : 'Đặt lại phiên'}
				</Button>
			</div>
			{error && <AiErrorAlert message={error} onDismiss={() => setError('')} />}
			<div className='grow overflow-y-auto'>
				<div className='grid grid-cols-12 gap-4'>
					<Message
						isAnswer
						className='!col-span-12'
						content={
							en
								? 'Start a separate conversation here.'
								: 'Mỗi phiên có lịch sử hội thoại riêng.'
						}
					/>
					{messages.map((msg) => (
						<Message
							className='!col-span-12'
							key={msg.id}
							isAnswer={msg.role === 'assistant'}
							content={msg.content}
						/>
					))}
				</div>
				{pending && (
					<div className='flex gap-2'>
						<LoaderDotsCommon />
						<Button
							size='xs'
							onClick={() => {
								cancel();
								onReset();
							}}>
							{en ? 'Cancel and reset' : 'Hủy và đặt lại'}
						</Button>
					</div>
				)}
			</div>
			<form
				className='flex min-w-0 gap-2'
				onSubmit={(e) => {
					e.preventDefault();
					send();
				}}>
				<Input
					aria-label={title}
					className='min-w-0'
					name={slot}
					placeholder={en ? 'Message...' : 'Nhập tin nhắn...'}
					value={text}
					onChange={(e) => setText(e.target.value)}
				/>
				<Button type='submit' isDisable={pending || !text.trim()} variant='solid'>
					{en ? 'Send' : 'Gửi'}
				</Button>
			</form>
		</section>
	);
};
const LangChainChatClient = () => {
	const en = useTranslation().i18n.language === 'en';
	const [sessions, setSessions] = useState(() => ({ A: newId(), B: newId() }));
	const reset = (slots: ('A' | 'B')[]) => {
		const next = { ...sessions };
		slots.forEach((slot) => {
			postLangChainQuestionsApiCall({
				dataToPost: { sessionId: sessions[slot], reset: true },
			}).catch(() => {});
			next[slot] = newId();
		});
		setSessions(next);
	};
	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='lang-chain-chat'
				onReset={() => reset(['A', 'B'])}
				resetLabel={en ? 'Reset both' : 'Đặt lại cả hai'}
			/>
			<Container className='grid grid-cols-1 gap-4 py-4 lg:grid-cols-2'>
				{(['A', 'B'] as const).map((slot) => (
					<SessionPanel
						key={sessions[slot]}
						sessionId={sessions[slot]}
						slot={slot}
						en={en}
						onReset={() => reset([slot])}
					/>
				))}
			</Container>
		</PageWrapper>
	);
};
export default LangChainChatClient;
