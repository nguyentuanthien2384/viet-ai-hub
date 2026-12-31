'use client';

import React, { useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import { useReactMediaRecorder } from 'react-media-recorder';
import Container from '@/components/layouts/Container/Container';
import AIChatContainerCommon from '@/app/[locale]/ai/_common/AIChatContainer.common';
import AIChatItemContainerCommon from '@/app/[locale]/ai/_common/AIChatItemContainer.common';
import Button from '@/components/ui/Button';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import { ASSISTANT, CREATED, FAILED, PENDING, SUCCESSFUL, SYSTEM, USER } from '@/constant';
import WaveSurferPlayer from '@/components/WaveSurferPlayer';
import { postSpeechToTextApiCall } from '@/apiCalls/ai-demos/postSpeechToTextApiCall';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';

const INITIAL_MESSAGES: IChatAudio[] = [
	{
		role: SYSTEM,
		content: 'Nhấn nút micro bên dưới để bắt đầu thu âm và chuyển giọng nói thành văn bản.',
	},
];

const SpeechRecognitionClient = () => {
	const [listQuestions, setListQuestions] = useState<IChatAudio[]>(INITIAL_MESSAGES);
	const [askGptApiStatus, setAskGptApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');
	const [isRecording, setIsRecording] = useState(false);
	const stopGeneratingRef = useRef(false);

	const onRecordingStop = (blobUrl: string, blob: Blob) => {
		stopGeneratingRef.current = false;
		setErrorMessage('');
		setAskGptApiStatus(PENDING);
		setListQuestions((prev) => [...prev, { role: USER, url: blobUrl }]);

		const fileReader = new FileReader();
		fileReader.readAsArrayBuffer(blob);
		fileReader.onload = () => {
			const bytes = Array.from(new Uint8Array(fileReader.result as ArrayBuffer));
			postSpeechToTextApiCall({
				dataToPost: {
					buffer: { type: 'Buffer', data: bytes },
				},
			})
				.then((res) => {
					if (res?.status === 200) {
						setAskGptApiStatus(SUCCESSFUL);
						const result = res?.data as { text: string };
						if (!stopGeneratingRef.current) {
							setListQuestions((prev) => [
								...prev,
								{ role: ASSISTANT, content: result?.text },
							]);
						}
					}
				})
				.catch((e: { response?: { data?: { error?: string } } }) => {
					setErrorMessage(
						e?.response?.data?.error ||
							'Yêu cầu nhận diện giọng nói chưa hoàn tất. Kiểm tra API key hoặc thử lại.',
					);
					setAskGptApiStatus(FAILED);
				});
		};
		fileReader.onerror = () => {
			setErrorMessage('Không thể đọc dữ liệu âm thanh từ trình duyệt.');
			setAskGptApiStatus(FAILED);
		};
	};

	const { startRecording, stopRecording } = useReactMediaRecorder({
		audio: true,
		video: false,
		onStop: (blobUrl, blob) => {
			onRecordingStop(blobUrl, blob);
		},
	});

	const recordingOnClick = () => {
		if (isRecording) {
			stopRecording();
		} else {
			startRecording();
		}
		setIsRecording((prev) => !prev);
	};

	const handleReset = () => {
		stopGeneratingRef.current = true;
		if (isRecording) {
			stopRecording();
			setIsRecording(false);
		}
		setListQuestions(INITIAL_MESSAGES);
		setAskGptApiStatus(CREATED);
		setErrorMessage('');
	};

	return (
		<PageWrapper>
			<AiPageHeader moduleId='speech-recognition' onReset={handleReset} resetLabel='Phiên mới' />
			{askGptApiStatus === FAILED && (
				<AiErrorAlert
					message={errorMessage}
					service='backend'
					onDismiss={() => setAskGptApiStatus(CREATED)}
				/>
			)}
			<Container className='flex shrink-0 grow basis-auto flex-col pb-4'>
				<AIChatContainerCommon>
					{listQuestions.map((question, index) => (
						<AIChatItemContainerCommon
							key={`${question.role}-${index}`}
							content={question?.content}
							userName={question?.role === USER ? 'Bạn' : 'STT AI'}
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
									Dừng
								</Button>
							</div>
						</AIChatItemContainerCommon>
					)}
					{isRecording && (
						<AIChatItemContainerCommon isAnswer>
							<div className='flex items-center gap-3'>
								<LoaderDotsCommon />
								<span className='text-sm text-red-500'>Đang ghi âm...</span>
							</div>
						</AIChatItemContainerCommon>
					)}
				</AIChatContainerCommon>
				<div className='sticky bottom-4 mt-4 flex justify-center'>
					<Button
						size='lg'
						variant='solid'
						rounded='rounded-full'
						color={isRecording ? 'red' : 'blue'}
						icon={isRecording ? 'HeroStop' : 'HeroMicrophone'}
						onClick={recordingOnClick}>
						{isRecording ? 'Dừng ghi âm & phiên âm' : 'Bắt đầu ghi âm'}
					</Button>
				</div>
			</Container>
		</PageWrapper>
	);
};

export default SpeechRecognitionClient;
