const textTools = ['chat', 'code', 'session', 'hr', 'rag'];
const imageTools = ['sam', 'generate', 'variation', 'sketch', 'replace'];
const tools = [...textTools, ...imageTools, 'tts', 'stt', 'video'];

function selection(value) {
	const chosen = value === undefined ? tools : value.split(',');
	if (chosen.some((tool) => !tools.includes(tool)))
		throw Error('Choose live tools from ' + tools.join(','));
	const wants = (name) => chosen.includes(name);
	return {
		wants,
		images: imageTools.some(wants),
		text: textTools.slice(0, 4).some(wants),
		claudeCount: textTools.filter(wants).length,
	};
}

module.exports = { selection };
