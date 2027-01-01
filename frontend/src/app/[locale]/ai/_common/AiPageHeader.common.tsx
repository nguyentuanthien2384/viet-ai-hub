'use client';

import React, { FC } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Subheader, { SubheaderLeft, SubheaderRight } from '@/components/layouts/Subheader/Subheader';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Icon from '@/components/icon/Icon';
import { getAiModuleById, getLocalizedModule } from '@/config/aiCatalog.config';
import useServiceHealth, { moduleHealth } from '@/hooks/useServiceHealth';

interface IAiPageHeaderProps {
	moduleId: string;
	onReset?: () => void;
	resetLabel?: string;
}

const AiPageHeader: FC<IAiPageHeaderProps> = ({ moduleId, onReset, resetLabel }) => {
	const { i18n } = useTranslation();
	const isEn = i18n.language === 'en';
	const mod = getAiModuleById(moduleId);
	const { backend, rag, loading } = useServiceHealth();

	if (!mod) return null;

	const modText = getLocalizedModule(mod, i18n.language);
	const serviceState =
		mod.service === 'preview' ? null : moduleHealth(mod.id, { backend, rag }[mod.service]);
	const names: Record<string, string> = {
		video: rag.video_provider === 'storyboard' ? 'Claude · GPT Image · Gemini TTS' : 'Gemini',
		'segment-inpaint': 'SlimSAM',
	};
	if (backend.providers?.image) {
		const imageLabel = backend.providers.image === 'gwai' ? 'UniversalAI' : 'OpenAI';
		if (['photo', 'sketch-to-image', 'replace-object'].includes(moduleId))
			names[moduleId] = imageLabel;
		names['segment-inpaint'] = `SlimSAM · ${imageLabel}`;
	}
	const textProvider = mod.service === 'rag' ? rag.provider : backend.providers?.chat;
	const isText = ['chat-bot', 'code', 'lang-chain-chat', 'smart-hr', 'rag-chat-bot'].includes(
		moduleId,
	);
	const labels: Record<string, string> = { gwai: 'Claude · UniversalAI', anthropic: 'Claude' };
	const serviceLabel =
		names[moduleId] ||
		(isText && labels[textProvider ?? '']) ||
		{ backend: 'AI Backend', rag: 'RAG', preview: 'Preview' }[mod.service];

	let badgeColor: 'emerald' | 'amber' | 'red' | 'zinc' = 'zinc';
	let statusText = isEn ? 'UI Preview' : 'Giao diện mẫu';

	if (mod.service !== 'preview') {
		if (loading) {
			badgeColor = 'zinc';
			statusText = isEn ? 'Checking...' : 'Đang kiểm tra...';
		} else if (!serviceState?.online) {
			badgeColor = 'red';
			statusText = isEn ? 'Offline' : 'Mất kết nối';
		} else if (!serviceState.configured) {
			badgeColor = 'amber';
			statusText = isEn ? 'Needs setup' : 'Cần cấu hình';
		} else {
			badgeColor = 'emerald';
			statusText = isEn ? 'Configured' : 'Đã cấu hình';
		}
	}

	return (
		<Subheader>
			<SubheaderLeft className='w-full min-w-0 md:flex-1'>
				<div className='flex min-w-0 items-center gap-3'>
					<div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800'>
						<Icon icon={mod.icon} color={mod.color} size='text-xl' />
					</div>
					<div className='min-w-0'>
						<div className='flex flex-wrap items-center gap-2'>
							<h1 className='break-words text-base font-semibold text-zinc-900 dark:text-zinc-100'>
								{modText.title}
							</h1>
							<Badge variant='outline' color={badgeColor} className='text-xs'>
								{serviceLabel} • {statusText}
							</Badge>
						</div>
						<p className='text-xs text-zinc-500'>{modText.shortDesc}</p>
					</div>
				</div>
			</SubheaderLeft>
			<SubheaderRight className='max-w-full !gap-2'>
				<Link
					className='rounded-lg border border-zinc-300 px-3 py-1 text-sm'
					href={isEn ? '/en/ai/dashboard' : '/ai/dashboard'}>
					{isEn ? 'AI Hub' : 'Tổng quan Hub'}
				</Link>
				{onReset && (
					<Button variant='solid' icon='HeroPlus' size='sm' onClick={onReset}>
						{resetLabel || (isEn ? 'Reset' : 'Làm mới')}
					</Button>
				)}
			</SubheaderRight>
		</Subheader>
	);
};

export default AiPageHeader;
