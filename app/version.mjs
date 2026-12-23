// Gives the iPhone project the version in package.json. Android reads it by
// itself.
import { readFile, writeFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
const project = new URL('ios/App/App.xcodeproj/project.pbxproj', import.meta.url);
const text = await readFile(project, 'utf8');
await writeFile(project, text.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`));
