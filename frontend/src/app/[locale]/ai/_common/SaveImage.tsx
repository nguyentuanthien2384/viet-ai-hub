import React, { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/ui/Button';
import useLibrary from './useLibrary';

type Props = { image: string; prompt: string; en: boolean };

// Only the finished edit is eligible for the library, never the source photo or mask.
const SaveImage = ({ image, prompt, en }: Props) => {
	const lib = useLibrary('photo', en);
	const [saving, wait] = useState(false);
	const [question] = useState(() => prompt.trim() || (en ? 'Generated image' : 'Ảnh đã tạo'));
	const save = async () => {
		if (saving || !lib.page) return;
		wait(true);
		try {
			await lib.append({ question, image });
		} finally {
			wait(false);
		}
	};
	const stored = !!lib.active?._id && !lib.active.unsaved;
	const text = lib.page?.managed
		? ['Lưu vào thư viện ảnh', 'Save to image library']
		: ['Lưu ảnh trên máy', 'Save image on device'];
	return (
		<div className='flex flex-wrap items-center justify-center gap-2 px-3 pb-4 text-sm'>
			{stored ? (
				<Link className='underline' href={en ? '/en/ai/chat/photo' : '/ai/chat/photo'}>
					{en ? 'Saved · Open image studio' : 'Đã lưu · Mở studio ảnh'}
				</Link>
			) : (
				<Button
					size='sm'
					variant='outline'
					isDisable={lib.busy || !lib.page || saving}
					onClick={save}>
					{(saving ? ['Đang lưu…', 'Saving…'] : text)[Number(en)]}
				</Button>
			)}
			{lib.issue && (
				<p role='alert' className='text-red-600'>
					{lib.issue}
				</p>
			)}
		</div>
	);
};
export default SaveImage;
