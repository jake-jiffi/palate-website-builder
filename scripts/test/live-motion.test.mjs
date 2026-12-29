// The motion check against five small sites that are right and copies of them that are each wrong in
// one way. The sites use the real motion files from the live template, so those are under test too.
import test from './lib/counted.mjs';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { motionCheck } from '../live/motion/check.mjs';
import { look as photograph } from '../live/look.mjs';
import { allowance } from '../live/motion/words.mjs';
import { decode, difference } from '../live/motion/pixels.mjs';
import { findBrowser, openBrowser } from '../live/motion/browser.mjs';
import { alive, PREFIX, sweep } from '../live/motion/leftovers.mjs';
import { spawn, spawnSync } from 'node:child_process';

const source = fileURLToPath(new URL('../../templates/live-astro-project/src/motion/', import.meta.url));
const css = fs.readFileSync(path.join(source, 'motion.css'), 'utf8'), js = stripTypeScriptTypes(fs.readFileSync(path.join(source, 'motion.ts'), 'utf8'));
const cover = fs.readFileSync(path.join(source, 'cover.js'), 'utf8'); // the layout writes it into every page
const page = (title, body, { head = '', script = '' } = {}) => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><link rel="stylesheet" href="/motion.css"><style>body{margin:0;font:18px/1.5 sans-serif}h1,h2{font-size:3rem;line-height:1.05;margin:0 0 1rem}p{font-size:1.7rem;margin:0;max-width:24ch}section{padding:3rem 1.5rem;box-sizing:border-box}</style>${head}</head><body><main>${body}</main>${/data-motion="draw"/.test(body) ? `<script>${cover}</script>` : ''}${script ? `<script type="module" src="${script}"></script>` : ''}</body></html>`;
const plain = (name, words) => `<section><h2 data-motion="arrive">${name}</h2><p>${words}</p></section>`, more = plain('Good to know', 'Ring before nine if the weather looks doubtful, and we will tell you plainly whether it is worth coming.') + plain('Who you will meet', 'There are three of us. Whoever answers the phone is the person who turns up, and we write everything down.') + plain('If something goes wrong', 'Tell us the same day. We come back, look at it with you, and fix it before we send a bill.');

const SITES = {
  // Scrolling is the tide coming in.
  ferry: {
    'index.html': page('Pell Island Ferry', `<section class="tide" data-motion="pin" data-signature="the tide coming in"><div data-stage><div class="water"></div><h1>Pell Island Ferry</h1><p>We leave when there is water under us.</p></div></section>${plain('Fares', 'Adults nine dollars, children four, dogs ride free on a lead.')}${plain('Where we leave from', 'The timber jetty at the end of Shell Road, past the boat ramp.')}${more}`, { script: '/tide.js', head: '<style>.tide [data-stage]{overflow:hidden;background:#f3c969;padding:2rem;box-sizing:border-box;display:grid;align-content:space-evenly}.water{position:absolute;inset:0;background:#0b5c6b;transform-origin:bottom;transform:scaleY(calc(.12 + var(--p,1)*.7))}h1,.tide p{position:relative}</style>' }),
    'fares/index.html': page('Fares', plain('Every fare', 'Adults nine dollars one way and sixteen return.') + plain('Bringing a bike', 'Two dollars, and there is room for six of them.') + more),
    'tide.js': "import { pin } from '/motion.js'; pin(document.querySelector('.tide'), undefined, { steps: 2, phone: { steps: 1, length: 0.6 } });",
  },
  // The visitor opens the blind and the room gets light.
  blinds: {
    'index.html': page('Lockwood Blinds', `<section class="room" data-signature="opening the blind"><h1>Lockwood Blinds</h1><div class="blind"></div><p>Pull it across. That is how much light you can have at noon.</p></section>${plain('Measured by us', 'One visit, one tape measure, and a price before we leave.')}${plain('Made in a week', 'Cut and strung in the shed behind the showroom.')}${more}`, { script: '/blind.js', head: '<style>.room{background:#1d3a2f;color:#fff}.blind{height:50vh;background:repeating-linear-gradient(#e9b44c 0 calc(28px - var(--v,1)*24px),#dff3ff calc(28px - var(--v,1)*24px) 28px)}</style>' }),
    'fitting/index.html': page('Fitting', plain('How fitting works', 'Two brackets, four screws, and about ten minutes a window.') + plain('What we need from you', 'Clear the sill and move the cat.') + more),
    'blind.js': "import { handle } from '/motion.js'; handle(document.querySelector('.blind'), { label: 'Blind', value: 0.1 });",
  },
  // A boundary that draws itself when it's reached. No script of its own.
  survey: {
    'index.html': page('Okoro Land Survey', `<section><h1>Okoro Land Survey</h1><p>We find the old pegs first and argue about them second.</p></section><section class="plan" data-signature="walking the boundary" data-motion="draw"><svg viewBox="0 0 400 700" width="100%" height="700"><path pathLength="1" d="M40 40L360 90L330 380L210 420L240 660L60 620Z" fill="none" stroke="#c8102e" stroke-width="34"/><path d="M40 40L360 90L330 380L210 420L240 660L60 620Z" fill="none" stroke="#c8102e" stroke-width="4"/></svg><p>Every boundary is walked, not drawn from the office.</p></section>${plain('What it costs', 'A house block is about nineteen hundred dollars.')}${plain('How long it takes', 'A morning on the ground and a fortnight for the plan.')}${more}`),
    'pegs/index.html': page('Old pegs', plain('Finding old pegs', 'Most are under a fence, a tree or a neighbour.') + plain('When there are none', 'We work from the nearest ones that survived.') + more),
  },
  // A cloth rolls down over the headline. At one stop the headline is there, at the next it is all covered,
  // and the first words on the cloth wait behind the roll. With no script, or less movement, it's laid out as a list. The second page's scene comes after its main part.
  sweep: {
    'index.html': page('Dunmore Sweeps', `<section class="cloth" data-motion="pin" data-signature="laying the drop sheet"><div data-stage><h1>Your carpet stays clean.</h1><p class="under">Boots off at the door, every single time.</p><div class="sheet"><h2>First, the canvas.</h2><p>It goes wall to wall before a brush comes out of the van.</p></div><div class="roll"></div></div></section>${plain('What it costs', 'One flue is ninety dollars and the second is sixty.')}${more}`, { script: '/cloth.js', head: '<style>.cloth [data-stage]{overflow:hidden;background:#b8324a;color:#fff;display:grid;align-content:start;gap:2rem;padding:10rem 2rem 2rem;min-height:100svh;box-sizing:border-box}.sheet{background:#d9c7a0;color:#221a10;padding:1rem 2rem}.roll{display:none}.cloth[data-step]:not([data-stacked]) .sheet{position:absolute;inset:0;box-sizing:border-box;display:grid;align-content:space-between;padding-bottom:9rem;clip-path:inset(0 0 calc((1 - var(--p,1)) * (100% - 40px)) 0)}.cloth[data-step]:not([data-stacked]) .roll{display:block;position:absolute;inset:0 0 auto;height:110px;background:repeating-linear-gradient(#8d7a52 0 9px,#a8935f 9px 18px);transform:translateY(calc(var(--p,1) * (100svh - 110px)))}</style>' }),
    'visit/index.html': page('Visit', '<section><h2>Where to find us</h2><p>The yard behind the hardware shop, any weekday before eight in the morning.</p></section><section><h2>What to bring</h2><p>The keys to the roof hatch, and a photo of the fireplace if you have one.</p></section>').replace('</main>', '</main><section class="cloth" data-motion="pin"><div data-stage style="background:#d9c7a0;display:grid;align-content:space-evenly;padding:2rem;box-sizing:border-box"><h2>And we roll it up again.</h2><p>Nothing left behind but a clean hearth and a bill you were told about.</p><div style="height:90px;background:#8d7a52;transform:translateX(calc((1 - var(--p,1)) * -60%))"></div></div></section><script type="module" src="/cloth.js"></script>'),
    'cloth.js': "import { pin } from '/motion.js'; document.querySelectorAll('.cloth').forEach(el => pin(el, undefined, { phone: { length: 0.6 } }));",
  },
};
const FORM = '<section class="ask"><h2>Ask for a visit</h2><form action="/x" method="post"><label>Your name <input name="n"></label><br><label>Your email <input type="email" name="e"></label><br><label>What needs doing <textarea name="w"></textarea></label><br><div style="position:absolute;left:-9999px"><input name="website" tabindex="-1"></div><button>Send it</button></form></section>';
// An enquiry form with everything in the page from the start. The slider, its label and the bar wait for a
// script, and the trap for robots is out of sight for good. All of that is right.
SITES.ask = {
  'index.html': page('Tarrant Fencing', `<section class="room" data-signature="setting the height"><h1>Tarrant Fencing</h1><div class="blind"></div><p>Pull the rail to the height you want, and see what the neighbours see.</p></section>${FORM}<section class="tool"><h2>How much fence?</h2><p>Most yards need between twenty and sixty metres.</p><label class="later">Metres of fence <input type="range"></label><button class="later">Work it out</button></section>${more.replace('Ring before nine', 'Ring <a href="tel:0355500100">(03) 5550 0100</a> before nine')}`, { script: '/ask.js', head: '<style>.room{background:#1d3a2f;color:#fff}.blind{height:50vh;background:linear-gradient(#e9b44c 0 0) bottom/100% calc(var(--v,1)*100%) no-repeat #dff3ff}input,textarea,button{font:inherit;border:2px solid #222;background:#fff;color:#222;padding:.6rem}.later,.bar{opacity:0}.go .later,.go .bar{opacity:1}.bar{position:fixed;bottom:0;left:0;background:#222;padding:.5rem 1rem}.bar a{color:#fff}section:last-of-type{padding-bottom:6rem}</style>' }).replace('</main>', '<div class="bar"><a href="tel:0355500100">Ring us now</a></div></main>'),
  'ask.js': "import { handle } from '/motion.js'; handle(document.querySelector('.blind'), { label: 'Height', value: 0.3 }); document.documentElement.classList.add('go');",
};
const change = (site, file, from, to) => { assert.ok(site[file].includes(from), `the fault has something to change: ${from}`); return { ...site, [file]: site[file].replace(from, to) }; };
const inHead = (site, file, html) => change(site, file, '</head>', `${html}</head>`);
// A strip with four stops on it, carried sideways past the visitor. The last stop is 346 pixels from the end:
// whole at 390 and 360 wide, and 26 pixels short at 320.
const STRIP = (move, set = '') => ({ ...SITES.survey, 'pegs/index.html': page('The walk', `<section class="walk" data-motion="pin" style="padding:0"><div data-stage><div class="frame"><div class="strip">${['We ring you', 'We find the pegs', 'We draw it up', 'You sign it'].map((name, i) => `<div class="stop" style="left:${[20, 440, 860, 1254][i]}px"><h2>${name}</h2><p>It takes a day, and you can come along.</p></div>`).join('')}</div></div></div></section>${more}`, { script: '/walk.js', head: '<style>.frame{overflow:hidden;height:100svh}.strip{position:relative;width:1600px;height:100%;background:#e8dfc8}.stop{position:absolute;top:20%;width:250px}.stop h2,.stop p{font-size:1.5rem}.walk[data-stacked] .strip{width:auto}.walk[data-stacked] .stop{position:static}</style>' }), 'walk.js': `import { pin, along } from '/motion.js'; const strip = document.querySelector('.strip'), stops = strip.children; ${set} pin(document.querySelector('.walk'), ({ p }) => { ${move} }, { steps: 3, length: 0.6, phone: { length: 0.5 } });` });
const TALL = style => ({ ...SITES.survey, 'pegs/index.html': page('The pegs', `<section class="tall" data-motion="pin"><div data-stage style="${style}background:#e8dfc8"><h2>Finding old pegs</h2>${['Most of them are under a fence.', 'Some are under a tree that was not there at the time.', 'A few were moved by somebody who meant well.', 'We write down which is which, and where we looked.'].map(words => `<p style="margin-top:1.4rem">${words}</p>`).join('')}</div></section>${more}`, { script: '/tall.js' }), 'tall.js': "import { pin } from '/motion.js'; pin(document.querySelector('.tall'), undefined, { phone: { length: 0.6 } });" });
// What only shows when a visitor stops: a drawing left part done, words half faded at the edge of something that
// stays put, and a column with nearly nothing in it. The first of each pair is reported and the second isn't.
const PEGS = (body, head = '', script = '') => ({ ...SITES.survey, 'pegs/index.html': page('The pegs', `${plain('Finding old pegs', 'Most are under a fence, a tree or a neighbour.')}${body}${more}`, { head: `<style>${head}</style>`, ...(script && { script: '/pegs.js' }) }), ...(script && { 'pegs.js': script }) });
const ROPE = '<div class="rope" aria-hidden="true" style="height:1100px"><svg viewBox="0 0 100 1000" width="100" height="1000"><path pathLength="1" d="M50 10C90 300 10 600 50 990" fill="none" stroke="#c8102e" stroke-width="8"/></svg></div>', TIED = '@keyframes rope{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}.rope{view-timeline-name:--rope}.rope path{stroke-dasharray:1;animation-name:rope;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:--rope;animation-range:entry 20% cover 80%}';
const FOLLOW = step => `const el = document.querySelector('.rule'), set = () => { const box = el.parentElement.getBoundingClientRect(), p = Math.min(1, Math.max(0, (innerHeight - box.top) / (innerHeight + box.height))); el.style.transform = 'scaleX(' + (${step}) + ')'; }; addEventListener('scroll', set, { passive: true }); set();`, RULE = '<div style="height:900px"><div class="rule" aria-hidden="true" style="position:relative;top:450px;height:6px;background:#c8102e;transform-origin:left"></div></div>';
const PANEL = (edge, gap) => `<section style="padding:0"><div style="position:sticky;top:0;height:44vh;background:#fff;z-index:2"><svg viewBox="0 0 100 40" width="100%" height="100%" aria-hidden="true"><path d="M10 20H90" stroke="#c8102e" stroke-width="3"/><circle cx="50" cy="20" r="14" fill="#c8102e"/></svg>${edge}</div>${['We ring you first', 'We find the pegs', 'We draw it all up', 'You sign the plan', 'We lodge it for you', 'You keep a copy'].map(words => `<h2 style="padding:0 1rem;margin:0 0 ${gap}">${words}</h2>`).join('')}</section>`, FADE = '<div style="position:absolute;left:0;right:0;top:100%;height:120px;background:linear-gradient(#fff,rgba(255,255,255,0))"></div>';
const BESIDE = (steps, words) => `<section style="padding:0;display:grid;grid-template-columns:1fr 1fr"><div><svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" style="position:sticky;top:0;display:block;width:100%;height:100vh;background:#e8dfc8"><path d="M10 10L90 30L70 90L20 80Z" fill="#c8102e"/></svg></div><div>${Array.from({ length: steps }, (_, n) => `<div style="min-height:${steps > 1 ? '100vh' : '0'};padding:2rem;box-sizing:border-box">${words(n)}</div>`).join('')}</div></section>`;
const SHORT = n => `<h3 style="margin:0">Step ${n + 1}</h3><p>We walk the line with you before anything is dug.</p>`, FULL = n => `<h3>Step ${n + 1}</h3>${'<p style="max-width:none;margin:1.1rem 0">We walk the line with you before anything is dug, and we write down what we find as we go, so that nobody has to remember it later on.</p>'.repeat(5)}`;
const STARTER = '<section class="rope" data-motion="draw" aria-hidden="true" style="height:1100px"><svg viewBox="0 0 100 1000" width="100" height="1000"><path pathLength="1" d="M50 10C90 300 10 600 50 990" fill="none" stroke="#c8102e" stroke-width="8"/></svg></section>';
// Things made to look the way they do. A visitor wouldn't call any of them broken, so nobody is asked about them either.
const PEG = 'data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27340%27 height=%27260%27%3E%3Crect width=%27340%27 height=%27260%27 fill=%27teal%27/%3E%3Ccircle cx=%2790%27 cy=%2790%27 r=%2760%27 fill=%27orange%27/%3E%3C/svg%3E';
const OFF = `<section><h2>How many pegs?</h2><button disabled style="opacity:.35;padding:.6rem 1.2rem;background:#c8102e;color:#fff;border:0">Fewer</button> <output>0</output> <button style="padding:.6rem 1.2rem;background:#c8102e;color:#fff;border:0">More</button>
  <p>And the string</p><button class="off" style="opacity:.3;padding:.6rem 1.2rem;background:#222;color:#fff;border:0">Less string</button></section>
  <section><h2>Which soil?</h2>${['Clay', 'Sand', 'Rock'].map((name, i) => `<label style="position:relative;display:inline-block;width:150px;height:110px;margin:.4rem;background:#e8dfc8"><input type="radio" name="soil" ${i ? '' : 'checked'}><span style="display:block;height:70px;background:#8a6d3b;color:#fff;${i ? 'clip-path:inset(0 45% 0 0)' : ''}">${name}</span></label>`).join('')}
  <div role="tablist">${['Plan', 'Section', 'Photo'].map((name, i) => `<button role="tab" aria-selected="${!i}" style="padding:.8rem;border:0;background:#fff;color:#222;font-size:1.2rem;opacity:${i ? 0.45 : 1}">${name}</button>`).join('')}</div></section>`;
