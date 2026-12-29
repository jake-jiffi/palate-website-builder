#!/usr/bin/env node
/**
 * gate-claims.mjs - does the client actually say this?
 *
 * gate-facts asks whether a build contradicts ITSELF. That is the wrong question for the worst
 * defect this product has shipped: testimonials the build wrote itself, a founding year worked out
 * from a round number, a material spec, a turnaround and a service the business never published. All
 * of it was internally consistent, so every gate passed.
 *
 * This gate holds each factual sentence of the BUILT site against what the CLIENT'S OWN pages say
 * (the text palate-crawl now keeps under .palate/crawl-text/, plus any reviews file).
 *
 * TWO STAGES, in the order the evidence supports:
 *   1. CODE. Hard details (a year, "18mm", "4.8", "AS 4024", a phone number) are matched against
 *      the whole source corpus. A detail found nowhere is unsourced, and no model is needed to
 *      say so. Free, offline, exact.
 *   2. JUDGEMENT (optional). A sentence whose details all exist can still be false (a feature the
 *      client gives for doors, claimed for windows), and a sentence with no hard detail can still
 *      be a promise ("ready within the week"). For those, TypeSafe's Jev model reads the sentence
 *      against the few most relevant source passages and answers supports / contradicts / says
 *      nothing. ANY contradiction wins, because taking the best-supporting passage let a loosely
 *      related page outvote the FAQ that says "No".
 *
 * Stage 2 SENDS BUILT COPY AND CLIENT PAGE TEXT TO api.typesafe.ai. It runs only when
 * TYPESAFE_API_KEY is set, and says `judgement: not run` when it is not. Stage 1 always runs.
 *
 * ADVISORY. Exits 0 with findings, 2 when there was nothing to read. It never blocks: a claim the
 * client confirmed by phone is true and appears on no page. Record those in .palate/claims-ok.json
 * (an array of sentences) and they are not reported again.
 *
 *   node gate-claims.mjs [siteDir] [--json] [--max 120]
 */
import { readFileSync, existsSync, statSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pluginRootRefusal } from "../hooks/project-dir.mjs";
import { invokedDirectly } from "./lib/invoked-directly.mjs";
import { findOutputRoot, builtPages, OUT_CANDIDATES, EXPLORE_ROUTE, NEVER_INDEXED } from "./palate-index.mjs";
import { sentencesOf, norm } from "./lib/page-text.mjs";

const API = "https://api.typesafe.ai/v1/systemone";
const MODEL = process.env.PALATE_CLAIMS_MODEL || "jev-latest";
const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const notASitePage = (route) => NEVER_INDEXED.has(route) || EXPLORE_ROUTE(route) || /^\/kit(\/|$)/.test(route);

// ---------------------------------------------------------------- stage 1: hard details, in code

/** Details a customer could hold the business to. Each returns the strings to look for. */
const DETAIL_PATTERNS = [
  ["year", /\b(1[89]\d{2}|20[0-4]\d)\b/g],
  ["measure", /\b\d+(?:\.\d+)?\s?(?:mm|cm|kg|km|m2|sqm|kw|kva|litres?|l)\b/gi],
  ["rating", /\b[1-5]\.\d\b(?=\s*(?:stars?|\/\s*5|out of|on google|rating))|(?<=rated\s)\b[1-5]\.\d\b/gi],
  ["count", /\b\d{2,}(?:,\d{3})*\+?\s?(?=(?:years?|reviews?|customers?|clients?|jobs?|projects?|homes?|colours?|colors?|locations?|staff|team members?)\b)/gi],
  ["standard", /\b(?:AS|AS\/NZS|ISO|BS|EN)\s?\d{3,5}(?:[.:-]\d+)*\b/g],
  ["grade", /\b(?:316|304)\b(?=\s*(?:marine|stainless|grade|mesh))|(?<=grade\s)\b(?:316|304)\b/gi],
  ["percent", /\b\d{1,3}(?:\.\d+)?\s?%/g],
  ["money", /\$\s?\d[\d,]*(?:\.\d{2})?/g],
  ["phone", /(?:\(0\d\)|\b0\d|\+61)[\s\d-]{7,12}\d/g],
  ["hours", /\b\d{1,2}(?::\d{2})?\s?(?:am|pm)\b/gi],
];

export function hardDetails(sentence) {
  const out = [];
  for (const [kind, re] of DETAIL_PATTERNS) for (const m of sentence.matchAll(re)) out.push({ kind, text: m[0].trim() });
  return out;
}

