import React, { FC, HTMLAttributes } from 'react';
import classNames from 'classnames';

type ILogoTemplateProps = HTMLAttributes<HTMLDivElement>;

const LogoTemplate: FC<ILogoTemplateProps> = ({ className, ...rest }) => {
	return (
		<div
			className={classNames('inline-flex select-none items-center gap-2.5', className)}
			{...rest}>
			<svg
				xmlns='http://www.w3.org/2000/svg'
				viewBox='0 0 36 36'
				className='h-8 w-8 shrink-0'
				aria-hidden='true'>
				<defs>
					<linearGradient id='vietAiHubGrad' x1='0%' y1='0%' x2='100%' y2='100%'>
						<stop offset='0%' stopColor='#2563EB' />
						<stop offset='50%' stopColor='#7C3AED' />
						<stop offset='100%' stopColor='#DB2777' />
					</linearGradient>
				</defs>
				<rect width='36' height='36' rx='10' fill='url(#vietAiHubGrad)' />
				<path
					d='M18 7l2.6 6.4L27 16l-6.4 2.6L18 25l-2.6-6.4L9 16l6.4-2.6z'
					fill='#FFFFFF'
				/>
			</svg>
			<div className='flex flex-col leading-none'>
				<span className='bg-gradient-to-r from-blue-600 via-violet-600 to-pink-600 bg-clip-text text-lg font-bold tracking-tight text-transparent'>
					Viet AI Hub
				</span>
				<span className='mt-0.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500'>
					Unified AI Platform
				</span>
			</div>
		</div>
	);
};

export default LogoTemplate;
