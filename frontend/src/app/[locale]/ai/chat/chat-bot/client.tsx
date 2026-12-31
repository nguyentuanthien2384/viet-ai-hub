'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import { useFormik } from 'formik';
import Container from '@/components/layouts/Container/Container';
import AIChatContainerCommon from '@/app/[locale]/ai/_common/AIChatContainer.common';
import AIChatItemContainerCommon from '@/app/[locale]/ai/_common/AIChatItemContainer.common';
import Button from '@/components/ui/Button';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import AIChatInputContainerCommon from '@/app/[locale]/ai/_common/AIChatInputContainer.common';
import FieldWrap from '@/components/form/FieldWrap';
import Input from '@/components/form/Input';
import { ASSISTANT, CREATED, FAILED, PENDING, SUCCESSFUL, SYSTEM, USER } from '@/constant';
import { postQuestionsApiCall } from '@/apiCalls/ai-demos/postQuestionsApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';

const INITIAL_MESSAGES: IChat[] = [
	{
		role: SYSTEM,
		content: 'Xin chào! Tôi là trợ lý AI của Viet AI Hub. Tôi có thể giúp gì cho bạn hôm nay?',
	},
];

const ChatBotClient = () => {
	const mod = getAiModuleById('chat-bot');
	const [listQuestions, setListQuestions] = useState<IChat[]>(INITIAL_MESSAGES);
	const [askGptApiStatus, setAskGptApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');
	const stopGeneratingRef = useRef(false);
	const queryHandledRef = useRef(false);

	const formik = useFormik({
		onSubmit: () => undefined,
		initialValues: {
			textField: '',
		},
	});

	const sendQuestionOnClick = useCallback(
		(question: string) => {
			const trimmed = question.trim();
			if (!trimmed) return;

			stopGeneratingRef.current = false;
			setErrorMessage('');
			formik.resetForm();
			setAskGptApiStatus(PENDING);

			const userMsg: IChat = { role: USER, content: trimmed };
			const nextMessages = [...listQuestions, userMsg];
			setListQuestions((prev) => [...prev, userMsg]);

			postQuestionsApiCall({
				dataToPost: {
					messages: nextMessages,
				},
			})
				.then((res) => {
					if (res?.status === 200) {
						setAskGptApiStatus(SUCCESSFUL);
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
					setAskGptApiStatus(FAILED);
				});
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[listQuestions],
	);

	useEffect(() => {
		if (queryHandledRef.current || typeof window === 'undefined') return;
		const q = new URLSearchParams(window.location.search).get('q');
		if (q && q.trim()) {
			queryHandledRef.current = true;
			sendQuestionOnClick(q.trim());
		}
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const handleReset = () => {
		stopGeneratingRef.current = true;
		setListQuestions(INITIAL_MESSAGES);
		setAskGptApiStatus(CREATED);
		setErrorMessage('');
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
		if (e.key === 'Enter' && !e.shiftKey && formik.values.textField.trim()) {
			e.preventDefault();
			sendQuestionOnClick(formik.values.textField);
		}
	};

	return (
		<PageWrapper>
			<AiPageHeader moduleId='chat-bot' onReset={handleReset} resetLabel='Cuộc trò chuyện mới' />
			{askGptApiStatus === FAILED && (
				<AiErrorAlert
					message={errorMessage}
					service='backend'
					onDismiss={() => setAskGptApiStatus(CREATED)}
				/>
			)}
			<Container className='flex shrink-0 grow basis-auto flex-col pb-0'>
				<AIChatContainerCommon>
					{listQuestions.map((question, index) => (
						<AIChatItemContainerCommon
							key={`${question.role}-${index}`}
							content={question?.content}
							userName={question?.role === USER ? 'Bạn' : 'AI'}
							isAnswer={question?.role === SYSTEM || question?.role === ASSISTANT}
						/>
					))}
					{askGptApiStatus === PENDING && !stopGeneratingRef.current && (
						<AIChatItemContainerCommon isAnswer>
							<div className='flex items-center gap-3'>
								<LoaderDotsCommon />
								<Button
									className='whitespace-nowrap !px-2'
									size='xs'
									color='red'
									onClick={() => {
										stopGeneratingRef.current = true;
										setAskGptApiStatus(CREATED);
									}}
									icon='HeroStop'>
									Dừng tạo
								</Button>
							</div>
						</AIChatItemContainerCommon>
					)}
				</AIChatContainerCommon>
				<AIChatInputContainerCommon>
					<AiPromptSuggestions
						prompts={mod?.starterPrompts}
						onSelect={(prompt) => sendQuestionOnClick(prompt)}
					/>
					<FieldWrap
						lastSuffix={
							<Button
								className='ms-2'
								variant='solid'
								isDisable={!formik.values.textField.trim() || askGptApiStatus === PENDING}
								onClick={() => sendQuestionOnClick(formik.values.textField)}
								rounded='rounded'
								icon='HeroPaperAirplane'>
								Gửi
							</Button>
						}>
						<Input
							id='textField'
							name='textField'
							dimension='xl'
							placeholder='Nhập câu hỏi của bạn...'
							onChange={formik.handleChange}
							value={formik.values.textField}
							onKeyDown={handleKeyDown}
						/>
					</FieldWrap>
				</AIChatInputContainerCommon>
			</Container>
		</PageWrapper>
	);
};

export default ChatBotClient;
