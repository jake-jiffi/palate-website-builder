#!/usr/bin/env node
// Rewrites scripts/live/audit/secret-rules.mjs from gitleaks, the list other people keep up to date.
//   gh api 'repos/gitleaks/gitleaks/contents/config/gitleaks.toml?ref=<tag>' -H 'Accept: application/vnd.github.raw' > <file>
//   node scripts/update-secret-rules.mjs <file> <tag>
// Only rules whose keys start with something unmistakable are taken. The ones that guess from nearby
// words would stop honest sites. What gitleaks doesn't cover is in secrets.mjs, by hand.
import fs from 'node:fs';
import { invokedDirectly } from './lib/invoked-directly.mjs';

const TAKE = {
  'a Shopify key': /^shopify-/, 'a GitHub token': /^github-/, 'a Stripe key': /^stripe-/, 'a Google key': /^gcp-api-key$/, 'an Amazon Web Services key': /^aws-/,
  'an OpenAI key': /^openai-/, 'an Anthropic key': /^anthropic-/, 'a Slack key': /^slack-/, 'a SendGrid key': /^sendgrid-/, 'an npm token': /^npm-/, 'a Hugging Face token': /^huggingface-/,
};
/** Go's regular expressions, as JavaScript reads them. */
export function toJs(source) {
  let text = source, flags = '';
  if (text.startsWith('(?i)')) { text = text.slice(4); flags = 'i'; }
  // gitleaks asks for a quote or a space after the key. On a page it can be a tag, a bracket or a comma.
  text = text.replace(/\(\?:\[\\x60'"\\s;\]\|\\\\\[nr\]\|\$(?:\|\\b)?\)$/, '(?![\\w-])').replace(/\\z/g, '$');
  // Node 22 can't change its mind about capitals half way through, so spell both out.
  text = text.replace(/\(\?i:((?:[^()]|\([^()]*\))*)\)/g, (_, part) => `(?:${part.replaceAll('a-z', 'a-zA-Z')})`);
  if (/\(\?i\)/.test(text)) { text = text.replace('(?i)', ''); flags = 'i'; }
  new RegExp(text, flags); // throws if it isn't one
  return [text, flags];
}
const LICENCE = `MIT License. Copyright (c) 2019 Zachary Rice

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`.split('\n').map(line => `// ${line}`.trimEnd()).join('\n');
const [file, tag] = process.argv.slice(2);
if (invokedDirectly(import.meta.url)) {
  if (!file || !/^v\d+\.\d+\.\d+$/.test(tag || '')) { console.error('Usage: node scripts/update-secret-rules.mjs <gitleaks.toml> <tag, such as v8.30.1>'); process.exit(2); }
  const rules = [];
  for (const block of fs.readFileSync(file, 'utf8').split(/^\[\[rules\]\]$/m).slice(1)) {
    const say = key => (new RegExp(`^${key} = (?:'''([\\s\\S]*?)'''|"((?:[^"\\\\]|\\\\.)*)"|([\\d.]+))`, 'm').exec(block) || []).slice(1).find(value => value !== undefined);
    const id = say('id'), kind = Object.keys(TAKE).find(name => TAKE[name].test(id)); if (!kind || !say('regex')) continue;
    rules.push([id, kind, ...toJs(say('regex')), Number(say('entropy') || 0)]);
  }
  const missing = Object.keys(TAKE).filter(name => !rules.some(rule => rule[1] === name)); if (missing.length) { console.error(`Nothing found for ${missing.join(', ')}. The names may have changed.`); process.exit(1); }
  fs.writeFileSync(new URL('./live/audit/secret-rules.mjs', import.meta.url), `// Made by scripts/update-secret-rules.mjs from gitleaks ${tag} (https://github.com/gitleaks/gitleaks). Don't edit it by hand.
${LICENCE}
// Each: [gitleaks' name, what it is, pattern, flags, how random it has to look]
export const FROM = 'gitleaks ${tag}';
export const RULES = [
${rules.map(rule => `  ${JSON.stringify(rule)},`).join('\n')}
];
`);
  console.log(`${rules.length} rules from gitleaks ${tag}`);
}
