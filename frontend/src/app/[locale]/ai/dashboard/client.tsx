'use client';

import React from 'react';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import { useFormik } from 'formik';
import Container from '@/components/layouts/Container/Container';
import FieldWrap from '@/components/form/FieldWrap';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';
import Badge from '@/components/ui/Badge';
import classNames from 'classnames';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Card, { CardBody } from '@/components/ui/Card';
import Icon from '@/components/icon/Icon';
import {
	AI_CATEGORIES,
	AI_MODULES,
	getLocalizedCategory,
	getLocalizedModule,
} from '@/config/aiCatalog.config';
import useServiceHealth, { moduleHealth } from '@/hooks/useServiceHealth';

import Usage from './Usage';

const AiDashboardClient = () => {
	const router = useRouter();
	const { data: session } = useSession();
	const { i18n } = useTranslation();
	const isEn = i18n.language === 'en';
	const { backend, rag, loading, refresh } = useServiceHealth();

	const formik = useFormik({
		onSubmit: () => {
			const trimmed = formik.values.textField.trim();
			const basePath = isEn ? '/en/ai/chat/chat-bot' : '/ai/chat/chat-bot';
			if (trimmed) {
				if (session?.user) {
					sessionStorage.setItem(
						'hub.quickPrompt',
						JSON.stringify({
							prompt: trimmed,
							created: Date.now(),
							user: session.user.name,
						}),
					);
					router.push(basePath);
				} else {
					router.push(
						`${isEn ? '/en' : ''}/login?callbackUrl=${encodeURIComponent(basePath)}`,
					);
				}
			} else {
				router.push(basePath);
			}
		},
		initialValues: {
			textField: '',
		},
	});

	const renderServiceBadge = (name: string, state: { online: boolean; configured?: boolean }) => {
		let color: 'emerald' | 'amber' | 'red' | 'zinc' = 'zinc';
		let text = isEn ? 'Checking...' : 'Đang kiểm tra';
		if (!loading) {
			if (!state.online) {
				color = 'red';
				text = isEn ? 'Offline' : 'Mất kết nối';
			} else if (state.configured === undefined) {
				text = isEn ? 'Online' : 'Trực tuyến';
			} else if (!state.configured) {
				color = 'amber';
				text = isEn ? 'Needs setup' : 'Cần cấu hình';
			} else {
				color = 'emerald';
				text = isEn ? 'Configured' : 'Đã cấu hình';
			}
		}
		return (
			<div className='flex flex-wrap items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-900'>
				<span className='font-semibold text-zinc-800 dark:text-zinc-200'>{name}</span>
				<Badge variant='outline' color={color} className='text-[11px]'>
					{text}
				</Badge>
			</div>
		);
	};

	return (
		<PageWrapper>
			<Container className='flex shrink-0 grow basis-auto flex-col space-y-8 py-6'>
				{session?.user && <Usage en={isEn} />}
				{/* Hero & Quick Prompt */}
				<div className='rounded-2xl border border-zinc-200/80 bg-gradient-to-br from-blue-50/80 via-white to-violet-50/80 p-6 text-center shadow-sm dark:border-zinc-800 dark:from-zinc-900 dark:via-zinc-950 dark:to-zinc-900 md:p-10'>
					<div className='mb-3 inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300'>
						<Icon icon='HeroSparkles' className='text-sm' />
						{isEn
							? 'Viet AI Hub • Multi-Service AI Platform'
							: 'Viet AI Hub • Nền tảng AI Đa Dịch Vụ'}
					</div>
					<h1 className='mb-3 text-3xl font-bold tracking-tight md:text-5xl'>
						<span
							className={classNames(
								'bg-gradient-to-r bg-clip-text text-transparent',
								'from-blue-600 via-violet-600 to-pink-600',
							)}>
							{isEn
								? 'One workspace, full suite of AI tools'
								: 'Một không gian, trọn bộ công cụ AI'}
						</span>
					</h1>
					<p className='mx-auto mb-6 max-w-2xl text-sm text-zinc-600 dark:text-zinc-400 md:text-base'>
						{isEn
							? 'Smart chat, Vietnamese RAG knowledge search, image generation & editing, and speech synthesis/transcription — unified through Next.js Proxy.'
							: 'Hội thoại thông minh, tư vấn RAG tiếng Việt, tạo & chỉnh sửa ảnh, nhận diện và tổng hợp giọng nói — kết nối đồng bộ qua Next.js Proxy.'}
					</p>

					<form onSubmit={formik.handleSubmit} className='mx-auto max-w-2xl text-left'>
						<FieldWrap
							lastSuffix={
								formik.values.textField.trim() ? (
									<Button
										type='submit'
										className='ms-2'
										variant='solid'
										rounded='rounded'
										icon='HeroPaperAirplane'>
										{isEn ? 'Start chat' : 'Bắt đầu chat'}
									</Button>
								) : (
									<Button
										className='ms-2'
										icon='HeroMicrophone'
										aria-label={
											isEn ? 'Speech Recognition' : 'Nhận diện giọng nói'
										}
										onClick={() =>
											router.push(
												isEn
													? '/en/ai/chat/speech-recognition'
													: '/ai/chat/speech-recognition',
											)
										}
									/>
								)
							}>
							<Input
								name='textField'
								dimension='xl'
								placeholder={
									isEn
										? 'Ask anything to launch AI Chat Bot...'
										: 'Nhập câu hỏi nhanh để mở AI Chat Bot...'
								}
								onChange={formik.handleChange}
								value={formik.values.textField}
							/>
						</FieldWrap>
					</form>
				</div>

				{/* Live System Health Bar */}
				<div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/50'>
					<div className='flex flex-wrap items-center gap-2.5'>
						<span className='inline-flex items-center gap-1.5 px-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300'>
							<Icon icon='HeroSignal' className='text-base text-blue-500' />
							{isEn ? 'Service Status:' : 'Trạng thái dịch vụ:'}
						</span>
						{renderServiceBadge('AI Backend', backend)}
						{renderServiceBadge(isEn ? 'Vietnamese RAG' : 'RAG Tiếng Việt', rag)}
					</div>
					<Button
						variant='outline'
						color='zinc'
						size='sm'
						icon='HeroArrowPath'
						isDisable={loading}
						onClick={() => {
							refresh(true).catch(() => {});
						}}>
						{isEn ? 'Refresh' : 'Kiểm tra lại'}
					</Button>
				</div>

				{/* Categorized AI Module Grid */}
				<div className='space-y-8'>
					{AI_CATEGORIES.map((category) => {
						const modules = AI_MODULES.filter((m) => m.category === category.id);
						const catText = getLocalizedCategory(category, i18n.language);
						return (
							<section key={category.id} className='space-y-3'>
								<div className='flex flex-wrap items-end justify-between gap-2 border-b border-zinc-200 pb-2 dark:border-zinc-800'>
									<div>
										<h2 className='text-lg font-semibold text-zinc-900 dark:text-zinc-100'>
											{catText.label}
										</h2>
										<p className='text-xs text-zinc-500'>
											{catText.description}
										</p>
									</div>
									<Badge
										variant='outline'
										color={category.color}
										className='text-xs'>
										{isEn
											? `${modules.length} tools`
											: `${modules.length} công cụ`}
									</Badge>
								</div>

								<div className='grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'>
									{modules.map((mod) => {
										const modText = getLocalizedModule(mod, i18n.language);
										const state =
											mod.service === 'preview'
												? null
												: moduleHealth(
														mod.id,
														{ backend, rag }[mod.service],
													);
										let badgeColor: 'emerald' | 'amber' | 'red' | 'zinc' =
											'zinc';
										let badgeLabel = 'UI Preview';
										if (mod.service !== 'preview') {
											if (loading) {
												badgeColor = 'zinc';
												badgeLabel = isEn ? 'Checking...' : 'Đang kiểm tra';
											} else if (!state?.online) {
												badgeColor = 'red';
												badgeLabel = 'Offline';
											} else if (state.configured === undefined) {
												badgeLabel = isEn ? 'Online' : 'Trực tuyến';
											} else if (!state.configured) {
												badgeColor = 'amber';
												badgeLabel = isEn ? 'Needs setup' : 'Cần cấu hình';
											} else {
												badgeColor = 'emerald';
												badgeLabel = isEn ? 'Configured' : 'Đã cấu hình';
											}
										}

										return (
											<Link
												key={mod.id}
												href={isEn ? `/en${mod.to}` : mod.to}
												className='group block h-full'>
												<Card className='h-full border border-zinc-200/80 transition duration-200 hover:-translate-y-0.5 hover:border-blue-400 hover:shadow-md dark:border-zinc-800 dark:hover:border-blue-600'>
													<CardBody className='flex h-full flex-col gap-3'>
														<div className='flex items-start justify-between gap-2'>
															<div className='flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-100 transition group-hover:bg-blue-50 dark:bg-zinc-800 dark:group-hover:bg-blue-950/60'>
																<Icon
																	icon={mod.icon}
																	color={mod.color}
																	size='text-2xl'
																/>
															</div>
															<Badge
																variant='outline'
																color={badgeColor}
																className='text-[11px]'>
																{badgeLabel}
															</Badge>
														</div>
														<div className='space-y-1'>
															<h3 className='font-semibold text-zinc-900 transition group-hover:text-blue-600 dark:text-zinc-100 dark:group-hover:text-blue-400'>
																{modText.title}
															</h3>
															<p className='text-xs leading-relaxed text-zinc-500'>
																{modText.shortDesc}
															</p>
														</div>
													</CardBody>
												</Card>
											</Link>
										);
									})}
								</div>
							</section>
						);
					})}
				</div>
			</Container>
		</PageWrapper>
	);
};

export default AiDashboardClient;
