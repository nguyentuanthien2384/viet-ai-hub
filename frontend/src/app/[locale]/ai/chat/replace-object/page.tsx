'use client';

import dynamic from 'next/dynamic';

const Editor = dynamic(() => import('./client'), { ssr: false });
export default Editor;
