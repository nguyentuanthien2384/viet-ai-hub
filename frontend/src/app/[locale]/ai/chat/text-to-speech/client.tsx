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
import { generateAudioApiCall } from '@/apiCalls/ai-demos/generateAudioApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';
import WaveSurferPlayer from '@/components/WaveSurferPlayer';

const INITIAL_MESSAGES: IChatAudio[] = [
	{
		role: SYSTEM,
		content: 'Nhập đoạn văn bản bạn muốn chuyển thành giọng nói tự nhiên (MP3).',
	},
];

const ChatAudioClient = () => {
	const mod = getAiModuleById('text-to-speech');
	const [listQuestions, setListQuestions] = useState<IChatAudio[]>(INITIAL_MESSAGES);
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
		setListQuestions((prev) => [...prev, { role: USER, content: trimmed }]);

		generateAudioApiCall({
			dataToPost: { question: trimmed },
		})
			.then((res) => {
				if (res?.status === 200) {
					const raw = (res?.data as { audio?: { data?: number[] } | number[] })?.audio;
					const bytes = Array.isArray(raw) ? raw : raw?.data;
					if (!Array.isArray(bytes)) {
						throw new Error('Dữ liệu âm thanh trả về không hợp lệ.');
					}
					if (!stopGeneratingRef.current) {
						const blob = new Blob([new Uint8Array(bytes)], { type: 'audio/mpeg' });
						const url = URL.createObjectURL(blob);
						setAskGptApiStatus(SUCCESSFUL);
						setListQuestions((prev) => [...prev, { role: ASSISTANT, url }]);
					}
				}
			})
			.catch((e: { response?: { data?: { error?: string } }; message?: string }) => {
				setErrorMessage(
					e?.response?.data?.error ||
						e?.message ||
						'Yêu cầu chuyển giọng nói chưa hoàn tất. Kiểm tra API key hoặc thử lại.',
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
			<AiPageHeader moduleId='text-to-speech' onReset={handleReset} resetLabel='Phiên mới' />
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
							userName={question?.role === USER ? 'Bạn' : 'TTS AI'}
							isAnswer={question?.role === SYSTEM || question?.role === ASSISTANT}>
							{question?.url && (
								<div className='max-w-xl'>
									<WaveSurferPlayer url={question.url} container='div' />
								</div>
							)}
						</AIChatItemContainerCommon>
					))}
					{askGptApiStatus === PENDING && !stopGeneratingRef.current && (
						<AIChatItemContainerCommon isAnswer>
							<div className='flex items-center gap-3'>
								<LoaderDotsCommon />
								<Button
									size='xs'
									color='red'
									icon='HeroStop'
									onClick={() => {
										stopGeneratingRef.current = true;
										setAskGptApiStatus(CREATED);
									}}>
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
								icon='HeroMusicalNote'>
								Đọc văn bản
							</Button>
						}>
						<Input
							id='textField'
							name='textField'
							dimension='xl'
							placeholder='Nhập nội dung cần chuyển thành giọng nói...'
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

export default ChatAudioClient;
