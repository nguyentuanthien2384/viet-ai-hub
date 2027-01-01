import { transform } from '@svgr/core';
import jsx from '@svgr/plugin-jsx';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';

const destination = 'src/components/icon/svg-icons';
await mkdir(destination, { recursive: true });
for (const file of await readdir('SvgIcons')) {
	if (!file.endsWith('.svg')) continue;
	const name = basename(file, '.svg');
	if (!/^[A-Z][a-zA-Z0-9]*$/.test(name)) throw Error(`Use PascalCase for ${file}`);
	const svg = await readFile(join('SvgIcons', file), 'utf8');
	const code = await transform(
		svg,
		{ typescript: true, plugins: [jsx] },
		{ componentName: `Svg${name}` },
	);
	await writeFile(join(destination, name + '.tsx'), code + '\n');
}
// Include hand-written icons, such as CustomVietnam, in the export list.
const exportsList = (await readdir(destination))
	.filter((file) => /^[A-Z][a-zA-Z0-9]*\.tsx$/.test(file))
	.sort()
	.map((file) => basename(file, '.tsx'))
	.map((name) => `export { default as ${name} } from './${name}';`);
await writeFile(join(destination, 'index.ts'), exportsList.join('\n') + '\n');
