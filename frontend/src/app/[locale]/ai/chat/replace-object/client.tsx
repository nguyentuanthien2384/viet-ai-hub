'use client';

import React, { useEffect, useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody, CardHeader, CardHeaderChild, CardTitle } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import { CREATED, FAILED, PENDING, SUCCESSFUL } from '@/constant';
import { replaceObjectApiCall } from '@/apiCalls/ai-demos/replaceObjectApiCall';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import Image from 'next/image';

const ReplaceObjectClient = () => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const hiddenCanvasRef = useRef<HTMLCanvasElement>(null);
	const contextRef = useRef<CanvasRenderingContext2D | null>(null);
	const hiddenContextRef = useRef<CanvasRenderingContext2D | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);

	const [isDrawing, setIsDrawing] = useState(false);
	const [generatedImage, setGeneratedImage] = useState<string | null>(null);
	const [lineWidth, setLineWidth] = useState(28);
	const [prompt, setPrompt] = useState('');
	const [apiStatus, setApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');

	useEffect(() => {
		const canvas = canvasRef.current;
		const hiddenCanvas = hiddenCanvasRef.current;
		if (!canvas || !hiddenCanvas || !canvas.parentElement) return;

		const rect = canvas.parentElement.getBoundingClientRect();
		const width = Math.max(Math.floor(rect.width), 320);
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
		hiddenCtx.fillStyle = '#000000';
		hiddenCtx.fillRect(0, 0, width, height);
		hiddenContextRef.current = hiddenCtx;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const startDrawing = (event: React.MouseEvent<HTMLCanvasElement>) => {
		const { offsetX, offsetY } = event.nativeEvent;
		if (!contextRef.current || !hiddenContextRef.current) return;
		contextRef.current.lineWidth = lineWidth;
		hiddenContextRef.current.lineWidth = lineWidth;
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

	const draw = (event: React.MouseEvent<HTMLCanvasElement>) => {
		if (!isDrawing || !contextRef.current || !hiddenContextRef.current) return;
		const { offsetX, offsetY } = event.nativeEvent;
		contextRef.current.lineTo(offsetX, offsetY);
		contextRef.current.stroke();
		hiddenContextRef.current.lineTo(offsetX, offsetY);
		hiddenContextRef.current.stroke();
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
		hiddenCtx.fillStyle = '#000000';
		hiddenCtx.fillRect(0, 0, hiddenCanvas.width / scale, hiddenCanvas.height / scale);
		setGeneratedImage(null);
		setApiStatus(CREATED);
		setErrorMessage('');
	};

	const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		const canvas = canvasRef.current;
		const ctx = contextRef.current;
		if (!file || !canvas || !ctx) return;

		const reader = new FileReader();
		reader.onload = (ev) => {
			const result = ev.target?.result;
			if (typeof result !== 'string') return;
			const img = new window.Image();
			img.onload = () => {
				const scale = window.devicePixelRatio || 1;
				ctx.clearRect(0, 0, canvas.width / scale, canvas.height / scale);
				ctx.drawImage(img, 0, 0, canvas.width / scale, canvas.height / scale);
			};
			img.src = result;
		};
		reader.readAsDataURL(file);
	};

	const sendImageToAPI = async () => {
		if (!canvasRef.current || !hiddenCanvasRef.current) return;
		if (!prompt.trim()) {
			setErrorMessage('Vui lòng nhập mô tả vật thể muốn thay thế.');
			setApiStatus(FAILED);
			return;
		}
		const base64Original = canvasRef.current.toDataURL('image/png').split(',')[1];
		const base64Masked = hiddenCanvasRef.current.toDataURL('image/png').split(',')[1];

		setErrorMessage('');
		setApiStatus(PENDING);
		try {
			const response = await replaceObjectApiCall({
				dataToPost: {
					base64Original,
					base64Masked,
					prompt: prompt.trim(),
				},
			});
			const data = response.data as { b64_json?: string; image?: string };
			const img = data?.b64_json || data?.image;
			if (!img) throw new Error('Backend không trả về dữ liệu ảnh.');
			setGeneratedImage(img);
			setApiStatus(SUCCESSFUL);
		} catch (error) {
			const err = error as { response?: { data?: { error?: string } }; message?: string };
			setErrorMessage(
				err?.response?.data?.error ||
					err?.message ||
					'Chưa thể thay thế vật thể. Vui lòng thử lại.',
			);
			setApiStatus(FAILED);
		}
	};

	return (
		<PageWrapper>
			<AiPageHeader moduleId='replace-object' onReset={clearCanvas} resetLabel='Xoá vùng tô' />
			{apiStatus === FAILED && (
				<AiErrorAlert
					message={errorMessage}
					service='backend'
					onDismiss={() => setApiStatus(CREATED)}
				/>
			)}
			<Container className='space-y-4 py-4'>
				<div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>Ảnh gốc &amp; tô vùng Mask</CardTitle>
							</CardHeaderChild>
							<CardHeaderChild>
								<label className='flex items-center gap-2 text-xs text-zinc-500'>
									Cỡ cọ: {lineWidth}px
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
									onMouseDown={startDrawing}
									onMouseUp={finishDrawing}
									onMouseLeave={finishDrawing}
									onMouseMove={draw}
									className='block cursor-crosshair'
								/>
								<canvas ref={hiddenCanvasRef} className='hidden' />
							</div>
						</CardBody>
					</Card>

					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>Kết quả chỉnh sửa</CardTitle>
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
											link.href = `data:image/png;base64,${generatedImage}`;
											link.download = 'viet-ai-hub-edited.png';
											link.click();
										}}>
										Tải xuống
									</Button>
								</CardHeaderChild>
							)}
						</CardHeader>
						<CardBody className='flex min-h-[420px] items-center justify-center'>
							{apiStatus === PENDING ? (
								<div className='flex flex-col items-center gap-2 text-sm text-zinc-500'>
									<LoaderDotsCommon />
									<span>Đang chỉnh sửa vùng ảnh...</span>
								</div>
							) : generatedImage ? (
								<Image
									src={`data:image/png;base64,${generatedImage}`}
									alt='Kết quả thay thế vật thể'
									width={512}
									height={512}
									className='max-h-[420px] w-auto rounded-xl border border-zinc-200 object-contain dark:border-zinc-800'
								/>
							) : (
								<p className='text-sm text-zinc-500'>
									Tải ảnh lên, tô vùng cần thay thế rồi nhập mô tả ở thanh bên dưới.
								</p>
							)}
						</CardBody>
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
							Tải ảnh lên
						</Button>
						<div className='min-w-[220px] grow'>
							<Input
								name='prompt'
								placeholder='Nhập mô tả vật thể thay thế (ví dụ: thay cốc cà phê bằng chậu cây nhỏ)...'
								value={prompt}
								onChange={(e) => setPrompt(e.target.value)}
							/>
						</div>
						<Button
							variant='solid'
							icon='HeroSparkles'
							isDisable={apiStatus === PENDING}
							onClick={sendImageToAPI}>
							{apiStatus === PENDING ? 'Đang xử lý...' : 'Thay thế vật thể'}
						</Button>
						<Button variant='outline' color='red' icon='HeroTrash' onClick={clearCanvas}>
							Xoá
						</Button>
					</CardBody>
				</Card>
			</Container>
		</PageWrapper>
	);
};

export default ReplaceObjectClient;
