'use client';

import React, { useRef, useState } from 'react';
import axios from 'axios';
import Image from 'next/image';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import { replaceObjectApiCall } from '@/apiCalls/ai-demos/replaceObjectApiCall';
import useAiRequest from '@/hooks/useAiRequest';
import SaveImage from '../../_common/SaveImage';
import { imageMime } from '../../_common/serverMedia';
import AiPageHeader from '../../_common/AiPageHeader.common';
import AiErrorAlert from '../../_common/AiErrorAlert.common';

const SegmentClient = () => {
	const en = useTranslation().i18n.language === 'en';
	const [image, setImage] = useState('');
	const [mask, setMask] = useState('');
	const [result, setResult] = useState('');
	const [prompt, setPrompt] = useState('');
	const [point, setPoint] = useState<[number, number]>([0.5, 0.5]);
	const input = useRef<HTMLInputElement>(null);
	const { run, cancel, error, pending, setError } = useAiRequest();
	const reset = () => {
		cancel();
		setImage('');
		setMask('');
		setResult('');
		setPrompt('');
		setPoint([0.5, 0.5]);
		if (input.current) input.current.value = '';
	};
	const load = (file: File) => {
		reset();
		if (file.size > 10000000) {
			setError(en ? 'Choose an image under 10 MB.' : 'Chọn ảnh dưới 10 MB.');
			return;
		}
		run(async () => {
			const bitmap = await createImageBitmap(file);
			const canvas = document.createElement('canvas');
			const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
			canvas.width = Math.round(bitmap.width * scale);
			canvas.height = Math.round(bitmap.height * scale);
			canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
			bitmap.close();
			if (Math.min(canvas.width, canvas.height) < 16) throw Error('Image too small');
			return canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
		}, setImage).catch(() => {});
	};
	const select = (x: number, y: number) => {
		if (pending || !image) return;
		setPoint([x, y]);
		setMask('');
		setResult('');
		run(async (signal) => {
			const res = await axios.post<{ mask: string }>(
				'/api/rag/segment-data',
				{ image, x, y },
				{ signal },
			);
			return res.data.mask;
		}, setMask).catch(() => {});
	};
	const edit = () => {
		if (!mask || !prompt.trim() || pending) return;
		run(async (signal) => {
			const res = await replaceObjectApiCall({
				signal,
				dataToPost: { base64Original: image, base64Masked: mask, prompt: prompt.trim() },
			});
			return (res.data as { b64_json: string }).b64_json;
		}, setResult).catch(() => {});
	};
	return (
		<PageWrapper>
			<AiPageHeader
				moduleId='segment-inpaint'
				onReset={reset}
				resetLabel={en ? 'Reset' : 'Đặt lại'}
			/>
			<Container className='flex max-w-4xl flex-col gap-4 py-5'>
				<label className='flex flex-wrap items-center gap-3 font-medium'>
					{en ? 'Choose a photo' : 'Chọn ảnh'}
					<input
						ref={input}
						className='max-w-full'
						type='file'
						accept='image/png,image/jpeg,image/webp'
						onChange={(e) => {
							const f = e.target.files?.[0];
							if (f) load(f);
						}}
					/>
				</label>
				<p>
					{en
						? 'Click an object to select it, or press Enter for the center. The first run may download SlimSAM.'
						: 'Chạm vào vật thể cần chọn hoặc nhấn Enter để chọn tâm ảnh. Lần đầu có thể cần tải SlimSAM.'}
				</p>
				{image && (
					<button
						type='button'
						disabled={pending}
						className='relative w-fit max-w-full self-center overflow-hidden rounded-xl bg-zinc-800'
						aria-label={en ? 'Select object' : 'Chọn vật thể'}
						onClick={(e) => {
							const r = e.currentTarget.getBoundingClientRect();
							if (!e.detail) select(0.5, 0.5);
							else
								select(
									(e.clientX - r.left) / r.width,
									(e.clientY - r.top) / r.height,
								);
						}}>
						<Image
							unoptimized
							alt={en ? 'Original' : 'Ảnh gốc'}
							width={960}
							height={960}
							className='block h-auto max-h-[52vh] w-auto max-w-full cursor-crosshair'
							src={`data:image/jpeg;base64,${image}`}
						/>
						{mask && (
							<Image
								unoptimized
								fill
								alt={en ? 'Mask' : 'Mặt nạ'}
								className='opacity-60'
								src={`data:image/png;base64,${mask}`}
							/>
						)}
						{mask && (
							<span
								className='absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-emerald-500'
								style={{ left: `${point[0] * 100}%`, top: `${point[1] * 100}%` }}
							/>
						)}
					</button>
				)}
				{pending && <p role='status'>{en ? 'Processing…' : 'Đang xử lý…'}</p>}
				{error && <AiErrorAlert message={error} />}
				{mask && (
					<>
						<a
							className='text-blue-600 underline'
							href={`data:image/png;base64,${mask}`}
							download='mask.png'>
							{en ? 'Download PNG mask' : 'Tải mặt nạ PNG'}
						</a>
						<Input
							name='prompt'
							placeholder={
								en
									? 'How should the selection change?'
									: 'Mô tả thay đổi ở vùng đã chọn'
							}
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
						/>
						<Button
							variant='solid'
							isDisable={pending || !prompt.trim()}
							onClick={edit}>
							{en ? 'Edit selected area' : 'Sửa vùng đã chọn'}
						</Button>
					</>
				)}
				{result && (
					<a
						download={`edit.${imageMime(result).split('/')[1]}`}
						href={`data:${imageMime(result)};base64,${result}`}>
						<Image
							alt={en ? 'Download result' : 'Tải ảnh kết quả'}
							unoptimized
							width={960}
							height={960}
							className='h-auto w-full'
							src={`data:${imageMime(result)};base64,${result}`}
						/>
					</a>
				)}
				{result && !pending && <SaveImage image={result} prompt={prompt} en={en} />}
			</Container>
		</PageWrapper>
	);
};
export default SegmentClient;