const digits = (s) => s.replace(/\D/g, "");
/** Is this detail anywhere in the source corpus? Phones and money compare by digits. */
export function detailInCorpus(detail, corpusNorm, corpusDigits) {
  if (detail.kind === "phone") return corpusDigits.includes(digits(detail.text).replace(/^61/, "0"));
  const n = norm(detail.text).replace(/\+$/, "").trim();
  if (detail.kind === "standard") return corpusNorm.replace(/\s/g, "").includes(n.replace(/\s/g, ""));
  return corpusNorm.includes(n);
}

// ---------------------------------------------------------------- stage 2: judgement

async function jev(state, questions, key) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(API, { method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify({ model: MODEL, state, questions }), signal: AbortSignal.timeout(20000) });
    if (res.ok) return (await res.json()).answers;
    if (res.status !== 429 && res.status < 500) throw new Error(`typesafe ${res.status}`);
    await new Promise((r) => setTimeout(r, 600 * 2 ** attempt));
  }
  throw new Error("typesafe: retries spent");
}

const RELATION = {
  supports: "The passage states this, in these words or clearly equivalent ones",
  contradicts: "The passage states the opposite, or a fact that cannot be true at the same time",
  says_nothing: "The passage neither states it nor conflicts with it, or is vaguer than the sentence",
};

/** Source text cut into overlapping windows, scored by shared words with the sentence. */
function passagesFor(sentence, sources, k = 4) {
  const words = new Set(norm(sentence).match(/[a-z0-9']{4,}/g) ?? []);
  const scored = [];
  for (const src of sources) for (let i = 0; i < src.text.length; i += 700) {
    const win = src.text.slice(i, i + 1100), n = norm(win);
    let hit = 0; for (const w of words) if (n.includes(w)) hit++;
    if (hit) scored.push({ name: src.name, text: win, hit });
  }
  return scored.sort((a, b) => b.hit - a.hit).slice(0, k);
}

async function pool(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = { error: String(e.message) }; } } }));
  return out;
}

// ---------------------------------------------------------------- main

