import { TLang } from '@/types/lang.type';

export type ILang = {
	[key in TLang]: {
		text: string;
		lng: TLang;
		icon: string;
	};
};

const LANG: ILang = {
	vi: {
		text: 'Tiếng Việt',
		lng: 'vi',
		icon: 'CustomVietnam',
	},
	en: {
		text: 'English',
		lng: 'en',
		icon: 'CustomUsa',
	},
};

export default LANG;