const DRAWN = `<section><h2>Walked <span style="position:relative;display:inline-block">twice<svg aria-hidden="true" viewBox="0 0 100 50" preserveAspectRatio="none" style="position:absolute;left:-8%;top:-6%;width:116%;height:112%;overflow:visible"><path d="M52 3C20 1 2 14 3 27C4 42 30 48 58 47C84 46 98 36 97 23C96 9 72 2 44 5" fill="none" stroke="#c8102e" stroke-width="3" vector-effect="non-scaling-stroke"/></svg></span> before we sign</h2>
  <h2>Every <span style="position:relative;display:inline-block">page<svg aria-hidden="true" viewBox="0 0 100 10" preserveAspectRatio="none" style="position:absolute;left:0;bottom:-2%;width:100%;height:18%"><path d="M0 6Q12 0 25 6T50 6T75 6T100 6" fill="none" stroke="#c8102e" stroke-width="3" vector-effect="non-scaling-stroke"/></svg></span> of it</h2></section>
  <section><div style="position:relative;height:300px;max-width:330px;background:#e8dfc8"><svg aria-hidden="true" viewBox="0 0 330 300" style="position:absolute;inset:0;width:100%;height:100%"><path d="M20 60H310" stroke="#222" stroke-width="2" stroke-dasharray="3 7"/><rect x="60" y="120" width="150" height="120" fill="#c8102e"/><circle cx="250" cy="190" r="44" fill="#1d3a2f"/></svg><span style="position:absolute;left:24px;top:46px;font-size:.95rem">North peg</span><span style="position:absolute;left:150px;top:150px;font-size:1.6rem;z-index:0">LOT 9</span><span style="position:absolute;left:206px;top:146px;width:60px;height:60px;background:#5d7050;border-radius:50%"></span></div></section>
  <section><div style="overflow:hidden;line-height:.95;font-size:3rem"><span style="display:block">Good ground</span></div><p style="overflow:hidden;line-height:1;height:1em;font-size:2rem;max-width:none">Pegs by Friday</p></section>`;
const LAID = `<section><div style="position:relative;max-width:340px;height:360px"><img alt="A peg in long grass" width="340" height="260" style="position:absolute;left:0;top:0" src="${PEG}"><form action="/x" style="position:absolute;left:24px;top:14px;width:316px;height:246px;background:#f3efe4;padding:1rem;box-sizing:border-box"><label>Your name <input name="n"></label><br><label>Where is it? <input name="w"></label><br><button style="margin-top:3rem">Ask us</button></form></div></section>
  <section><div style="position:relative;height:230px">${['Fence', 'Road', 'Creek'].map((name, i) => `<div style="position:absolute;left:${i * 74}px;top:${i * 12}px;width:170px;height:180px;background:${['#c8102e', '#1d3a2f', '#e8dfc8'][i]};color:${i > 1 ? '#222' : '#fff'};padding:.5rem;box-sizing:border-box;transform:rotate(${(i - 1) * 4}deg)"><b style="font-size:1rem">${name}</b></div>`).join('')}</div>
  <div style="position:relative;max-width:320px;background:#e8dfc8;padding:2rem 1rem"><h2>Six hundred, all up</h2><span aria-hidden="true" style="position:absolute;right:-6px;top:-20px;width:74px;height:74px;border-radius:50%;background:#c8102e;transform:rotate(12deg)"></span></div></section>`;
