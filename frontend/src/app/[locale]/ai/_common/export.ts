export function download(name: string, value: Blob | string) {
	const a = document.createElement('a');
	const url = URL.createObjectURL(
		typeof value === 'string' ? new Blob([value], { type: 'text/plain;charset=utf-8' }) : value,
	);
	a.href = url;
	a.download = name;
	a.click();
	window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function exportPdf(title: string, content: string) {
	const [{ default: pdf }, { default: fonts }] = await Promise.all([
		import('pdfmake/build/pdfmake'),
		import('pdfmake/build/vfs_fonts'),
	]);
	pdf.addVirtualFileSystem(fonts);
	const paragraphs = content.split('\n').map((line) => {
		const heading = /^#{1,6}\s/.test(line);
		return {
			text: line.replace(/^#{1,6}\s/, '').replace(/\*\*/g, '') || ' ',
			fontSize: heading ? 14 : 11,
			bold: heading,
			color: heading ? '#16478a' : '#1c293a',
			lineHeight: 1.35,
		};
	});
	const blob = await pdf
		.createPdf({
			info: { title },
			pageSize: 'A4',
			pageMargins: [44, 52, 44, 48],
			content: paragraphs,
			footer: (page) => ({
				text: `Viet AI Hub · ${String(page)}`,
				alignment: 'center',
				fontSize: 9,
				color: '#546479',
			}),
		})
		.getBlob();
	download(title === 'JD' ? 'JD.pdf' : 'viet-ai-hub.pdf', blob);
}

export async function word(content: string) {
	const { Document, Packer, Paragraph, HeadingLevel } = await import('docx');
	const children = content.split('\n').map(
		(line) =>
			new Paragraph({
				text: line.replace(/^#{1,6} |^[-*] /, '').replace(/\*\*/g, ''),
				heading: line.startsWith('#') ? HeadingLevel.HEADING_2 : undefined,
				bullet: /^[-*] /.test(line) ? { level: 0 } : undefined,
			}),
	);
	download('JD.docx', await Packer.toBlob(new Document({ sections: [{ children }] })));
}

export function srt(seconds: number) {
	const time = Math.round(seconds * 1000);
	return `${[
		Math.floor(time / 3600000),
		Math.floor(time / 60000) % 60,
		Math.floor(time / 1000) % 60,
	]
		.map((val) => String(val).padStart(2, '0'))
		.join(':')},${String(time % 1000).padStart(3, '0')}`;
}
