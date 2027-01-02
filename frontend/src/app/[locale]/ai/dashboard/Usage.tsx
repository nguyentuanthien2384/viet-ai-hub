import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import axios from 'axios';

type Meter = {
	requests: number;
	input: number;
	output: number;
	usd: number;
	unpriced: number;
	estimated: number;
};
type Row = {
	owner: string;
	days: Record<string, number>;
	requests: number;
	modules?: Record<string, Meter>;
};
type Quality = {
	_id: { tool: string; rating: string; unanswered: boolean };
	count: number;
	examples: { question: string; note?: string }[];
};
type UsageData = {
	admin: boolean;
	managed: boolean;
	rows: Row[];
	owner: string;
	month: string;
	day: string;
	monthly: number;
	daily: number;
	quality: Quality[];
};

const Usage = ({ en }: { en: boolean }) => {
	const [data, set] = useState<UsageData>();
	const [failed, fail] = useState(false);
	useEffect(() => {
		axios
			.get<UsageData>('/api/usage')
			.then((r) => set(r.data))
			.catch(() => fail(true));
	}, []);
	if (failed) return <p>{en ? 'Usage unavailable' : 'Chưa tải được số liệu sử dụng'}</p>;
	if (!data?.managed) return null;
	const mine = data.rows.find((row) => row.owner === data.owner);
	const daily = mine?.days[data.day] || 0;
	const monthly = mine?.requests || 0;
	const near =
		(data.daily > 0 && daily >= data.daily * 0.8) ||
		(data.monthly > 0 && monthly >= data.monthly * 0.8);
	return (
		<details className='rounded-2xl border border-zinc-200 p-4 dark:border-zinc-700'>
			<summary className='cursor-pointer text-sm'>
				<strong>{en ? 'Usage and cost' : 'Sử dụng và chi phí'}</strong> ·{' '}
				{en ? 'Today' : 'Hôm nay'} {daily}/{data.daily || '∞'} · {data.month} · {monthly}/
				{data.monthly || '∞'} {en ? 'requests' : 'yêu cầu'}
				{near && (
					<strong className='ml-3 text-amber-600'>
						{en ? 'At least 80% used' : 'Đã dùng ít nhất 80% hạn mức'}
					</strong>
				)}
			</summary>
			<p className='my-3 text-xs'>
				{en
					? 'UTC · Estimated USD based on configured rates. ≈ indicates estimated tokens. A dash means a rate is missing.'
					: 'UTC · Ước tính USD theo bảng giá đã cấu hình. Dấu ≈ chỉ token ước tính. Dấu gạch ngang chỉ mục chưa có đơn giá.'}
			</p>
			{data.admin && (
				<Link className='text-sm underline' href={`${en ? '/en' : ''}/account`}>
					{en ? 'Manage accounts' : 'Quản lý tài khoản'}
				</Link>
			)}
			{data.rows.map((row) => (
				<div key={row.owner} className='my-3 overflow-auto rounded-xl border p-3 text-sm'>
					<h3 className='mb-2 font-semibold'>
						{row.owner} · {row.requests} {en ? 'requests' : 'yêu cầu'}
					</h3>
					<table className='w-full text-left'>
						<thead>
							<tr>
								<th>Module</th>
								<th>Provider</th>
								<th>{en ? 'Requests' : 'Yêu cầu'}</th>
								<th>Token</th>
								<th>USD</th>
							</tr>
						</thead>
						<tbody>
							{Object.entries(row.modules || {})
								.sort((a, b) => b[1].requests - a[1].requests)
								.map(([key, m]) => (
									<tr key={key} className='border-t'>
										<td className='py-2 pr-4'>{key.split('_')[0]}</td>
										<td>{key.split('_')[1]}</td>
										<td>{m.requests}</td>
										<td>
											{m.estimated ? '≈ ' : ''}
											{m.input + m.output}
										</td>
										<td>{m.unpriced ? '—' : m.usd.toFixed(5)}</td>
									</tr>
								))}
						</tbody>
					</table>
				</div>
			))}
			{data.admin && (
				<div className='space-y-2'>
					<h3 className='font-semibold'>
						{en
							? 'Feedback and unanswered questions · all time'
							: 'Đánh giá và câu chưa trả lời · toàn thời gian'}
					</h3>
					{data.quality.map(({ _id: group, count, examples }) => (
						<details key={JSON.stringify(group)}>
							<summary className='cursor-pointer'>
								{group.tool} · {group.rating}{' '}
								{group.unanswered && (en ? 'No answer' : 'Chưa trả lời')} · {count}
							</summary>
							{examples.map((sample, i) => (
								<p
									className='my-1 break-words text-sm'
									key={sample.question + String(i)}>
									{sample.question} {sample.note && ` — ${sample.note}`}
								</p>
							))}
						</details>
					))}
				</div>
			)}
		</details>
	);
};
export default Usage;
