import i18nConfig from '../../i18nConfig';

const purePathnameUtil = (pathname: string): string => {
	const locale = i18nConfig.locales.find(
		(lng) => pathname === `/${lng}` || pathname.startsWith(`/${lng}/`),
	);
	return locale ? pathname.slice(locale.length + 1) || '/' : pathname;
};
export default purePathnameUtil;
