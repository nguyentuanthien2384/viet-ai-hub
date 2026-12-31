'use client';

import React, { FC } from 'react';
import Icon from '@/components/icon/Icon';
import { TAiServiceKey } from '@/config/aiCatalog.config';

interface IAiErrorAlertProps {
	message?: string;
	service?: TAiServiceKey;
	onDismiss?: () => void;
}

const AiErrorAlert: FC<IAiErrorAlertProps> = ({ message, service = 'backend', onDismiss }) => {
	const isMissingConfig =
		/OPENAI_TOKEN|RAG credentials|not configured|configuration missing/i.test(message || '');

	const envHint =
		service === 'rag'
			? 'Điền MONGODB_URI, DB_NAME, DB_COLLECTION, GEMINI_KEY và OPEN_AI_KEY vào file rag-service/.env rồi khởi động lại server.'
			: 'Điền OPENAI_TOKEN vào file backend/.env rồi khởi động lại server.';

	return (
		<div
			role='alert'
			className='mx-4 mt-3 flex items-start justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200'>
			<div className='flex items-start gap-2.5'>
				<Icon
					icon='HeroExclamationTriangle'
					className='mt-0.5 shrink-0 text-lg text-amber-500'
				/>
				<div className='space-y-1'>
					<div className='font-semibold'>
						{message || 'Yêu cầu chưa hoàn tất. Vui lòng kiểm tra kết nối và thử lại.'}
					</div>
					{isMissingConfig && <div className='text-xs opacity-90'>{envHint}</div>}
				</div>
			</div>
			{onDismiss && (
				<button
					type='button'
					onClick={onDismiss}
					aria-label='Đóng cảnh báo'
					className='shrink-0 rounded p-1 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'>
					<Icon icon='HeroXMark' className='text-base' />
				</button>
			)}
		</div>
	);
};

export default AiErrorAlert;

