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
import { generateImageApiCall } from '@/apiCalls/ai-demos/generateImageApiCall';
import { generateImageVariationApiCall } from '@/apiCalls/ai-demos/generateImageVariationApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';
import Image from 'next/image';

const INITIAL_MESSAGES: IChatImage[] = [
	{
		role: SYSTEM,
		content: 'Mô tả hình ảnh bạn muốn tạo bằng tiếng Việt hoặc tiếng Anh (kích thước 1024×1024).',
		base64: '',
	},
];

const ChatPhotoClient = () => {
	const mod = getAiModuleById('photo');
	const [listQuestions, setListQuestions] = useState<IChatImage[]>(INITIAL_MESSAGES);
	const [askGptApiStatus, setAskGptApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');
	const stopGeneratingRef = useRef(false);

	const formik = useFormik({
		onSubmit: () => undefined,
		initialValues: {
			textField: '',
		},
	});

	const generateVariationOnClick = async (base64: string) => {
		if (!base64) return;
		stopGeneratingRef.current = false;
		setErrorMessage('');
		setListQuestions((prev) => [...prev, { role: USER, content: 'Tạo biến thể từ ảnh này' }]);
		setAskGptApiStatus(PENDING);
		generateImageVariationApiCall({
			dataToPost: { base64 },
		})
			.then((res) => {
				if (res?.status === 200) {
					setAskGptApiStatus(SUCCESSFUL);
					if (!stopGeneratingRef.current) {
						setListQuestions((prev) => [
							...prev,
							{ role: ASSISTANT, base64: res?.data?.b64_json } as IChatImage,
						]);
					}
				}
			})
			.catch((e: { response?: { data?: { error?: string } } }) => {
				setErrorMessage(
					e?.response?.data?.error ||
						'Yêu cầu tạo biến thể chưa hoàn tất. Kiểm tra API key hoặc thử lại.',
				);
				setAskGptApiStatus(FAILED);
			});
	};

	const sendQuestionOnClick = (question: string) => {
		const trimmed = question.trim();
		if (!trimmed) return;

		stopGeneratingRef.current = false;
		setErrorMessage('');
		formik.resetForm();
		setAskGptApiStatus(PENDING);
		setListQuestions((prev) => [...prev, { role: USER, content: trimmed }]);

		generateImageApiCall({
			dataToPost: { prompt: trimmed },
		})
			.then((res) => {
				if (res?.status === 200) {
					setAskGptApiStatus(SUCCESSFUL);
					if (!stopGeneratingRef.current) {
						setListQuestions((prev) => [
							...prev,
							{ role: ASSISTANT, base64: res?.data?.b64_json } as IChatImage,
						]);
					}
				}
			})
			.catch((e: { response?: { data?: { error?: string } } }) => {
				setErrorMessage(
					e?.response?.data?.error ||
						'Yêu cầu tạo ảnh chưa hoàn tất. Kiểm tra API key hoặc thử lại.',
				);
				setAskGptApiStatus(FAILED);
			});
	};

	const handleDownloadImage = (base64: string) => {
		const link = document.createElement('a');
		link.href = `data:image/png;base64,${base64}`;
		link.download = 'viet-ai-hub-image.png';
		link.click();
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
			<AiPageHeader moduleId='photo' onReset={handleReset} resetLabel='Tạo phiên mới' />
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
							userName={question?.role === USER ? 'Bạn' : 'AI Studio'}
							isAnswer={question?.role === SYSTEM || question?.role === ASSISTANT}>
							{question?.base64 && (
								<div className='space-y-4'>
									<Image
										src={`data:image/png;base64,${question.base64}`}
										alt='ai-generated-image'
										className='rounded-xl border border-zinc-200 dark:border-zinc-800'
										width={384}
										height={384}
									/>
									<div className='flex flex-wrap gap-2'>
										<Button
											icon='HeroArrowDownTray'
											variant='solid'
											size='sm'
											onClick={() => handleDownloadImage(question.base64!)}>
											Tải ảnh
										</Button>
										<Button
											icon='HeroDocumentDuplicate'
											variant='outline'
											color='zinc'
											size='sm'
											onClick={() => generateVariationOnClick(question.base64!)}>
											Tạo biến thể
										</Button>
									</div>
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
								icon='HeroSparkles'>
								Tạo ảnh
							</Button>
						}>
						<Input
							id='textField'
							name='textField'
							dimension='xl'
							placeholder='Mô tả bức ảnh bạn muốn tạo...'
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

export default ChatPhotoClient;
