import test from "node:test";
import assert from "node:assert/strict";
import { createAI } from "./ai.js";

const render = { LLM_PROVIDER: "openai", OPENAI_MODEL: "gpt-4o-mini", OPENAI_API_KEY: "test-key" };

test("OpenAI report uses GPT-6.3 Astra even on an existing 4o mini deployment", () => {
  const ai = createAI(render);
  const req = ai.report("상담 지시", "분석 입력");
  const body = JSON.parse(req.requestBody);
  assert.equal(ai.model, "gpt-6.3-astra");
  assert.equal(body.model, ai.model);
  assert.equal(req.url, "https://api.openai.com/v1/chat/completions");
  assert.equal(req.reqHeaders.Authorization, "Bearer test-key");
  assert.deepEqual(body.messages, [
    { role: "developer", content: "상담 지시" },
    { role: "user", content: "분석 입력" }
  ]);
  assert.equal(body.reasoning_effort, "medium");
  assert.equal(body.store, false);
  assert.equal(body.max_completion_tokens, 8192);
  for (const field of ["temperature", "top_p", "max_tokens", "response_format"]) {
    assert.ok(!Object.hasOwn(body, field));
  }
  assert.equal(req.parseText({ choices: [{ message: { content: "## 상담" } }] }), "## 상담");
  assert.equal(req.parseText({ choices: [] }), "");
});

test("insurance still uses a separate JSON request and the existing OpenAI model", () => {
  const ai = createAI(render);
  const body = JSON.parse(ai.match("JSON", "{}").requestBody);
  assert.equal(ai.insuranceModel, "gpt-4o-mini");
  assert.equal(body.model, ai.insuranceModel);
  assert.equal(body.temperature, 0);
  assert.equal(body.store, false);
  assert.equal(body.reasoning_effort, undefined);
  assert.equal(body.response_format.type, "json_object");
});

test("server settings can select a different report model independently of insurance", () => {
  const ai = createAI({ ...render, OPENAI_ANALYSIS_MODEL: "gpt-4o-mini", OPENAI_MODEL: "gpt-4o" });
  const body = JSON.parse(ai.report("test", "test").requestBody);
  assert.equal(body.model, "gpt-4o-mini");
  assert.equal(body.reasoning_effort, undefined);
  assert.equal(ai.insuranceModel, "gpt-4o");
  assert.equal(createAI({ LLM_PROVIDER: "openai" }).keyConfigured, false);
});

test("Gemini deployments keep their configured provider and JSON mode", () => {
  const ai = createAI({ GEMINI_MODEL: "gemini-test", GEMINI_API_KEY: "test" });
  assert.equal(ai.model, "gemini-test");
  assert.equal(ai.model, ai.insuranceModel);
  assert.equal(ai.keyConfigured, true);
  const req = ai.report("test", "test");
  assert.equal(req.parseText({ candidates: [{ content: { parts: [{ text: "report" }] } }] }), "report");
  assert.match(req.url, /gemini-test:generateContent/);
  assert.equal(JSON.parse(req.requestBody).generationConfig.responseMimeType, undefined);
  assert.equal(JSON.parse(ai.match("JSON", "{}").requestBody).generationConfig.responseMimeType, "application/json");
});
