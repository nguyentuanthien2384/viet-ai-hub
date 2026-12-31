import { createInstance, i18n as i18nInterface } from 'i18next';
import { initReactI18next } from 'react-i18next/initReactI18next';
import i18nConfig from '../i18nConfig';
import viTranslation from '@/locales/vi/translation.json';
import enTranslation from '@/locales/en/translation.json';

import 'dayjs/locale/vi';
import 'dayjs/locale/en';

const resources = {
	vi: { translation: viTranslation },
	en: { translation: enTranslation },
};

export function createI18nInstance(
	locale: string,
	namespaces: string[] = ['translation'],
): i18nInterface {
	const safeLocale = i18nConfig.locales.includes(locale) ? locale : i18nConfig.defaultLocale;
	const i18nInstance = createInstance();
	void i18nInstance.use(initReactI18next).init({
		lng: safeLocale,
		fallbackLng: i18nConfig.defaultLocale,
		supportedLngs: i18nConfig.locales,
		defaultNS: namespaces[0],
		fallbackNS: namespaces[0],
		ns: namespaces,
		resources,
		initImmediate: false,
	});
	return i18nInstance;
}

export default async function initTranslations(locale: string, namespaces: string[]) {
	return createI18nInstance(locale, namespaces);
}
