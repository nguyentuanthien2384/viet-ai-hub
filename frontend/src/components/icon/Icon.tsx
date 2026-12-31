'use client';

import React, {
	ComponentType,
	forwardRef,
	HTMLAttributes,
	memo,
	ReactNode,
	SVGProps,
	useEffect,
	useState,
} from 'react';
import classNames from 'classnames';
import pascalcase from 'pascalcase';
import { TIcons } from '@/types/icons.type';
import { TColors } from '@/types/colors.type';
import { TColorIntensity } from '@/types/colorIntensities.type';
import { textColor } from '@/utils/textColor.util';
import { TFontSizes } from '@/types/fontSizes.type';
import { CORE_ICONS } from './coreIcons';

type TIconComponent = ComponentType<SVGProps<SVGSVGElement>>;
type TIconPack = 'svg' | 'duo' | 'hero';

const packCache: Partial<Record<TIconPack, Record<string, TIconComponent>>> = {};
const packPromises: Partial<Record<TIconPack, Promise<Record<string, TIconComponent>>>> = {};

function detectPack(iconName: string): TIconPack {
	if (iconName.startsWith('Duo')) return 'duo';
	if (iconName.startsWith('Custom')) return 'svg';
	return 'hero';
}

function loadPack(pack: TIconPack): Promise<Record<string, TIconComponent>> {
	if (packCache[pack]) return Promise.resolve(packCache[pack]!);
	if (packPromises[pack]) return packPromises[pack]!;

	const promise = (
		pack === 'svg'
			? import('./svg-icons')
			: pack === 'duo'
				? import('./duotone')
				: import('./heroicons')
	).then((mod) => {
		const record = mod as unknown as Record<string, TIconComponent>;
		packCache[pack] = record;
		return record;
	});
	packPromises[pack] = promise;
	return promise;
}

interface IRefWrapperProps {
	children: ReactNode;
}
const RefWrapper = forwardRef<HTMLSpanElement, IRefWrapperProps>(({ children }, ref) => {
	if (ref) {
		return (
			<span ref={ref} data-only-ref='true'>
				{children}
			</span>
		);
	}
	return <>{children}</>;
});
RefWrapper.displayName = 'RefWrapper';

export interface IIconProps extends HTMLAttributes<HTMLSpanElement> {
	icon: TIcons;
	className?: string;
	color?: TColors;
	colorIntensity?: TColorIntensity;
	size?: TFontSizes;
}

const Icon = forwardRef<HTMLSpanElement, IIconProps>((props, ref) => {
	const { icon, className, color, colorIntensity, size, ...rest } = props;
	const iconName = pascalcase(icon);
	const coreWrapper = CORE_ICONS[iconName];
	const pack = detectPack(iconName);
	const cachedDynamic = packCache[pack]?.[iconName];

	const [dynamicIcon, setDynamicIcon] = useState<TIconComponent | null>(cachedDynamic || null);

	useEffect(() => {
		if (coreWrapper) return undefined;
		let active = true;
		loadPack(pack)
			.then((record) => {
				if (active) setDynamicIcon(() => record[iconName] || null);
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [coreWrapper, iconName, pack]);

	const ResolvedIcon = coreWrapper || cachedDynamic || dynamicIcon;

	const CLASS_NAMES = classNames(
		'svg-icon',
		{ [`${size as TFontSizes}`]: typeof size !== 'undefined' },
		textColor(color, colorIntensity),
		className,
	);

	if (typeof ResolvedIcon !== 'function') {
		return null;
	}

	const dataName =
		pack === 'svg'
			? `SvgIcon--${iconName}`
			: pack === 'duo'
				? `Duotone--${icon}`
				: `Hero--${icon}`;

	return (
		<RefWrapper ref={ref}>
			<ResolvedIcon
				data-component-name={pack === 'svg' ? 'Icon-A' : pack === 'duo' ? 'Icon-B' : 'Icon-C'}
				data-name={dataName}
				className={CLASS_NAMES}
				{...(rest as SVGProps<SVGSVGElement>)}
			/>
		</RefWrapper>
	);
});
Icon.displayName = 'Icon';

export default memo(Icon);
