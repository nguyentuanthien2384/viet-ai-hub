'use client';

import React, { useEffect, useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody, CardHeader, CardHeaderChild, CardTitle } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import LoaderDotsCommon from '@/components/LoaderDots.common';
import { CREATED, FAILED, PENDING, SUCCESSFUL } from '@/constant';
import { sketchToImageApiCall } from '@/apiCalls/ai-demos/sketchToImageApiCall';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import AiErrorAlert from '@/app/[locale]/ai/_common/AiErrorAlert.common';
import Image from 'next/image';

const SketchToImageClient = () => {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const contextRef = useRef<CanvasRenderingContext2D | null>(null);
	const [isDrawing, setIsDrawing] = useState(false);
	const [generatedImage, setGeneratedImage] = useState<string | null>(null);
	const [prompt, setPrompt] = useState('');
	const [lineWidth, setLineWidth] = useState(5);
	const [apiStatus, setApiStatus] = useState(CREATED);
	const [errorMessage, setErrorMessage] = useState('');

	useEffect(() => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const parent = canvas.parentElement;
		if (!parent) return;

		const rect = parent.getBoundingClientRect();
		const width = Math.max(Math.floor(rect.width), 320);
		const height = 420;
		const scale = window.devicePixelRatio || 1;

		canvas.width = width * scale;
		canvas.height = height * scale;
		canvas.style.width = `${width}px`;
		canvas.style.height = `${height}px`;

		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.scale(scale, scale);
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		ctx.strokeStyle = '#18181b';
		ctx.lineWidth = lineWidth;
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, width, height);
		contextRef.current = ctx;
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	const startDrawing = (event: React.MouseEvent<HTMLCanvasElement>) => {
		const { offsetX, offsetY } = event.nativeEvent;
		if (!contextRef.current) return;
		contextRef.current.lineWidth = lineWidth;
		contextRef.current.beginPath();
		contextRef.current.moveTo(offsetX, offsetY);
		setIsDrawing(true);
	};

	const finishDrawing = () => {
		contextRef.current?.closePath();
		setIsDrawing(false);
	};

	const draw = (event: React.MouseEvent<HTMLCanvasElement>) => {
		if (!isDrawing || !contextRef.current) return;
		const { offsetX, offsetY } = event.nativeEvent;
		contextRef.current.lineTo(offsetX, offsetY);
		contextRef.current.stroke();
	};

	const clearCanvas = () => {
		const canvas = canvasRef.current;
		const ctx = contextRef.current;
		if (!canvas || !ctx) return;
		const scale = window.devicePixelRatio || 1;
		ctx.fillStyle = '#ffffff';
		ctx.fillRect(0, 0, canvas.width / scale, canvas.height / scale);
		setGeneratedImage(null);
		setApiStatus(CREATED);
		setErrorMessage('');
	};

	const saveCanvas = () => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const link = document.createElement('a');
		link.href = canvas.toDataURL('image/png');
		link.download = 'viet-ai-hub-sketch.png';
		link.click();
	};

	const sendImageToAPI = async () => {
		const canvas = canvasRef.current;
		if (!canvas) return;
		const base64Image = canvas.toDataURL('image/png').split(',')[1];
		if (!base64Image) return;

		setErrorMessage('');
		setApiStatus(PENDING);
		try {
			const response = await sketchToImageApiCall({
				dataToPost: {
					base64: base64Image,
					prompt: prompt.trim() || undefined,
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
					'Chưa thể tạo ảnh từ bản phác thảo. Vui lòng thử lại.',
			);
			setApiStatus(FAILED);
		}
	};

	return (
		<PageWrapper>
			<AiPageHeader moduleId='sketch-to-image' onReset={clearCanvas} resetLabel='Xoá bảng vẽ' />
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
								<CardTitle className='text-sm'>Bảng phác thảo</CardTitle>
							</CardHeaderChild>
							<CardHeaderChild>
								<label className='flex items-center gap-2 text-xs text-zinc-500'>
									Cỡ nét: {lineWidth}px
									<input
										type='range'
										min={1}
										max={24}
										value={lineWidth}
										onChange={(e) => setLineWidth(Number(e.target.value))}
										className='w-24 accent-blue-600'
									/>
								</label>
							</CardHeaderChild>
						</CardHeader>
						<CardBody>
							<div className='overflow-hidden rounded-xl border border-zinc-300 bg-white dark:border-zinc-700'>
								<canvas
									ref={canvasRef}
									onMouseDown={startDrawing}
									onMouseUp={finishDrawing}
									onMouseLeave={finishDrawing}
									onMouseMove={draw}
									className='block cursor-crosshair'
								/>
							</div>
						</CardBody>
					</Card>

					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>Kết quả AI</CardTitle>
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
											link.download = 'viet-ai-hub-sketch-result.png';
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
									<span>Đang chuyển hoá bản phác thảo...</span>
								</div>
							) : generatedImage ? (
								<Image
									src={`data:image/png;base64,${generatedImage}`}
									alt='Kết quả từ phác thảo'
									width={512}
									height={512}
									className='max-h-[420px] w-auto rounded-xl border border-zinc-200 object-contain dark:border-zinc-800'
								/>
							) : (
								<p className='text-sm text-zinc-500'>
									Vẽ nét phác thảo bên trái rồi nhấn &quot;Tạo ảnh từ phác thảo&quot;.
								</p>
							)}
						</CardBody>
					</Card>
				</div>

				<Card className='border border-zinc-200 dark:border-zinc-800'>
					<CardBody className='flex flex-wrap items-center gap-3'>
						<div className='min-w-[220px] grow'>
							<Input
								name='prompt'
								placeholder='Mô tả phong cách mong muốn (tuỳ chọn, ví dụ: màu nước, 3D Pixar, kiến trúc)...'
								value={prompt}
								onChange={(e) => setPrompt(e.target.value)}
							/>
						</div>
						<Button
							variant='solid'
							icon='HeroSparkles'
							isDisable={apiStatus === PENDING}
							onClick={sendImageToAPI}>
							{apiStatus === PENDING ? 'Đang tạo...' : 'Tạo ảnh từ phác thảo'}
						</Button>
						<Button variant='outline' color='zinc' icon='HeroArrowDownTray' onClick={saveCanvas}>
							Lưu nét vẽ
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

export default SketchToImageClient;
