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
    // The supplied rs number is for a different indication than this P53 row.
    assert.doesNotMatch(prompt(), /rs1042522/);
    if (mode === "FEMALE") assert.match(prompt(), /P53은 자궁암/);
    const spaced = app.parseBatchInput("P21 A A\nP53 T T\nTP53 G T");
    assert.deepEqual([...spaced.skipped], [other]);
    assert.ok(prompt().includes(focus + " : " + codes[2]));
    assert.ok(prompt().includes("TP53 : GT"));
    assert.equal(app.parseBatchInput(focus + (mode === "MALE" ? ":TT" : ":AA")).count, 0);
    assert.ok(prompt().includes(focus + " : " + codes[2]));

    elements["opt-mutation-only"].checked = false;
    app.applyPreset(null);
    assert.ok(!prompt().includes(focus + " : "));
    app.parseBatchInput(focus + ":" + codes[0]);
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

// Distinct markers in the order of first appearance in the two reports. No patient values.
const sourcePanels = {
  MALE: "IL-1B:CT IL-1RN:LS IL-17A:GA CDH1:GA MLH1:AG TP53:GT APC2:TC GSTP:+- APC:AG K-RAS:GA CYP1A1:TC GSTM1:+- EGFR:CA PRB:AG PTEN:GA CYP2E1:SL hMSH2:CT ADIPOQ:GC MTHFR1:CT TNF:GA HFE:GA BRCA2:GC ABO:TC ATM:GA BRAF:TA FOXE1:GA NKX2-1:CT FLT-3:AG P21:SA DAB2IP:AG CYP1B1:GA EHBP1:CT APOE:E ACE:ID NOS3:TC PHACTR1:AG AP3D2-DOT2L:AC PLCL2:AG HDAC9:GA PITX2:TC FABP2:GA SLC30A8:CT KCNQ1:CA AGT:TC UMOD:AG",
  FEMALE: "IL-1B:CT IL-1RN:LS IL-17A:GA CDH1:GA MLH1:AG TP53:GT APC2:TC ERBB2:AG K-RAS:GA APC:AG GSTP:+- CYP1A1:TC GSTM1:+- EGFR:CA PRB:AG PTEN:GA CYP2E1:SL hMSH2:CT ADIPOQ:GC MTHFR1:CT ESR:GT TNF:GA HFE:GA BRCA2:GC ABO:TC ATM:GA BRCA1:CT BRAF:TA PGR:CA P53:GT FOXE1:GA NKX2-1:CT FLT-3:AG APOE:E ACE:ID NOS3:TC PHACTR1:AG AP3D2-DOT2L:AC PLCL2:AG HDAC9:GA PITX2:TC FABP2:GA SLC30A8:CT KCNQ1:CA AGT:TC UMOD:AG"
};

for (const [mode, panel] of Object.entries(sourcePanels)) {
  test(mode + " matches every report row, allele pair and supported combination", () => {
    const { app, elements, prompt } = workspace();
    app.setGenderMode(mode);
    elements["opt-mutation-only"].checked = false;
    const genes = app.getActiveDB();
    const reference = panel.split(" ").map(pair => pair.split(":"));
    assert.deepEqual(Array.from(genes, g => g.id), reference.map(([id]) => id));
    for (const [index, [id, [a, b]]] of reference.entries()) {
      const codes = id === "APOE" ? ["E2E2", "E2E3", "E3E3", "E2E4", "E3E4", "E4E4"] : [a + a, a + b, b + b];
      assert.deepEqual(Object.values(genes[index].levels).map(l => l.genotype), codes);
      for (const code of codes) {
        app.applyPreset(null);
        assert.equal(app.parseBatchInput(id + " : " + code).count, 1, id + " " + code);
        assert.ok(prompt().includes(id + " : " + code + " ("), id + " " + code);
        assert.equal(app.countMutations(), Number(id === "APOE" ? code.includes("E4") : code !== codes[0]));
      }
    }
    for (const id of ["P16M", "RASSF1A"]) {
      for (const code of ["TG", "CG"]) {
        app.applyPreset(null);
        assert.equal(app.parseBatchInput(id + ": " + code).count, 1);
        assert.equal(app.countMutations(), 0);
        assert.ok(prompt().includes(id + " : " + code + " (메틸화)"));
      }
    }
  });
}

