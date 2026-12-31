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
import { postSmartHrApiCall } from '@/apiCalls/ai-demos/postSmartHrApiCall';
import { getAiModuleById } from '@/config/aiCatalog.config';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import AiPromptSuggestions from '@/app/[locale]/ai/_common/AiPromptSuggestions.common';
import JdPreviewCommon from '../../_common/jds/JdPreview.common';

const INITIAL_MESSAGES: IChatSmartHr[] = [
	{
		role: SYSTEM,
		content:
			'Nhập tên vị trí tuyển dụng (ví dụ: Kỹ sư AI, Product Manager), tôi sẽ soạn 2 phương án Mô tả công việc (JD) chuẩn Markdown.',
	},
];

const SmartHrClient = () => {
	const mod = getAiModuleById('smart-hr');
	const [listQuestions, setListQuestions] = useState<IChatSmartHr[]>(INITIAL_MESSAGES);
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

		postSmartHrApiCall({
			dataToPost: {
				title: trimmed,
				lang: 'vi',
			},
		})
			.then((res) => {
				if (res?.status === 200) {
					setAskGptApiStatus(SUCCESSFUL);
					const data = res?.data as { generated_sequences: IJd[] };
					if (!stopGeneratingRef.current) {
						setListQuestions((prev) => [
							...prev,
							{
								role: ASSISTANT,
								generated_sequences: data?.generated_sequences,
							},
						]);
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
			<AiPageHeader moduleId='smart-hr' onReset={handleReset} resetLabel='Tạo JD mới' />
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
							userName={question?.role === USER ? 'Bạn' : 'Smart HR'}
							isAnswer={question?.role === SYSTEM || question?.role === ASSISTANT}>
							{question?.generated_sequences &&
								question.generated_sequences.length > 0 && (
									<JdPreviewCommon sequences={question.generated_sequences} />
								)}
						</AIChatItemContainerCommon>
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
								Tạo JD
							</Button>
						}>
						<Input
							id='textField'
							name='textField'
							dimension='xl'
							placeholder='Nhập chức danh tuyển dụng...'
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

export default SmartHrClient;
