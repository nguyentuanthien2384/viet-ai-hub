'use client';

import React, { useEffect, useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody, CardHeader, CardHeaderChild, CardTitle } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import useAiRequest from '@/hooks/useAiRequest';
import { useTranslation } from 'react-i18next';
import { replaceObjectApiCall } from '@/apiCalls/ai-demos/replaceObjectApiCall';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import Image from 'next/image';
import SaveImage from '../../_common/SaveImage';
import { imageMime } from '../../_common/serverMedia';

const ReplaceObjectClient = () => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const hiddenCanvasRef = useRef<HTMLCanvasElement>(null);
	const contextRef = useRef<CanvasRenderingContext2D | null>(null);
	const hiddenContextRef = useRef<CanvasRenderingContext2D | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const original = useRef('');
	const masked = useRef(false);

	const [isDrawing, setIsDrawing] = useState(false);
	const [generatedImage, setGeneratedImage] = useState<string | null>(null);
	const [lineWidth, setLineWidth] = useState(28);
	const [prompt, setPrompt] = useState('');
	const { run, pending, cancel, error: errorMessage, setError: setErrorMessage } = useAiRequest();
	const en = useTranslation().i18n.language === 'en';

	useEffect(() => {
		const canvas = canvasRef.current;
		const hiddenCanvas = hiddenCanvasRef.current;
		if (!canvas || !hiddenCanvas || !canvas.parentElement) return;

		const rect = canvas.parentElement.getBoundingClientRect();
		const width = Math.max(Math.floor(rect.width) - 2, 1);
		const height = 420;
		const scale = window.devicePixelRatio || 1;

		canvas.width = width * scale;
		canvas.height = height * scale;
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;

		hiddenCanvas.width = width * scale;
		hiddenCanvas.height = height * scale;

		const ctx = canvas.getContext('2d');
		const hiddenCtx = hiddenCanvas.getContext('2d');
		if (!ctx || !hiddenCtx) return;

		ctx.scale(scale, scale);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
		ctx.lineWidth = lineWidth;
		ctx.fillStyle = '#e4e4e7';
		ctx.fillRect(0, 0, width, height);
		contextRef.current = ctx;

		hiddenCtx.scale(scale, scale);
		hiddenCtx.lineCap = 'round';
		hiddenCtx.lineJoin = 'round';
		hiddenCtx.strokeStyle = '#ffffff';
		hiddenCtx.lineWidth = lineWidth;
		hiddenCtx.globalCompositeOperation = 'source-over';
		hiddenCtx.fillStyle = '#000000';
		hiddenCtx.fillRect(0, 0, width, height);
		hiddenContextRef.current = hiddenCtx;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const startDrawing = (event: React.PointerEvent<HTMLCanvasElement>) => {
		const { offsetX, offsetY } = event.nativeEvent;
		if (!contextRef.current || !hiddenContextRef.current) return;
		contextRef.current.lineWidth = lineWidth;
		hiddenContextRef.current.lineWidth = lineWidth;
		hiddenContextRef.current.globalCompositeOperation = 'destination-out';
		contextRef.current.beginPath();
		contextRef.current.moveTo(offsetX, offsetY);
		hiddenContextRef.current.beginPath();
		hiddenContextRef.current.moveTo(offsetX, offsetY);
		setIsDrawing(true);
	};

	const finishDrawing = () => {
		contextRef.current?.closePath();
		hiddenContextRef.current?.closePath();
		setIsDrawing(false);
	};

	const draw = (event: React.PointerEvent<HTMLCanvasElement>) => {
		if (!isDrawing || !contextRef.current || !hiddenContextRef.current) return;
		const { offsetX, offsetY } = event.nativeEvent;
		contextRef.current.lineTo(offsetX, offsetY);
		contextRef.current.stroke();
		hiddenContextRef.current.lineTo(offsetX, offsetY);
		hiddenContextRef.current.stroke();
		masked.current = true;
	};

	const clearCanvas = () => {
		const canvas = canvasRef.current;
		const hiddenCanvas = hiddenCanvasRef.current;
		const ctx = contextRef.current;
		const hiddenCtx = hiddenContextRef.current;
		if (!canvas || !hiddenCanvas || !ctx || !hiddenCtx) return;
		const scale = window.devicePixelRatio || 1;
		ctx.fillStyle = '#e4e4e7';
		ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
		hiddenCtx.globalCompositeOperation = 'source-over';
		hiddenCtx.fillStyle = '#000000';
		hiddenCtx.fillRect(0, 0, hiddenCanvas.width / scale, hiddenCanvas.height / scale);
		setGeneratedImage(null);
		original.current = '';
		masked.current = false;
		cancel();
		setErrorMessage('');
	};

	const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		const canvas = canvasRef.current;
		const ctx = contextRef.current;
		if (!file || !canvas || !ctx) return;

		const reader = new FileReader();
		cancel();
		setGeneratedImage(null);
		original.current = '';
		masked.current = false;
		reader.onload = (ev) => {
			const result = ev.target?.result;
			if (typeof result !== 'string') return;
			const img = new window.Image();
			img.onload = () => {
				const scale = window.devicePixelRatio || 1;
				ctx.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
				ctx.drawImage(img, 0, 0, canvas.width / scale, canvas.height / scale);
				[, original.current] = canvas.toDataURL('image/png').split(',');
				const hidden = hiddenContextRef.current;
				if (hidden) {
					hidden.globalCompositeOperation = 'source-over';
					hidden.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
				}
			};
			img.src = result;
		};
		reader.readAsDataURL(file);
	};

	const sendImageToAPI = () => {
		if (!canvasRef.current || !hiddenCanvasRef.current) return;
		if (!prompt.trim()) {
			setErrorMessage(
				en ? 'Enter a description.' : 'Vui lòng nhập mô tả vật thể muốn thay thế.',
			);

			return;
		}
		if (!original.current || !masked.current) {
			setErrorMessage(
				en ? 'Upload a photo and mark the selection.' : 'Hãy tải ảnh và tô vùng cần thay.',
			);
			return;
		}
		const base64Original = original.current;
		const base64Masked = hiddenCanvasRef.current.toDataURL('image/png').split(',')[1];

		run(async (signal) => {
			const response = await replaceObjectApiCall({
				signal,
				dataToPost: {
					base64Original,
					base64Masked,
					prompt: prompt.trim(),
				},
			});
			const data = response.data as { b64_json?: string; image?: string };
			const img = data?.b64_json || data?.image;
			if (!img) throw new Error('Backend không trả về dữ liệu ảnh.');
			return img;
		}, setGeneratedImage).catch(() => {});
	};

	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='replace-object'
				onReset={clearCanvas}
				resetLabel={en ? 'Clear canvas' : 'Xoá vùng tô'}
			/>
			{errorMessage && (
				<AiErrorAlert message={errorMessage} service='backend' onDismiss={() => cancel()} />
			)}
			<Container className='space-y-4 py-4'>
				<div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>
									{en ? 'Image and mask' : 'Ảnh gốc và vùng cần thay'}
								</CardTitle>
							</CardHeaderChild>
							<CardHeaderChild>
								<label className='flex items-center gap-2 text-xs text-zinc-500'>
									{en ? 'Brush size' : 'Cỡ cọ'} {lineWidth}px
									<input
										type='range'
										min={5}
										max={60}
										value={lineWidth}
										onChange={(e) => setLineWidth(Number(e.target.value))}
										className='w-24 accent-blue-600'
									/>
								</label>
							</CardHeaderChild>
						</CardHeader>
						<CardBody>
							<div className='overflow-hidden rounded-xl border border-zinc-300 bg-zinc-200 dark:border-zinc-700 dark:bg-zinc-800'>
								<canvas
									ref={canvasRef}
									onPointerDown={startDrawing}
									onPointerUp={finishDrawing}
									onPointerLeave={finishDrawing}
									onPointerMove={draw}
									className='block cursor-crosshair touch-none'
								/>
								<canvas ref={hiddenCanvasRef} className='hidden' />
							</div>
						</CardBody>
					</Card>

					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>
									{en ? 'Edited image' : 'Kết quả chỉnh sửa'}
								</CardTitle>
							</CardHeaderChild>
							{generatedImage && (
								<CardHeaderChild>
									<Button
										size='sm'
										variant='outline'
										color='zinc'
										icon='HeroArrowDownTray'
										onClick={() => {
											const link = document.createElement('a');
											link.href = `data:${imageMime(generatedImage)};base64,${generatedImage}`;
											link.download = `viet-ai-hub-edited.${imageMime(generatedImage).split('/')[1]}`;
											link.click();
										}}>
										{en ? 'Download' : 'Tải xuống'}
									</Button>
								</CardHeaderChild>
							)}
						</CardHeader>
						<CardBody className='flex min-h-[420px] items-center justify-center'>
							{pending && (
								<div className='flex flex-col items-center gap-2 text-sm text-zinc-500'>
									<LoaderDotsCommon />
									<span>
										{en ? 'Editing selection...' : 'Đang chỉnh sửa vùng ảnh...'}
									</span>
								</div>
							)}
							{!pending && generatedImage && (
								<Image
									src={`data:${imageMime(generatedImage)};base64,${generatedImage}`}
									alt={en ? 'Edited image' : 'Kết quả thay thế vật thể'}
									width={512}
									height={512}
									className='max-h-[420px] w-auto rounded-xl border border-zinc-200 object-contain dark:border-zinc-800'
								/>
							)}
							{!pending && !generatedImage && (
								<p className='text-sm text-zinc-500'>
									{en
										? 'Upload an image, paint the area to change, then describe the replacement.'
										: 'Tải ảnh lên, tô vùng cần thay thế rồi nhập mô tả ở thanh bên dưới.'}
								</p>
							)}
						</CardBody>
						{!pending && generatedImage && (
							<SaveImage image={generatedImage} prompt={prompt} en={en} />
						)}
					</Card>
				</div>

				<Card className='border border-zinc-200 dark:border-zinc-800'>
					<CardBody className='flex flex-wrap items-center gap-3'>
						<input
							ref={fileInputRef}
							type='file'
							accept='image/*'
							onChange={handleFileChange}
							className='hidden'
						/>
						<Button
							variant='outline'
							color='zinc'
							icon='HeroCloudArrowUp'
							onClick={() => fileInputRef.current?.click()}>
							{en ? 'Upload image' : 'Tải ảnh lên'}
						</Button>
						<div className='min-w-[220px] grow'>
							<Input
								name='prompt'
								placeholder={
									en
										? 'Describe the replacement object...'
										: 'Nhập mô tả vật thể thay thế (ví dụ: thay cốc cà phê bằng chậu cây nhỏ)...'
								}
								value={prompt}
								onChange={(e) => setPrompt(e.target.value)}
							/>
						</div>
						<Button
							variant='solid'
							icon='HeroSparkles'
							isDisable={pending}
							onClick={sendImageToAPI}>
							{en ? 'Replace object' : 'Thay thế vật thể'}
						</Button>
						<Button
							variant='outline'
							color='red'
							icon='HeroTrash'
							onClick={clearCanvas}>
							{en ? 'Clear' : 'Xoá'}
						</Button>
					</CardBody>
				</Card>
			</Container>
		</PageWrapper>
	);
};

export default ReplaceObjectClient;
