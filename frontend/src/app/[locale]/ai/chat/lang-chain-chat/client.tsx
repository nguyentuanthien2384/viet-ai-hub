'use client';

import React, { useRef, useState } from 'react';
import { useFormik } from 'formik';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody, CardHeader, CardHeaderChild, CardTitle } from '@/components/ui/Card';
import AIChatItemContainerCommon from '@/app/[locale]/ai/_common/AIChatItemContainer.common';
import Button from '@/components/ui/Button';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import FieldWrap from '@/components/form/FieldWrap';
import Input from '@/components/form/Input';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import { ASSISTANT, CREATED, FAILED, PENDING, SUCCESSFUL, SYSTEM, USER } from '@/constant';
import { postLangChainQuestionsApiCall } from '@/apiCalls/ai-demos/postLangChainQuestionsApiCall';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';

const INITIAL_SESSION_MESSAGES: IChat[] = [
	{
		role: SYSTEM,
		content: 'Phiên hội thoại độc lập đã sẵn sàng. Mọi ngữ cảnh được lưu riêng theo sessionId.',
	},
];

interface ISessionPanelProps {
	sessionId: string;
	title: string;
	resetSignal: number;
}

const SessionChatPanel = ({ sessionId, title }: ISessionPanelProps) => {
	const [listQuestions, setListQuestions] = useState<IChat[]>(INITIAL_SESSION_MESSAGES);
	const [apiStatus, setApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');
	const stopGeneratingRef = useRef(false);

	const formik = useFormik({
		onSubmit: () => undefined,
		initialValues: { textField: '' },
	});

	const resetSession = () => {
		stopGeneratingRef.current = true;
		setListQuestions(INITIAL_SESSION_MESSAGES);
		setApiStatus(CREATED);
		setErrorMessage('');
		postLangChainQuestionsApiCall({
			dataToPost: { sessionId, reset: true },
		}).catch(() => {});
	};

	const sendQuestionOnClick = (question: string) => {
		const trimmed = question.trim();
		if (!trimmed) return;

		stopGeneratingRef.current = false;
		setErrorMessage('');
		formik.resetForm();
		setApiStatus(PENDING);

		const userMsg: IChat = { role: USER, content: trimmed };
		setListQuestions((prev) => [...prev, userMsg]);

		postLangChainQuestionsApiCall({
			dataToPost: {
				sessionId,
				message: userMsg,
			},
		})
			.then((res) => {
				if (res?.status === 200) {
					setApiStatus(SUCCESSFUL);
					if (!stopGeneratingRef.current) {
						setListQuestions((prev) => [...prev, res.data as IChat]);
					}
				}
			})
			.catch((e: { response?: { data?: { error?: string } } }) => {
				setErrorMessage(
					e?.response?.data?.error ||
						'Yêu cầu chưa hoàn tất. Kiểm tra kết nối API hoặc thử lại.',
				);
				setApiStatus(FAILED);
			});
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === 'Enter' && !e.shiftKey && formik.values.textField.trim()) {
			e.preventDefault();
			sendQuestionOnClick(formik.values.textField);
		}
	};

	return (
		<Card className='flex h-[68vh] flex-col border border-zinc-200 dark:border-zinc-800'>
			<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
				<CardHeaderChild>
					<CardTitle className='text-base'>{title}</CardTitle>
					<span className='rounded bg-zinc-100 px-2 py-0.5 font-mono text-[11px] text-zinc-500 dark:bg-zinc-800'>
						{sessionId}
					</span>
				</CardHeaderChild>
				<CardHeaderChild>
					<Button
						variant='outline'
						color='zinc'
						size='sm'
						icon='HeroArrowPath'
						onClick={resetSession}>
						Reset phiên
					</Button>
				</CardHeaderChild>
			</CardHeader>
			{apiStatus === FAILED && (
				<AiErrorAlert
					message={errorMessage}
					service='backend'
					onDismiss={() => setApiStatus(CREATED)}
				/>
			)}
			<CardBody className='flex grow flex-col gap-3 overflow-y-auto'>
				<div className='grid grid-cols-12 gap-3'>
					{listQuestions.map((question, index) => (
						<AIChatItemContainerCommon
							key={`${question.role}-${index}`}
							className='!col-span-12'
							content={question?.content}
							userName={question?.role === USER ? 'Bạn' : 'AI'}
							isAnswer={question?.role === SYSTEM || question?.role === ASSISTANT}
						/>
					))}
					{apiStatus === PENDING && !stopGeneratingRef.current && (
						<AIChatItemContainerCommon className='!col-span-12' isAnswer>
							<div className='flex items-center gap-3'>
								<LoaderDotsCommon />
								<Button
									size='xs'
									color='red'
									icon='HeroStop'
									onClick={() => {
										stopGeneratingRef.current = true;
										setApiStatus(CREATED);
									}}>
									Dừng
								</Button>
							</div>
						</AIChatItemContainerCommon>
					)}
				</div>
			</CardBody>
			<div className='border-t border-zinc-200 p-3 dark:border-zinc-800'>
				<FieldWrap
					lastSuffix={
						<Button
							className='ms-2'
							variant='solid'
							isDisable={!formik.values.textField.trim() || apiStatus === PENDING}
							onClick={() => sendQuestionOnClick(formik.values.textField)}
							rounded='rounded'
							icon='HeroPaperAirplane'>
							Gửi
						</Button>
					}>
					<Input
						name={`textField-${sessionId}`}
						placeholder={`Nhập tin nhắn cho ${title}...`}
						onChange={(e) => {
							formik.setFieldValue('textField', e.target.value).catch(() => {});
						}}
						value={formik.values.textField}
						onKeyDown={handleKeyDown}
					/>
				</FieldWrap>
			</div>
		</Card>
	);
};

const LangChainChatClient = () => {
	const [resetTick, setResetTick] = useState(0);

	const resetBoth = () => {
		Promise.all([
			postLangChainQuestionsApiCall({ dataToPost: { sessionId: 'session-a', reset: true } }),
			postLangChainQuestionsApiCall({ dataToPost: { sessionId: 'session-b', reset: true } }),
		]).catch(() => {});
		setResetTick((prev) => prev + 1);
	};

	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='lang-chain-chat'
				onReset={resetBoth}
				resetLabel='Reset cả 2 phiên'
			/>
			<Container className='py-4'>
				<div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
					<SessionChatPanel
						key={`a-${resetTick}`}
						sessionId='session-a'
						title='Phiên hội thoại A'
						resetSignal={resetTick}
					/>
					<SessionChatPanel
						key={`b-${resetTick}`}
						sessionId='session-b'
						title='Phiên hội thoại B'
						resetSignal={resetTick}
					/>
				</div>
			</Container>
		</PageWrapper>
	);
};

export default LangChainChatClient;
