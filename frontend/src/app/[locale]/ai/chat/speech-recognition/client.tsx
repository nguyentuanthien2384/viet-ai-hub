'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import { postSpeechToTextApiCall } from '@/apiCalls/ai-demos/postSpeechToTextApiCall';
import WaveSurferPlayer from '@/components/WaveSurferPlayer';
import useAiRequest from '@/hooks/useAiRequest';
import Chat from '../../_common/AIChatContainer.common';
import Message from '../../_common/AIChatItemContainer.common';
import AiPageHeader from '../../_common/AiPageHeader.common';
import AiErrorAlert from '../../_common/AiErrorAlert.common';

const release = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());
const SpeechRecognitionClient = () => {
	const en = useTranslation().i18n.language === 'en';
	const { error, pending, run, cancel, setError } = useAiRequest();
	const [state, setState] = useState<'idle' | 'requesting' | 'recording' | 'stopping'>('idle');
	const [items, setItems] = useState<{ url: string; text?: string }[]>([]);
	const recorder = useRef<MediaRecorder | null>(null);
	const generation = useRef(0);
	const urls = useRef<string[]>([]);
	const discard = () => {
		generation.current += 1;
		const { current } = recorder;
		recorder.current = null;
		if (current) {
			current.onstop = null;
			if (current.state !== 'inactive') current.stop();
			release(current.stream);
		}
		urls.current.forEach((url) => URL.revokeObjectURL(url));
		urls.current = [];
	};
	useEffect(() => discard, []);
	const reset = () => {
		discard();
		cancel();
		setItems([]);
		setState('idle');
	};
	const transcribe = (blob: Blob) => {
		if (!blob.size || blob.size > 5000000) {
			setError(
				en
					? 'Record a shorter, nonempty clip.'
					: 'Hãy ghi đoạn âm thanh có nội dung và dưới 5 MB.',
			);
			return;
		}
		const url = URL.createObjectURL(blob);
		urls.current.push(url);
		setItems((prev) => [...prev, { url }]);
		run(
			async (signal) => {
				const encoded = await new Promise<string>((resolve, reject) => {
					const reader = new FileReader();
					reader.onerror = () => reject(new Error('Could not read recording'));
					reader.onload = () => {
						if (typeof reader.result === 'string') resolve(reader.result.split(',')[1]);
						else reject(new Error('Invalid recording'));
					};
					reader.readAsDataURL(blob);
				});
				const res = await postSpeechToTextApiCall({
					signal,
					dataToPost: {
						buffer: { type: 'base64', data: encoded },
					},
				});
				const { text } = res.data as { text: string };
				if (!text) throw Error('Empty transcript');
				return text;
			},
			(text) =>
				setItems((prev) =>
					prev.map((item) => (item.url === url ? { ...item, text } : item)),
				),
		).catch(() => {});
	};
	const start = async () => {
		generation.current += 1;
		const id = generation.current;
		setError('');
		setState('requesting');
		let stream: MediaStream | undefined;
		try {
			stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (id !== generation.current) {
				release(stream);
				return;
			}
			const rec = new MediaRecorder(stream);
			const chunks: Blob[] = [];
			recorder.current = rec;
			rec.ondataavailable = (event) => {
				if (event.data.size) chunks.push(event.data);
			};
			rec.onerror = () => {
				if (id !== generation.current) return;
				rec.onstop = null;
				release(rec.stream);
				recorder.current = null;
				setState('idle');
				setError(en ? 'Recording failed.' : 'Không ghi được âm thanh.');
			};
			rec.onstop = () => {
				release(rec.stream);
				if (id !== generation.current || recorder.current !== rec) return;
				recorder.current = null;
				setState('idle');
				transcribe(new Blob(chunks, { type: rec.mimeType }));
			};
			rec.start();
			setState('recording');
		} catch {
			if (stream) release(stream);
			if (id !== generation.current) return;
			recorder.current = null;
			setState('idle');
			setError(
				en
					? 'Microphone unavailable. Check permissions and use HTTPS or localhost.'
					: 'Không thể truy cập micro. Kiểm tra quyền ghi âm và sử dụng HTTPS hoặc localhost.',
			);
		}
	};
	const stop = () => {
		if (recorder.current?.state === 'recording') {
			setState('stopping');
			recorder.current.stop();
		}
	};
	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='speech-recognition'
				onReset={reset}
				resetLabel={en ? 'New session' : 'Phiên mới'}
			/>
			{error && <AiErrorAlert message={error} onDismiss={() => setError('')} />}
			<Container className='flex grow flex-col pb-4'>
				<Chat>
					<Message
						isAnswer
						content={
							en
								? 'Start recording to transcribe speech.'
								: 'Nhấn nút micro để ghi âm và chuyển giọng nói thành văn bản.'
						}
					/>
					{items.map((item) => (
						<React.Fragment key={item.url}>
							<Message>
								<WaveSurferPlayer url={item.url} container='div' />
							</Message>
							{item.text && <Message isAnswer content={item.text} />}
						</React.Fragment>
					))}
					{state === 'recording' && (
						<Message isAnswer content={en ? 'Recording...' : 'Đang ghi âm...'} />
					)}
				</Chat>
				<div className='sticky bottom-4 mt-4 flex justify-center'>
					{pending && (
						<Button onClick={cancel}>
							{en ? 'Cancel transcription' : 'Hủy phiên âm'}
						</Button>
					)}
					{!pending && state === 'idle' && (
						<Button icon='HeroMicrophone' variant='solid' size='lg' onClick={start}>
							{en ? 'Start recording' : 'Bắt đầu ghi âm'}
						</Button>
					)}
					{state === 'requesting' && (
						<span>{en ? 'Waiting for permission...' : 'Đang chờ cấp quyền...'}</span>
					)}
					{state === 'recording' && (
						<Button
							icon='HeroStop'
							variant='solid'
							color='red'
							size='lg'
							onClick={stop}>
							{en ? 'Stop and transcribe' : 'Dừng ghi âm & phiên âm'}
						</Button>
					)}
				</div>
			</Container>
		</PageWrapper>
	);
};
export default SpeechRecognitionClient;
