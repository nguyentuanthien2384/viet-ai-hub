'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormik } from 'formik';
import Link from 'next/link';
import { componentsPages } from '@/config/pages.config';
import { AI_MODULES } from '@/config/aiCatalog.config';
import { TIcons } from '@/types/icons.type';
import Icon from '../../../../components/icon/Icon';
import Button from '../../../../components/ui/Button';
import Input from '../../../../components/form/Input';
import FieldWrap from '../../../../components/form/FieldWrap';
import useDomRect from '../../../../hooks/useDomRect';
import Badge from '../../../../components/ui/Badge';
import Modal, { ModalBody, ModalHeader } from '../../../../components/ui/Modal';

interface ISearchItem {
	id: string;
	to: string;
	text: string;
	subtitle?: string;
	icon: TIcons;
	category: string;
	isAi?: boolean;
}

function escapeRegExp(input: string): string {
	return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const HighlightText = ({ text, query }: { text: string; query: string }) => {
	const trimmed = query.trim();
	if (!trimmed) return <span>{text}</span>;
	const hits = Array.from(text.matchAll(new RegExp(escapeRegExp(trimmed), 'gi')));
	let offset = 0;
	const result = hits.map((hit) => {
		const start = hit.index;
		const before = text.slice(offset, start);
		offset = start + hit[0].length;
		return (
			<React.Fragment key={start}>
				{before}
				<mark className='rounded bg-amber-500/40 px-0.5 text-zinc-950 dark:text-white'>
					{hit[0]}
				</mark>
			</React.Fragment>
		);
	});
	return (
		<>
			{result}
			{text.slice(offset)}
		</>
	);
};

const SearchPartial = () => {
	const inputRef = useRef<HTMLInputElement>(null);
	const { i18n } = useTranslation();
	const en = i18n.language === 'en';
	const ref = useRef<HTMLDivElement>(null);
	const [domRect] = useDomRect(ref);
	const [modalStatus, setModalStatus] = useState<boolean>(false);

	const formik = useFormik({
		onSubmit(): void | Promise<never> {
			return undefined;
		},
		initialValues: {
			searchField: '',
		},
	});

	const allItems = useMemo<ISearchItem[]>(
		() => [
			{
				id: 'ai-dashboard',
				to: '/ai/dashboard',
				text: en ? 'AI Hub overview' : 'Tổng quan AI Hub',
				subtitle: en ? 'Services and tools' : 'Trang chủ điều khiển và trạng thái hệ thống',
				icon: 'HeroSquares2X2',
				category: 'AI Hub',
				isAi: true,
			},
			...AI_MODULES.map((mod) => ({
				id: `ai-${mod.id}`,
				to: mod.to,
				text: en ? mod.enTitle : mod.title,
				subtitle: en ? mod.enShortDesc : mod.shortDesc,
				icon: mod.icon,
				category: mod.status === 'preview' ? 'AI Preview' : 'AI Tool',
				isAi: true,
			})),
			...Object.values(componentsPages.uiPages.subPages).map((i) => ({
				...i,
				category: 'UI Kit',
			})),
			...Object.values(componentsPages.formPages.subPages).map((i) => ({
				...i,
				category: 'Form',
			})),
			...Object.values(componentsPages.integratedPages.subPages).map((i) => ({
				...i,
				category: 'Integrated',
			})),
		],
		[en],
	);

	const query = formik.values.searchField.trim().toLowerCase();
	const result = useMemo(
		() =>
			allItems.filter(
				(item) =>
					item.text.toLowerCase().includes(query) ||
					item.category.toLowerCase().includes(query) ||
					(item.subtitle || '').toLowerCase().includes(query),
			),
		[allItems, query],
	);

	const clearSearch = () => {
		formik.setFieldValue('searchField', '').catch(() => {});
		setModalStatus(false);
	};

	const leftContent = <Icon icon='HeroMagnifyingGlass' className='mx-2' />;
	const rightContent = formik.values.searchField ? (
		<Button
			icon='HeroXMark'
			color='red'
			size='sm'
			rounded='rounded'
			aria-label={en ? 'Clear search' : 'Xoá tìm kiếm'}
			onClick={() => {
				formik.setFieldValue('searchField', '').catch(() => {});
			}}
		/>
	) : (
		<Button
			variant='solid'
			color='blue'
			size='sm'
			rounded='rounded'
			className='!px-2 font-bold'
			onClick={() => inputRef.current?.focus()}>
			Ctrl K
		</Button>
	);

	useEffect(() => {
		const handleKeyPress = (event: KeyboardEvent) => {
			if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				inputRef.current?.focus();
			} else if (event.key === 'Escape' && formik.values.searchField) {
				formik.setFieldValue('searchField', '').catch(() => {});
			}
		};

		document.addEventListener('keydown', handleKeyPress);
		return () => {
			document.removeEventListener('keydown', handleKeyPress);
		};
	}, [formik]);

	const renderResults = () =>
		result.length ? (
			result.map((item) => (
				<Link
					key={item.id}
					href={en ? `/en${item.to}` : item.to}
					onClick={clearSearch}
					className='flex items-center gap-3 rounded-lg px-2 py-2.5 transition hover:bg-zinc-100 dark:hover:bg-zinc-900'>
					<Icon
						icon={item.icon}
						color={item.isAi ? 'blue' : 'zinc'}
						className='shrink-0 text-xl'
					/>
					<div className='min-w-0 grow'>
						<div className='truncate text-sm font-medium text-zinc-900 dark:text-zinc-100'>
							<HighlightText text={item.text} query={formik.values.searchField} />
						</div>
						{item.subtitle && (
							<div className='truncate text-xs text-zinc-500'>{item.subtitle}</div>
						)}
					</div>
					<Badge
						variant='outline'
						color={item.isAi ? 'blue' : 'zinc'}
						className='shrink-0 text-[10px]'>
						{item.category}
					</Badge>
				</Link>
			))
		) : (
			<div className='py-4 text-center text-sm text-zinc-500'>
				{en ? 'No matching tools.' : 'Không tìm thấy công cụ phù hợp.'}
			</div>
		);

	return (
		<div className='relative'>
			{/* For Desktop */}
			<FieldWrap
				ref={ref}
				firstSuffix={leftContent}
				lastSuffix={rightContent}
				className='z-20 max-sm:hidden'>
				<Input
					ref={inputRef}
					name='searchField'
					placeholder={
						en ? 'Find tools or pages...' : 'Tìm công cụ AI, trang UI... (Ctrl+K)'
					}
					className='min-w-[22rem]'
					value={formik.values.searchField}
					onChange={formik.handleChange}
					autoComplete='off'
				/>
			</FieldWrap>
			{formik.values.searchField && (
				<div
					className='absolute top-0 z-10 h-auto w-full min-w-[26rem] rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 max-sm:hidden'
					style={{ paddingTop: domRect?.height }}>
					<div className='max-h-96 space-y-1 overflow-auto p-2'>{renderResults()}</div>
				</div>
			)}

			{/* For Mobile */}
			<Button
				icon='HeroMagnifyingGlass'
				variant='outline'
				color='zinc'
				className='sm:hidden'
				aria-label={en ? 'Search' : 'Tìm kiếm'}
				onClick={() => setModalStatus(true)}
			/>
			<Modal isOpen={modalStatus} setIsOpen={setModalStatus}>
				<ModalHeader>{en ? 'Quick search' : 'Tìm kiếm nhanh'}</ModalHeader>
				<ModalBody>
					<FieldWrap firstSuffix={leftContent} lastSuffix={rightContent} className='z-20'>
						<Input
							name='searchField'
							placeholder={en ? 'Find an AI tool...' : 'Tìm công cụ AI...'}
							value={formik.values.searchField}
							onChange={formik.handleChange}
							autoComplete='off'
						/>
					</FieldWrap>
					{formik.values.searchField && (
						<div className='mt-3 max-h-80 space-y-1 overflow-auto'>
							{renderResults()}
						</div>
					)}
				</ModalBody>
			</Modal>
		</div>
	);
};

export default SearchPartial;
