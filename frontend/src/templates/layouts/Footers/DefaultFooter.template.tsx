import React from 'react';
import Footer, { FooterLeft, FooterRight } from '../../../components/layouts/Footer/Footer';

const DefaultFooterTemplate = () => {
	return (
		<Footer>
			<FooterLeft className='text-xs text-zinc-500'>
				<span className='font-semibold text-zinc-700 dark:text-zinc-300'>Viet AI Hub</span>
			</FooterLeft>
			<FooterRight className='text-xs text-zinc-500'>
				<span>Next.js 15 • Express AI • Vietnamese RAG</span>
			</FooterRight>
		</Footer>
	);
};

export default DefaultFooterTemplate;
