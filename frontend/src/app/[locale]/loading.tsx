import React from 'react';

const Loading = () => {
	return (
		<div className='container mx-auto animate-pulse space-y-6 p-6'>
			<div className='flex items-center justify-between gap-4'>
				<div className='h-8 w-64 rounded-lg bg-zinc-200 dark:bg-zinc-800' />
				<div className='h-9 w-28 rounded-lg bg-zinc-200 dark:bg-zinc-800' />
			</div>
			<div className='grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'>
				{[1, 2, 3, 4, 5, 6].map((item) => (
					<div
						key={item}
						className='h-32 rounded-xl border border-zinc-200/70 bg-zinc-100 dark:border-zinc-800/70 dark:bg-zinc-900'
					/>
				))}
			</div>
		</div>
	);
};

export default Loading;

