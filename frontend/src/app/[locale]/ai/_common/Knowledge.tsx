import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Button from '@/components/ui/Button';
import KnowledgeAccess, { Team } from './KnowledgeAccess';

type Source = {
	_id: string;
	name: string;
	group: string;
	current: string;
	enabled: boolean;
	versions: string[];
};
type Catalog = { groups: string[]; allGroups?: string[]; teams?: Team[]; sources?: Source[] };
async function list() {
	return (await axios.post<Catalog>('/api/rag/knowledge', { action: 'list' })).data;
}
const Knowledge = ({
	admin,
	en,
	value,
	choose,
	disabled,
}: {
	admin: boolean;
	en: boolean;
	value: string;
	choose: (group: string) => void;
	disabled: boolean;
}) => {
	const [data, set] = useState<Catalog>({ groups: [] });
	const [busy, wait] = useState(false);
	const [error, fail] = useState(false);
	const [conflict, stale] = useState(false);
	const [group, name] = useState('');
	const [file, pick] = useState<File>();
	useEffect(() => {
		list()
			.then(set)
			.catch(() => fail(true));
	}, []);
	const run = async (params: object) => {
		wait(true);
		fail(false);
		stale(false);
		try {
			await axios.post('/api/rag/knowledge', params);
			const next = await list();
			set(next);
			if (!next.groups.includes(value)) choose('');
			return true;
		} catch (err) {
			if (axios.isAxiosError(err) && err.response?.status === 409) {
				stale(true);
				await list()
					.then(set)
					.catch(() => fail(true));
			} else fail(true);
			return false;
		} finally {
			wait(false);
		}
	};
	const upload = () => {
		if (!file || !group.trim()) return;
		if (file.size > 8000000) {
			fail(true);
			return;
		}
		const reader = new FileReader();
		reader.onload = () => {
			run({
				action: 'upload',
				group: group.trim(),
				name: file.name,
				data: (reader.result as string).split(',')[1],
			}).catch(() => fail(true));
		};
		reader.onerror = () => fail(true);
		reader.readAsDataURL(file);
	};
	return (
		<section className='mb-4 space-y-2 text-sm'>
			<label>
				{en ? 'Knowledge base' : 'Bộ tri thức'}{' '}
				<select
					disabled={disabled || busy}
					className='rounded-lg border p-1 dark:bg-zinc-900'
					value={value}
					onChange={(e) => choose(e.target.value)}>
					<option value=''>{en ? 'Product catalog' : 'Danh mục sản phẩm'}</option>
					{data.groups.map((item) => (
						<option key={item}>{item}</option>
					))}
					{value && !data.groups.includes(value) && (
						<option value={value}>
							{value} · {en ? 'Unavailable' : 'Không khả dụng'}
						</option>
					)}
				</select>
			</label>
			{admin && (
				<details className='rounded-lg border p-3'>
					<summary className='cursor-pointer font-semibold'>
						{en ? 'Manage knowledge sources' : 'Quản lý nguồn tri thức'}
					</summary>
					<p className='my-2'>
						{en
							? 'New knowledge bases are private to admins until shared. A new file in an existing base inherits its access.'
							: 'Kho mới chỉ dành cho quản trị viên cho đến khi được cấp quyền. Tệp thêm vào kho có sẵn kế thừa quyền của kho.'}
					</p>
					<KnowledgeAccess
						en={en}
						teams={data.teams || []}
						groups={data.allGroups || []}
						busy={busy}
						run={run}
					/>
					{conflict && (
						<p role='alert'>
							{en
								? 'Name already in use or access changed. Select the group again.'
								: 'Trùng tên hoặc phân quyền vừa thay đổi. Hãy chọn lại nhóm.'}
						</p>
					)}
					<div className='flex flex-wrap items-center gap-3'>
						<input
							value={group}
							className='rounded-lg border bg-transparent p-2'
							maxLength={64}
							placeholder={en ? 'Knowledge base name' : 'Tên bộ tri thức'}
							onChange={(e) => name(e.target.value)}
						/>
						<input
							type='file'
							accept='.pdf,.docx,.csv,.json'
							onChange={(e) => pick(e.target.files?.[0])}
						/>
						<Button
							size='sm'
							variant='solid'
							isDisable={busy || !file || !group.trim()}
							onClick={upload}>
							{en ? 'Index file' : 'Lập chỉ mục'} · 8 MB
						</Button>
					</div>
					{busy && <p role='status'>{en ? 'Updating…' : 'Đang cập nhật…'}</p>}
					{data.sources?.map((row) => {
						const everyone = en ? 'All accounts' : 'Tất cả tài khoản';
						const scopes = data.teams
							?.filter((t) => t.groups.includes(row.group))
							.map((t) => (t.kind === 'shared' ? everyone : t.name));
						const change = (action: string, extra: object = {}) =>
							run({ action, group: row.group, name: row.name, ...extra });
						return (
							<div
								key={row._id}
								className='mt-2 flex flex-wrap items-center gap-3 border-t pt-2'>
								<span className='break-all'>
									{row.group} / {row.name}
									<span className='block text-xs text-zinc-500'>
										{scopes?.join(' · ') ||
											(en ? 'Admins only' : 'Chỉ quản trị viên')}
									</span>
								</span>
								<select
									aria-label={row.name}
									className='dark:bg-zinc-900'
									value={row.current}
									disabled={busy}
									onChange={(e) =>
										change('restore', { version: e.target.value })
									}>
									{row.versions.map((id, i) => (
										<option key={id} value={id}>
											v{i + 1} · {id.slice(-8)}
										</option>
									))}
								</select>
								<Button
									size='xs'
									isDisable={busy}
									onClick={() => change('toggle', { enabled: !row.enabled })}>
									{
										(row.enabled ? ['Tắt', 'Disable'] : ['Bật', 'Enable'])[
											Number(en)
										]
									}
								</Button>
								<Button
									size='xs'
									isDisable={busy}
									onClick={() => change('reindex')}>
									{en ? 'Reindex' : 'Lập lại chỉ mục'}
								</Button>
							</div>
						);
					})}
				</details>
			)}
			{error && (
				<p className='text-amber-700'>
					{en
						? 'Knowledge base update failed. Check the file and connection.'
						: 'Không cập nhật được kho tri thức. Kiểm tra tệp và kết nối.'}
				</p>
			)}
		</section>
	);
};
export default Knowledge;