const SLICED = pinned => `<section style="padding:0">${pinned}${['We ring you first', 'We find the pegs', 'We draw it all up', 'You sign the plan', 'We lodge it for you', 'You keep a copy'].map(words => `<h2 style="padding:0 1rem;margin:0 0 16vh">${words}</h2>`).join('')}</section>`;
const RIGHT = {
  'controls that are off, choices nobody has picked, and tabs that are not the open one': () => PEGS(OFF),
  'a ring round a word, a wavy underline, a drawing with labels and shapes on it, and a heading set tight': () => PEGS(DRAWN),
  'a photo half behind a form, a fan of cards and a stamp on a corner': () => PEGS(LAID),
  'a grain over the whole page that lets clicks through': () => PEGS('', `body::after{content:"";position:fixed;inset:0;z-index:9;pointer-events:none;opacity:.2;background:url("${PEG}")}`),
  'a scene where the step that is not on is dimmed, buttons and all': () => PEGS('<section class="two" data-motion="pin"><div data-stage style="background:#e8dfc8;padding:2rem;box-sizing:border-box">' + ['We ring you first', 'We find the pegs'].map((name, i) => `<div class="step" data-n="${i}" style="margin:1rem 0 3rem"><h2>${name}</h2><p>It takes a day, and you can come along with us.</p><a href="/" style="display:inline-block;padding:1rem;background:#1d3a2f;color:#fff">Ask about it</a></div>`).join('') + '</div></section>', '.step{transition:opacity .3s}', "import { pin } from '/motion.js'; const all = [...document.querySelectorAll('.step')]; pin(document.querySelector('.two'), p => all.forEach((el, i) => { el.style.opacity = (p < 0.5 ? 0 : 1) === i ? 1 : 0.4; }), { steps: 1, phone: { steps: 1, length: 0.6 } });"),
  'a row of ticks that fill in turn, each too small to look unfinished': () => PEGS('<section style="display:flex;gap:8px;padding:30vh 1.5rem">' + Array.from({ length: 6 }, (_, i) => `<i aria-hidden="true" class="tick" style="--n:${i}"></i>`).join('') + '</section>', '@keyframes tick{from{transform:scaleX(0)}}.tick{display:block;width:22px;height:6px;background:#c8102e;transform-origin:left;animation-name:tick;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry calc(var(--n)*20% + 20%) cover calc(var(--n)*6% + 40%)}'),
  "a line that starts on the scroll and finishes by itself, which is the starter's own": () => PEGS(STARTER),
  'a dashed line that never changes, and a bar at the top that says how far down the page you are': () => PEGS('<svg aria-hidden="true" width="300" height="20"><path d="M0 10H300" stroke="#c8102e" stroke-width="4" stroke-dasharray="12 9"/></svg><div class="far" aria-hidden="true"></div>', '@keyframes far{from{transform:scaleX(0)}}.far{position:fixed;inset:0 0 auto;height:4px;background:#c8102e;transform-origin:left;animation-name:far;animation-duration:auto;animation-timing-function:linear;animation-timeline:scroll()}'),
  'a rule that goes in three steps, each of them finished': () => PEGS(RULE, '.rule{transition:transform .4s}', FOLLOW('p < 0.3 ? 0 : p < 0.6 ? 0.5 : 1')),
  'words clear of the edge of a pinned drawing, which has a fade under it': () => PEGS(PANEL(FADE, '0').replace(/<h2[^]*?<\/h2>/g, '').replace('padding:0', 'padding:0;overflow:clip').replace('</section>', '<div style="height:25vh"></div></section>')),
  'a bar at the top with a soft edge under it': () => change(PEGS('', 'header{position:sticky;top:0;background:#fff;height:60px;z-index:2}header::after{content:"";position:absolute;left:0;right:0;top:100%;height:30px;background:linear-gradient(#fff,rgba(255,255,255,0))}'), 'pegs/index.html', '<main>', '<header>Okoro</header><main>'),
  'a pinned drawing beside a column with plenty in it': () => PEGS(BESIDE(3, FULL), 'main h3{font-size:2rem}@media(max-width:900px){section{display:block !important}svg{position:static !important;height:40vh !important}}'),
  'a short list that stays put beside a long page': () => PEGS('<section style="display:grid;grid-template-columns:1fr 3fr"><nav style="position:sticky;top:0;align-self:start"><a href="/">Home</a><br><a href="/pegs/">Pegs</a></nav><div>' + FULL(0) + FULL(1) + FULL(2) + '</div></section>'),
};
test('it counts every place where small marks are part done, on a phone as well', async t => {
  const site = PEGS(`<section>${Array.from({ length: 14 }, (_, i) => `<p style="margin:0 0 10vh">Peg ${i + 1} is where the plan says.<i aria-hidden="true" class="mark"></i></p>`).join('')}</section>`, '.mark{display:block;width:64px;height:10px;background:#c8102e;transform-origin:left;animation-name:mark;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:cover 35% cover 50%}@keyframes mark{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}');
  const { unsure } = await motionCheck(build(t, site), { parts: ['rest'] }), found = unsure.filter(item => item.code === 'half-drawn'); assert.equal(found.length, 1); assert.match(found[0].says, /on a phone.*the same on a computer/);
  for (const item of found) { const more = Number(/and (\d+) more like it/.exec(item.says)?.[1] || 0) + 1, [, at, of] = /part done at (\d+) of (\d+) places/.exec(item.says); assert.ok(more >= 3, `${more} marks at ${at} of ${of}: ${item.says}`); }
});
// A page can say that only its own styles count. Anything the check adds to hide a word is then ignored, and a word
// that never goes away when it's hidden looks like one that was never there.
const STRICT = site => Object.fromEntries(Object.entries(site).map(([name, text]) => { if (!name.endsWith('.html')) return [name, text]; const styles = [...text.matchAll(/<style>([^]*?)<\/style>/g)].map(([, css]) => `'sha256-${crypto.createHash('sha256').update(css).digest('base64')}'`); return [name, text.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="style-src 'self' ${styles.join(' ')} 'unsafe-hashes' ${[...text.matchAll(/style="([^"]*)"/g)].map(([, css]) => `'sha256-${crypto.createHash('sha256').update(css).digest('base64')}'`).join(' ')}">`)]; }));
test('a page that only allows its own styles is read like any other, and its real faults are still found', async t => {
  const right = await motionCheck(build(t, STRICT(SITES.survey)), { parts: ['words', 'rest'] }); assert.deepEqual([right.problems, right.unsure].map(list => list.map(item => `${item.code}: ${item.says}`)), [[], []]);
  const lost = await motionCheck(build(t, STRICT(change(SITES.survey, 'index.html', '<p>A morning on the ground', '<p style="opacity:0">A morning on the ground'))), { parts: ['words'] }); assert.ok(lost.problems.some(item => item.code === 'stuck-hidden'), 'a paragraph nobody can see');
  const under = await motionCheck(build(t, STRICT(FAULTS.find(([, name]) => name === 'a picture sits on the words on a phone')[3]())), { parts: ['rest'] }); assert.ok(under.problems.some(item => item.code === 'covered-words'), 'words under a picture');
});
test('words selected by a drag, or a scene still playing itself in, are not the moment answering', async t => {
  const site = change(SITES.survey, 'index.html', '<section class="plan" data-signature="walking the boundary" data-motion="draw">', `<section class="plan" data-signature="walking the boundary" data-motion="draw"><p style="max-width:none">${'Every boundary is walked twice before anybody signs, and written down as it goes. '.repeat(2)}</p>`);
  const { measured, problems } = await motionCheck(build(t, site), { parts: ['moment'] }); assert.equal(measured.signature.computer.drag, 0, JSON.stringify(measured.signature)); assert.deepEqual(problems.map(item => item.code), []);
});
test('a screen filled by a panel somebody painted is asked about, and a gap with nothing in it still fails', async t => {
  const wash = await motionCheck(build(t, PEGS('<section style="padding:0;height:130vh;background:linear-gradient(#1d3a2f,#c8a24e)"></section>')), { parts: ['rest'] }); assert.deepEqual([wash.problems, [...new Set(wash.unsure.map(item => item.code))]], [[], ['empty-screen']]);
  const gap = await motionCheck(build(t, PEGS('<section style="padding:0;height:130vh"></section>')), { parts: ['rest'] }); assert.ok(gap.problems.some(item => item.code === 'empty-screen'));
});
test('a long list going under a heading that stays put is read to the end before anybody is asked about it', async t => {
  const { problems, unsure } = await motionCheck(build(t, PEGS(`<section style="padding:0"><h2 style="position:sticky;top:0;background:#fff;padding:1rem;margin:0">Bells we look after</h2>${Array.from({ length: 18 }, (_, i) => `<p style="padding:0 1rem">Saint ${['Ann', 'Bede', 'Clare', 'David', 'Edith', 'Francis'][i % 6]} number ${i}, tenor in F, rung every Tuesday night.</p>`).join('')}</section>`)), { parts: ['rest'] }); assert.deepEqual([problems, unsure].map(list => list.map(item => item.says)), [[], []]);
});
// Out of sight until it's needed. Nobody visiting would notice, so nobody is asked: put away from everybody, in the
// same way, with nothing in it that people come for.
const BEFORE = html => site => change(site, 'index.html', '<p>A house block is', `${html}<p>A house block is`), ASK_FORM = more => change(SITES.ask, 'index.html', '<button>Send it</button>', `${more}<button>Send it</button>`);
// A scene that stays put for five screens, with one photo in it.
const HELD = (style, script) => ({ ...SITES.survey, 'pegs/index.html': page('Our tools', `<section style="height:500vh"><div style="position:sticky;top:0;height:100vh;overflow:hidden;background:#f3efe4"><h2>Three tools do it all</h2><img class="tool" alt="Our level on its legs" width="300" src="${PEG}" style="${style}"></div></section>${more}`, script ? { script: '/step.js' } : {}), ...(script && { 'step.js': script }) });
const WAITS = {
  'a photo in view at one short step of a scene that stays put': () => HELD('height:200px', "const el = document.querySelector('.tool'), home = el.closest('section'); const go = () => { const p = -home.getBoundingClientRect().top / (home.offsetHeight - innerHeight); el.style.opacity = p > 0.615 && p < 0.685 ? 1 : 0; }; addEventListener('scroll', go, { passive: true }); go();"),
  'a photo that never has more than its top on the screen': () => HELD('height:90vh;position:absolute;left:20px;top:62vh'),
  "a form's mistakes, its thank you, and a field for somebody who ticks a box": () => change(ASK_FORM('<p class="wrong" hidden>Add your name so we know who to ask for.</p><p role="alert" style="display:none">That email has a mistake in it, so check it once more.</p><label><input type="checkbox" name="has" onchange="this.form.querySelector(\'.plan\').hidden=!this.checked"> I have a plan already</label><div class="plan" hidden><label>Plan number <input name="plan"></label></div><div style="display:none"><label>Tell us which other fence you had in mind <textarea name="other"></textarea></label></div>'), 'index.html', '</form>', '</form><div class="thanks" hidden><h2>Thanks, we have it</h2><p>One of us will ring you back before five o\'clock today.</p></div>'),
  'a shorter sentence for a phone, a note that says "Copied", a label for sending and an address for printing': () => BEFORE('<style>.short,.paper{display:none}@media(max-width:600px){.long{display:none}.short{display:block}}@media print{.paper{display:block}}.said{opacity:0}</style><p class="long">We walk every boundary twice, once with the plan and once with the neighbours.</p><p class="short">We walk every boundary twice.</p><p class="paper">Printed from the website of Okoro Land Survey.</p><button type="button">Copy the link</button><span class="said" role="status">Copied to your clipboard</span><button type="button">Send the plan<span hidden> Sending it now, one moment</span></button>')(SITES.survey),
  'a pause button that somebody who asked for less movement has no use for': () => BEFORE('<style>@media(prefers-reduced-motion:reduce){.pause{display:none}}</style><button type="button" class="pause">Pause the moving water</button>')(SITES.survey),
  'a form whose choices become an ordinary box without its script': () => ({ ...change(SITES.ask, 'index.html', '<label>What needs doing <textarea name="w"></textarea></label>', '<div class="pick later"><button type="button">New fence</button><button type="button">Mend one</button><label>How long is it? <input type="range" name="long"></label></div><label class="plain">What needs doing, and how long is it? <textarea name="w"></textarea></label><style>.go .plain{display:none}</style>') }),
};
/** `question`: it's raised for somebody to look at. `fail`: it's certain. */
const MISSED = [
  ['fail', 'a photo that no step of a scene that stays put ever shows', () => HELD('height:200px;opacity:0'), /Our level/],
  ['question', 'a photo so pale it can hardly be made out', () => BEFORE('<img alt="Our level on its legs" width="300" height="200" style="opacity:.04" src="' + PEG + '">')(SITES.survey), /Our level/],
  ['question', 'a photo with a drawing in its place', () => BEFORE('<div style="position:relative;width:300px;height:200px"><img alt="Our level on its legs" width="300" height="200" style="opacity:0" src="' + PEG + '"><canvas width="300" height="200" style="position:absolute;inset:0"></canvas></div><script>const c=document.querySelector("canvas").getContext("2d");c.fillStyle="#1d3a2f";c.fillRect(0,0,300,200);c.fillStyle="#e9b44c";c.fillRect(60,40,120,90)</script>')(SITES.survey), /Our level/],
  ['question', 'photos with a moving line drawing in the place of each', () => ({ ...SITES.survey, 'pegs/index.html': page('Our tools', `<section class="tools" data-motion="pin"><div data-stage style="background:#f3efe4"><h2>Three tools do it all</h2><div style="position:relative;width:300px;height:200px">${['A level', 'A tape', 'A peg'].map((name, i) => `<img alt="${name}" width="300" height="200" style="position:absolute;inset:0;opacity:0" src="${PEG}"><svg class="draw" data-n="${i}" aria-hidden="true" viewBox="0 0 300 200" style="position:absolute;inset:0;width:100%;height:100%"><path d="M30 170L150 ${30 + i * 20}L270 170M90 170V${110 - i * 10}H210V170M150 ${30 + i * 20}V170" fill="none" stroke="#1d3a2f" stroke-width="9"/><circle cx="150" cy="${60 + i * 20}" r="22" fill="none" stroke="#c8102e" stroke-width="9"/></svg>`).join('')}</div></div></section>${more}`, { script: '/tools.js', head: '<style>.draw{opacity:0;transition:opacity .3s}@keyframes nod{to{transform:rotate(3deg)}}@media(prefers-reduced-motion:no-preference){.draw path{transform-origin:150px 170px;animation:nod .9s infinite alternate}}</style>' }), 'tools.js': "import { pin } from '/motion.js'; const all = [...document.querySelectorAll('.draw')]; pin(document.querySelector('.tools'), ({ p }) => all.forEach((el, i) => { el.style.opacity = Math.round(p * 2) === i ? 1 : 0; }), { steps: 2, phone: { steps: 2, length: 0.6 } });" }), /A level.*A peg/],
  ['question', 'a price that nobody can get anywhere', () => BEFORE('<p hidden>Corner blocks are $2,300 with both road frontages.</p>')(SITES.survey), /\$2,300/],
  ['question', 'a sentence the phone leaves out, with nothing in its place', () => BEFORE('<style>@media(max-width:600px){.gone{display:none}}</style><p class="gone">You need a permit before we can start on a creek boundary.</p>')(SITES.survey), /permit/],
  ['question', 'a phone number box that only a computer gets', () => ASK_FORM('<style>@media(max-width:600px){.only{display:none}}</style><label class="only">Your phone <input type="tel" name="tel"></label>'), /Your phone/],
  ['question', 'an email box that goes when the script does', () => ({ ...change(SITES.ask, 'index.html', '<label>Your email <input', '<style>.mail{display:none}.go .mail{display:block}</style><label class="mail">Your email <input') }), /Your email/],
  ['fail', 'a photo nobody can see, with a plain panel over its place', () => BEFORE('<div style="position:relative;width:300px;height:200px"><img alt="Our level on its legs" width="300" height="200" style="opacity:0" src="' + PEG + '"><i style="position:absolute;inset:0;background:#1d3a2f"></i></div>')(SITES.survey), /Our level/],
  ['question', 'a photo nobody can see, with the next photo lying over one corner of its place', () => BEFORE('<div style="position:relative;width:340px;height:300px"><p style="margin:0"><img alt="Our level on its legs" width="300" height="200" style="opacity:0" src="' + PEG + '"></p><p style="margin:0;position:absolute;left:190px;top:110px"><img alt="A peg in the ground" width="150" height="150" src="' + PEG + '"></p></div>')(SITES.survey), /Our level/],
  ['question', 'a photo nobody can see, behind a thin grid that is only trimming', () => BEFORE('<div style="position:relative;width:300px;height:200px"><img alt="Our level on its legs" width="300" height="200" style="opacity:0" src="' + PEG + '"><svg aria-hidden="true" viewBox="0 0 300 200" style="position:absolute;inset:0;width:100%;height:100%"><path d="M0 50H300M0 100H300M0 150H300M100 0V200M200 0V200" stroke="#ccc"/></svg></div>')(SITES.survey), /Our level/],
  ['fail', 'an enquiry form with every box gone when the script is', () => ({ ...inHead(SITES.ask, 'index.html', '<style>form label{display:none}.go form label{display:inline}</style>') }), /enquiry form/],
];
const FAULTS = [
  ['half-drawn?', 'a decorative line drawn by how far the page is scrolled', ['rest'], () => PEGS(ROPE, TIED)],
  ['half-drawn?', 'a rule that a script stretches with the scroll', ['rest'], () => PEGS(RULE, '', FOLLOW('p'))],
  ['half-drawn?', 'a line wiped on with the scroll', ['rest'], () => PEGS(ROPE.replace('<svg', '<svg class="wipe"'), '@keyframes wipe{from{clip-path:inset(0 0 100% 0)}to{clip-path:inset(0)}}.wipe{animation-name:wipe;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry 20% cover 80%}')],
  ['half-drawn?', 'marks uncovered by a sum of a share and some pixels, each over a short scroll', ['rest'], () => PEGS(`<section>${Array.from({ length: 12 }, (_, i) => `<p style="margin:0 0 9vh">Peg ${i + 1} is where the plan says.<i aria-hidden="true" class="mark"></i></p>`).join('')}</section>`, '@keyframes mark{from{--done:0}to{--done:1}}@property --done{syntax:"<number>";inherits:false;initial-value:1}.mark{display:block;width:230px;height:14px;background:#c8102e;clip-path:inset(-12px calc((1 - var(--done))*100% - 7.8px) -12px -12px);animation-name:mark;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:cover 30% cover 42%}')],
  ['half-drawn?', 'a line that grows by its width', ['rest'], () => PEGS(RULE, '', FOLLOW('1').replace("el.style.transform = 'scaleX(' + (1) + ')'", "el.style.width = p * 100 + '%'"))],
  ['half-drawn?', 'a shape wiped on with a slanted edge', ['rest'], () => PEGS(RULE.replace('height:6px', 'height:120px'), '', FOLLOW('1').replace("el.style.transform = 'scaleX(' + (1) + ')'", "el.style.clipPath = `polygon(0 0,${p * 100}% 0,${p * 100 - 6}% 100%,0 100%)`"))],
  ['faded-words?', 'a fade that lets clicks through', ['rest'], () => PEGS(PANEL('', '30vh').replace('<div style="position:sticky', '<div class="pin" style="position:sticky'), '.pin::after{content:"";position:absolute;left:0;right:0;top:100%;height:120px;pointer-events:none;background:linear-gradient(#fff,transparent)}')],
  ['covered-words?', 'headings sliced under a pinned picture that takes less than half the screen', ['rest'], () => PEGS(`<section style="padding:0"><img alt="A peg" src="${PEG}" style="position:sticky;top:0;z-index:2;display:block;width:100%;height:36vh;object-fit:cover">${['We ring you first', 'We find the pegs', 'We draw it all up', 'You sign the plan', 'We lodge it for you', 'You keep a copy'].map(words => `<h2 style="padding:0 1rem;margin:0 0 16vh">${words}</h2>`).join('')}</section>`)],
  ['covered-words?', 'headings sliced under a pinned canvas in a box with a colour of its own', ['rest'], () => PEGS(SLICED('<div style="position:sticky;top:0;z-index:2;height:38vh;background:#e8dfc8"><div style="height:100%;background:#fff"><canvas width="300" height="200" style="display:block;width:100%;height:100%;background:#1d3a2f"></canvas></div></div>'))],
  ['covered-words?', 'headings sliced under a pinned drawing made of many shapes', ['rest'], () => PEGS(SLICED(`<div style="position:sticky;top:0;z-index:2;height:38vh"><svg aria-hidden="true" viewBox="0 0 100 60" preserveAspectRatio="none" style="display:block;width:100%;height:100%"><rect width="100" height="60" fill="#e8dfc8"/>${Array.from({ length: 30 }, (_, i) => `<rect x="${(i % 10) * 10}" y="${Math.floor(i / 10) * 20}" width="11" height="21" fill="${['#1d3a2f', '#5d7050', '#c8a24e'][i % 3]}"/>`).join('')}</svg></div>`))],
  ['empty-column?', 'a column that is nearly empty at only some of the stops', ['rest'], () => PEGS(BESIDE(5, n => (n === 2 ? SHORT(n) : FULL(n))), 'main h3{font-size:2rem}@media(max-width:900px){section{display:block !important}svg{position:static !important;height:40vh !important}}')],
  ['faded-words?', 'headings that fade out under the edge of a pinned drawing', ['rest'], () => PEGS(PANEL(FADE, '30vh'))],
  ['faded-words?', 'the same fade, made by the pinned panel itself', ['rest'], () => PEGS(PANEL('', '30vh').replace('<div style="position:sticky', '<div class="pin" style="position:sticky'), '.pin::after{content:"";position:absolute;left:0;right:0;top:100%;height:120px;background:linear-gradient(#fff,transparent)}')],
  ['empty-column?', 'a pinned drawing beside one short paragraph a screen', ['rest'], () => PEGS(BESIDE(4, SHORT), 'main h3{font-size:2rem}')],
  ['no-signature', 'nothing is marked as the moment', ['moment'], () => change(SITES.ferry, 'index.html', 'data-signature="the tide coming in"', '')],
  ['dead-signature', 'the moment is marked but nothing happens', ['moment'], () => change(SITES.ferry, 'index.html', 'calc(.12 + var(--p,1)*.7)', '.5')],
  ['mouse-only', 'the moment needs a mouse', ['moment'], () => ({ ...SITES.blinds, 'blind.js': "const el=document.querySelector('.blind');el.style.setProperty('--v','.1');el.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')el.style.setProperty('--v',String(e.offsetX/el.clientWidth))});" })],
  ['ignores-reduced-motion', 'something keeps moving for a person who asked it not to', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@keyframes sway{to{transform:translateX(30px)}}.blind{animation:sway .8s infinite alternate}</style>')],
  ['reduced-motion-loses-content', 'less movement means less page', ['words'], () => inHead(SITES.survey, 'index.html', '<style>@media(prefers-reduced-motion:reduce){.plan p,.plan svg{display:none}}</style>')],
  ['hidden-without-script', 'the words wait for a script that never comes', ['words'], () => ({ ...inHead(SITES.ferry, 'index.html', '<script>document.documentElement.className="js"</script><style>.js section:not(.tide) > *{opacity:0}.js section.in > *{opacity:1}</style>'), 'tide.js': `${SITES.ferry['tide.js']}document.querySelectorAll('section').forEach(s=>new IntersectionObserver(([e])=>{if(e.isIntersecting)s.classList.add('in')}).observe(s));` })],
  ['stuck-hidden', 'a reveal that never fires', ['words'], () => change(SITES.survey, 'index.html', '<p>A morning on the ground', '<p style="opacity:0">A morning on the ground')],
  ['stuck-hidden', 'a three-word headline that is there and cannot be seen', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>h1{opacity:0}</style>')],
  ['stuck-hidden', 'a headline the same colour as what is behind it', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>h1{color:#1d3a2f}</style>')],
  ['stuck-hidden', 'a headline cut into pieces that never come back', ['words'], () => ({ ...inHead(SITES.blinds, 'index.html', '<style>.motion-piece{opacity:0}</style>'), 'blind.js': `import { pieces } from '/motion.js'; pieces(document.querySelector('h1'), 'letters'); ${SITES.blinds['blind.js']}` })],
  ['no-keyboard', 'the moment can only be dragged', ['moment'], () => ({ ...SITES.blinds, 'blind.js': "const el=document.querySelector('.blind');let on=false;el.style.setProperty('--v','.1');el.style.touchAction='pan-y';el.onpointerdown=e=>{on=true;el.setPointerCapture(e.pointerId)};el.onpointerup=()=>{on=false};el.onpointermove=e=>{if(on)el.style.setProperty('--v',String(Math.min(1,e.offsetX/el.clientWidth)))};" })],
  ['lost-in-build', 'the build folded a named timeline into the shorthand', [], () => inHead(SITES.survey, 'index.html', '<style>.plan{view-timeline-name:--drawing}.plan path{animation:linear both k --drawing}</style>')],
  ['stutters', 'every scroll does a lot of work', ['speed'], () => ({ ...SITES.ferry, 'tide.js': `${SITES.ferry['tide.js']}addEventListener('scroll',()=>{const end=performance.now()+90;while(performance.now()<end);});` })],
  ['jumps', 'something arrives late and pushes the page down', ['speed'], () => ({ ...SITES.blinds, 'fitting/index.html': SITES.blinds['fitting/index.html'].replace('</main>', '</main><script>setTimeout(()=>{const d=document.createElement("div");d.style.height="420px";document.querySelector("main").prepend(d)},500)</script>') })],
  ['no-system', 'every button has its own speed', [], () => change(SITES.survey, 'index.html', '<p>A house block is', `<style>${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `.b${n}{transition:color .${n}s cubic-bezier(.${n},0,1,1)}`).join('')}</style>${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<button class="b${n}">Ask ${n}</button>`).join('')}<p>A house block is`)],
  ['lost-in-build', 'the build folded a scroll animation into a shorthand', [], () => inHead(SITES.survey, 'index.html', '<style>h2{animation:linear both auto view()}</style>')],
  ['cut-words', 'a headline too wide for a phone', ['rest'], () => inHead(SITES.survey, 'index.html', '<style>h2{white-space:nowrap;font-size:5rem;overflow:hidden}</style>')],
  ['covered-words', 'a picture sits on the words on a phone', ['rest'], () => change(SITES.blinds, 'index.html', '<p>Pull it across.', '<div class="patch"></div><style>.room{position:relative}.patch{position:absolute;right:0;bottom:2rem;width:60%;height:8rem;background:#e9b44c;pointer-events:none}@media(min-width:48rem){.patch{display:none}}</style><p>Pull it across.')],
  ['crossed-words', 'a line runs through a headline', ['rest'], () => change(SITES.survey, 'pegs/index.html', '<h2 data-motion="arrive">Finding old pegs</h2>', '<div style="position:relative"><h2>Finding old pegs</h2><svg viewBox="0 0 300 60" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"><path d="M0 40L300 24" stroke="#c8102e" stroke-width="5" fill="none"/></svg></div>')],
  ['half-shown', 'the main button wipes on with the scroll', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0)}}.wipe{display:inline-block;padding:1rem 2rem;background:#c8102e;color:#fff;animation-name:wipe;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry 0% cover 100%}</style><a class="wipe" href="/pegs/">Ask for a price</a><p>A house block is')],
  ['half-picture?', 'a block slides off a picture as you scroll', ['rest'], () => change(SITES.ferry, 'fares/index.html', '<p>Two dollars', '<style>@keyframes off{to{transform:translateX(100%)}}.pic{position:relative;overflow:clip;width:340px;height:300px}.pic div{position:absolute;inset:0;background:#111;animation-name:off;animation-duration:auto;animation-fill-mode:both;animation-timing-function:linear;animation-timeline:view();animation-range:entry 0% cover 100%}</style><div class="pic"><img alt="Six bikes" width="340" height="300" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27340%27 height=%27300%27%3E%3Crect width=%27340%27 height=%27300%27 fill=%27teal%27/%3E%3C/svg%3E"><div></div></div><p>Two dollars')],
  ['empty-screen', 'the scene is over and its space is still there', ['rest'], () => inHead(SITES.ferry, 'index.html', '<style>@media(max-width:48rem){.tide{margin-bottom:120vh}}</style>')],
  ['blank-first-frame', 'the opening waits for its script', ['rest'], () => ({ ...inHead(SITES.ferry, 'index.html', '<style>.tide [data-stage] > *{visibility:hidden}.tide.go [data-stage] > *{visibility:visible}</style>'), 'tide.js': `${SITES.ferry['tide.js']}setTimeout(()=>document.querySelector('.tide').classList.add('go'),900);` })],
  // Every rule that lets a good site through has a bad page here that has to be caught.
  ['hidden-form', 'an enquiry form nobody can see', ['words'], () => inHead(SITES.ask, 'index.html', '<style>form{opacity:0}</style>')],
  ['hidden-form', 'an enquiry form that waits for a script', ['words'], () => ({ ...inHead(SITES.ask, 'index.html', '<style>form{opacity:0}.go form{opacity:1}</style>') })],
  ['hidden-form', 'an enquiry form that is not drawn until a script says so', ['words'], () => ({ ...inHead(SITES.ask, 'index.html', '<style>form{display:none}.go form{display:block}</style>') })],
  ['hidden-form', 'an enquiry form that a script writes', ['words'], () => ({ ...change(SITES.ask, 'index.html', FORM.slice(FORM.indexOf('<form'), FORM.indexOf('<button>')), '<div id="put"></div><form hidden>'), 'ask.js': `${SITES.ask['ask.js']}document.querySelector('#put').innerHTML='<form action="/x"><input type="email" placeholder="Your email"><button>Send it</button></form>';` })],
  ['hidden-form', 'fields with no labels that nobody can see', ['words'], () => change(SITES.ask, 'index.html', '<label>Your name <input name="n"></label><br><label>Your email <input type="email" name="e"></label><br><label>What needs doing <textarea name="w"></textarea></label>', '<input placeholder="Name" style="opacity:0"><textarea placeholder="What needs doing" style="opacity:0"></textarea>')],
  ['hidden-form', 'an enquiry form hidden only on a phone', ['words'], () => inHead(SITES.ask, 'index.html', '<style>@media(max-width:600px){form{opacity:0}}</style>')],
  ['hidden-form', 'an enquiry form with no visible way to send it', ['words'], () => inHead(SITES.ask, 'index.html', '<style>form button{opacity:0}</style>')],
  ['hidden-form', 'an enquiry form lost to less movement', ['words'], () => inHead(SITES.ask, 'index.html', '<style>@media(prefers-reduced-motion:reduce){form{opacity:0}}</style>')],
  ['hidden-form?', 'an enquiry form in a box that only a script opens', ['words'], () => change(change(SITES.ask, 'index.html', '<form action', '<dialog><form action'), 'index.html', '</form>', '</form></dialog>')],
  ['hidden-form', 'a booking form with no words to type, that waits for a script', ['words'], () => change(SITES.ask, 'index.html', FORM, '<section><h2>Pick a day</h2><form class="later" action="/book" method="post"><label>Day <input type="date"></label><label>Yard <select><option>Small</option><option>Large</option></select></label><button>Book the visit</button></form></section>')],
  ['hidden-without-script', 'a sentence people need that waits for a script', ['words'], () => ({ ...change(SITES.ask, 'index.html', '<p>Most yards need', '<p class="later">We only work weekdays, so nobody comes on a Saturday.</p><p>Most yards need') })],
  ['hidden-link', 'a phone link dressed as a button that waits for a script', ['words'], () => change(change(SITES.ask, 'index.html', '<a href="tel:0355500100">(03) 5550 0100</a>', 'us'), 'index.html', '<div class="bar"><a href="tel:0355500100">Ring us now</a></div>', '<a class="later" role="button" href="tel:0355500100">Ring for a price</a>')],
  ['hidden-link', 'a footer with the only phone number, that nobody can see', ['words'], () => change(SITES.survey, 'index.html', '</main>', '</main><footer style="opacity:0;padding:2rem">Ring <a href="tel:0355500100">(03) 5550 0100</a></footer>')],
  ['hidden-link', 'an email in the header, the same colour as what is behind it', ['words'], () => change(SITES.survey, 'index.html', '<main>', '<header style="padding:1rem;background:#fff"><a style="color:#fefefe;text-decoration:none" href="mailto:hello@okoro.example">hello@okoro.example</a></header><main>')],
  ['hidden-link', 'a phone number the same colour as the page', ['words'], () => change(SITES.survey, 'index.html', 'Ring before nine', 'Ring <a style="color:#fff" href="tel:0355500100">(03) 5550 0100</a> before nine')],
  ['hidden-link', 'the main link the same colour as its button', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<a href="/pegs/" style="display:inline-block;padding:1rem;background:#c8102e;color:#c8102e">See how pegs are found</a><p>A house block is')],
  ['hidden-link?', 'a phone number left out on a phone', ['words'], () => change(SITES.survey, 'index.html', 'Ring before nine', '<style>@media(max-width:600px){.ph{display:none}}</style>Ring <a class="ph" href="tel:0355500100">(03) 5550 0100</a> before nine')],
  ['hidden-link?', 'an email in a box that nothing opens', ['words'], () => change(SITES.survey, 'index.html', '</main>', '<div hidden>Write to <a href="mailto:hello@okoro.example">hello@okoro.example</a></div></main>')],
  ['hidden-link', 'a phone number beside a calculator, when both are out of sight', ['words'], () => change(SITES.ask, 'index.html', '<p>Most yards need between twenty and sixty metres.</p><label class="later">', '<p style="opacity:0">Or ring <a href="tel:0355500199">(03) 5550 0199</a>.</p><label style="opacity:0">')],
  ['hidden-link', 'a booking button nobody gets on a phone, beside a menu that works', ['words'], () => change(SITES.survey, 'index.html', '<main>', '<style>@media(max-width:600px){.bk{opacity:0}}</style><header><a class="bk" role="button" aria-controls="x" href="/pegs/#book">Book a survey</a></header><main>')],
  ['stuck-hidden', 'a paragraph the same colour as the page', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<p style="color:#fff">Every price here includes the drive out.</p><p>A house block is')],
  ['stuck-hidden', 'price cards stuck at no size at all', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div class="card" style="transform:scale(0);overflow:hidden"><h3>House block</h3><p>Nineteen hundred dollars, and the plan is yours.</p></div><p>A house block is')],
  ['stuck-hidden?', 'a card kept only for screen readers', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)"><h4>Corner block</h4><p>Twenty-three hundred dollars.</p></div><p>A house block is')],
  ['hidden-form', 'every field in an enquiry form squeezed to no width', ['words'], () => inHead(SITES.ask, 'index.html', '<style>form input,form textarea{width:0;padding:0 !important;border:0 !important}</style>')],
  ['stuck-hidden', 'a paragraph folded to no height above another one', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="height:0;overflow:hidden"><p>Every price here includes the drive out and back.</p></div><p>A house block is')],
  ['hidden-picture', 'a photo that never shows', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<img alt="The price list on our wall" width="300" height="200" style="opacity:0" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27300%27 height=%27200%27%3E%3Crect width=%27300%27 height=%27200%27 fill=%27teal%27/%3E%3C/svg%3E"><p>A house block is')],
  ['hidden-without-script?', 'a photo that waits for a script', ['words'], () => ({ ...change(SITES.blinds, 'index.html', '<h2 data-motion="arrive">Measured by us</h2>', '<img class="ph" style="opacity:0" alt="A fence we built" width="300" height="200" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27300%27 height=%27200%27%3E%3Crect width=%27300%27 height=%27200%27 fill=%27teal%27/%3E%3C/svg%3E"><h2 data-motion="arrive">Measured by us</h2>'), 'blind.js': `${SITES.blinds['blind.js']}document.querySelector('.ph').style.opacity=1;` })],
  ['stuck-hidden?', 'a sentence cut into pieces that never come back', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>.motion-piece{opacity:0}</style><p class="cut">We walk it twice before we sign.</p><script type="module">import { pieces } from "/motion.js"; pieces(document.querySelector(".cut"))</script><p>A house block is')],
  ['stuck-hidden', 'a paragraph hidden only on a computer', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>@media(min-width:900px){.wide{opacity:0}}</style><p class="wide">Every price here includes the drive out.</p><p>A house block is')],
  ['cut-words?', 'a price list that scrolls sideways with nothing to say so', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="overflow-x:scroll"><div style="width:900px;display:grid;grid-template-columns:350px 550px;font-size:1.3rem"><span>House block</span><span>Nineteen hundred</span></div></div><p>A house block is')],
  ['stuck-hidden', 'a two-word headline hidden only on a phone', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@media(max-width:600px){h1{opacity:0}}</style>')],
  ['stuck-hidden?', 'a headline the phone leaves out', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@media(max-width:600px){h1{display:none}}</style>')],
  ['stuck-hidden?', 'a main button nobody can see', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<button style="opacity:0">Book now</button><p>A house block is')],
  ['stuck-hidden?', 'a caption that never gets its turn', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="display:grid"><p style="grid-area:1/1">We bring the pegs and the string.</p><p style="grid-area:1/1;opacity:0">You keep the plan and the field notes.</p></div><p>A house block is')],
  ['hidden-link', 'a phone number only in a bar that waits for a script', ['words'], () => change(SITES.ask, 'index.html', '<a href="tel:0355500100">(03) 5550 0100</a>', 'us')],
  ['hidden-without-script?', 'words left out altogether until a script runs', ['words'], () => change(SITES.ask, 'index.html', '<h2>Ask for a visit</h2>', '<style>.terms{display:none}.go .terms{display:block}</style><p class="terms">We need a week of notice in summer.</p><h2>Ask for a visit</h2>')],
  ['reduced-motion-loses-content', 'less movement loses a two-word headline', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@media(prefers-reduced-motion:reduce){h1{display:none}}</style>')],
  ['reduced-motion-loses-content?', 'less movement loses the labels', ['words'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>@media(prefers-reduced-motion:reduce){.tags{display:none}}</style><ul class="tags"><li>Pegs go in the same day</li><li>The plan comes a fortnight later</li></ul><p>A house block is')],
  ['ignores-reduced-motion', 'something sways and is back in place each time you look', ['words'], () => inHead(SITES.blinds, 'index.html', '<style>@keyframes sway{to{transform:translateX(60px)}}.blind{animation:sway .3s infinite alternate}</style>')],
  ['cut-words?', 'a price list wider than a phone, with the prices off the edge', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="overflow:hidden"><div style="width:700px;display:grid;grid-template-columns:310px 390px;font-size:1.3rem"><span>House block</span><span>Nineteen hundred</span><span>Corner block</span><span>Twenty-three hundred</span></div></div><p>A house block is')],
  ['cut-words', 'a headline that slides past and is always cut', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<style>@keyframes go{to{transform:translateX(-40px)}}.goes{white-space:nowrap;animation-name:go;animation-duration:auto;animation-timing-function:linear;animation-timeline:view()}section{overflow:clip}</style><h2 class="goes">Every boundary walked twice before we sign</h2><p>A house block is')],
  ['covered-words?', 'the last words sit under a bar at the bottom', ['rest'], () => change(SITES.survey, 'index.html', '</main>', '<div style="position:fixed;inset:auto 0 0;height:110px;background:#222"></div></main>')],
  ['half-picture?', 'a patterned cover slides off a picture', ['rest'], () => { const site = FAULTS.find(([name]) => name === 'half-picture?')[3](); return { ...site, 'fares/index.html': site['fares/index.html'].replace('inset:0;background:#111', 'inset:0;background:linear-gradient(45deg,#111,#345)') }; }],
  ['half-picture?', 'a photo behind a panel wherever you stop', ['rest'], () => change(SITES.survey, 'index.html', '<p>A house block is', '<div style="position:relative;width:340px;height:260px"><img alt="A peg in long grass" width="340" height="260" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%27340%27 height=%27260%27%3E%3Crect width=%27340%27 height=%27260%27 fill=%27teal%27/%3E%3C/svg%3E"><div style="position:absolute;inset:0;background:#f3efe4">Every peg is photographed.</div></div><p>A house block is')],
  ['cut-words', 'a pinned strip whose last stop is cut off on a small phone and nowhere else', ['rest'], () => STRIP('strip.style.transform = `translateX(${-p * (strip.offsetWidth - innerWidth)}px)`')],
  ['cut-words', 'a pinned scene with a fixed height, and more words than a small phone can hold', ['rest'], () => TALL('height:100svh;overflow:hidden;')],
  ['scroll-trap', 'a finger on the moment cannot scroll the page', ['moment'], () => inHead(SITES.blinds, 'index.html', '<style>.blind{touch-action:none !important}</style>')],
];

function build(t, site) {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-'))); t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  for (const [name, text] of Object.entries({ ...site, 'motion.css': css, 'motion.js': js })) { const file = path.join(project, 'dist', name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); }
  return project;
}
for (const [name, site] of Object.entries(SITES)) test(`good: ${name}`, async t => {
  const result = await motionCheck(build(t, site));
  t.diagnostic(JSON.stringify(result.measured));
  t.diagnostic(`${result.unsure.length} to look at: ${result.unsure.map(item => item.says).join(' | ') || 'none'}`);
  // The fence site has a calculator that waits for its script. That's right for a tool, so nobody is asked.
  const look = [];
  assert.deepEqual([result.problems, result.unsure.map(item => item.code)], [[], look]);
  assert.deepEqual([result.ok, result.verdict], look.length ? [null, 'could not tell'] : [true, 'pass']);
  assert.match(result.judge, /could a different business use it/i, 'it says what it cannot judge');
});
for (const [name, make] of Object.entries(WAITS)) test(`out of sight until it's needed: ${name}`, async t => {
  const { problems, unsure } = await motionCheck(build(t, make()), { parts: ['words'], patience: 300_000 }); assert.deepEqual([problems, unsure].map(list => list.map(item => `${item.code}: ${item.says}`)), [[], []]);
});
for (const [kind, name, make, says] of MISSED) test(`still raised, as a ${kind}: ${name}`, async t => {
  const { problems, unsure } = await motionCheck(build(t, make()), { parts: ['words'], patience: 300_000 }), [mine, other] = kind === 'fail' ? [problems, unsure] : [unsure, problems]; assert.ok(mine.some(item => says.test(item.says)), JSON.stringify([problems, unsure].map(list => list.map(item => item.says)))); if (kind === 'question') assert.deepEqual(other, []);
});
test('a line worked out from the clock is not lost to somebody who asked for less movement', async t => {
  // It changes every four seconds, and the calm phone always comes one change later. A line that never comes there is still raised.
  const line = more => change(SITES.survey, 'pegs/index.html', '<p>Most are under a fence', `<p id="tide">The boat leaves on the hour</p>${more}<script>const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; document.querySelector('#tide').textContent = 'The next boat across leaves the jetty at mark number ' + (Math.floor(Date.now() / 4000) + (calm ? 1 : 0));</script><p>Most are under a fence`);
  const judged = async site => { const { problems, unsure } = await motionCheck(build(t, site), { parts: ['words'] }); return [...problems, ...unsure].filter(item => item.code === 'reduced-motion-loses-content').map(item => item.says).join(' '); };
  assert.equal(await judged(line('')), ''); const both = await judged(line('<style>@media(prefers-reduced-motion:reduce){.gone{display:none}}</style><p class="gone">We walk the line with both of the neighbours first</p>')); assert.match(both, /walk the line/); assert.doesNotMatch(both, /next boat/);
});
test('with no time left to look everywhere, a picture nobody seemed to see is a question and never a fail', async t => {
  const { problems, unsure } = await motionCheck(build(t, HELD('height:200px;opacity:0')), { parts: ['words'], patience: 4000 }); assert.deepEqual(problems, []); assert.match(unsure.map(item => item.says).join(' '), /Our level/);
});
test('visits going on at once spend the same time together, and time between them costs nothing', async () => {
  const time = allowance(1000), nap = ms => new Promise(resolve => setTimeout(resolve, ms)); await Promise.all([time.spend(() => nap(200)), time.spend(() => nap(200)), time.spend(() => nap(200))]); await nap(200); const left = time.left(); assert.ok(left > 600 && left <= 805, `${left}`);
  await assert.rejects(time.spend(() => Promise.reject(new Error('gone')))); const after = time.left(); await nap(60); assert.equal(time.left(), after, 'a job that fails stops the clock too');
});
test('one fault on several pages is asked about once, with the pages and sizes it is on', async t => {
  const bar = '<div class="strip" style="position:fixed;inset:auto 0 0;height:110px;background:#222"></div></main>', pages = Object.fromEntries(['a', 'b', 'c'].map(name => [`${name}/index.html`, page(name, `${plain(`Page ${name}`, 'Ring before nine if the weather looks doubtful.')}${more}<section><p>These are the last words on page ${name}, and they matter.</p></section>`, {}).replace('</main>', bar)]));
  const { unsure, problems } = await motionCheck(build(t, { ...SITES.survey, ...pages }), { parts: ['rest'] }), covered = [...problems, ...unsure].filter(item => item.code === 'covered-words'); assert.equal(covered.length, 1, JSON.stringify(covered.map(item => item.says))); assert.deepEqual([...covered[0].pages].sort(), ['/a/', '/b/', '/c/']); for (const name of ['a', 'b', 'c']) assert.match(covered[0].says, new RegExp(`last words on page ${name}`), 'the words at each place are quoted'); assert.match(covered[0].says, /on a phone.*on a computer/s); assert.ok(covered[0].look.length > 1);
});
test('a joined question leads with the worst of it, and quotes the words at every place it names', async t => {
  // The same panel lies over part of a line on a phone, which is looked at first, and across the whole of one on a computer.
  const site = change(SITES.survey, 'pegs/index.html', '<p>Most are under a fence', '<style>.over{position:relative}.over p{margin:0;white-space:nowrap;width:max-content}.over i{position:absolute;background:#222;left:0;top:0;height:100%}@media(max-width:600px){.wide{display:none}.over i{width:90px}}@media(min-width:601px){.thin{display:none}.over i{width:700px}}</style><div class="over"><p class="wide">Nobody signs until both neighbours have walked it</p><p class="thin">Plans are lodged by us, with copies</p><i></i></div><p>Most are under a fence');
  const { unsure, problems } = await motionCheck(build(t, site), { parts: ['rest'] }), [item, ...others] = [...problems, ...unsure].filter(one => one.code === 'covered-words'); assert.equal(others.length, 0);
  assert.match(item.says, /^Words sit underneath something: "Nobody signs until[^"]*", on a computer.* It's the same with "Plans are lodged[^"]*", on a phone/); assert.match(item.look[0], /computer|1440|wide/);
});
for (const [name, make] of Object.entries(RIGHT)) test(`right when you stop: ${name}`, async t => {
  const { problems, unsure } = await motionCheck(build(t, make()), { parts: ['rest'] }); assert.deepEqual([problems, unsure].map(list => list.map(item => `${item.code}: ${item.says}`)), [[], []]);
});
for (const [name, what, parts, make] of FAULTS) test(`fault, ${name}: ${what}`, async t => {
  const project = build(t, make()), result = await motionCheck(project, { parts, patience: 300_000 });
  // A name with a question mark can be the design in another site, so the right answer is "couldn't tell".
  const code = name.replace('?', ''), list = name.endsWith('?') ? result.unsure : result.problems;
  assert.ok(list.some(item => item.code === code), `found ${[...result.problems, ...result.unsure].map(item => item.code).join(', ') || 'nothing'} instead`);
  assert.equal(result.ok, result.problems.length ? false : null);
  for (const item of [...result.problems, ...result.unsure]) { assert.ok(item.says && item.fix); if (parts[0] === 'rest' || /^hidden|^stuck/.test(code)) { assert.ok(item.look.length, 'there is a picture to look at'); for (const name of item.look) assert.ok(fs.statSync(path.join(project, name)).size > 1000); } }
});
test('a strip moved by along() shows every stop whole, on the smallest phone too', async t => {
  const result = await motionCheck(build(t, STRIP('go(p)', 'const go = along(strip, stops);')), { parts: ['rest'] });
  assert.deepEqual([result.problems, result.unsure], [[], []]);
  const html = STRIP('go(p)', 'const go = along(strip, stops);'); await live(t, html['pegs/index.html'].replace('</body>', `<script type="module">${html['walk.js']}</script></body>`).replace('<script type="module" src="/walk.js"></script>', ''), async view => {
    const room = await view.run(() => document.querySelector('.walk').offsetHeight - innerHeight);
    for (let i = 0; i < 4; i++) { await roll(view, i ? (room * (i - 1)) / 3 : 0, (room * i) / 3); await settle(); const [left, right] = await view.run(i => { const box = document.querySelectorAll('.stop')[i].getBoundingClientRect(); return [box.left, box.right]; }, i); assert.ok(left >= 8 && right <= 312, `stop ${i + 1} runs from ${left} to ${right}`); }
  }, { width: 320, height: 568, touch: true });
});
test('a scene with more words than the screen can hold is read to the end before it stays put', async t => {
  assert.deepEqual((({ problems, unsure }) => [problems, unsure])(await motionCheck(build(t, TALL('')), { parts: ['rest'] })), [[], []]);
  const html = TALL(''); await live(t, html['pegs/index.html'].replace('<script type="module" src="/tall.js"></script>', `<script type="module">${html['tall.js']}</script>`), async view => {
    const [over, room] = await view.run(() => { const stage = document.querySelector('[data-stage]'); return [stage.offsetHeight - innerHeight, document.querySelector('.tall').offsetHeight - innerHeight]; }); assert.ok(over > 40, `it is taller than the screen by ${over}`);
    await roll(view, 0, over + 60); await settle(); const { bottom, p } = await view.run(() => ({ bottom: [...document.querySelectorAll('.tall p')].at(-1).getBoundingClientRect().bottom, p: getComputedStyle(document.querySelector('.tall')).getPropertyValue('--p') }));
    assert.ok(bottom < 569, `the last words end at ${bottom}`); assert.equal(Number(p), 1, 'and then the scene plays'); assert.ok(room > over + 200);
  }, { width: 320, height: 568, touch: true });
});
test('one page can be checked by itself, and that never reads as a pass for the site', async t => {
  const project = build(t, SITES.survey), one = await motionCheck(project, { page: '/pegs/', parts: ['words'] });
  assert.deepEqual([one.pages, one.ok, one.problems, one.unsure], [['/pegs/'], false, [], []]);
  const whole = await motionCheck(project, { page: 'pegs' });
  assert.deepEqual([whole.pages, whole.problems, whole.ok, whole.verdict], [['/pegs/'], [], null, 'nothing wrong on /pegs/, and the rest was not checked']); assert.match(whole.next, /without --page/);
  await assert.rejects(motionCheck(project, { page: '/nowhere/' }), error => error.code === 'NO_PAGE' && /\/pegs\//.test(error.message));
});
// A build tries each repair on its own page. `verify` goes by the records of the whole site, so that can't leave one, or touch one.
test('a check of one page leaves nothing that could be taken for a check of the site', async t => {
  const project = build(t, SITES.survey), records = path.join(project, '.palate/checks'), kept = name => path.join(records, `${name}.json`), one = async () => { await motionCheck(project, { page: '/pegs/' }); await photograph(project, { page: '/pegs/' }); };
  await one(); for (const name of ['look', 'motion']) assert.equal(fs.existsSync(kept(name)), false, name);
  fs.mkdirSync(records, { recursive: true }); for (const name of ['look', 'motion']) fs.writeFileSync(kept(name), `the whole site, by ${name}`);
  await one(); for (const name of ['look', 'motion']) assert.equal(fs.readFileSync(kept(name), 'utf8'), `the whole site, by ${name}`);
  for (const name of ['prove.json', 'answer.json']) assert.equal(fs.existsSync(path.join(project, '.palate/look', name)), false, name); assert.equal(fs.existsSync(path.join(project, '.palate/motion/answer.json')), false);
});
test('a browser that cannot start says why, and what to do', { skip: process.platform === 'win32' }, async t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-')), saved = process.env.PALATE_BROWSER; t.after(() => { fs.rmSync(folder, { recursive: true, force: true }); if (saved === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = saved; });
  const fake = (name, lines) => { const file = path.join(folder, name); fs.writeFileSync(file, `#!/bin/sh\n${lines}\n`, { mode: 0o755 }); process.env.PALATE_BROWSER = file; };
  fake('sandboxed', 'echo "FATAL:mach_port_rendezvous_mac.cc: bootstrap_check_in: Permission denied (1100)" >&2; exit 1');
  await assert.rejects(openBrowser(), error => error.code === 'NO_BROWSER' && /sandbox/.test(error.message) && /Permission denied/.test(error.message) && /Nothing was measured/.test(error.message));
  fake('broken', 'echo "cannot open shared object file: libnss3.so" >&2; exit 127');
  await assert.rejects(openBrowser(), error => /libnss3/.test(error.message) && !/sandbox/.test(error.message));
});
test('words lost only when the script fails are shown on the page where they are lost', async t => {
  const project = build(t, change(SITES.survey, 'index.html', '<p>A house block is', '<script>document.documentElement.classList.add("js")</script><style>.js .fee:not(.in){opacity:0}</style><p class="fee">Call-outs $165</p><script type="module" src="/fee.js"></script><p>A house block is'));
  fs.writeFileSync(path.join(project, 'dist/fee.js'), "document.querySelector('.fee').classList.add('in')");
  const { unsure: [item, ...others] } = await motionCheck(project, { parts: ['words'] });
  assert.deepEqual([item.code, others], ['hidden-without-script', []]); assert.match(item.says, /if a script fails to load.*Call-outs/); assert.match(item.look[0], /script-blocked/);
});
test('a price inside a bigger number does not count as the same words', async t => {
  const result = await motionCheck(build(t, change(SITES.survey, 'index.html', '<p>A house block is', '<p>Boxes 1650 each</p><style>@media(max-width:600px){.x{display:none}}</style><p class="x">650</p><p>A house block is')), { parts: ['words'] });
  assert.match(result.unsure.map(item => item.says).join(), /"650"/); assert.match(result.unsure[0].says, /no place of its own/);
});
test('one thing left out on several pages is asked about once', async t => {
  const pause = '<main><p hidden>Call-outs are $90 after dark.</p>', result = await motionCheck(build(t, change(change(SITES.survey, 'index.html', '<main>', pause), 'pegs/index.html', '<main>', pause)), { parts: ['words'] });
  assert.deepEqual(result.unsure.map(item => item.page), ['/']);
});
test('the same fault in the bar on every page is said once', async t => {
  const bar = '<header style="padding:1rem"><a href="tel:0355500100" style="color:#fff">(03) 5550 0100</a></header><main>', result = await motionCheck(build(t, change(change(SITES.survey, 'index.html', '<main>', bar), 'pegs/index.html', '<main>', bar)), { parts: ['words'] });
  assert.deepEqual(result.problems.map(item => [item.code, item.page]), [['hidden-link', '/']]); assert.deepEqual(result.unsure, []);
});
test('a menu that opens when it is pressed is no loss, and what is in it is read', async t => {
  const menu = '<a href="#main" style="position:absolute;left:-999px" onfocus="this.style.left=0" onblur="this.style.left=\'-999px\'">Skip to the page</a><header style="padding:1rem"><button type="button" aria-expanded="false" class="m">Menu</button><nav hidden class="n"><a href="/pegs/">Old pegs</a> <a href="tel:0355500100">(03) 5550 0100</a></nav><script>document.querySelector(".m").onclick=e=>{const n=document.querySelector(".n");n.hidden=!n.hidden;e.currentTarget.setAttribute("aria-expanded",String(!n.hidden))}</script></header>';
  const result = await motionCheck(build(t, change(SITES.survey, 'index.html', '<main>', `${menu}<main>`)), { parts: ['words'] });
  assert.deepEqual(result.problems, []); assert.deepEqual(result.unsure.map(item => item.code), ['hidden-without-script'], 'only that it needs a script');
});
test('a button that leaves for another page does not upset it', async t => {
  const away = '<main><button type="button" onclick="location.href=\'/pegs/\'">Go to old pegs</button><p hidden>Call-outs are $90 after dark.</p>', result = await motionCheck(build(t, change(SITES.survey, 'index.html', '<main>', away)), { parts: ['words'] });
  assert.deepEqual([result.problems, result.unsure.map(item => item.code)], [[], ['stuck-hidden']]);
});
test('words for screen readers and traps for robots are mentioned, not questioned', async t => {
  const hidden = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)', result = await motionCheck(build(t, change(SITES.ask, 'index.html', '<h2>Ask for a visit</h2>', `<h2>Ask for a visit</h2><p style="${hidden}">All fields are needed.</p>`)), { parts: ['words'] });
  assert.deepEqual(result.unsure.map(item => item.code), []); assert.deepEqual(result.notes.filter(note => note.page === '/').map(note => note.code), ['for-screen-readers', 'out-of-reach']);
});
test('words that are whole at one stop and sliced at another are a question, not a pass or a fail', async t => {
  const long = 'We measure it once, write the price down in front of you, and come back the same week with everything cut to size and ready to hang. ';
  const site = change(SITES.survey, 'pegs/index.html', '<main>', `<main><style>.show{height:46vh;position:sticky;top:0;z-index:1;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='40' height='40'%3E%3Ccircle cx='20' cy='20' r='14' fill='%23c8102e'/%3E%3C/svg%3E")}</style><div class="show"></div><section><p>${long.repeat(3)}</p></section>`);
  const project = build(t, site), result = await motionCheck(project, { parts: ['rest'] });
  assert.deepEqual([result.problems, result.ok, result.verdict], [[], null, 'could not tell']);
  assert.ok(result.unsure.some(item => item.code === 'covered-words')); assert.match(result.next, /until you've looked/);
  assert.ok(fs.existsSync(path.join(project, result.unsure[0].look[0])));
});
test('one page that sits still among others that move is mentioned, not failed', async t => {
  const make = () => ({ ...SITES.ferry, 'jetty/index.html': SITES.ferry['fares/index.html'], 'winter/index.html': SITES.ferry['fares/index.html'], 'fares/index.html': SITES.ferry['fares/index.html'].replaceAll(' data-motion="arrive"', '') });
  const result = await motionCheck(build(t, make()), { parts: [] });
  assert.deepEqual([result.problems, result.notes.map(note => [note.code, note.page])], [[], [['still-page', '/fares/']]]);
});
test('no browser, or no built site, is never a pass', async t => {
  const project = build(t, SITES.survey), saved = process.env.PALATE_BROWSER;
  await assert.rejects(motionCheck(fs.mkdtempSync(path.join(project, 'empty-'))), { code: 'NO_BUILD' });
  process.env.PALATE_BROWSER = '/usr/bin/false'; t.after(() => { if (saved === undefined) delete process.env.PALATE_BROWSER; else process.env.PALATE_BROWSER = saved; });
  assert.equal(findBrowser(), '/usr/bin/false');
  await assert.rejects(motionCheck(project), { code: 'NO_BROWSER' });
});
// Whatever stops the check, no browser and no folder is left behind.
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
for (const signal of ['SIGKILL', 'SIGTERM', 'SIGINT', 'SIGHUP']) test(`a check stopped with ${signal} takes its browser and its files with it`, { skip: process.platform === 'win32' }, async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const script = `import(${JSON.stringify(new URL('../live/motion/check.mjs', import.meta.url).href)}).then(m => m.motionCheck(${JSON.stringify(build(t, SITES.blinds))}, { parts: ['rest'] }))`;
  const check = spawn(process.execPath, ['-e', script], { stdio: 'ignore', env: { ...process.env, TMPDIR: root } }), ended = new Promise(resolve => check.once('exit', resolve));
  const folder = () => fs.readdirSync(root).filter(name => name.startsWith(PREFIX))[0]; let browser = 0;
  for (let i = 0; i < 200 && !browser; i++) { await pause(100); try { browser = Number(/-(\d+)$/.exec(fs.readlinkSync(path.join(root, folder(), 'profile/SingletonLock')))[1]); } catch {} }
  assert.ok(browser && alive(browser), 'the browser was running'); await pause(1500);
  check.kill(signal); await ended;
  for (let i = 0; i < 100 && (alive(browser) || folder()); i++) await pause(100);
  assert.equal(alive(browser), false, 'the browser has gone'); assert.deepEqual(fs.readdirSync(root).filter(name => name.startsWith('palate-')), [], 'and so have its files');
});
test('a check stopped in the instant its browser starts leaves nothing either', { skip: process.platform === 'win32' }, async t => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-'))); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const running = () => spawnSync('ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 }).stdout.split('\n').filter(line => line.includes(`${root}/${PREFIX}`) && !line.includes('watcher.mjs'));
  t.after(() => { for (const line of running()) try { process.kill(parseInt(line, 10), 'SIGKILL'); } catch {} });
  for (const later of [0, 2, 5, 10, 20, 40, 80, 160]) {
    const check = spawn(process.execPath, ['-e', `import(${JSON.stringify(new URL('../live/motion/browser.mjs', import.meta.url).href)}).then(m => m.openBrowser())`], { stdio: 'ignore', env: { ...process.env, TMPDIR: root } }), ended = new Promise(resolve => check.once('exit', resolve));
    while (!fs.readdirSync(root).some(name => name.startsWith(PREFIX))) await new Promise(resolve => setImmediate(resolve));
    if (later) await pause(later); check.kill('SIGKILL'); await ended;
  }
  for (let i = 0; i < 150 && (running().length || fs.readdirSync(root).some(name => name.startsWith(PREFIX))); i++) await pause(100);
  assert.deepEqual([running().map(line => line.slice(0, 120)), fs.readdirSync(root).filter(name => name.startsWith(PREFIX))], [[], []]);
});
// Chrome can go at any moment, and nothing else keeps this process alive, so a wait nobody ends would end it without a word.
for (const every of [900, 4000, 11000]) test(`a check whose browser keeps being killed, every ${every} ms, still says what happened`, { skip: process.platform === 'win32' }, async t => {
  const script = `import { spawnSync } from 'node:child_process';
    const mine = () => spawnSync('pgrep', ['-P', String(process.pid)], { encoding: 'utf8' }).stdout.trim().split('\\n').filter(id => id && !/node/.test(spawnSync('ps', ['-o', 'comm=', '-p', id], { encoding: 'utf8' }).stdout));
    const strike = () => setTimeout(() => { for (const id of mine()) try { process.kill(Number(id), 'SIGKILL'); } catch {} strike(); }, ${every}).unref(); strike();
    const { motionCheck } = await import(${JSON.stringify(new URL('../live/motion/check.mjs', import.meta.url).href)});
    try { console.log('answered', (await motionCheck(${JSON.stringify(build(t, SITES.blinds))})).verdict); } catch (error) { console.log(error.code, error.message); }`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: ['ignore', 'pipe', 'ignore'] }); let said = ''; child.stdout.on('data', data => { said += data; }); const code = await new Promise(resolve => child.on('exit', resolve));
  assert.equal(code, 0); assert.match(said, /^(?:BROWSER_LOST .*doesn't count as a pass|NO_BROWSER .*Nothing was measured|answered )/s, `it said "${said}"`);
});
test('an ordinary finish leaves nothing', async () => {
  const browser = await openBrowser(); assert.ok(fs.existsSync(browser.folder)); await browser.close(); assert.equal(fs.existsSync(browser.folder), false);
});
test('folders left by an earlier version are cleared after an hour, unless something is using them', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'palate-motion-')); t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const make = (name, minutes, fill) => { const folder = path.join(root, name); fs.mkdirSync(folder); fill?.(folder); const when = new Date(Date.now() - minutes * 60000); fs.utimesSync(folder, when, when); };
  make(`${PREFIX}old`, 61, folder => fs.writeFileSync(path.join(folder, 'Preferences'), '{}')); make(`${PREFIX}new`, 59);
  make(`${PREFIX}held`, 600, folder => fs.symlinkSync(`this-computer-${process.pid}`, path.join(folder, 'SingletonLock')));
  make(`${PREFIX}owned`, 600, folder => fs.writeFileSync(path.join(folder, 'owner'), String(process.pid)));
  make('someone-elses', 600); fs.writeFileSync(path.join(root, `${PREFIX}a-file`), 'x');
  sweep(root);
  assert.deepEqual(fs.readdirSync(root).sort(), [`${PREFIX}a-file`, `${PREFIX}held`, `${PREFIX}new`, `${PREFIX}owned`, 'someone-elses']);
});
test('screenshots are read exactly', async () => {
  const browser = await openBrowser();
  try {
    const view = await browser.newPage({ width: 60, height: 40 });
    await view.goto('data:text/html,<style>body{margin:0;background:linear-gradient(90deg,red 50%25,blue 50%25)}</style>');
    const shot = decode(await view.shot()), at = (x, y) => [...shot.data.subarray((y * shot.width + x) * shot.channels, (y * shot.width + x) * shot.channels + 3)];
    assert.deepEqual([shot.width, shot.height, at(3, 3), at(55, 35)], [60, 40, [255, 0, 0], [0, 0, 255]]);
    assert.equal(difference(shot, shot), 0);
  } finally { await browser.close(); }
});

