import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

// Exercise the actual panel and prompt code without signing in or sending results.
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const script = new Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);

function workspace() {
  const elements = {};
  const document = {
    readyState: "loading", addEventListener() {},
    querySelector: () => ({ click() {} }), querySelectorAll: () => [],
    getElementById(id) {
      if (id === "gene-cards-container" || id === "preset-button-group") return null;
      return elements[id] ??= {
        value: "", checked: true, dataset: {}, classList: { add() {} }, setAttribute() {}
      };
    }
  };
  const app = { document, window: {}, navigator: {} };
  script.runInNewContext(app);
  const search = term => Array.from(app.getActiveDB().filter(g => app.matchesGeneSearch(g, term)), g => g.id);
  return { app, elements, search, prompt: () => elements["prompt-output"].value };
}

for (const [mode, focus, other, codes, size] of [
  ["MALE", "P21", "P53", ["SS", "SA", "AA"], 45],
  ["FEMALE", "P53", "P21", ["GG", "GT", "TT"], 46]
]) {
  test(mode + " uses the correct marker and keeps TP53 separate", () => {
    const { app, search, elements, prompt } = workspace();
    app.setGenderMode(mode);
    const db = app.getActiveDB();
    assert.equal(db.length, size);
    assert.equal(new Set(db.map(g => g.id)).size, size);
    assert.deepEqual(search(focus.toLowerCase()), [focus]);
    assert.deepEqual(search(other.toLowerCase()), []);
    assert.deepEqual(search("tp53"), ["TP53"]);
    assert.deepEqual(search("rs1042522"), mode === "MALE" ? [] : ["P53"]);
    assert.deepEqual(Object.values(db.find(g => g.id === focus).levels).map(l => l.genotype), codes);
    assert.ok(elements["gene-search-input"].placeholder.includes(focus));
    assert.ok(elements["batch-input"].placeholder.includes(focus + " : " + codes[1]));

    const result = app.parseBatchInput("P-21:S/A P53:G/T\nTP53:TT");
    assert.equal(result.count, 2);
    assert.deepEqual([...result.skipped], [other]);
    assert.ok(prompt().includes(focus + " : " + codes[1]));
    assert.ok(prompt().includes("TP53 : TT"));
    assert.doesNotMatch(prompt(), new RegExp("\\b" + other + "\\b"));
    assert.equal(prompt().includes("rs1042522"), mode === "FEMALE");
    const spaced = app.parseBatchInput("P21 A A\nP53 T T\nTP53 G T");
    assert.deepEqual([...spaced.skipped], [other]);
    assert.ok(prompt().includes(focus + " : " + codes[2]));
    assert.ok(prompt().includes("TP53 : GT"));
    assert.equal(app.parseBatchInput(focus + (mode === "MALE" ? ":TT" : ":AA")).count, 0);
    assert.ok(prompt().includes(focus + " : " + codes[2]));

    elements["opt-mutation-only"].checked = false;
    app.applyPreset(null);
    assert.ok(prompt().includes(focus + " : " + codes[0]));
    assert.doesNotMatch(prompt(), new RegExp("\\b" + other + "\\b"));
  });
}

test("mode changes, presets and restored records do not transpose test results", () => {
  const { app, prompt } = workspace();
  app.setGenderMode("FEMALE");
  app.applyPreset("female_cancer");
  assert.match(prompt(), /^P53 : TT/m);
  app.setGenderMode("MALE");
  assert.doesNotMatch(prompt(), /^(TP53|P53|P21) :/m);
  app.applyPreset("male_prostate");
  assert.match(prompt(), /^P21 : SA/m);
  assert.doesNotMatch(prompt(), /\bP53\b|rs1042522/);

  app.openRecord({ gene_states: { _mode: "FEMALE", P53: "HETERO", P21: "HOMO" } });
  assert.match(prompt(), /^P53 : GT/m);
  assert.doesNotMatch(prompt(), /\bP21\b/);
  app.openRecord({ gene_states: { _mode: "MALE", TP53: "HETERO", P53: "HOMO" } });
  assert.match(prompt(), /^TP53 : GT/m);
  assert.doesNotMatch(prompt(), /\bP53\b|\bP21\b|rs1042522/);
  app.openRecord({ gene_states: { P21: "HOMO" } });
  assert.match(prompt(), /^P21 : AA/m);
});
