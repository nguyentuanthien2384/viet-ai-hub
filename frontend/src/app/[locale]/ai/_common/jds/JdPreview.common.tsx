import React, { useState } from 'react';
import Button from '@/components/ui/Button';
import MdViewer from '@/components/MdViewer';
import { word, exportPdf } from '../export';
import type { Library } from '../useLibrary';

const JdPreviewCommon = ({
	sequences,
	lib,
}: {
	sequences: Pick<IJd, '_id' | 'content'>[];
	lib: Library;
}) => {
	const { en } = lib;
	const [drafts, set] = useState(sequences);
	const [index, select] = useState(0);
	const [editing, edit] = useState(false);
	const { content } = drafts[index];
	return (
		<div>
			<div className='mb-3 flex flex-wrap gap-2'>
				{drafts.map((seq, i) => (
					<Button
						key={seq._id}
						variant={i === index ? 'solid' : 'outline'}
						size='sm'
						onClick={() => select(i)}>
						{i + 1}
					</Button>
				))}
				<Button size='sm' onClick={() => edit(!editing)}>
					{(editing ? ['Xem trước', 'Preview'] : ['Chỉnh sửa', 'Edit'])[Number(en)]}
				</Button>
				<Button size='sm' onClick={() => word(content)}>
					DOCX
				</Button>
				<Button size='sm' onClick={() => exportPdf('JD', content)}>
					PDF
				</Button>
				{lib.page?.managed && (
					<Button size='sm' onClick={() => lib.save(content, 'jd')}>
						{en ? 'Save template' : 'Lưu mẫu JD'}
					</Button>
				)}
			</div>
			{editing ? (
				<textarea
					className='w-full rounded-lg border bg-transparent p-3'
					rows={12}
					value={content}
					aria-label='JD'
					onChange={(e) =>
						set(
							drafts.map((d, i) =>
								i === index ? { ...d, content: e.target.value } : d,
							),
						)
					}
				/>
			) : (
				<MdViewer mdFile={content} className='whitespace-pre-wrap' />
			)}
		</div>
	);
};
export default JdPreviewCommon;
