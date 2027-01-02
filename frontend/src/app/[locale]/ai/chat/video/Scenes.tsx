import React from 'react';
import Image from 'next/image';
import Button from '@/components/ui/Button';

export type Scene = {
	line: string;
	subtitle: string;
	visual: string;
	frame: string;
	duration: number;
	audio: string;
	voice: string;
	speak?: boolean;
};
export async function musicPcm(file: File) {
	if (file.size > 10000000) throw Error('Large file');
	const decoded = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(
		await file.arrayBuffer(),
	);
	const raw = decoded.getChannelData(0).subarray(0, 24000 * 37);
	const pcm = Int16Array.from(raw, (s) => Math.max(-1, Math.min(1, s)) * 32767);
	const reader = new FileReader();
	return new Promise<string>((resolve, reject) => {
		reader.onerror = () => reject(Error('Invalid file'));
		reader.onload = () => resolve((reader.result as string).split(',')[1]);
		reader.readAsDataURL(new Blob([pcm.buffer]));
	});
}
const Scenes = ({
	scenes,
	set,
	en,
	busy,
	render,
	music,
}: {
	scenes: Scene[];
	set: (next: Scene[]) => void;
	en: boolean;
	busy: boolean;
	render: (index: number) => void;
	music: (file?: File) => void;
}) => {
	const total = scenes.reduce((n, s) => n + Number(s.duration), 0);
	const invalid =
		total > 35.01 ||
		scenes.some(
			(s) => s.duration < 1 || !s.line.trim() || !s.subtitle.trim() || !s.visual.trim(),
		);
	const style = 'block w-full rounded-lg border bg-transparent p-2 dark:bg-zinc-900';
	return (
		<details className='space-y-3 rounded-xl border p-4'>
			<summary className='cursor-pointer font-semibold'>
				{en ? 'Edit scenes' : 'Chỉnh sửa từng cảnh'} · {total.toFixed(1)} / 35 s
			</summary>
			<p className='text-xs'>
				{en
					? 'Voice and narration edits generate new speech. Regenerate a scene to apply a changed image prompt. API fees may apply.'
					: 'Đổi giọng hoặc lời dẫn sẽ tạo lại âm thanh. Chọn tạo lại cảnh để áp dụng mô tả hình mới. Có thể phát sinh phí API.'}
			</p>
			{scenes.map((shot, i) => {
				const change = (fields: Partial<Scene>) =>
					set(scenes.map((s, j) => (i === j ? { ...s, ...fields } : s)));
				return (
					<fieldset
						disabled={busy}
						key={shot.frame.slice(-45) + String(i)}
						className='grid gap-3 border-t py-3 text-sm md:grid-cols-2'>
						<legend className='font-bold'>
							{en ? 'Scene' : 'Cảnh'} {i + 1}
						</legend>
						<Image
							unoptimized
							alt={shot.visual}
							width={320}
							height={180}
							src={`data:image/jpeg;base64,${shot.frame}`}
						/>
						<label>
							{en ? 'Image prompt' : 'Mô tả hình'}
							<textarea
								rows={5}
								className={style}
								maxLength={1800}
								value={shot.visual}
								onChange={(e) => change({ visual: e.target.value })}
							/>
						</label>
						<label>
							{en ? 'Narration' : 'Lời dẫn'}
							<textarea
								className={style}
								maxLength={220}
								value={shot.line}
								onChange={(e) => change({ line: e.target.value, speak: true })}
							/>
						</label>
						<label>
							{en ? 'Subtitle' : 'Phụ đề'}
							<textarea
								className={style}
								maxLength={300}
								value={shot.subtitle}
								onChange={(e) => change({ subtitle: e.target.value })}
							/>
						</label>
						<label>
							{en ? 'Voice' : 'Giọng'}
							<select
								className={style}
								value={shot.voice}
								onChange={(e) => change({ voice: e.target.value, speak: true })}>
								{['Kore', 'Puck', 'Zephyr'].map((v) => (
									<option key={v}>{v}</option>
								))}
							</select>
						</label>
						<label>
							{en ? 'Duration (s)' : 'Thời lượng (giây)'}
							<input
								className={style}
								type='number'
								min={1}
								max={33}
								step={0.1}
								value={Number(shot.duration.toFixed(2))}
								onChange={(e) => change({ duration: Number(e.target.value) })}
							/>
						</label>
						<Button
							size='sm'
							variant='outline'
							isDisable={invalid || busy}
							onClick={() => render(i)}>
							{en ? 'Regenerate scene' : 'Tạo lại cảnh'} {i + 1}
						</Button>
					</fieldset>
				);
			})}
			<label className='block text-sm'>
				{en ? 'Background music · 10 MB' : 'Nhạc nền · 10 MB'}{' '}
				<input
					type='file'
					disabled={busy}
					accept='audio/*'
					onChange={(e) => music(e.target.files?.[0])}
				/>
			</label>
			<Button variant='solid' isDisable={invalid || busy} onClick={() => render(-1)}>
				{en ? 'Render edits' : 'Dựng lại video'}
			</Button>
		</details>
	);
};
export default Scenes;