test("batch input preserves distinct genotypes and rejects conflicting or ambiguous table values", () => {
  const { app, elements, prompt } = workspace();
  app.setGenderMode("MALE");
  elements["opt-mutation-only"].checked = false;
  const ok = app.parseBatchInput("APOE ε4 / ε3\nIL-1RN S L\nGSTM1 - -\nGSTP + -\nACE D/I\nP16M TG\nRASSF1A CG");
  assert.equal(ok.count, 7);
  for (const pair of ["APOE : E3E4", "IL-1RN : LS", "GSTM1 : --", "GSTP : +-", "ACE : ID"]) assert.ok(prompt().includes(pair));
  assert.match(prompt(), /고지혈증 rs4293258 .*알츠하이머병 rs7412/);
  const original = prompt();
  const bad = app.parseBatchInput("APOE E2E3/E4\nP16M TG CG\nACE II\nACE DD\nBRCA1 CT\nRASSF1A GT\nTP53 G/T G TT");
  assert.equal(bad.count, 0);
  assert.equal(bad.skipped.length, 6);
  assert.equal(prompt(), original);
});

test("records restore exact APOE and methylation values without inventing older results", () => {
  const { app, elements, prompt } = workspace();
  elements["opt-mutation-only"] = { checked: false };
  app.openRecord({ gene_states: { _mode: "FEMALE", APOE: "E2E2", P16M: "TG", RASSF1A: "CG" } });
  assert.match(prompt(), /^APOE : E2E2 /m);
  assert.match(prompt(), /^P16M : TG /m);
  assert.match(prompt(), /^RASSF1A : CG /m);
  assert.equal(app.countMutations(), 0);
  elements["opt-mutation-only"].checked = true;
  app.updatePrompt();
  assert.doesNotMatch(prompt(), /^APOE :/m);
  assert.match(prompt(), /^RASSF1A : CG /m);
  elements["opt-mutation-only"].checked = false;
  for (const value of ["NORMAL", "HETERO"]) {
    app.openRecord({ gene_states: { _mode: "MALE", APOE: value } });
    assert.doesNotMatch(prompt(), /^(APOE|P16M|RASSF1A) :/m);
    assert.equal(elements["legacy-apoe"].hidden, false);
  }
  app.openRecord({ gene_states: { _mode: "MALE", APOE: "HOMO" } });
  assert.match(prompt(), /^APOE : E4E4 /m);
  app.setGenderMode("FEMALE");
  assert.doesNotMatch(prompt(), /^(APOE|P16M|RASSF1A) :/m);
  assert.equal(app.countMutations(), 0);
});

test("disease sections match all 227 variant rows and keep indication-specific references separate", () => {
  const { app, search } = workspace();
  for (const [mode, pages, rows] of [["MALE", 16, 101], ["FEMALE", 18, 126]]) {
    app.setGenderMode(mode);
    const sections = app.getActiveDB().flatMap(gene => {
      const labels = app.reportSections(gene.id);
      assert.ok(labels.length);
      return labels;
    });
    assert.equal(sections.length, rows);
    assert.equal(new Set(sections).size, pages);
    assert.deepEqual(search("메틸화"), []);
    assert.deepEqual(search("치매"), ["APOE"]);
    assert.equal(search("전립선암").includes("P21"), mode === "MALE");
    assert.equal(search("자궁암").includes("P53"), mode === "FEMALE");
    assert.ok(!search("유방암").includes("P53"));
  }
});
