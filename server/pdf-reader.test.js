import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { combinePages, readLevel, readReport, ReportError } from "../public/pdf-reader.mjs";

// Use the app's actual panel definitions. No reports or patient data in fixtures.
const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const config = runInNewContext(script + `
  ({ MALE: MALE_GENE_DATABASE, FEMALE: FEMALE_GENE_DATABASE, tables: reportTables, methylationIds, methylationCodes })
`, { window: {}, navigator: {}, document: { readyState: "loading", addEventListener() {} } });

function synthetic(mode) {
  return Object.entries(config.tables[mode]).map(([name, ids], index) => ({
    number: index + 1,
    form: { name, modes: ["MALE", "FEMALE"].filter(m => String(config.tables[m][name]) === String(ids)) },
    rows: [
      ...ids.map(id => ({ id, level: id === "APOE" ? "E2E3" : "HETERO" })),
      { id: "P16M", level: "CG" }, { id: "RASSF1A", level: "TG" }
    ]
  }));
}

for (const [mode, focus, other, size] of [["MALE", "P21", "P53", 47], ["FEMALE", "P53", "P21", 48]]) {
  test(mode + " imports unique panel keys regardless of page order", () => {
    const pages = synthetic(mode).reverse();
    const result = combinePages(pages, config);
    assert.equal(result.mode, mode);
    assert.equal(result.incomplete, false);
    assert.equal(Object.keys(result.levels).length, size);
    assert.equal(result.levels[focus], "HETERO");
    assert.equal(result.levels.TP53, "HETERO");
    assert.equal(result.levels[other], undefined);
    assert.equal(result.levels.P16M, "CG");
    assert.equal(result.levels.RASSF1A, "TG");
    assert.ok(result.items.find(i => i.id === "TP53").pages.length > 1);
  });

  test(mode + " requires an unambiguous highlight and the exact printed code", () => {
    for (const gene of config[mode]) {
      assert.equal(readLevel(gene, null, ""), null);
      assert.equal(readLevel(gene, "right", ""), null);
      assert.equal(readLevel(gene, "right", "??"), null);
      for (const [key, { count, genotype }] of Object.entries(gene.levels)) {
        const side = count ? "right" : "left";
        const printed = count ? genotype : "";
        const exact = gene.id === "APOE" ? genotype : undefined;
        assert.equal(readLevel(gene, side, printed, exact), key);
        assert.equal(readLevel(gene, count ? "left" : "right", printed, exact), null);
      }
    }
  });
}

test("APOE normal group is insufficient, and the top result must agree with a variant", () => {
  const gene = config.MALE.find(g => g.id === "APOE");
  assert.equal(readLevel(gene, "left", ""), null);
  assert.equal(readLevel(gene, "right", "E3E4", "E2E4"), null);
  assert.equal(readLevel(gene, "left", "", "E4E4"), null);
  assert.equal(readLevel(gene, "left", "", "E1E1"), null);
});

test("conflicting, invalid or missing values do not become normal", () => {
  const pages = synthetic("FEMALE");
  const page = pages[0];
  page.scanned = true;
  page.rows.find(row => row.id === "TP53").level = "HOMO";
  page.rows.find(row => row.id === "P16M").level = "TG";
  for (const p of pages) {
    p.rows = p.rows.filter(row => row.id !== "PGR");
    p.rows.forEach(row => {
      if (row.id === "RASSF1A") row.level = "NORMAL";
      if (row.id === "P53") row.level = null;
    });
  }
  const result = combinePages(pages, config);
  assert.equal(result.incomplete, true);
  assert.equal(result.scanned, true);
  for (const id of ["TP53", "P16M", "RASSF1A", "P53", "PGR"]) {
    assert.equal(result.levels[id], undefined);
    assert.ok(result.items.find(item => item.id === id).issue);
  }
});

test("requires one consistent report type and rejects duplicated pages", () => {
  const m = synthetic("MALE"), f = synthetic("FEMALE");
  const shared = m.find(page => page.form.name === "치매");
  for (const pages of [[], [shared], [m[0], m[0]], [m[0], f[1]]]) {
    assert.throws(() => combinePages(pages, config), ReportError);
  }
  assert.throws(() => combinePages(m, config, "FEMALE"), ReportError);
  const partial = combinePages([shared], config, "MALE");
  assert.equal(partial.incomplete, true);
  assert.equal(partial.levels.P21, undefined);
});

test("rejects large files and non-PDF input before loading the renderer", async () => {
  await assert.rejects(readReport({ size: 40 * 1024 * 1024 + 1 }, config), /40MB/);
  await assert.rejects(readReport(new Blob(["invalid file"]), config), ReportError);
});
