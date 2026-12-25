import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { createCatalog, createInsuranceRouter } from "./insurance.js";
import { matchInsurance } from "./insurance-match.js";
import { plans } from "./insurance-plans.js";
import { listedId } from "./insurance-sources.js";
import coverages from "../public/insurance-coverages.js";

// Official response shapes, with invented company names and rates for these tests.
function response(item, page, total = item.length) {
  return Response.json({ response: { header: { resultCode: "00" }, body: {
    totalCount: total, pageNo: page, items: { item }
  } } });
}
const time = Date.parse("2026-11-23T05:00:00Z");
function fixture(url) {
  const p = url.searchParams;
  const page = Number(p.get("pageNo"));
  if (p.has("regnNm")) {
    assert.equal(p.get("ServiceKey"), "test/key+");
    const sector = p.get("regnNm");
    assert.ok(["생보", "손보"].includes(sector));
    return Response.json({ getProductList202607: { header: { resultCode: "00" }, pageNo: page, totalCount: 2,
      item: [{ fncIstNm: "가상" + sector, prdNm: "테스트 상품", regDate: "20260101", prdPttn: "보험", prdSalDscnDt: page === 1 ? "" : "20261020" }] } });
  }
  assert.equal(p.get("serviceKey"), "test/key+");
  assert.ok(p.get("endBasDt") >= "20261123");
  const item = { cmpyNm: "가상손해보험", cmpyCd: "dummy", prdNm: "가상 실손", ptrn: "테스트",
    basDt: "20261031", age: "40", mog: "입원", mlInsRt: "1,234", fmlInsRt: "" };
  if (page === 1) return response([{ ...item, basDt: "20260930" }, { ...item, cmpyNm: "다른회사", basDt: "20260506" }], page, 4);
  return response([item, { ...item, basDt: "20260801" }], page, 4);
}

test("collects both insurance sectors and keeps the most recent published medical conditions", async () => {
  const catalog = createCatalog({ key: "test/key+", clock: () => time, fetcher: fixture });
  await catalog.refresh();
  assert.equal(catalog.state.kdic.status, "ready");
  assert.equal(catalog.state.kdic.products.length, 4);
  assert.equal(new Set(catalog.state.kdic.products.map(p => p.id)).size, 4);
  assert.equal(catalog.state.medical.products.length, 2);
  assert.equal(catalog.state.medical.products[0].asOf, "2026-10-31");
  assert.equal(catalog.state.medical.products[1].asOf, "2026-05-06");
  assert.deepEqual(catalog.state.medical.products[0].rates[0], { coverage: "입원", age: "40", male: 1234, female: null });
});

test("an incomplete refresh preserves the prior collection and retries after the cooldown", async () => {
  let now = time, fail = false, calls = 0;
  const catalog = createCatalog({ key: "test/key+", clock: () => now, fetcher: url => {
    calls++;
    if (fail && url.searchParams.has("regnNm") && url.searchParams.get("pageNo") === "2") return response([], 2, 2);
    return fixture(url);
  } });
  await Promise.all([catalog.refresh(), catalog.refresh()]);
  assert.equal(calls, 6);
  const previous = catalog.state.kdic.products;
  now += 86400000;
  fail = true;
  await catalog.refresh();
  assert.equal(catalog.state.kdic.products, previous);
  assert.equal(catalog.state.kdic.status, "error");
  assert.equal(catalog.state.medical.status, "ready");
  const count = calls;
  await catalog.refresh();
  assert.equal(calls, count);
  fail = false;
  now += 31 * 60000;
  await catalog.refresh();
  assert.equal(catalog.state.kdic.status, "ready");
});

test("only reviewed disclosures link to rider plans, and stopped versions have no link", async t => {
  const catalog = createCatalog({});
  const reviewed = { id: "677279e22f8cbb0d95594819e268a28e", name: "다이렉트 실손의료비보험2605(CM)" };
  catalog.state.medical.products = [reviewed, { ...reviewed, id: "another-version" }];
  const app = express();
  app.use(createInsuranceRouter(catalog, async () => ({ ok: true })));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const read = path => fetch("http://127.0.0.1:" + server.address().port + path).then(r => r.json());
  const { plans } = await read("/plans");
  const { planId } = await read("/products/" + reviewed.id);
  assert.equal(plans.find(p => p.id === planId).insurer, "DB손해보험");
  assert.equal((await read("/products/another-version")).planId, null);
  catalog.state.medical.products = [{ ...reviewed, stopped: "2026-11-01" }];
  assert.ok(!(await read("/plans")).plans.some(p => p.id === planId));
  assert.equal((await read("/products/" + reviewed.id)).planId, null);
});

