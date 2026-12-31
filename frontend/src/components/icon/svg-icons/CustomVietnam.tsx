import React, { SVGProps } from 'react';

const SvgCustomVietnam = (props: SVGProps<SVGSVGElement>) => (
	<svg
		xmlns='http://www.w3.org/2000/svg'
		viewBox='0 0 24 24'
		width='1em'
		height='1em'
		className='svg-icon'
		{...props}>
		<circle cx={12} cy={12} r={10} fill='#DA251D' />
		<path
			fill='#FFCD00'
			d='M12 6.1l1.56 4.8h5.05l-4.08 2.97 1.56 4.8L12 15.7l-4.09 2.97 1.56-4.8L5.39 10.9h5.05z'
		/>
	</svg>
);

export default SvgCustomVietnam;

