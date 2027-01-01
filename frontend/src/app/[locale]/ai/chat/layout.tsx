'use client';

import React, { ReactNode } from 'react';
import { useSession } from 'next-auth/react';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import { getAiModuleById } from '@/config/aiCatalog.config';

const ChatLayout = ({ children }: { children: ReactNode }) => {
	const path = usePathname();
	const mod = getAiModuleById(path.split('/').pop() || '');
	const { data, status } = useSession();
	const { i18n } = useTranslation();
	const en = i18n.language === 'en';
	if (mod?.status === 'preview' || data?.user)
		return <React.Fragment key={data?.user?.name}>{children}</React.Fragment>;
	return (
		<PageWrapper className='items-center justify-center gap-4 px-5 py-10 text-center'>
			<h1 className='text-2xl font-semibold'>{en ? mod?.enTitle : mod?.title}</h1>
			{status === 'loading' ? (
				<p>{en ? 'Checking session…' : 'Đang kiểm tra phiên…'}</p>
			) : (
				<>
					<p>
						{en
							? 'Sign in to use this tool.'
							: 'Vui lòng đăng nhập để sử dụng công cụ này.'}
					</p>
					<Link
						href={`${en ? '/en' : ''}/login?callbackUrl=${encodeURIComponent(path)}`}
						className='rounded-xl bg-blue-600 px-5 py-3 font-medium text-white'>
						{en ? 'Sign in' : 'Đăng nhập'}
					</Link>
				</>
			)}
		</PageWrapper>
	);
};
export default ChatLayout;
