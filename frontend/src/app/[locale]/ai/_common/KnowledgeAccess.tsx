import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Button from '@/components/ui/Button';

type Member = { id: string; memberId: string; email?: string; locked: boolean; admin: boolean };
export type Team = {
	_id: string;
	kind: 'department' | 'project' | 'shared';
	name: string;
	groups: string[];
	members: string[];
	version: number;
};
type Props = {
	en: boolean;
	teams: Team[];
	groups: string[];
	busy: boolean;
	run: (params: object) => Promise<boolean>;
};
const empty: Team = { _id: '', kind: 'department', name: '', groups: [], members: [], version: 0 };
const toggle = (list: string[], key: string) =>
	list.includes(key) ? list.filter((x) => x !== key) : [...list, key];

const KnowledgeAccess = ({ en, teams, groups, busy, run }: Props) => {
	const [users, setUsers] = useState<Member[]>([]);
	const [failed, fail] = useState(false);
	const [draft, edit] = useState<Team>(empty);
	const [query, filter] = useState('');
	const [removing, confirmRemoval] = useState(false);
	const [accepted, allowAll] = useState(false);
	const [saved, notify] = useState(false);
	useEffect(() => {
		axios
			.get<{ accounts: Member[] }>('/api/account')
			.then((res) => setUsers(res.data.accounts.filter((u) => !u.admin)))
			.catch(() => fail(true));
	}, []);
	const kinds = {
		department: en ? 'Department' : 'Phòng ban',
		project: en ? 'Project' : 'Dự án',
		shared: en ? 'All accounts' : 'Tất cả tài khoản',
	};
	const shared = draft.kind === 'shared';
	const start = (team: Team) => {
		edit(team);
		filter('');
		allowAll(false);
		confirmRemoval(false);
		notify(false);
	};
	const change = (fields: Partial<Team>) => {
		edit({ ...draft, ...fields });
		confirmRemoval(false);
		notify(false);
		allowAll(false);
	};
	const save = async (remove: boolean) => {
		const ok = await run({
			action: remove ? 'delete-team' : 'save-team',
			id: draft._id || undefined,
			version: draft.version,
			kind: draft.kind,
			name: draft.name.trim(),
			groups: draft.groups,
			members: shared ? [] : draft.members,
		});
		if (ok) {
			start(empty);
			notify(true);
		}
	};
	const missing = draft.members.filter((id) => !users.some((u) => u.memberId === id));
	const field =
		'mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900';
	return (
		<details className='my-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-900'>
			<summary className='cursor-pointer font-semibold'>
				{en ? 'Access by department or project' : 'Phân quyền phòng ban và dự án'} ·{' '}
				{teams.length}
			</summary>
			<p className='my-3 text-xs leading-relaxed'>
				{en
					? 'Users can query every knowledge base assigned to any of their teams. Only admins manage documents and access.'
					: 'Thành viên được tra cứu mọi bộ tri thức của các nhóm họ tham gia. Chỉ quản trị viên quản lý tài liệu và quyền truy cập.'}
			</p>
			<fieldset disabled={busy} className='space-y-3'>
				<div className='grid gap-3 md:grid-cols-3'>
					<label>
						{en ? 'Edit access' : 'Chỉnh sửa phân quyền'}
						<select
							className={field}
							value={draft._id}
							onChange={(e) =>
								start(teams.find((t) => t._id === e.target.value) || empty)
							}>
							<option value=''>{en ? '+ New group' : '+ Tạo nhóm mới'}</option>
							{teams.map((t) => (
								<option value={t._id} key={t._id}>
									{kinds[t.kind]} · {t.name}
								</option>
							))}
						</select>
					</label>
					<label>
						{en ? 'Scope' : 'Phạm vi'}
						<select
							className={field}
							value={draft.kind}
							onChange={(e) => change({ kind: e.target.value as Team['kind'] })}>
							{Object.entries(kinds).map(([key, label]) => (
								<option value={key} key={key}>
									{label}
								</option>
							))}
						</select>
					</label>
					<label>
						{en ? 'Group name' : 'Tên nhóm'}
						<input
							className={field}
							value={draft.name}
							maxLength={64}
							onChange={(e) => change({ name: e.target.value })}
						/>
					</label>
				</div>
				<div className='grid gap-3 md:grid-cols-2'>
					<section className='rounded-lg border p-3'>
						<h4 className='font-medium'>
							{en ? 'Knowledge bases' : 'Bộ tri thức được phép tra cứu'} ·{' '}
							{draft.groups.length}
						</h4>
						<div className='mt-2 max-h-52 space-y-2 overflow-auto'>
							{!groups.length && (
								<p>
									{en
										? 'Index a document to create a knowledge base.'
										: 'Lập chỉ mục tài liệu để tạo bộ tri thức.'}
								</p>
							)}
							{groups.map((g) => (
								<label key={g} className='flex items-center gap-2 break-all'>
									<input
										type='checkbox'
										checked={draft.groups.includes(g)}
										onChange={() => change({ groups: toggle(draft.groups, g) })}
									/>
									{g}
								</label>
							))}
						</div>
					</section>
					{shared ? (
						<label className='flex items-start gap-2 rounded-lg border border-amber-400 p-3'>
							<input
								type='checkbox'
								checked={accepted}
								onChange={(e) => allowAll(e.target.checked)}
							/>
							{en
								? 'Allow every signed-in user to query the selected knowledge bases.'
								: 'Cho phép mọi tài khoản đăng nhập tra cứu các bộ tri thức đã chọn.'}
						</label>
					) : (
						<section className='rounded-lg border p-3'>
							<h4 className='font-medium'>
								{en ? 'Members' : 'Thành viên'} · {draft.members.length}
							</h4>
							<input
								className={field}
								type='search'
								placeholder={
									en ? 'Find account or email' : 'Tìm tài khoản hoặc email'
								}
								value={query}
								onChange={(e) => filter(e.target.value)}
							/>
							<div className='mt-2 max-h-44 space-y-2 overflow-auto'>
								{failed && (
									<p role='alert'>
										{en
											? 'Unable to load the account list.'
											: 'Không tải được danh sách tài khoản.'}
									</p>
								)}
								{!failed && !users.length && (
									<p>
										{en
											? 'No non-admin accounts.'
											: 'Chưa có tài khoản thành viên.'}
									</p>
								)}
								{users
									.filter((u) =>
										[u.id, u.email || '']
											.join(' ')
											.toLowerCase()
											.includes(query.trim().toLowerCase()),
									)
									.map((u) => (
										<label
											key={u.memberId}
											className='flex items-center gap-2 break-all'>
											<input
												type='checkbox'
												checked={draft.members.includes(u.memberId)}
												onChange={() =>
													change({
														members: toggle(draft.members, u.memberId),
													})
												}
											/>
											{u.email || u.id}{' '}
											{u.locked && (en ? '(locked)' : '(đã khóa)')}
										</label>
									))}
								{!!missing.length && !failed && (
									<Button
										size='xs'
										onClick={() =>
											change({
												members: draft.members.filter(
													(id) => !missing.includes(id),
												),
											})
										}>
										{en
											? 'Remove unknown accounts'
											: 'Bỏ tài khoản không còn trong danh sách'}{' '}
										({missing.length})
									</Button>
								)}
							</div>
						</section>
					)}
				</div>
				<div className='flex flex-wrap items-center gap-2'>
					<Button
						variant='solid'
						size='sm'
						isDisable={
							busy ||
							!draft.name.trim() ||
							(shared && !accepted) ||
							(!shared && failed)
						}
						onClick={() => save(false)}>
						{en ? 'Save access' : 'Lưu phân quyền'}
					</Button>
					{draft._id && (
						<Button
							size='sm'
							color='red'
							isDisable={busy}
							onClick={() => {
								if (removing) return save(true);
								confirmRemoval(true);
								return undefined;
							}}>
							{
								(removing
									? ['Xác nhận xóa nhóm', 'Confirm removal']
									: ['Xóa nhóm', 'Delete group'])[Number(en)]
							}
						</Button>
					)}
					<Button size='sm' onClick={() => start(empty)}>
						{en ? 'Clear' : 'Đặt lại'}
					</Button>
					{saved && (
						<span role='status' className='text-emerald-700'>
							{en ? 'Permissions updated' : 'Đã cập nhật quyền'}
						</span>
					)}
				</div>
			</fieldset>
		</details>
	);
};
export default KnowledgeAccess;
