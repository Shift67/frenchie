// 從 src/version.ts 產生 CHANGELOG.md，兩邊就不會不一樣
import { readFileSync, writeFileSync } from 'node:fs';
import ts from 'typescript';
const js = ts.transpileModule(readFileSync('src/version.ts', 'utf8'), { compilerOptions: { module: 'ESNext' } }).outputText;
const { RELEASES } = await import('data:text/javascript,' + encodeURIComponent(js));
writeFileSync('CHANGELOG.md', '# 更新紀錄\n\n' + RELEASES.map((r) => `## v${r.v}（${r.date}）\n\n${r.items.map((i) => `- ${i}`).join('\n')}\n`).join('\n'));
