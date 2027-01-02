'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { useTranslation } from 'react-i18next';
import PageWrapper from '@/components/layouts/PageWrapper/PageWrapper';

interface Account {
	id: string;
	admin: boolean;
	locked: boolean;
	email?: string;
}
interface Profile {
	id: string;
	admin: boolean;
	managed: boolean;
	accounts: Account[];
}
interface Totals {
	requests: number;
	durationMs: number;
	errors: number;
	providerErrors: number;
	quota: number;
}
type Metrics = Record<string, Record<string, Totals>>;
const control =
	'rounded-lg border border-zinc-300 px-3 py-2 text-sm disabled:opacity-50 dark:border-zinc-600';
const primary =
	'rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50';
const panel =
	'space-y-4 rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-700 dark:bg-zinc-900';

const AccountPage = () => {
	const { i18n } = useTranslation();
	const en = i18n.language === 'en';
	const text = (vi: string, eng: string) => (en ? eng : vi);
	const [profile, setProfile] = useState<Profile>();
	const [metrics, setMetrics] = useState<Metrics>();
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState('');
	const [target, setTarget] = useState('');
	const [failed, setFailed] = useState(false);

	const refresh = async () => {
		const res = await fetch('/api/account', { cache: 'no-store' });
		if (!res.ok) throw Error();
		const data = (await res.json()) as Profile;
		setProfile(data);
		if (data.admin) {
			const stats = await fetch('/api/account/metrics', { cache: 'no-store' });
			setMetrics(stats.ok ? ((await stats.json()) as Metrics) : undefined);
		}
	};
	useEffect(() => {
		refresh().catch(() => setFailed(true));
	}, []);

	const submit = async (action: string, id: string, form?: HTMLFormElement) => {
		if (busy) return;
		setBusy(true);
		setMessage('');
		try {
			const fields = form ? new FormData(form) : undefined;
			const response = await fetch('/api/account', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					action,
					id,
					current: fields?.get('current') ?? undefined,
					password: fields?.get('password'),
				}),
			});
			if (!response.ok) throw Error();
			form?.reset();
			if (action === 'change') {
				await signOut({ callbackUrl: en ? '/en/login' : '/login' });
				return;
			}
			setTarget('');
			setMessage(
				en
					? 'Account updated. Previous sessions are invalid.'
					: 'Đã cập nhật tài khoản và thu hồi các phiên cũ.',
			);
			await refresh();
		} catch {
			setMessage(
				en
					? 'Update failed. Check your session and credentials.'
					: 'Cập nhật thất bại. Hãy kiểm tra phiên đăng nhập và mật khẩu.',
			);
		} finally {
			setBusy(false);
		}
	};

	return (
		<PageWrapper>
			<div className='mx-auto w-full max-w-4xl space-y-6 px-4 py-8'>
				<Link
					className='text-sm text-blue-600'
					href={en ? '/en/ai/dashboard' : '/ai/dashboard'}>
					← Viet AI Hub
				</Link>
				<h1 className='text-2xl font-bold'>
					{en ? 'Account security' : 'Bảo mật tài khoản'}
				</h1>
				{failed && (
					<Link href={en ? '/en/login' : '/login'}>
						{en ? 'Sign in again' : 'Đăng nhập lại'}
					</Link>
				)}
				{!profile && !failed && <p>{en ? 'Loading…' : 'Đang tải…'}</p>}
				{profile && (
					<p className='break-all'>
						{profile.id} · {profile.admin ? 'Admin' : 'User'}
					</p>
				)}
				{profile && !profile.managed && (
					<p>
						{en
							? 'Account management requires a database.'
							: 'Cần cấu hình cơ sở dữ liệu để quản lý tài khoản.'}
					</p>
				)}
				{profile?.managed &&
					(profile.id.startsWith('credentials:') ? (
						<form
							className={panel}
							onSubmit={(e) => {
								e.preventDefault();
								return submit('change', profile.id, e.currentTarget);
							}}>
							<h2 className='font-semibold'>
								{en ? 'Change password' : 'Đổi mật khẩu'}
							</h2>
							<label className='block' htmlFor='current'>
								{en ? 'Current password' : 'Mật khẩu hiện tại'}
							</label>
							<input
								className={control}
								id='current'
								name='current'
								type='password'
								autoComplete='current-password'
								required
								maxLength={256}
							/>
							<label className='block' htmlFor='password'>
								{en
									? 'New password (12–256 characters)'
									: 'Mật khẩu mới (12–256 ký tự)'}
							</label>
							<input
								className={control}
								id='password'
								name='password'
								type='password'
								autoComplete='new-password'
								minLength={12}
								maxLength={256}
								required
							/>
							<div>
								<button disabled={busy} className={primary} type='submit'>
									{en
										? 'Save and sign out everywhere'
										: 'Lưu và đăng xuất mọi thiết bị'}
								</button>
							</div>
						</form>
					) : (
						<p>
							{en
								? 'Manage your password with your sign-in provider.'
								: 'Đổi mật khẩu tại nhà cung cấp đăng nhập của bạn.'}
						</p>
					))}
				{message && <p role='status'>{message}</p>}
				{profile?.admin && profile.managed && (
					<section className={panel}>
						<h2 className='font-semibold'>
							{en ? 'Manage users' : 'Quản lý người dùng'}
						</h2>
						{profile.accounts.map((a) => (
							<div
								className='space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-700'
								key={a.id}>
								<div className='flex flex-wrap items-center gap-2'>
									<span className='mr-auto break-all font-medium'>
										{a.email || a.id}
									</span>
									{a.admin ? (
										'Admin'
									) : (
										<>
											<span>
												{a.locked
													? text('Đã khóa', 'Locked')
													: text('Đang hoạt động', 'Active')}
											</span>
											<button
												type='button'
												className={control}
												disabled={busy}
												onClick={() =>
													submit(a.locked ? 'unlock' : 'lock', a.id)
												}>
												{a.locked
													? text('Mở khóa', 'Unlock')
													: text('Khóa', 'Lock')}
											</button>
											<button
												type='button'
												className={control}
												disabled={busy}
												onClick={() => submit('revoke', a.id)}>
												{en ? 'Revoke sessions' : 'Thu hồi phiên'}
											</button>
											{a.id.startsWith('credentials:') && (
												<button
													className={control}
													type='button'
													disabled={busy}
													onClick={() =>
														setTarget(target === a.id ? '' : a.id)
													}>
													{en ? 'Reset password' : 'Đặt lại mật khẩu'}
												</button>
											)}
										</>
									)}
								</div>
								{target === a.id && (
									<form
										className='flex flex-wrap gap-2'
										onSubmit={(e) => {
											e.preventDefault();
											return submit('reset', a.id, e.currentTarget);
										}}>
										<input
											className={control}
											type='password'
											name='password'
											minLength={12}
											maxLength={256}
											required
											autoComplete='new-password'
											aria-label={en ? 'New password' : 'Mật khẩu mới'}
											placeholder={en ? '12–256 characters' : '12–256 ký tự'}
										/>
										<button className={primary} type='submit' disabled={busy}>
											{en ? 'Confirm reset' : 'Xác nhận đặt lại'}
										</button>
									</form>
								)}
							</div>
						))}
					</section>
				)}
				{profile?.admin && (
					<section className={panel}>
						<div className='flex flex-wrap items-center justify-between gap-2'>
							<h2 className='font-semibold'>
								{en
									? 'Service metrics since startup'
									: 'Chỉ số dịch vụ từ lúc khởi động'}
							</h2>
							<button
								type='button'
								className={control}
								onClick={() => refresh().catch(() => setMetrics(undefined))}>
								{en ? 'Refresh' : 'Làm mới'}
							</button>
						</div>
						{!metrics && (
							<p role='alert'>
								{en ? 'Metrics unavailable' : 'Chưa lấy được chỉ số'}
							</p>
						)}
						{metrics &&
							Object.entries(metrics).map(([service, rows]) => (
								<div key={service} className='overflow-x-auto'>
									<a
										href={`/api/${service}/health?details=1`}
										className='text-blue-600'>
										{service} · {en ? 'Diagnostics' : 'Chẩn đoán'}
									</a>
									<table className='mt-2 w-full whitespace-nowrap text-right text-sm'>
										<thead>
											<tr>
												<th className='text-left'>API</th>
												<th>{en ? 'Requests' : 'Lượt gọi'}</th>
												<th>{en ? 'Mean ms' : 'TB (ms)'}</th>
												<th>5xx</th>
												<th>
													{en ? 'Provider errors' : 'Lỗi nhà cung cấp'}
												</th>
												<th>{en ? 'Quota denied' : 'Vượt hạn mức'}</th>
											</tr>
										</thead>
										<tbody>
											{Object.entries(rows).map(([route, row]) => (
												<tr
													key={route}
													className={
														row.errors || row.providerErrors
															? 'text-red-600'
															: ''
													}>
													<td className='py-1 text-left'>{route}</td>
													<td>{row.requests}</td>
													<td>
														{Math.round(row.durationMs / row.requests)}
													</td>
													<td>{row.errors}</td>
													<td>{row.providerErrors}</td>
													<td>{row.quota}</td>
												</tr>
											))}
										</tbody>
									</table>
								</div>
							))}
					</section>
				)}
			</div>
		</PageWrapper>
	);
};
export default AccountPage;
