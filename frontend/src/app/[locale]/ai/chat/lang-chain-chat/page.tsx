import React from 'react';
import ChatBotClient from '@/app/[locale]/ai/chat/lang-chain-chat/client';

const ChatPage = () => {
	return <><div role="note" className="mx-4 mt-4 rounded border border-amber-500 p-3 text-sm">Demo / preview: this feature does not have a complete backend in the three supplied repositories.</div><ChatBotClient /></>;
};

export default ChatPage;
