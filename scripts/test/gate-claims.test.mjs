// gate-claims: stage 1 (code) is tested offline. Stage 2 (judgement) is tested with a stubbed
// fetch, so no test here touches the network or needs a key.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { run, hardDetails, detailInCorpus } from "../gate-claims.mjs";
import { norm, sentencesOf, visibleText } from "../lib/page-text.mjs";

// An invented business in an invented town, on a phone number reserved for fiction.
const CLIENT = "Kestrel Lane Joinery. Serving Wattlebrook for more than 30 years. The current owners took over in 2004. Each sliding door is fitted with a soft-close runner and comes in over 14 finishes. We offer 18mm plywood shelving to AS4024. Hours: Monday to Thursday: 8:30am - 5:00pm. Friday: 9:00am - 12:00pm. Call (02) 5550 0142.";
function site(pages, { reviews, ok } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "gate-claims-"));
  mkdirSync(join(dir, "dist"), { recursive: true }); mkdirSync(join(dir, ".palate/crawl-text"), { recursive: true });
  writeFileSync(join(dir, "package.json"), "{}"); writeFileSync(join(dir, ".palate/crawl-text/index.txt"), CLIENT);
  for (const [route, body] of Object.entries(pages)) { const d = join(dir, "dist", route); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "index.html"), `<html><body><main>${body}</main></body></html>`); }
  if (reviews) writeFileSync(join(dir, ".palate/google-reviews.json"), JSON.stringify(reviews));
  if (ok) writeFileSync(join(dir, ".palate/claims-ok.json"), JSON.stringify(ok));
  return dir;
}

test("page text keeps the footer, because hours and phone numbers live there", () => {
  const t = visibleText("<main><p>Doors.</p></main><footer><p>Open 8:30am to 5pm</p></footer><script>var x='hidden'</script>");
  assert.match(t, /8:30am to 5pm/); assert.doesNotMatch(t, /hidden/);
});

test("one time, however it is written", () => {
  assert.equal(norm("8:30am to 5pm"), norm("8:30 AM to 5:00pm"));
  assert.notEqual(norm("5pm"), norm("2pm"));
});

test("hard details: years, measures, ratings, standards, phones", () => {
  const kinds = (s) => hardDetails(s).map((d) => `${d.kind}:${d.text}`);
  assert.deepEqual(kinds("Established in 1987 with 32mm boards to AS 2207"), ["year:1987", "measure:32mm", "standard:AS 2207"]);
  assert.deepEqual(kinds("Rated 4.9 stars on Google"), ["rating:4.9"]);
  assert.deepEqual(kinds("A door that lasts and looks the part"), []);
});

test("a detail is matched across formatting, and phones by digits", () => {
  const c = norm(CLIENT), d = CLIENT.replace(/\D/g, "");
  assert.ok(detailInCorpus({ kind: "standard", text: "AS 4024" }, c, d));
  assert.ok(detailInCorpus({ kind: "measure", text: "18 mm" }, c, d));
  assert.ok(detailInCorpus({ kind: "phone", text: "02 5550 0142" }, c, d));
  assert.ok(!detailInCorpus({ kind: "year", text: "1987" }, c, d));
});

test("STAGE 1, no key: the invented year, spec and standard are reported, the true ones are not", async () => {
  const dir = site({ "": "<h1>Sliding doors, made in Wattlebrook since 1987</h1><p>Every door uses 304 stainless hinges as standard.</p><p>Built-in shelving in 18mm plywood to AS4024.</p><p>The current owners took over in 2004 and still run it.</p>" });
  const r = await run({ dir, key: "" });
  assert.match(r.judgement, /not run/);
  const flagged = r.findings.map((f) => f.details.join("|"));
  assert.ok(flagged.some((d) => d.includes("1987")), "1987 appears on no client page");
  assert.ok(flagged.some((d) => d.includes("304")), "304 appears on no client page");
  assert.ok(!r.findings.some((f) => /AS4024|18mm|2004/.test(f.sentence)), "sourced details must not be reported");
  assert.ok(r.findings.every((f) => f.by === "code"));
});

test("a sentence the owner confirmed is not reported again", async () => {
  const s = "Sliding doors, made in Wattlebrook since 1987";
  const dir = site({ "": `<h1>${s}</h1>` }, { ok: [s] });
  assert.equal((await run({ dir, key: "" })).findings.length, 0);
});

test("no client text is a skip, never a pass", async () => {
  const dir = mkdtempSync(join(tmpdir(), "gate-claims-")); mkdirSync(join(dir, "dist")); writeFileSync(join(dir, "dist/index.html"), "<p>Hello there, this is a page.</p>");
  assert.match((await run({ dir, key: "" })).skipped, /no client page text/);
});

test("STAGE 2, stubbed: any contradicting passage wins over a supporting one", async () => {
  const dir = site({ "": "<p>Each sash window is fitted with a soft-close runner.</p><p>Drag the handle to compare the finishes.</p>" });
  const real = globalThis.fetch; let calls = 0;
  globalThis.fetch = async (_url, init) => {
    calls++; const q = JSON.parse(init.body).questions;
    const answers = q.factual ? { factual: { noul: /soft-close/.test(JSON.parse(init.body).state.sentence) ? 0.95 : 0.05 } } : { r: { choice: "contradicts", probabilities: { supports: 0.9, contradicts: 0.97, says_nothing: 0.01 } } };
    return { ok: true, status: 200, json: async () => ({ answers }) };
  };
  try {
    const r = await run({ dir, key: "test-key" });
    assert.equal(r.findings.length, 1, "the UI instruction is not a claim; the runner sentence is");
    assert.equal(r.findings[0].kind, "contradicts-client");
    assert.ok(calls >= 2);
  } finally { globalThis.fetch = real; }
});

test("STAGE 2, stubbed: a claim no client passage even mentions is reported as not stated", async () => {
  const dir = site({ "": "<p>We install full commercial kitchens across the region.</p>" });
  const real = globalThis.fetch; globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ answers: { factual: { noul: 0.95 } } }) });
  try { const r = await run({ dir, key: "k" }); assert.equal(r.findings[0].kind, "not-stated-by-client"); } finally { globalThis.fetch = real; }
});

test("STAGE 2, stubbed: an API failure is counted, not reported as a finding or a pass", async () => {
  const dir = site({ "": "<p>We install full commercial kitchens across the region.</p>" });
  const real = globalThis.fetch; globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({}) });
  try { const r = await run({ dir, key: "bad" }); assert.equal(r.findings.length, 0); assert.match(r.judgement, /1 failed and were not judged/); } finally { globalThis.fetch = real; }
});

test("sentencesOf drops fragments and repeats", () => {
  const s = sentencesOf("<p>Hi.</p><p>We build sliding doors in Wattlebrook.</p><p>We build sliding doors in Wattlebrook.</p>");
  assert.deepEqual(s, ["We build sliding doors in Wattlebrook"]);
});
