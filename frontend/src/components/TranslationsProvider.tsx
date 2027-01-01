'use client';

import React, { ReactNode, useMemo } from 'react';
import { I18nextProvider } from 'react-i18next';
import { i18n as i18nInterface } from 'i18next';
import { createI18nInstance } from '@/i18n';

const instanceCache = new Map<string, i18nInterface>();

function getCachedInstance(locale: string, namespaces: string[]): i18nInterface {
	const key = `${locale}:${namespaces.join(',')}`;
	let instance = instanceCache.get(key);
	if (!instance) {
		instance = createI18nInstance(locale, namespaces);
		instanceCache.set(key, instance);
	} else if (instance.language !== locale) {
		instance.changeLanguage(locale).catch(() => {});
	}
	return instance;
}

const TranslationsProvider = ({
	children,
	locale,
	namespaces,
	fallback,
}: {
	children: ReactNode;
	locale: string;
	namespaces: string[];
	fallback?: ReactNode;
}) => {
	const nsKey = namespaces.join(',');
	const instance = useMemo(
		() => getCachedInstance(locale, nsKey ? nsKey.split(',') : ['translation']),
		[locale, nsKey],
	);

	if (!instance.isInitialized) return fallback || null;
	return (
		<I18nextProvider i18n={instance} defaultNS={namespaces[0]}>
			{children}
		</I18nextProvider>
	);
};

export default TranslationsProvider;
