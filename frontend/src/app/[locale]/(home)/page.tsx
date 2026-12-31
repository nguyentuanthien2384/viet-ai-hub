import React from 'react';
import TranslationsProvider from '@/components/TranslationsProvider';
import PageFallbackTemplate from '@/templates/PageFallback.template';
import AiDashboardClient from '../ai/dashboard/client';

const i18nNamespaces = ['translation'];

const Home = async ({ params }: { params: Promise<{ locale: string }> }) => {
	const { locale } = await params;

	return (
		<TranslationsProvider
			namespaces={i18nNamespaces}
			locale={locale}
			fallback={<PageFallbackTemplate />}>
			<AiDashboardClient />
		</TranslationsProvider>
	);
};

export default Home;
