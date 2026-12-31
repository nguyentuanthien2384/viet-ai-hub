'use client';

import React, { useRef, useState } from 'react';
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
import { CREATED, FAILED, PENDING, SUCCESSFUL, USER } from '@/constant';
import { postRAGQuestionsApiCall } from '@/apiCalls/ai-demos/postRAGQuestionsApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';

const INITIAL_MESSAGES: GoogleChat[] = [
	{
		role: 'model',
		parts: [
			{
				text: 'Xin chào! Tôi là trợ lý tư vấn sản phẩm tiếng Việt của **Viet AI Hub RAG** (Semantic Router + Query Reflection + MongoDB Atlas Vector Search + Gemini). Bạn cần tìm hiểu sản phẩm gì?',
			},
		],
	},
];

const RagChatBotClient = () => {
	const mod = getAiModuleById('rag-chat-bot');
	const [listQuestions, setListQuestions] = useState<GoogleChat[]>(INITIAL_MESSAGES);
	const [askGptApiStatus, setAskGptApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');
	const stopGeneratingRef = useRef(false);

	const formik = useFormik({
		onSubmit: () => undefined,
		initialValues: {
			textField: '',
		},
	});

	const sendQuestionOnClick = (question: string) => {
		const trimmed = question.trim();
		if (!trimmed) return;

		stopGeneratingRef.current = false;
		setErrorMessage('');
		formik.resetForm();
		setAskGptApiStatus(PENDING);

		const userMsg: GoogleChat = {
			role: USER,
			parts: [{ text: trimmed }],
		};
		const nextMessages = [...listQuestions, userMsg];
		setListQuestions((prev) => [...prev, userMsg]);

		postRAGQuestionsApiCall({
			dataToPost: nextMessages,
		})
			.then((res) => {
				if (res?.status === 200) {
					setAskGptApiStatus(SUCCESSFUL);
					if (!stopGeneratingRef.current) {
						setListQuestions((prev) => [...prev, res.data as GoogleChat]);
					}
				}
			})
			.catch((e: { response?: { data?: { error?: string } } }) => {
				setErrorMessage(
					e?.response?.data?.error ||
						'Yêu cầu RAG chưa hoàn tất. Kiểm tra cấu hình MongoDB Atlas, Gemini và OpenAI.',
				);
				setAskGptApiStatus(FAILED);
			});
	};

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
			<AiPageHeader moduleId='rag-chat-bot' onReset={handleReset} resetLabel='Cuộc trò chuyện mới' />
			{askGptApiStatus === FAILED && (
				<AiErrorAlert
					message={errorMessage}
					service='rag'
					onDismiss={() => setAskGptApiStatus(CREATED)}
				/>
			)}
			<Container className='flex shrink-0 grow basis-auto flex-col pb-0'>
				<AIChatContainerCommon>
					{listQuestions.map((question, index) => (
						<AIChatItemContainerCommon
							key={`${question.role}-${index}`}
							content={question?.parts?.[0]?.text}
							userName={question?.role === USER ? 'Bạn' : 'RAG AI'}
							isAnswer={question?.role === 'model'}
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
							placeholder='Hỏi về sản phẩm, giá bán, ưu đãi hoặc trò chuyện tự nhiên...'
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

export default RagChatBotClient;
