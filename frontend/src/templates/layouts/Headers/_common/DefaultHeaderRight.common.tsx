'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { useSession, signOut } from 'next-auth/react';
import React from 'react';
import Mounted from '@/components/Mounted';
import Button from '@/components/ui/Button';
import SettingsPartial from '../_partial/Settings.partial';
import LanguageSelectorPartial from '../_partial/LanguageSelector.partial';

const DefaultHeaderRightCommon = () => {
	const { i18n } = useTranslation();
	const { data, status } = useSession();
	const path = usePathname();
	const en = i18n.language === 'en';
	return (
		<>
			{data?.user && (
				<Link className='text-sm font-medium' href={en ? '/en/account' : '/account'}>
					{en ? 'Account' : 'Tài khoản'}
				</Link>
			)}
			{data?.user && (
				<Button
					size='sm'
					icon='HeroArrowRightOnRectangle'
					title={data.user.name || ''}
					onClick={() => signOut({ callbackUrl: en ? '/en' : '/' })}>
					{en ? 'Sign out' : 'Đăng xuất'}
				</Button>
			)}
			{status !== 'loading' && !data?.user && (
				<Link
					className='rounded-lg bg-blue-600 px-3 py-2 text-sm text-white'
					href={`${en ? '/en' : ''}/login?callbackUrl=${encodeURIComponent(path)}`}>
					{en ? 'Sign in' : 'Đăng nhập'}
				</Link>
			)}
			<SettingsPartial />
			<Mounted
				fallback={<Button icon='HeroLanguage' aria-label='Select Language' isDisable />}>
				<LanguageSelectorPartial />
			</Mounted>
		</>
	);
};

export default DefaultHeaderRightCommon;
