'use client';

import React, { useRef, useState } from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody, CardHeader, CardHeaderChild, CardTitle } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Icon from '@/components/icon/Icon';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';
import Link from 'next/link';

const SegmentInpaintClient = () => {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);

	const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		if (!file) return;
		const url = URL.createObjectURL(file);
		setPreviewUrl(url);
	};

	return (
		<PageWrapper>
			<AiPageHeader moduleId='segment-inpaint' />
			<Container className='space-y-4 py-4'>
				<div className='flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200'>
					<Icon
						icon='HeroInformationCircle'
						className='mt-0.5 shrink-0 text-xl text-amber-500'
					/>
					<div className='space-y-1'>
						<div className='font-semibold'>
							Chế độ UI Preview — Cần máy chủ GPU Segment Anything (SAM)
						</div>
						<p className='text-xs opacity-90'>
							Endpoint <code>/api/backend/ai-demos/segment-data</code> hiện trả về{' '}
							<code>HTTP 501</code> vì phân vùng tự động từng pixel yêu cầu mô hình SAM
							chạy trên GPU riêng. Bạn có thể dùng ngay công cụ{' '}
							<Link
								href='/ai/chat/replace-object'
								className='font-semibold underline'>
								Chỉnh sửa &amp; Thay thế Vật thể
							</Link>{' '}
							để tô mask thủ công và thay thế vật thể trực tiếp.
						</p>
					</div>
				</div>

				<div className='grid grid-cols-1 gap-4 lg:grid-cols-2'>
					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>Xem trước ảnh đầu vào</CardTitle>
							</CardHeaderChild>
							<CardHeaderChild>
								<input
									ref={fileInputRef}
									type='file'
									accept='image/*'
									onChange={handleFileChange}
									className='hidden'
								/>
								<Button
									size='sm'
									variant='outline'
									color='zinc'
									icon='HeroCloudArrowUp'
									onClick={() => fileInputRef.current?.click()}>
									Chọn ảnh
								</Button>
							</CardHeaderChild>
						</CardHeader>
						<CardBody className='flex min-h-[360px] items-center justify-center'>
							{previewUrl ? (
								// eslint-disable-next-line @next/next/no-img-element
								<img
									src={previewUrl}
									alt='Ảnh xem trước phân vùng'
									className='max-h-[360px] w-auto rounded-xl border border-zinc-200 object-contain dark:border-zinc-800'
								/>
							) : (
								<div className='text-center text-sm text-zinc-500'>
									Chọn một bức ảnh để xem bố cục giao diện SAM Preview.
								</div>
							)}
						</CardBody>
					</Card>

					<Card className='border border-zinc-200 dark:border-zinc-800'>
						<CardHeader className='border-b border-zinc-200 dark:border-zinc-800'>
							<CardHeaderChild>
								<CardTitle className='text-sm'>Lớp phân vùng &amp; Inpaint</CardTitle>
							</CardHeaderChild>
						</CardHeader>
						<CardBody className='flex min-h-[360px] flex-col items-center justify-center gap-4 text-center'>
							<div className='flex h-14 w-14 items-center justify-center rounded-2xl bg-zinc-100 dark:bg-zinc-800'>
								<Icon icon='HeroCpuChip' className='text-3xl text-zinc-400' />
							</div>
							<div className='max-w-sm space-y-1'>
								<p className='text-sm font-medium text-zinc-800 dark:text-zinc-200'>
									Chưa kết nối SAM Inference Service
								</p>
								<p className='text-xs text-zinc-500'>
									Khi triển khai thêm service GPU SAM, kết nối URL vào{' '}
									<code>/ai-demos/segment-data</code> để kích hoạt tự động tô vùng
									vật thể.
								</p>
							</div>
							<Link href='/ai/chat/replace-object'>
								<Button variant='solid' size='sm' icon='HeroSparkles'>
									Chuyển sang Thay thế Vật thể
								</Button>
							</Link>
						</CardBody>
					</Card>
				</div>
			</Container>
		</PageWrapper>
	);
};

export default SegmentInpaintClient;
