import i18nConfig from '../../i18nConfig';

const purePathnameUtil = (pathname: string): string => {
	for (const lng of i18nConfig.locales) {
		if (pathname === `/${lng}`) return '/';
		if (pathname.startsWith(`/${lng}/`)) return pathname.slice(lng.length + 1);
	}
	return pathname;
};

export default purePathnameUtil;
