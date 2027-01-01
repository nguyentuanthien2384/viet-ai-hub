'use client';

import React, { FC, useState } from 'react';
import dynamic from 'next/dynamic';
import ReactMarkdown, { Options } from 'react-markdown';
import classNames from 'classnames';
import Mounted from '@/components/Mounted';
import Button from './ui/Button';

const CodeBlockHighlighter = dynamic(() => import('./CodeBlockHighlighter'), {
	ssr: false,
	loading: () => (
		<code className='block overflow-x-auto p-3 font-mono text-sm opacity-75'>
			Đang tải mã nguồn...
		</code>
	),
});

interface IMdViewerProps extends Partial<Options> {
	mdFile: string;
	className?: string;
}
const MdViewer: FC<IMdViewerProps> = (props) => {
	const { mdFile, className: classes } = props;

	const content = mdFile;

	const [copyOk, setCopyOk] = useState(false);
	const handleClick = () => {
		navigator.clipboard
			.writeText(String(content).replace(/```[^]*?\n/g, ''))
			.then(() => {})
			.catch(() => {});
		setCopyOk(true);
		setTimeout(() => {
			setCopyOk(false);
		}, 1000);
	};

	return (
		<>
			<Mounted>
				<style>{`pre>code, pre>code>span {background: transparent !important} pre>pre {margin: 0 !important; padding: 0 !important}`}</style>
			</Mounted>
			<pre className='group relative'>
				<Button
					color={copyOk ? 'emerald' : 'blue'}
					variant={copyOk ? 'solid' : 'outline'}
					icon={copyOk ? 'HeroClipboardDocumentCheck' : 'HeroClipboardDocument'}
					className='absolute right-0 scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100'
					onClick={handleClick}
				/>
				<ReactMarkdown
					className={classes}
					components={{
						// eslint-disable-next-line react/no-unstable-nested-components
						code({ node, className, children, ...rest }) {
							const match = /language-(\w+)/.exec(className || '');
							return match && typeof children === 'string' ? (
								<CodeBlockHighlighter
									language={match[1]}
									code={children.replace(/\n$/, '')}
								/>
							) : (
								<code className={classNames(className, classes)} {...rest}>
									{children}
								</code>
							);
						},
					}}>
					{content}
				</ReactMarkdown>
			</pre>
		</>
	);
};

export default MdViewer;
