import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import Button from '@/components/ui/Button';
import { download } from './export';
import { imageMime } from './serverMedia';
import type { Turn } from './useLibrary';

const WaveSurferPlayer = dynamic(() => import('@/components/WaveSurferPlayer'), { ssr: false });

export async function mp3(audio: Blob, speed = 1) {
	if (audio.type === 'audio/mpeg' && speed === 1) return audio;
	const { Mp3Encoder } = await import('@breezystack/lamejs');
	const ctx = new OfflineAudioContext(1, 1, 24000);
	const decoded = await ctx.decodeAudioData(await audio.arrayBuffer());
	const output = new OfflineAudioContext(1, Math.ceil(decoded.length / speed), 24000);
	const node = output.createBufferSource();
	node.buffer = decoded;
	node.playbackRate.value = speed;
	node.connect(output.destination);
	node.start();
	const samples = (await output.startRendering()).getChannelData(0);
	const encoder = new Mp3Encoder(1, 24000, 96);
	const parts: BlobPart[] = [];
	for (let pos = 0; pos < samples.length; pos += 1152) {
		const chunk = Int16Array.from(
			samples.subarray(pos, pos + 1152),
			(v) => 32767 * Math.max(-1, Math.min(1, v)),
		);
		parts.push(new Uint8Array(encoder.encodeBuffer(chunk)));
	}
	return new Blob([...parts, new Uint8Array(encoder.flush())], { type: 'audio/mpeg' });
}

async function upscale(image: string) {
	const img = new window.Image();
	img.src = `data:${imageMime(image)};base64,${image}`;
	await img.decode();
	const canvas = document.createElement('canvas');
	const factor = Math.min(2, 4096 / Math.max(img.width, img.height));
	canvas.width = img.width * factor;
	canvas.height = img.height * factor;
	const ctx = canvas.getContext('2d');
	if (!ctx) return;
	ctx.imageSmoothingQuality = 'high';
	ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
	canvas.toBlob((blob) => {
		if (blob) download('upscaled.png', blob);
	});
}

const MediaAnswer = ({
	turn,
	en,
	pending,
	send,
}: {
	turn: Turn;
	en: boolean;
	pending: boolean;
	send: (prompt: string, image: string, action?: 'remove') => void;
}) => {
	const [url, setUrl] = useState('');
	useEffect(() => {
		if (!turn.audio) return undefined;
		const value = URL.createObjectURL(turn.audio);
		setUrl(value);
		return () => URL.revokeObjectURL(value);
	}, [turn.audio]);
	if (url && turn.audio)
		return (
			<>
				<WaveSurferPlayer container='div' url={url} />
				<Button
					size='sm'
					onClick={async () => download('viet-ai-hub.mp3', await mp3(turn.audio!))}>
					{en ? 'Download MP3' : 'Tải MP3'}
				</Button>
			</>
		);
	return (
		<>
			{(turn.images || (turn.image ? [turn.image] : [])).map((image, i) => (
				<div className='space-y-3' key={image.slice(-80) + String(i)}>
					<Image
						unoptimized
						src={`data:${imageMime(image)};base64,${image}`}
						alt={en ? 'Generated image' : 'Ảnh do AI tạo'}
						width={512}
						height={512}
						className='h-auto rounded-xl'
					/>
					<div className='flex flex-wrap items-center gap-2'>
						<a
							download={`viet-ai-hub.${imageMime(image).split('/')[1]}`}
							href={`data:${imageMime(image)};base64,${image}`}
							className='text-sm underline'>
							{en ? 'Download' : 'Tải ảnh'}
						</a>
						<Button size='sm' onClick={() => upscale(image)}>
							{en ? 'Resize 2×' : 'Phóng 2×'}
						</Button>
						<Button
							size='sm'
							variant='outline'
							isDisable={pending}
							onClick={() =>
								send(en ? 'Create a variation' : 'Tạo biến thể từ ảnh này', image)
							}>
							{en ? 'Create variation' : 'Tạo biến thể'}
						</Button>
						<Button
							size='sm'
							isDisable={pending}
							onClick={() =>
								send(en ? 'Remove background' : 'Xóa nền', image, 'remove')
							}>
							{en ? 'Remove background' : 'Xóa nền'}
						</Button>
					</div>
				</div>
			))}
		</>
	);
};
export default MediaAnswer;
