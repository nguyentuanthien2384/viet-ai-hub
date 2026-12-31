'use client';

import React, { FC } from 'react';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import Subheader, { SubheaderLeft, SubheaderRight } from '@/components/layouts/Subheader/Subheader';
import Button from '@/components/ui/Button';
import Badge from '@/components/ui/Badge';
import Icon from '@/components/icon/Icon';
import { getAiModuleById, getLocalizedModule } from '@/config/aiCatalog.config';
import useServiceHealth from '@/hooks/useServiceHealth';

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
	const serviceState = mod.service === 'backend' ? backend : mod.service === 'rag' ? rag : null;
	const serviceLabel =
		mod.service === 'backend'
			? 'AI Backend :5001'
			: mod.service === 'rag'
				? isEn
					? 'Vietnamese RAG :5002'
					: 'RAG Tiếng Việt :5002'
				: 'UI Preview';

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
			statusText = isEn ? 'Missing API Key' : 'Thiếu API Key';
		} else {
			badgeColor = 'emerald';
			statusText = isEn ? 'Ready' : 'Sẵn sàng';
		}
	}

	return (
		<Subheader>
			<SubheaderLeft className='min-w-0 flex-1'>
				<div className='flex min-w-0 items-center gap-3'>
					<div className='flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 dark:bg-zinc-800'>
						<Icon icon={mod.icon} color={mod.color} size='text-xl' />
					</div>
					<div className='min-w-0'>
						<div className='flex flex-wrap items-center gap-2'>
							<h1 className='truncate text-base font-semibold text-zinc-900 dark:text-zinc-100'>
								{modText.title}
							</h1>
							<Badge variant='outline' color={badgeColor} className='text-xs'>
								{serviceLabel} • {statusText}
							</Badge>
						</div>
						<p className='truncate text-xs text-zinc-500'>{modText.shortDesc}</p>
					</div>
				</div>
			</SubheaderLeft>
			<SubheaderRight>
				<Link href={isEn ? '/en/ai/dashboard' : '/ai/dashboard'}>
					<Button variant='outline' color='zinc' icon='HeroSquares2X2' size='sm'>
						{isEn ? 'AI Hub' : 'Tổng quan Hub'}
					</Button>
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
