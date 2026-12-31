'use client';

import React, { FC } from 'react';
import { Prism } from 'react-syntax-highlighter';
import { oneDark, oneLight } from 'react-syntax-highlighter/dist/esm/styles/prism';
import useDarkMode from '@/hooks/useDarkMode';

interface ICodeBlockHighlighterProps {
	language: string;
	code: string;
}

const CodeBlockHighlighter: FC<ICodeBlockHighlighterProps> = ({ language, code }) => {
	const { isDarkTheme } = useDarkMode();
	return (
		<Prism
			// @ts-ignore
			// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
			style={isDarkTheme ? oneDark : oneLight}
			customStyle={{
				background: 'transparent',
			}}
			language={language}>
			{code}
		</Prism>
	);
};

export default CodeBlockHighlighter;

