'use client';

import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import useAiRequest from '@/hooks/useAiRequest';
import useServiceHealth from '@/hooks/useServiceHealth';
import AiPageHeader from '../../_common/AiPageHeader.common';
import AiErrorAlert from '../../_common/AiErrorAlert.common';

const VideoClient = () => {
	const en = useTranslation().i18n.language === 'en';
	const [prompt, setPrompt] = useState('');
	const [video, setVideo] = useState('');
	const [narration, setNarration] = useState('');
	const [captions, setCaptions] = useState('');
	const { rag, loading } = useServiceHealth();
	const storyboard = rag.video_provider === 'storyboard';
	const { run, cancel, error, pending } = useAiRequest();
	useEffect(
		() => () => {
			if (video) URL.revokeObjectURL(video);
			if (captions) URL.revokeObjectURL(captions);
		},
		[video, captions],
	);
	const reset = () => {
		cancel();
		setPrompt('');
		setVideo('');
		setNarration('');
		setCaptions('');
	};
	const generate = () => {
		if (!prompt.trim() || pending) return;
		setVideo('');
		setNarration('');
		setCaptions('');
		run(
			async (signal) => {
				const result = await axios.post<{
					video: string;
					narration?: string;
					captions?: string;
				}>(
					'/api/rag/video',
					{ prompt: prompt.trim(), language: en ? 'en' : 'vi' },
					{ signal },
				);
				const bytes = Uint8Array.from(atob(result.data.video), (char) =>
					char.charCodeAt(0),
				);
				return {
					blob: new Blob([bytes], { type: 'video/mp4' }),
					script: result.data.narration || '',
					vtt: result.data.captions,
				};
			},
			({ blob, script, vtt }) => {
				setVideo(URL.createObjectURL(blob));
				setNarration(script);
				if (vtt) setCaptions(URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' })));
			},
		).catch(() => {});
	};
	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='video'
				onReset={reset}
				resetLabel={en ? 'New video' : 'Video mới'}
			/>
			<Container className='space-y-5 py-6'>
				<div className='mx-auto flex max-w-3xl flex-col gap-4 rounded-2xl border border-zinc-200 p-5 dark:border-zinc-700'>
					<label className='flex flex-col gap-2 font-semibold'>
						{en ? 'Describe your story' : 'Mô tả câu chuyện'}
						<textarea
							rows={4}
							maxLength={1000}
							value={prompt}
							disabled={pending}
							onChange={(e) => setPrompt(e.target.value)}
							placeholder={
								en
									? 'A quiet morning at a coffee shop in Hoi An, from sunrise to the first sip…'
									: 'Một sáng ở Hội An, từ tia nắng đầu tiên đến ngụm cà phê phin đầu ngày…'
							}
							className='rounded-xl border border-zinc-300 bg-transparent p-3 font-normal dark:border-zinc-700'
						/>
					</label>
					{storyboard && (
						<p className='text-sm'>
							{en
								? 'Claude writes the script. FFmpeg combines three GPT Image stills with English narration by Gemini TTS.'
								: 'Claude viết kịch bản. FFmpeg ghép ba ảnh tĩnh từ GPT Image với lời bình tiếng Việt do Gemini TTS đọc.'}
						</p>
					)}
					<p className='text-sm text-zinc-500'>
						{!loading && (storyboard ? 'MP4 · 1280 × 720' : 'Gemini Omni · MP4 · 3 s')}{' '}
						{en
							? 'Generation can take several minutes. API charges may apply even if you stop waiting.'
							: 'Quá trình dựng có thể mất vài phút. Dừng chờ vẫn có thể phát sinh phí API.'}
					</p>
					{pending ? (
						<Button onClick={cancel}>{en ? 'Stop waiting' : 'Dừng chờ'}</Button>
					) : (
						<Button variant='solid' onClick={generate} isDisable={!prompt.trim()}>
							{en ? 'Generate video' : 'Tạo video'}
						</Button>
					)}
					{pending && <p role='status'>{en ? 'Generating video…' : 'Đang tạo video…'}</p>}
					{error && <AiErrorAlert message={error} />}
					{video && (
						<>
							<video
								className='w-full rounded-xl bg-black'
								src={video}
								controls
								playsInline
								preload='metadata'
								aria-label={en ? 'Generated video' : 'Video đã tạo'}>
								<track
									kind='captions'
									src={captions || undefined}
									srcLang={en ? 'en' : 'vi'}
									label={en ? 'English' : 'Tiếng Việt'}
								/>
							</video>
							{narration && (
								<details>
									<summary className='cursor-pointer'>
										{en ? 'Narration transcript' : 'Lời bình'}
									</summary>
									<p className='mt-2 whitespace-pre-line'>{narration}</p>
								</details>
							)}
							<a
								download='viet-ai.mp4'
								className='text-blue-600 underline'
								href={video}>
								{en ? 'Download MP4' : 'Tải MP4'}
							</a>
						</>
					)}
				</div>
			</Container>
		</PageWrapper>
	);
};
export default VideoClient;
