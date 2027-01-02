'use client';

import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import { postLangChainQuestionsApiCall } from '@/apiCalls/ai-demos/postLangChainQuestionsApiCall';
import useAiRequest from '@/hooks/useAiRequest';
import { complete, Progress } from '@/apiCalls/ai-demos/stream';
import AiPageHeader from '../../_common/AiPageHeader.common';
import AiErrorAlert from '../../_common/AiErrorAlert.common';
import useLibrary from '../../_common/useLibrary';
import ThreadTools, { Rating } from '../../_common/ThreadTools';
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
	const lib = useLibrary('lang-chain-chat', en, slot);
	const { pending, run, cancel, error, setError } = useAiRequest();
	useEffect(() => {
		const reset = () => lib.reset();
		window.addEventListener('hub-reset-panels', reset);
		return () => window.removeEventListener('hub-reset-panels', reset);
	}, [lib]);
	const [saving, save] = useState(false);
	const [question, ask] = useState('');
	const [progress, update] = useState<Progress>();
	const [id, rotate] = useState(sessionId);
	const turns = lib.active?.turns || [];
	const locked = pending || lib.busy || saving;
	const title = en ? `Conversation ${slot}` : `Phiên hội thoại ${slot}`;
	const send = () => {
		if (!text.trim() || locked) return;
		const message = { role: 'user' as const, content: text.trim() };
		const history = turns.slice(-15).flatMap((t) => [
			{ role: 'user' as const, content: t.question },
			{ role: 'assistant' as const, content: t.content?.slice(0, 20000) || '' },
		]);
		setText('');
		ask(message.content);
		update(undefined);
		run(
			(signal) =>
				complete('lang-chain-chat', { sessionId: id, message, history }, signal, (p) => {
					if (!signal.aborted) update(p);
				}),
			(reply) => {
				if (!reply.content) return;
				save(true);
				lib.append({ content: reply.content, question: message.content })
					.finally(() => {
						save(false);
						ask('');
						update(undefined);
					})
					.catch(() => setError('Error'));
			},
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
						lib.reset();
						onReset();
					}}>
					{en ? 'Reset session' : 'Đặt lại phiên'}
				</Button>
			</div>
			<ThreadTools
				lib={lib}
				text={text}
				pending={locked}
				applyTemplate={(t) => setText(t.content)}
				onSwitch={() => {
					rotate(newId());
					ask('');
					update(undefined);
					setText('');
				}}
			/>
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
					{turns.map((turn, i) => (
						<React.Fragment key={String(i) + turn.question.slice(0, 20)}>
							<Message className='!col-span-12' content={turn.question} />
							<Message className='!col-span-12' isAnswer content={turn.content}>
								<Rating lib={lib} index={i} turn={turn} />
							</Message>
						</React.Fragment>
					))}
					{question && <Message className='!col-span-12' content={question} />}
					{progress && (
						<Message className='!col-span-12' isAnswer content={progress.text}>
							{progress.speed} token/s
						</Message>
					)}
				</div>
				{pending && (
					<div className='flex gap-2'>
						<LoaderDotsCommon />
						<Button
							size='xs'
							onClick={() => {
								cancel();
								lib.reset();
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
				<Button type='submit' isDisable={locked || !text.trim()} variant='solid'>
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
		if (slots.length === 2) window.dispatchEvent(new Event('hub-reset-panels'));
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
