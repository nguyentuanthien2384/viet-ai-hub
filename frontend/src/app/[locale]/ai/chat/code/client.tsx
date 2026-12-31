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
import { ASSISTANT, CREATED, FAILED, PENDING, SUCCESSFUL, SYSTEM, USER } from '@/constant';
import { postQuestionsApiCall } from '@/apiCalls/ai-demos/postQuestionsApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';

const CODING_SYSTEM_PROMPT: IChat = {
	role: SYSTEM,
	content:
		'Bạn là kỹ sư phần mềm cao cấp trên nền tảng Viet AI Hub. Hãy trả lời ngắn gọn, chính xác bằng tiếng Việt, luôn đặt mã nguồn trong khối Markdown kèm tên ngôn ngữ để tô màu cú pháp.',
};

const INITIAL_MESSAGES: IChat[] = [
	{
		role: ASSISTANT,
		content:
			'Xin chào! Mô tả yêu cầu lập trình, đoạn code cần tối ưu hoặc lỗi bạn đang gặp phải — tôi sẽ hỗ trợ kèm ví dụ có tô màu cú pháp.',
	},
];

const ChatCodeClient = () => {
	const mod = getAiModuleById('code');
	const [listQuestions, setListQuestions] = useState<IChat[]>(INITIAL_MESSAGES);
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

		const userMsg: IChat = { role: USER, content: trimmed };
		const nextMessages: IChat[] = [CODING_SYSTEM_PROMPT, ...listQuestions, userMsg];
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
			<AiPageHeader moduleId='code' onReset={handleReset} resetLabel='Phiên code mới' />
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
							userName={question?.role === USER ? 'Bạn' : 'Code AI'}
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
							placeholder='Ví dụ: Viết API Express kiểm tra JWT bằng TypeScript...'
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

export default ChatCodeClient;
