interface IChat {
	content: string;
	role: 'user' | 'assistant' | 'system';
}

interface ChatPart {
	text: string;
}

interface GoogleChat {
	role: string;
	parts: Array<ChatPart>;
}
