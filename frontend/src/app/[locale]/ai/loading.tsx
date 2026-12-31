import React from 'react';

const AiLoading = () => {
	return (
		<div className='flex grow flex-col gap-4 p-4 animate-pulse'>
			<div className='flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200/70 bg-white p-4 dark:border-zinc-800/70 dark:bg-zinc-900'>
				<div className='flex items-center gap-3'>
					<div className='h-10 w-10 rounded-lg bg-zinc-200 dark:bg-zinc-800' />
					<div className='space-y-2'>
						<div className='h-4 w-48 rounded bg-zinc-200 dark:bg-zinc-800' />
						<div className='h-3 w-72 rounded bg-zinc-200/70 dark:bg-zinc-800/70' />
					</div>
				</div>
				<div className='flex gap-2'>
					<div className='h-8 w-28 rounded-full bg-zinc-200 dark:bg-zinc-800' />
					<div className='h-8 w-24 rounded-lg bg-zinc-200 dark:bg-zinc-800' />
				</div>
			</div>
			<div className='min-h-[50vh] rounded-xl border border-zinc-200/70 bg-zinc-100/70 dark:border-zinc-800/70 dark:bg-zinc-900/70' />
		</div>
	);
};

export default AiLoading;

