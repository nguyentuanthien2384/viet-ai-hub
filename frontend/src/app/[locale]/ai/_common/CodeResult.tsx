import React, { useState } from 'react';
import { diffLines } from 'diff';
import Button from '@/components/ui/Button';
import { download } from './export';
import type { Turn } from './useLibrary';

const CodeResult = ({ turn, en }: { turn: Turn; en: boolean }) => {
	const [copied, set] = useState(false);
	const [diff, show] = useState(false);
	const result = turn.content?.match(/```[^\n]*\n([\s\S]*?)```/)?.[1] || turn.content || '';
	const original = turn.question.split('\n--- FILE ---\n')[1];
	return (
		<>
			<div className='mt-2 flex flex-wrap gap-2'>
				<Button
					size='xs'
					onClick={async () => {
						await navigator.clipboard.writeText(result);
						set(true);
					}}>
					{copied ? '✓' : ['Sao chép mã', 'Copy code'][Number(en)]}
				</Button>
				<Button size='xs' onClick={() => download(turn.filename || 'output.txt', result)}>
					{en ? 'Download file' : 'Tải tệp'}
				</Button>
				{original && (
					<Button size='xs' onClick={() => show(!diff)}>
						Diff
					</Button>
				)}
			</div>
			{diff && (
				<pre className='mt-3 overflow-auto text-sm'>
					{diffLines(original, result, { maxEditLength: 2000 })?.map((d, i) => (
						<span
							key={String(i) + d.value.slice(0, 10)}
							className={
								(d.added && 'bg-emerald-100 text-green-900') ||
								(d.removed && 'bg-red-100 text-red-900') ||
								''
							}>
							{(d.added && '+ ') || (d.removed && '- ') || '  '}
							{d.value}
						</span>
					)) || (en ? 'Diff too large' : 'Khác biệt quá lớn')}
				</pre>
			)}
		</>
	);
};
export default CodeResult;
