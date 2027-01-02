import React from 'react';
import ProductPageClient from '@/app/[locale]/sales/product/[slug]/client';

const ProductPage = async ({ params }: { params: Promise<{ slug: string }> }) => {
	return <ProductPageClient params={await params} />;
};

export default ProductPage;
