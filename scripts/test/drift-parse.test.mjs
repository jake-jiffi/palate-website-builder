// The drift check reads .astro files with its own small reader, so it works on a site whose packages
// are not installed. Here it is held to Astro's own compiler: same elements, same attributes, in order.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readSource } from '../live/drift/parse.mjs';
import { listFiles } from '../live/project.mjs';
import { modules } from './lib/keep-site.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), roots = [path.join(here, 'fixtures'), path.resolve(here, '../../templates')];
const AWKWARD = `---
const a = 1 < 2, re = /[<}]"/, many = [1, 2]; type T = Array<string>;
---
<ul class:list={['x', { on: a }]}>{many.map((n) => n > 1 && <li title={\`\${n}\`}>{n < 2 ? <b>x</b> : '</li>'}</li>)}</ul>
<!-- <i> --><Card {...many} {a} label="a > b" on:click={() => { if (1 < 2) { return '<p>'; } }} /><p>5 < 6 <br/> <input disabled></p>
<p>{\`<b>\${a ? '}' : \`<i>\`}</b>\`}{/* <u> */ a}{'<s>'}{/<q>/.test('x') && <em>y</em>}</p>
<script>const s = '<div>'; if (1 < 2) document.title = \`<p>\${s}</p>\`;</script><style>p > a { color: red }</style>`;
test("the reader sees what Astro's compiler sees", async () => {
  const { parse } = await import(pathToFileURL(path.join(modules(), '@astrojs/compiler-rs/dist/index.mjs')).href);
  const files = roots.flatMap(root => listFiles(root).filter(name => name.endsWith('.astro')).map(name => [name, fs.readFileSync(path.join(root, name), 'utf8')])); assert.ok(files.length > 20);
  let compared = 0;
  for (const [name, text] of [['awkward.astro', AWKWARD], ...files]) {
    const { ast, diagnostics } = await parse(text), expected = []; if (diagnostics?.some(item => /error/i.test(item.severity || ''))) assert.fail(`${name} is not valid to begin with`);
    const word = node => node.type === 'JSXMemberExpression' ? `${word(node.object)}.${word(node.property)}` : node.type === 'JSXNamespacedName' ? `${word(node.namespace)}:${word(node.name)}` : node.name;
    // Children in the order they are written, whatever order the tree keeps its keys in.
    const walk = node => {
      if (node.type === 'JSXElement') expected.push([node.start, `${word(node.openingElement.name)}|${node.openingElement.attributes.map(item => item.type === 'JSXSpreadAttribute' ? '...' : word(item.name)).join(',')}`]);
      if (node.type === 'JSXFragment') expected.push([node.start, '|']);
      for (const value of Object.values(node)) for (const child of [value].flat()) if (child && typeof child === 'object' && child.type) walk(child);
    };
    walk(typeof ast === 'string' ? JSON.parse(ast) : ast); expected.sort((x, y) => x[0] - y[0]); compared += expected.length;
    assert.deepEqual(readSource(name, text).elements.map(item => `${item.name}|${item.attributes.map(attribute => attribute.name).join(',')}`), expected.map(([, item]) => item), name);
  }
  assert.ok(compared > 500, `only ${compared} elements were compared`);
});
