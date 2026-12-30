'use client';

import { useEffect } from 'react';
import { Crisp } from 'crisp-sdk-web';

const CrispChat = () => {
	useEffect(() => {
		const id = process.env.NEXT_PUBLIC_CRISP_WEBSITE_ID;
		if (id) Crisp.configure(id);
	}, []);

	return null;
};

export default CrispChat;