export async function run({ dir, max = 120, key = process.env.TYPESAFE_API_KEY } = {}) {
  const outRoot = findOutputRoot(dir);
  if (!outRoot) return { skipped: `no built output under ${OUT_CANDIDATES.join(", ")}` };
  const textDir = [join(dir, ".palate/crawl-text"), join(dir, ".palate/crawl/text")].find((p) => existsSync(p));
  if (!textDir) return { skipped: "no client page text (.palate/crawl-text/). Run palate-crawl.mjs on the client's live site first" };

  const sources = readdirSync(textDir).filter((f) => f.endsWith(".txt")).map((f) => ({ name: `client:/${f.replace(/\.txt$/, "").replace(/^index$/, "")}`, text: readFileSync(join(textDir, f), "utf8") }));
  for (const extra of [".palate/google-reviews.json", ".palate/reviews.json"]) if (existsSync(join(dir, extra))) sources.push({ name: extra, text: readFileSync(join(dir, extra), "utf8").slice(0, 60000) });
  if (!sources.length) return { skipped: "the client page text folder is empty" };
  const corpus = sources.map((s) => s.text).join("\n"), corpusNorm = norm(corpus), corpusDigits = digits(corpus);

  const okPath = join(dir, ".palate/claims-ok.json");
  const accepted = new Set(existsSync(okPath) ? JSON.parse(readFileSync(okPath, "utf8")).map(norm) : []);

  // Sentences of the built site, each remembered with the first route it appears on.
  const where = new Map();
  for (const { file, route } of builtPages(outRoot)) {
    if (notASitePage(route)) continue;
    try { if (statSync(file).size > MAX_PAGE_BYTES) continue; for (const s of sentencesOf(readFileSync(file, "utf8"))) if (!where.has(s)) where.set(s, route); } catch { /* unreadable page */ }
  }

  const findings = [], toJudge = [];
  for (const [sentence, route] of where) {
    if (accepted.has(norm(sentence))) continue;
    // Page furniture, not a claim: a copyright line, a skip link glued to a title.
    if (/skip to (main )?content|^\s*(©|\(c\)|copyright)|^\s*\d{4}\s+\S.*(pty|ltd|inc|llc|&)/i.test(sentence)) continue;
    // A sentence the client's own site already carries verbatim needs no checking at all.
    if (corpusNorm.includes(norm(sentence))) continue;
    const details = hardDetails(sentence), missing = details.filter((d) => !detailInCorpus(d, corpusNorm, corpusDigits));
    if (missing.length) findings.push({ kind: "unsourced-detail", route, sentence, details: missing.map((d) => `${d.text} (${d.kind})`), by: "code" });
    else toJudge.push({ sentence, route, hasDetail: details.length > 0 });
  }

  let judgement = "not run (TYPESAFE_API_KEY is not set; stage 1 ran in full)";
  if (key) {
    // Spend the budget where a false claim hides: sentences carrying a detail first, then the rest.
    const queue = [...toJudge.filter((t) => t.hasDetail), ...toJudge.filter((t) => !t.hasDetail)].slice(0, max);
    // Does a detail-free sentence assert anything checkable? One small request each.
    const judged = await pool(queue, 8, async (t) => {
      if (!t.hasDetail) {
        const a = await jev({ sentence: t.sentence }, { factual: { type: "noul", instructions: "`sentence` asserts a specific fact about this particular business that a customer could hold it to: a service offered, a material, a guarantee, a turnaround, a place served, a named person or a quotation.", criteria: { true: "A concrete, checkable claim about this business", false: "A slogan, a benefit, a general description, an instruction, a form label, navigation text or a question" } } }, key);
        if (a.factual.noul < 0.7) return null;
      }
      const ps = passagesFor(t.sentence, sources);
      if (!ps.length) return { ...t, support: 0, contra: 0, best: null };
      const rel = await Promise.all(ps.map((p) => jev({ claim: t.sentence, passage: p.text }, { r: { type: "choice", instructions: { question: "How does `passage` relate to `claim`?", focus: "Every number, name, place, brand and standard in the claim must appear in the passage for it to support the claim. Do not use outside knowledge." }, criteria: RELATION } }, key)));
      const support = Math.max(...rel.map((x) => x.r.probabilities.supports)), contra = Math.max(...rel.map((x) => x.r.probabilities.contradicts));
      const at = rel.findIndex((x) => x.r.probabilities.contradicts === contra);
      return { ...t, support, contra, best: contra >= 0.7 ? ps[at].name : ps[rel.findIndex((x) => x.r.probabilities.supports === support)].name };
    });
    let errors = 0;
    for (const j of judged) {
      if (!j) continue; if (j.error) { errors++; continue; }
      if (j.contra >= 0.7) findings.push({ kind: "contradicts-client", route: j.route, sentence: j.sentence, source: j.best, p: +j.contra.toFixed(2), by: "judgement" });
      else if (j.support < 0.3) findings.push({ kind: "not-stated-by-client", route: j.route, sentence: j.sentence, p: +j.support.toFixed(2), by: "judgement" });
    }
    judgement = `ran on ${queue.length} of ${toJudge.length} sentences (${MODEL})${errors ? `, ${errors} failed and were not judged` : ""}`;
  }
  return { sentences: where.size, sources: sources.length, judgement, findings };
}

if (invokedDirectly(import.meta.url)) {
  const argv = process.argv.slice(2), json = argv.includes("--json");
  const maxAt = argv.indexOf("--max"), max = maxAt >= 0 ? Number(argv[maxAt + 1]) : 120;
  const dir = resolve(argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--max") || ".");
  const refusal = pluginRootRefusal(dir);
  if (refusal) { console.error(`gate-claims: refused: ${refusal}. Name the site directory explicitly. NOT a pass.`); process.exit(2); }
  const r = await run({ dir, max });
  if (r.skipped) { console.error(`gate-claims: skipped (${r.skipped}). NOT a pass.`); process.exit(2); }
  mkdirSync(join(dir, ".palate"), { recursive: true });
  writeFileSync(join(dir, ".palate/claims-report.json"), JSON.stringify(r, null, 2) + "\n");
  if (json) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  console.log(`gate-claims: ${r.sentences} sentences on the built site, held against ${r.sources} client sources.`);
  console.log(`  judgement: ${r.judgement}`);
  const label = { "unsourced-detail": "DETAIL THE CLIENT NEVER PUBLISHES", "contradicts-client": "CONTRADICTS THE CLIENT'S OWN SITE", "not-stated-by-client": "NOT STATED BY THE CLIENT" };
  for (const k of Object.keys(label)) {
    const f = r.findings.filter((x) => x.kind === k); if (!f.length) continue;
    console.log(`\n  ${label[k]} (${f.length})`);
    for (const x of f) console.log(`    ${x.route}  "${x.sentence.slice(0, 150)}"${x.details ? `  <- ${x.details.join(", ")}` : ""}${x.source ? `  <- ${x.source}` : ""}`);
  }
  console.log(r.findings.length ? `\n  ${r.findings.length} to check with the client. Confirmed ones go in .palate/claims-ok.json. Advisory: this gate never blocks.` : "\n  nothing to check.");
  process.exit(0);
}
