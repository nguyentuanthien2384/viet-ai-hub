import React from 'react';
import ChatAudioClient from '@/app/[locale]/ai/chat/text-to-speech/client';

const ChatPage = () => {
	return <><div role="note" className="mx-4 mt-4 rounded border p-3 text-sm">Audio is AI-generated. The original speech API is deprecated and scheduled to retire on January 6, 2027.</div><ChatAudioClient /></>;
};

export default ChatPage;