// The parts themselves, in a real browser.
async function live(t, html, act, options = { width: 1280, height: 800 }) {
  const root = path.dirname(build(t, { 'index.html': html }) + '/dist/x'), server = http.createServer((request, response) => { const file = path.join(root, request.url === '/' ? 'index.html' : request.url); if (!fs.existsSync(file)) { response.writeHead(404); return response.end(); } response.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript' : file.endsWith('.css') ? 'text/css' : 'text/html' }); response.end(fs.readFileSync(file)); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await openBrowser(); t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
  const view = await browser.newPage(options); await view.goto(`http://127.0.0.1:${server.address().port}/`);
  return act(view);
}
const scene = extra => page('Scene', `<section class="s" data-motion="pin"><div data-stage><h1>Scene</h1></div></section>${more}`).replace('</body>', `<script type="module">import { pin } from '/motion.js'; pin(document.querySelector('.s'), undefined, { steps: 1, length: 1, phone: 'stack'${extra} });</script></body>`);
const roll = async (view, from, to) => { for (let i = 1; i <= 14; i++) { await view.run(y => scrollTo({ top: y, behavior: 'instant' }), from + ((to - from) * i) / 14); await new Promise(resolve => setTimeout(resolve, 16)); } };
const progress = view => view.run(() => Number(getComputedStyle(document.querySelector('.s')).getPropertyValue('--p')));
const settle = () => new Promise(resolve => setTimeout(resolve, 1600));
test('a drawn line waits until it is reached, finishes by itself, and is whole with less movement or no script', async t => {
  const line = (height, name) => `<section data-motion="draw" class="${name}" style="padding:0"><svg viewBox="0 0 100 10" width="100%" height="${height}" preserveAspectRatio="none"><path pathLength="1" d="M0 5H100" stroke="#c8102e" fill="none"/></svg></section>`, html = page('Lines', `${line(200, 'first')}<div style="height:1600px"></div>${line(1500, 'tall')}<div style="height:900px"></div>${line(90, 'last')}`);
  const off = view => view.run(() => Object.fromEntries([...document.querySelectorAll('section')].map(el => [el.className, parseFloat(getComputedStyle(el.querySelector('path')).strokeDashoffset)]))), wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844, touch: true }]) await live(t, html, async view => {
    await wait(2200); assert.deepEqual(await off(view), { first: 0, tall: 1, last: 1 }, 'the first screen draws as it opens, and the rest wait');
    await view.run(() => { const at = document.querySelector('.tall').getBoundingClientRect().top + scrollY; scrollTo(0, at - innerHeight * 0.6); }); await wait(700); const part = (await off(view)).tall; assert.ok(part > 0 && part < 1, `under way at ${part}`); await wait(1700); assert.equal((await off(view)).tall, 0);
    await view.run(() => scrollTo(0, document.documentElement.scrollHeight)); await wait(2300); assert.equal((await off(view)).last, 0, 'one at the very foot of the page is reached as well');
  }, size);
  for (const how of [{ reduced: true }, { script: false }]) await live(t, html, async view => { await wait(300); assert.deepEqual(await off(view), { first: 0, tall: 0, last: 0 }, JSON.stringify(how)); }, { width: 1280, height: 800, ...how });
});
test('a pinned scene stopped early finishes the way the visitor was going, and never jumps back', async t => {
  await live(t, scene(''), async view => {
    await roll(view, 0, 0.42 * 800); await settle(); assert.equal(await progress(view), 1, 'stopped 42% in, going down');
    await roll(view, 0.42 * 800, 0.5 * 800); assert.ok(await progress(view) > 0.98, 'carrying on down does not rewind it');
    await settle(); await roll(view, 0.5 * 800, 0.45 * 800); await settle(); assert.equal(await progress(view), 0, 'turning back up plays it back');
  });
});
for (const [where, options] of [['a computer', { width: 1280, height: 800 }], ['a phone', { width: 390, height: 844, touch: true }]]) test(`a finger that slips doesn't rewind a finished scene, on ${where}`, async t => {
  await live(t, scene('').replace("phone: 'stack'", 'phone: { length: 0.6 }'), async view => {
    const room = await view.run(() => document.querySelector('.s').offsetHeight - innerHeight);
    for (const share of [0.42, 0.8]) {
      await roll(view, 0, room * share); await settle(); assert.equal(await progress(view), 1);
      for (const slip of [2, 3, 12]) { await roll(view, room * share, room * share - slip); await settle(); assert.equal(await progress(view), 1, `${slip} pixels back from ${share * 100}%`); }
      await roll(view, room * share - 12, room * share - 60); await settle(); assert.equal(await progress(view), 0, 'really turning back still plays it back');
      await roll(view, room * share - 60, room * share - 57); await settle(); assert.equal(await progress(view), 0, 'and a slip down does not start it again');
      await roll(view, room * share - 57, 0); await settle(); assert.equal(await progress(view), 0);
    }
    await roll(view, 0, room); await roll(view, room, 0); await settle(); assert.equal(await progress(view), 0, 'back at the top it is always at the start');
  }, options);
});
test('a pinned scene can follow the scroll exactly when every value is a finished picture', async t => {
  await live(t, scene(', rests: null'), async view => { await roll(view, 0, 0.42 * 800); await settle(); assert.ok(Math.abs(await progress(view) - 0.42) < 0.02); });
});
test('six quick arrow presses move a handle six steps', async t => {
  await live(t, page('Handle', '<div class="h" style="height:80px"></div>').replace('</body>', `<script type="module">import { handle } from '/motion.js'; handle(document.querySelector('.h'), { label: 'Level', value: 0.5 });</script></body>`), async view => {
    await view.run(() => { const el = document.querySelector('.h'); el.focus(); for (let i = 0; i < 6; i++) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); });
    await settle(); assert.equal(await view.run(() => document.querySelector('.h').getAttribute('aria-valuenow')), '80');
    await view.run(() => { const el = document.querySelector('.h'); for (const key of ['End', 'ArrowLeft', 'ArrowLeft']) el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })); });
    await settle(); assert.equal(await view.run(() => document.querySelector('.h').getAttribute('aria-valuenow')), '90', 'End, then two back');
  });
});
// The picture used to be clipped to nothing until a fifth of it was on the screen, so anybody who paused
// there met an empty box as wide as the page.
const PHONE = { width: 390, height: 700, touch: true };
test('a picture that uncovers is never an empty box, however little of it is on the screen', async t => {
  await live(t, page('Pictures', '<div style="height:1400px"></div><div data-motion="uncover" style="height:500px"><div class="photo" style="height:500px;background:teal;transition:none!important"></div></div><div style="height:1400px"></div>'), async view => {
    for (const seen of [10, 60, 95, 140, 400]) {
      const clip = await view.run(async at => { const box = document.querySelector('[data-motion=uncover]'); scrollTo({ top: 0, behavior: 'instant' }); scrollTo({ top: box.getBoundingClientRect().top - innerHeight + at, behavior: 'instant' }); await new Promise(done => setTimeout(done, 120)); return getComputedStyle(document.querySelector('.photo')).clipPath; }, seen);
      const hidden = Math.max(0, ...[...clip.matchAll(/([\d.]+)%/g)].map(([, share]) => Number(share))); assert.ok(hidden <= 10, `${hidden}% of it is hidden with ${seen} pixels on the screen (${clip})`);
    }
  }, PHONE);
});
// On a slow connection the cover used to open on nothing, and the picture turned up a second or two later in a
// bare gap. `watch` writes down, frame by frame, how open it is, what is behind it and whether the picture is there.
const COVER = page('Slow', '<div style="height:1400px"></div><div data-motion="uncover" style="width:300px;height:300px"><img src="/slow.jpg" width="300" height="300" alt="A yard" loading="lazy"></div><div style="height:1400px"></div>').replace('</body>', '<script type="module" src="/late.js"></script><script>' + fs.readFileSync(path.join(source, 'cover.js'), 'utf8') + '</script></body>');
const slowly = (t, act, { answer = 0, bytes = 0, ...options } = {}) => {
  const picture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNg+M8AAAICAQB7CYF4AAAAAElFTkSuQmCC', 'base64');
  const server = http.createServer((request, response) => {
    if (request.url === '/slow.jpg') { if (answer === 'broken') { response.writeHead(404); response.end(); } else if (answer !== 'never') setTimeout(() => { response.writeHead(200, { 'content-type': 'image/png' }); response.end(Buffer.concat([picture, Buffer.alloc(bytes)])); }, answer); return; }
    if (request.url === '/late.js') { setTimeout(() => { response.writeHead(200, { 'content-type': 'text/javascript' }); response.end(); }, 2000); return; } // the site's own scripts come first, and slowly
    const files = { '/motion.css': ['text/css', css] }, [type, body] = files[request.url] || ['text/html', COVER];
    response.writeHead(200, { 'content-type': type }); response.end(body);
  });
  return new Promise((resolve, reject) => server.listen(0, '127.0.0.1', async () => {
    const browser = await openBrowser(); t.after(async () => { await browser.close(); server.closeAllConnections(); server.close(); });
    const view = await browser.newPage({ ...PHONE, ...options }); await view.goto('about:blank');
    // 1.6 megabits a second, an ordinary slow phone connection.
    if (bytes) await view.call('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 200_000, uploadThroughput: 90_000 });
    // The page never finishes loading when a picture never comes, so this doesn't wait for it.
    await view.call('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/` }); await new Promise(done => setTimeout(done, 500));
    act(view).then(resolve, reject);
  }));
};
const watch = (view, ms) => view.run(async long => {
  const box = document.querySelector('[data-motion=uncover]'), picture = box.querySelector('img'), seen = [], start = performance.now();
  scrollTo({ top: box.offsetTop - 200, behavior: 'instant' });
  while (performance.now() - start < long) { await new Promise(requestAnimationFrame); const clip = /([\d.]+)%/.exec(getComputedStyle(picture).clipPath); seen.push({ at: performance.now() - start, shut: clip ? Number(clip[1]) : 0, there: picture.complete && picture.naturalWidth > 0, tint: getComputedStyle(box).backgroundColor }); }
  return seen;
}, ms);
const BARE_BOX = 'rgba(0, 0, 0, 0)';
test('on a slow connection the cover waits for the picture, over a tint, and then opens', async t => {
  const seen = await slowly(t, view => watch(view, 3200), { bytes: 280_000 }), before = seen.filter(frame => !frame.there && frame.at > 100), after = seen.filter(frame => frame.there);
  assert.ok(before.length > 10 && after.length > 10, 'the picture came late, so this can tell');
  assert.deepEqual([...new Set(before.map(frame => frame.shut))], [9], 'it stays where it is until there is something to show');
  assert.ok(before.every(frame => frame.tint !== BARE_BOX), 'and the gap has the site\'s own colour in it');
  assert.equal(after.at(-1).shut, 0); assert.equal(after.at(-1).tint, BARE_BOX, 'nothing is left behind a cut-out');
  assert.ok(after.find(frame => frame.shut === 0).at - after[0].at < 400, 'and it opens quickly');
});
test('the layout writes the cover into the page, so no other script can hold it up', () => {
  assert.match(fs.readFileSync(path.join(source, '../layouts/BaseLayout.astro'), 'utf8'), /import cover from '\.\.\/motion\/cover\.js\?raw';[^]*<slot \/><script is:inline set:html=\{cover\} \/>/);
});
test('a picture that never comes does not keep its cover shut', async t => {
  const seen = await slowly(t, view => watch(view, 5200), { answer: 'never' });
  assert.equal(seen.find(frame => frame.at > 1000).shut, 9); assert.equal(seen.at(-1).shut, 0); assert.notEqual(seen.at(-1).tint, BARE_BOX, 'its place is still not a bare gap');
});
test('a picture that is broken is not waited for', async t => { const seen = await slowly(t, view => watch(view, 1200), { answer: 'broken' }); assert.equal(seen.at(-1).shut, 0); assert.equal(seen.at(-1).tint, BARE_BOX); });
test('with less movement the picture simply shows', async t => {
  assert.ok((await slowly(t, view => watch(view, 900), { reduced: true })).every(frame => frame.shut === 0));
});
test('with no script the picture simply shows', async t => {
  const later = () => new Promise(done => setTimeout(done, 900)); // timers in the page stop with its scripts
  const seen = await slowly(t, async view => { await view.run(() => scrollTo({ top: 1200, behavior: 'instant' })); await later(); await later(); return view.run(() => { const box = document.querySelector('[data-motion=uncover]'); return [getComputedStyle(box.querySelector('img')).clipPath, getComputedStyle(box).backgroundColor]; });
  }, { script: false });
  assert.match(seen[0], /^(none|inset\(0(px|%)?( 0(px|%)?)*\))$/); assert.equal(seen[1], BARE_BOX);
});
for (const [what, words] of [['a line', 'One line.'], ['more words than fit', 'Every board gets a number before it leaves the wall. '.repeat(16)]]) test(`a pinned scene with ${what} stops above a bar that stays at the bottom of a phone`, async t => {
  await live(t, page('Pinned', `<style>:root{--phone-bar:calc(3.5rem + env(safe-area-inset-bottom))}</style><section class="s" data-motion="pin" style="padding:0"><div data-stage style="display:flex;flex-direction:column;justify-content:flex-end"><p class="words">${words}</p></div></section>${more}`).replace('</body>', `<script type="module">import { pin } from '/motion.js'; pin(document.querySelector('.s'), undefined, { phone: { length: 0.6 } });</script></body>`), async view => {
    const at = await view.run(async () => { const section = document.querySelector('.s'); scrollTo({ top: section.offsetHeight - innerHeight - 8, behavior: 'instant' }); await new Promise(done => setTimeout(done, 300)); return document.querySelector('.words').getBoundingClientRect().bottom; });
    assert.ok(at <= 700 - 56 + 1, `its last line ends ${Math.round(at - 644)} pixels under the bar`);
  }, PHONE);
});
