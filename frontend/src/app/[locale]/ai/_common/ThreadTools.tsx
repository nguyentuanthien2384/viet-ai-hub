import React, { useState } from 'react';
import Button from '@/components/ui/Button';
import type { Library, Template, Turn } from './useLibrary';
import { download, exportPdf } from './export';

export const Rating = ({ lib, turn, index }: { lib: Library; turn: Turn; index: number }) => {
	const { en } = lib;
	if (!lib.active?._id || lib.media) return null;
	return (
		<div className='mt-3 flex flex-wrap gap-1'>
			{Object.entries({
				up: en ? 'Helpful' : 'Hữu ích',
				down: en ? 'Unhelpful' : 'Chưa tốt',
				report: en ? 'Report' : 'Báo lỗi',
			}).map(([value, label]) => (
				<Button
					size='xs'
					key={value}
					aria-pressed={turn.feedback?.rating === value}
					variant={turn.feedback?.rating === value ? 'solid' : 'default'}
					onClick={() => lib.rate(index, value)}>
					{value === 'up' ? '👍 ' : ''}
					{value === 'down' ? '👎 ' : ''}
					{label}
				</Button>
			))}
		</div>
	);
};

const ThreadTools = ({
	lib,
	pending,
	text,
	applyTemplate,
	onSwitch,
}: {
	lib: Library;
	pending: boolean;
	text: string;
	applyTemplate: (t: Template) => void;
	onSwitch: () => void;
}) => {
	const { page, en, active, media } = lib;
	const [search, query] = useState('');
	const [panel, setPanel] = useState('');
	const mediaLabel = page?.managed
		? ['Thư viện cá nhân', 'My library']
		: ['Thư viện trên máy', 'Library on this device'];
	const title = active?.title || 'Viet AI Hub';
	const exportChat = (pdf: boolean) => {
		const body = `# ${title}\n\n${active?.turns
			.map(
				(t) =>
					`## ${en ? 'You' : 'Bạn'}\n\n${t.question}\n\n## AI\n\n${
						t.content || t.jobs?.map((j) => j.content).join('\n\n---\n\n')
					}\n\n${(t.citations || []).join('\n')}`,
			)
			.join('\n\n')}`;
		if (pdf) return exportPdf(title, body);
		download('viet-ai-hub.md', body);
		return undefined;
	};
	return (
		<div className='mb-3 min-w-0 text-sm'>
			<div className='flex flex-wrap items-center gap-2'>
				{(page?.managed || media) && (
					<Button
						size='sm'
						variant='outline'
						icon='HeroClock'
						onClick={() => {
							setPanel(panel === 'history' ? '' : 'history');
							query('');
							return lib.reload('', 0);
						}}>
						{(media ? mediaLabel : ['Lịch sử', 'History'])[Number(en)]}
					</Button>
				)}
				{lib.legacyCount > 0 && (
					<Button
						size='sm'
						isDisable={pending || lib.importing}
						onClick={lib.importLegacy}>
						{lib.importing && (en ? 'Copying…' : 'Đang sao chép…')}
						{!lib.importing &&
							(en
								? 'Copy local files to my account'
								: 'Chép tệp trên máy vào tài khoản')}{' '}
						({lib.legacyCount})
					</Button>
				)}
				{page?.managed && (
					<Button
						size='sm'
						onClick={() => {
							setPanel(panel === 'templates' ? '' : 'templates');
							return lib.prompts();
						}}>
						{en ? 'Templates' : 'Mẫu đã lưu'}
					</Button>
				)}
				{media && page?.managed && (
					<span className='text-xs text-zinc-500'>
						{en
							? 'Private · synced across devices'
							: 'Riêng tư · đồng bộ giữa các thiết bị'}
					</span>
				)}
				{active && !media && (
					<>
						<span className='max-w-48 truncate font-semibold'>{active.title}</span>
						<Button size='xs' onClick={() => exportChat(false)}>
							Markdown
						</Button>
						<Button size='xs' onClick={() => exportChat(true)}>
							PDF
						</Button>
					</>
				)}
				{page && !page.managed && !media && (
					<span className='text-xs text-zinc-500'>
						{en
							? 'Temporary session · MongoDB offline'
							: 'Phiên tạm · Chưa kết nối MongoDB'}
					</span>
				)}
			</div>
			{lib.issue && (
				<p role='alert' className='my-2 text-red-600'>
					{lib.issue}
				</p>
			)}
			{panel && (
				<div className='mt-2 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-zinc-200 p-3 dark:border-zinc-700'>
					{panel === 'history' ? (
						<>
							<form
								className='flex gap-2'
								onSubmit={(e) => {
									e.preventDefault();
									return lib.reload(search, 0);
								}}>
								<input
									aria-label={en ? 'Search history' : 'Tìm lịch sử'}
									className='min-w-0 grow rounded-lg border bg-transparent px-3'
									type='search'
									maxLength={100}
									value={search}
									onChange={(e) => query(e.target.value)}
								/>
								<Button type='submit' size='sm'>
									{en ? 'Search' : 'Tìm'}
								</Button>
							</form>
							{!page?.items.length && <p>{en ? 'No results' : 'Chưa có kết quả'}</p>}
							{page?.items.map((row) => (
								<div key={row._id} className='flex flex-wrap items-center gap-1'>
									<button
										className='min-w-24 flex-1 truncate text-left hover:underline'
										type='button'
										disabled={pending}
										onClick={async () => {
											onSwitch();
											await lib.open(row._id);
											setPanel('');
										}}>
										{row.pinned ? '★ ' : ''}
										{row.title}{' '}
										<span className='text-xs text-zinc-500'>
											·{' '}
											{new Date(row.updated).toLocaleDateString(
												en ? 'en' : 'vi',
											)}
										</span>
									</button>
									<Button
										size='xs'
										isDisable={pending}
										onClick={() => lib.change(row, 'pin')}>
										{
											(row.pinned ? ['Bỏ ghim', 'Unpin'] : ['Ghim', 'Pin'])[
												Number(en)
											]
										}
									</Button>
									<Button
										size='xs'
										isDisable={pending}
										onClick={() => lib.change(row, 'rename')}>
										{en ? 'Rename' : 'Đổi tên'}
									</Button>
									<Button
										size='xs'
										color='red'
										isDisable={pending}
										onClick={() => lib.change(row, 'delete')}>
										{en ? 'Delete' : 'Xóa'}
									</Button>
								</div>
							))}
							{lib.offset > 0 && (
								<Button
									size='xs'
									onClick={() => lib.reload(lib.q, lib.offset - 50)}>
									←
								</Button>
							)}
							{page?.items.length === 50 && (
								<Button
									size='xs'
									onClick={() => lib.reload(lib.q, lib.offset + 50)}>
									→
								</Button>
							)}
						</>
					) : (
						<>
							<Button
								size='sm'
								isDisable={!text.trim()}
								onClick={() => lib.save(text)}>
								{en ? 'Save current prompt' : 'Lưu prompt đang nhập'}
							</Button>
							{page?.admin && (
								<Button
									size='sm'
									isDisable={!text.trim()}
									onClick={() => lib.save(text, 'prompt', true)}>
									{en ? 'Publish to all' : 'Lưu mẫu dùng chung'}
								</Button>
							)}
							{lib.templates.map((t) => (
								<div key={t._id} className='flex gap-2'>
									<button
										type='button'
										disabled={pending}
										className='grow text-left hover:underline'
										onClick={() => {
											applyTemplate(t);
											setPanel('');
										}}>
										{t.shared ? '★ ' : ''}
										{t.title}
									</button>
									{(!t.shared || page?.admin) && (
										<Button
											color='red'
											size='xs'
											onClick={() => lib.remove(t._id)}>
											{en ? 'Delete' : 'Xóa'}
										</Button>
									)}
								</div>
							))}
						</>
					)}
				</div>
			)}
		</div>
	);
};
export default ThreadTools;
