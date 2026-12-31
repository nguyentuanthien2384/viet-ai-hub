'use client';

import React from 'react';
import Link from 'next/link';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Container from '@/components/layouts/Container/Container';
import Card, { CardBody } from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Icon from '@/components/icon/Icon';
import AiPageHeader from '@/app/[locale]/ai/_common/AiPageHeader.common';

const ChatVideoClient = () => {
	return (
		<PageWrapper>
			<AiPageHeader moduleId='video' />
			<Container className='space-y-4 py-4'>
				<div className='flex items-start gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-800 dark:text-amber-200'>
					<Icon
						icon='HeroInformationCircle'
						className='mt-0.5 shrink-0 text-xl text-amber-500'
					/>
					<div className='space-y-1'>
						<div className='font-semibold'>
							Chế độ UI Preview — Chưa kết nối nhà cung cấp Video AI
						</div>
						<p className='text-xs opacity-90'>
							Trang này chỉ minh hoạ bố cục giao diện Studio tạo video bằng AI. Khi bổ
							sung endpoint video backend, bạn có thể kích hoạt trực tiếp tại đây.
						</p>
					</div>
				</div>

				<Card className='border border-zinc-200 dark:border-zinc-800'>
					<CardBody className='flex min-h-[380px] flex-col items-center justify-center gap-4 text-center'>
						<div className='flex h-16 w-16 items-center justify-center rounded-2xl bg-violet-500/15'>
							<Icon icon='HeroFilm' className='text-4xl text-violet-500' />
						</div>
						<div className='max-w-md space-y-2'>
							<h2 className='text-lg font-semibold text-zinc-900 dark:text-zinc-100'>
								Video Studio đang ở lộ trình mở rộng
							</h2>
							<p className='text-sm text-zinc-500'>
								Trong lúc chờ tích hợp model sinh video, bạn có thể trải nghiệm các
								công cụ đã kết nối sẵn như Tạo ảnh AI, Phác thảo thành ảnh hoặc Chuyển
								văn bản thành giọng nói.
							</p>
						</div>
						<div className='flex flex-wrap justify-center gap-2'>
							<Link href='/ai/chat/photo'>
								<Button variant='solid' size='sm' icon='HeroPhoto'>
									Mở Photo Studio
								</Button>
							</Link>
							<Link href='/ai/chat/text-to-speech'>
								<Button variant='outline' color='zinc' size='sm' icon='HeroMusicalNote'>
									Mở Text to Speech
								</Button>
							</Link>
						</div>
					</CardBody>
				</Card>
			</Container>
		</PageWrapper>
	);
};

export default ChatVideoClient;