test("missing key exposes an unconfigured state without contacting an upstream service", async () => {
  const catalog = createCatalog({ fetcher: () => assert.fail("unexpected fetch") });
  await catalog.refresh();
  assert.equal(catalog.state.kdic.status, "unconfigured");
  assert.equal(catalog.state.medical.fetchedAt, null);
});

test("customer coverage search uses the disclosed rate rows, including after refresh", async t => {
  const catalog = createCatalog({});
  const medical = catalog.state.medical;
  const product = { id: "1", insurer: "예시", name: "질병급여", rates: [{ coverage: "상해급여" }] };
  medical.products = [product];
  const app = express();
  app.use(createInsuranceRouter(catalog, async () => ({ ok: true })));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const search = coverage => fetch("http://127.0.0.1:" + server.address().port
    + "/products?" + new URLSearchParams({ source: "medical", coverage })).then(r => r.json());
  assert.equal((await search("질병급여")).total, 0);
  assert.deepEqual((await search("상해급여")).coverages, ["상해급여"]);
  medical.products = [{ ...product, rates: [{ coverage: "질병급여" }] }];
  assert.equal((await search("상해급여")).total, 0);
  assert.equal((await search("질병급여")).total, 1);
});

const request = {
  needs: ["medical", "cancer_general", "cancer_direct"],
  priority: "cancer_general",
  products: [
    { company: 0, base: ["medical"], riders: ["cancer_direct"], reviewed: [] },
    { company: 0, base: ["cancer_general"], riders: [], reviewed: [] },
    { company: 0, base: [], riders: [], reviewed: ["cancer_general"] },
    { company: 1, base: ["medical"], riders: [], reviewed: [] }
  ]
};
const validPicks = [
  { id: 2, focus: "cancer_general", check: "start" },
  { id: 3, focus: "medical", check: "limit" }
];

test("AI selects a representative per insurer, keeping all alternatives and only known facts", async () => {
  let input;
  const answer = await matchInsurance(request, async (_, prompt) => {
    input = JSON.parse(prompt);
    return JSON.stringify({ picks: validPicks, text: "unverified claims" });
  });
  assert.equal(input.needs.medical, "실손의료비");
  assert.deepEqual(input.products[2], { id: 2, ...request.products[2] });
  assert.equal(answer.mode, "ai");
  assert.deepEqual(answer.groups.map(g => g.ids), [[2, 1, 0], [3]]);
  assert.equal(answer.groups[0].focus, "cancer_general");
  assert.match(answer.groups[0].question, /감액/);
  assert.doesNotMatch(JSON.stringify(answer), /unverified claims/);
});

test("invalid picks, mismatched coverage, missing insurers and provider errors fall back to rules", async () => {
  const fallback = await matchInsurance(request);
  assert.equal(fallback.reason, "unconfigured");
  assert.deepEqual(fallback.groups, [{ ids: [1, 2, 0] }, { ids: [3] }]);
  const [first, second] = validPicks;
  for (const picks of [
    [first], [first, first], [{ ...first, id: 22 }, second],
    [{ ...first, id: 0, focus: "medical" }, second],
    [{ ...first, focus: "medical" }, second], [{ ...first, check: "rider" }, second],
    [{ ...first, check: "not allowed" }, second]
  ]) {
    const result = await matchInsurance(request, async () => JSON.stringify({ picks }));
    assert.equal(result.mode, "rules");
    assert.deepEqual(result.groups, fallback.groups);
  }
  for (const choose of [async () => "invalid", async () => { throw Error("timeout"); }]) {
    const result = await matchInsurance(request, choose);
    assert.equal(result.mode, "rules");
    assert.deepEqual(result.groups, fallback.groups);
  }
});

