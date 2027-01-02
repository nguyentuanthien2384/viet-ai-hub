'use client';

import React, { useEffect, useState } from 'react';
import { getProviders, signIn } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import Link from 'next/link';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';
import Button from '@/components/ui/Button';
import Input from '@/components/form/Input';

const LoginPage = () => {
	const { i18n } = useTranslation();
	const en = i18n.language === 'en';
	const home = en ? '/en' : '/';
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	const [providers, setProviders] = useState<string[]>([]);
	useEffect(() => {
		getProviders()
			.then((data) =>
				setProviders(Object.keys(data || {}).filter((id) => id !== 'credentials')),
			)
			.catch(() => setFailed(true));
	}, []);
	const target = () => {
		const path = new URLSearchParams(window.location.search).get('callbackUrl');
		return path && /^\/(?:en\/)?ai\/(?:dashboard|chat\/[a-z-]+)$/.test(path) ? path : home;
	};
	const login = async (e: React.FormEvent<HTMLFormElement>) => {
		e.preventDefault();
		if (busy) return;
		const fields = new FormData(e.currentTarget);
		setBusy(true);
		setFailed(false);
		try {
			const result = await signIn('credentials', {
				username: fields.get('username'),
				password: fields.get('password'),
				redirect: false,
			});
			if (result?.ok && !result.error) window.location.assign(target());
			else setFailed(true);
		} catch {
			setFailed(true);
		} finally {
			setBusy(false);
		}
	};
	return (
		<PageWrapper className='items-center justify-center px-5 py-10'>
			<form
				onSubmit={login}
				className='flex w-full max-w-sm flex-col gap-5 rounded-2xl border border-zinc-200 bg-white p-7 shadow-sm dark:border-zinc-700 dark:bg-zinc-900'>
				<Link href={home} className='font-semibold text-blue-700 dark:text-blue-300'>
					Viet AI Hub
				</Link>
				<h1 className='text-2xl font-bold'>{en ? 'Sign in' : 'Đăng nhập'}</h1>
				<label htmlFor='username'>
					{en ? 'Username' : 'Tên đăng nhập'}
					<Input id='username' name='username' required autoComplete='username' />
				</label>
				<label htmlFor='password'>
					{en ? 'Password' : 'Mật khẩu'}
					<Input
						id='password'
						name='password'
						required
						type='password'
						autoComplete='current-password'
					/>
				</label>
				{failed && (
					<p role='alert' className='text-sm text-red-600'>
						{en
							? 'Unable to sign in. Check your credentials or try again later.'
							: 'Không thể đăng nhập. Kiểm tra thông tin tài khoản hoặc thử lại sau.'}
					</p>
				)}
				<Button type='submit' variant='solid' colorIntensity='700' isLoading={busy}>
					{en ? 'Sign in' : 'Đăng nhập'}
				</Button>
				{providers.map((id) => (
					<Button
						key={id}
						variant='outline'
						onClick={() => signIn(id, { callbackUrl: target() })}>
						{id === 'google' ? 'Google' : 'GitHub'}
					</Button>
				))}
				<p className='text-sm text-zinc-600 dark:text-zinc-300'>
					{en
						? 'Contact your workspace administrator for an account.'
						: 'Liên hệ quản trị viên để được cấp tài khoản.'}
				</p>
			</form>
		</PageWrapper>
	);
};
export default LoginPage;
