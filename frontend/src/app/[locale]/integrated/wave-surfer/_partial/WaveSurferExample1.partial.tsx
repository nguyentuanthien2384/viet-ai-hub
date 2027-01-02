import React from 'react';
import dynamic from 'next/dynamic';

const WaveSurferPlayer = dynamic(() => import('@/components/WaveSurferPlayer'), { ssr: false });

const WaveSurferExample1Partial = () => {
	return <WaveSurferPlayer url='/example-sound.mp3' container='div' />;
};

export default WaveSurferExample1Partial;
