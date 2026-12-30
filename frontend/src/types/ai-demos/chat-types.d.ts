interface IChat {
	content: string;
	role: string;
}

interface ChatPart {
	text: string;
}

interface GoogleChat {
	role: string;
	parts: Array<ChatPart>;
}
