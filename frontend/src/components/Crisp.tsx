'use client';

import { useEffect } from 'react';

const CrispChat = () => {
	useEffect(() => {
		const id = process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID;
		if (id) import('crisp-sdk-web').then(({ Crisp }) => Crisp.configure(id)).catch(() => {});
	}, []);

	return null;
};

export default CrispChat;
