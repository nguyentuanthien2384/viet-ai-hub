'use client';

import React, { FC } from 'react';
import Icon from '@/components/icon/Icon';

interface IAiPromptSuggestionsProps {
	prompts?: string[];
	onSelect: (prompt: string) => void;
	label?: string;
}

const AiPromptSuggestions: FC<IAiPromptSuggestionsProps> = ({
	prompts,
	onSelect,
	label = 'Gợi ý thử nhanh:',
}) => {
	if (!prompts || prompts.length === 0) return null;

	return (
		<div className='mb-3 flex flex-wrap items-center gap-2'>
			<span className='inline-flex items-center gap-1 text-xs font-medium text-zinc-500'>
				<Icon icon='HeroSparkles' className='text-sm text-amber-500' />
				{label}
			</span>
			{prompts.map((prompt) => (
				<button
					key={prompt}
					type='button'
					onClick={() => onSelect(prompt)}
					className='max-w-full truncate rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs text-zinc-700 transition hover:border-blue-400 hover:bg-blue-50 hover:text-blue-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-blue-500 dark:hover:bg-blue-950/50 dark:hover:text-blue-300'>
					{prompt}
				</button>
			))}
		</div>
	);
};

export default AiPromptSuggestions;