test("insurance matching rejects customer data, unknown fields and unrequested coverages before calling AI", async () => {
  const p = request.products[0];
  const reject = async body => {
    const result = await matchInsurance(body, () => assert.fail("unexpected call"));
    assert.equal(result, null);
  };
  for (const invalid of [null, { ...request, gene_states: {} }, { ...request, prompt: "free text" },
    { ...request, priority: "liver" }, { ...request, needs: ["medical", "__proto__"] },
    { ...request, products: Array(201).fill(p) }]) await reject(invalid);
  for (const extra of [{ name: "private" }, { note: "private" }, { company: "name" },
    { base: ["medical", "medical"] }, { reviewed: ["liver"] }, { riders: ["medical"] }]) {
    await reject({ ...request, products: [{ ...p, ...extra }] });
  }
});

test("matching route requires authentication and never caches results", async t => {
  const app = express();
  app.use(express.json());
  app.use(createInsuranceRouter(createCatalog({}), async req => ({ ok: req.headers.authorization === "Bearer test" }),
    async () => JSON.stringify({ picks: validPicks })));
  const server = await new Promise(resolve => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  const post = (body, authorization) => fetch("http://127.0.0.1:" + server.address().port + "/match", {
    method: "POST", headers: { "content-type": "application/json", authorization }, body: JSON.stringify(body)
  });
  assert.equal((await post(request, "")).status, 401);
  assert.equal((await post({ ...request, name: "client" }, "Bearer test")).status, 400);
  const res = await post(request, "Bearer test");
  assert.equal(res.headers.get("cache-control"), "no-store");
  assert.equal((await res.json()).mode, "ai");
});

test("catalog references use known codes and keep rider-only covers separate", async () => {
  for (const p of plans) {
    const keys = [...p.covers, ...(p.optionalCovers || []), ...p.options.flatMap(o => o.covers)];
    assert.ok(keys.length);
    assert.ok(keys.every(k => Object.hasOwn(coverages, k)));
    assert.equal(new Set(keys).size, keys.length);
  }
  const catalog = createCatalog({ key: "test/key+", clock: () => time, fetcher: fixture });
  await catalog.refresh();
  const products = catalog.state.kdic.products;
  const stopped = products.find(p => p.stopped);
  const listed = products.find(p => !p.stopped && p.insurer === stopped.insurer);
  assert.notEqual(stopped.id, listed.id);
  assert.equal(listedId(stopped), listed.id);
});


test("published comparison catalog covers all lines with unique product versions and insurer sources", () => {
  const hosts = new Map([
    ["KB손해보험", "www.kbinsure.co.kr"], ["현대해상", "direct.hi.co.kr"],
    ["라이나손해보험", "www.chubb.com"], ["교보라이프플래닛생명", "www.lifeplanet.co.kr"],
    ["NH농협생명", "www.nhlife.co.kr"]
  ]);
  assert.equal(new Set(plans.map(p => p.id)).size, plans.length);
  assert.equal(new Set(plans.map(p => [p.insurer, p.name, p.version].join("|"))).size, plans.length);
  for (const [company, host] of hosts) {
    const products = plans.filter(p => p.insurer === company);
    assert.ok(products.length, company);
    for (const p of products) {
      assert.equal(new URL(p.url).origin, "https://" + host);
      assert.match(p.checked, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(p.base && p.version && p.name);
      assert.ok(["생명보험", "손해보험", "제3보험"].includes(p.line));
      assert.equal(new Set(p.options.map(o => o.id)).size, p.options.length);
      assert.ok(p.options.every(o => o.condition && o.names.length));
    }
  }
  for (const line of ["손해보험", "생명보험", "제3보험"]) {
    assert.ok(new Set(plans.filter(p => p.line === line).map(p => p.insurer)).size >= 2);
  }
});

test("compulsory and linked coverages cannot be detached and illustrative riders are not selectable", () => {
  const get = id => plans.find(p => p.id === id);
  const cancer = get("nh-1064");
  assert.equal(cancer.bundled, true);
  assert.deepEqual(cancer.covers, ["cancer_minor"]);
  const targeted = cancer.options.find(o => o.covers.includes("cancer_targeted"));
  assert.match(targeted.names[0], /플러스항암방사선/);
  assert.match(targeted.names[1], /표적항암약물/);
  const medical = get("nh-1178");
  assert.equal(medical.bundled, true);
  assert.deepEqual(medical.covers, ["medical", "medical_severe", "medical_other"]);
  assert.equal(medical.options.length, 0);
  const heart = get("planet-heart");
  assert.deepEqual(heart.optionalCovers, ["cerebro", "cardiac"]);
  assert.equal(heart.options.length, 0);
  assert.ok(!get("nh-1218").covers.includes("cardiac"));
});
