// 유전자 분석 플랫폼 백엔드 및 PWA 정적 호스팅
import express from "express";
import { mountMembers } from "./members.js";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createAI, ASTRA_MODEL } from "./ai.js";
import { mountInsurance } from "./insurance.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

const PORT = process.env.PORT || 3000;
const ai = createAI(process.env);
const USE_OPENAI = ai.provider === "openai";
const PROVIDER_LABEL = USE_OPENAI ? "OpenAI" : "Gemini";

// ── 시스템 지시문: 상담 리포트 품질을 일관되게 고정 ──────────────
const SYSTEM_INSTRUCTION = `당신은 유전자 검사 결과를 일반인이 이해하기 쉽게 설명하는 '전문 유전 건강 상담 어시스턴트'입니다.
보험·건강 상담사가 고객에게 설명하는 자리에서 쓰는 리포트를 작성합니다.

[작성 원칙]
1. 반드시 한국어로, 신뢰감 있고 따뜻한 전문가 어조로 작성합니다.
2. 유전자 검사는 '확진'이 아니라 '발병 감수성(위험도)'임을 전제로 하고, 단정적 진단·공포 조성 표현은 피합니다.
3. 요청된 표는 반드시 GitHub 마크다운 표(| 머리글 | ... | 와 |---| 구분선)로 작성합니다. 표 안 문장은 간결하게.
4. 제공된 유전자·유전자형 데이터에만 근거해 설명하고, 없는 수치나 과장된 효능을 지어내지 않습니다. 검사 항목명은 입력 표기를 그대로 사용합니다. 남녀 공통 항목 TP53은 약칭으로 바꾸지 않고, 다른 항목과 결과나 rs 번호를 합치지 않습니다.
5. 미입력 항목은 정상으로 추정하지 않습니다. 이형접합과 동형접합의 차이를 설명하되 접합 상태만으로 위험도를 단정하지 않습니다. APOE는 입력한 두 대립유전자를 그대로 쓰고 E4 개수와 일치시킵니다. 메틸화 검사 TG와 CG는 별도 표기이며 접합형이나 변이 수로 해석하지 않습니다.
6. 영양제·생활습관은 타깃 유전자와 작용 기전을 함께 적어 근거를 보여줍니다.
7. 유전정보로 특정 보험 상품이나 가입 조건을 추천하지 않습니다. 보장 확인을 요청받으면 고객이 직접 담보를 선택해 별도의 ‘보험사별 AI 상품 매칭’에서 비교하는 방법만 안내합니다.
8. 리포트 맨 끝에 한 줄로 다음 고지를 넣습니다:
   "※ 본 리포트는 의학적 진단이 아닌 건강관리 참고용이며, 정확한 진단·치료는 의료기관 상담이 필요합니다."
9. 섹션 제목은 ## 또는 ### 로, 핵심어는 굵게 강조해 가독성을 높입니다.`;

// 회원 승인과 세션 확인을 통과해야 화면과 모든 업무 API를 사용할 수 있습니다.
const directory = path.join(__dirname, "..", "public");
mountMembers(app, { directory });
mountInsurance(app, req => ({ ok: req.member?.status === "approved" }), ai.keyConfigured ? chooseInsurance : null);

// 상품 매칭은 별도 지시문과 구조화된 입력만 사용합니다. 실패 시 조건 비교로 전환합니다.
async function chooseInsurance(instruction, prompt) {
  const { url, reqHeaders, requestBody, parseText } = ai.match(instruction, prompt);
  const response = await fetch(url, {
    method: "POST", headers: reqHeaders, body: requestBody, signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("보험 매칭 응답 오류");
  return parseText(await response.json());
}

// 헬스 체크
app.get("/api/health", (req, res) => {
  res.set("Cache-Control", "no-store").json({
    ok: true, provider: ai.provider, model: ai.model, insuranceModel: ai.insuranceModel,
    keyConfigured: ai.keyConfigured, authEnabled: true
  });
});

// 유전자 상담 리포트
app.post("/api/analyze", async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    if (!ai.keyConfigured) {
      const envName = USE_OPENAI ? "OPENAI_API_KEY" : "GEMINI_API_KEY";
      return res.status(500).json({
        error: `서버에 ${envName}가 설정되지 않았습니다. server/.env 파일을 확인하세요.`
      });
    }

    const { prompt } = req.body || {};
    if (!prompt || typeof prompt !== "string" || prompt.trim().length < 10) {
      return res.status(400).json({ error: "유효한 prompt가 필요합니다." });
    }

    // 공개된 분석 요청 한 건이 과도한 입력 비용을 발생시키지 않도록 제한합니다.
    if (ai.model === ASTRA_MODEL && prompt.length > 20000) {
      return res.status(413).json({ error: "분석 요청이 너무 깁니다. 상담 메모를 줄여 다시 실행해 주세요." });
    }
    const { url, reqHeaders, requestBody, parseText } = ai.report(SYSTEM_INSTRUCTION, prompt);

    // 일시적 과부하(503)/레이트리밋(429)은 짧은 백오프로 자동 재시도.
    // 각 시도는 TIMEOUT_MS 안에 끝나지 않으면 중단(무한 대기 방지).
    const TIMEOUT_MS = Number(process.env.ANALYSIS_TIMEOUT_MS || (USE_OPENAI ? 120000 : process.env.GEMINI_TIMEOUT_MS || 60000));
    let upstream, timedOut = false;
    const MAX_TRIES = 3;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        upstream = await fetch(url, {
          method: "POST",
          headers: reqHeaders,
          body: requestBody,
          signal: ctrl.signal
        });
      } catch (e) {
        if (e.name === "AbortError") { timedOut = true; break; }
        throw e;
      } finally {
        clearTimeout(timer);
      }
      if (upstream.ok) break;
      await upstream.body?.cancel();
      const retriable = upstream.status === 503 || upstream.status === 429;
      if (!retriable || attempt === MAX_TRIES) break;
      console.warn(`[${PROVIDER_LABEL} ${upstream.status}] 재시도 ${attempt}/${MAX_TRIES - 1}...`);
      await new Promise(r => setTimeout(r, 1500 * attempt)); // 1.5s, 3s
    }

    if (timedOut) {
      return res.status(504).json({ error: "AI 응답이 지연되어 시간 초과되었습니다. 잠시 후 다시 시도하거나 변이 항목을 줄여보세요." });
    }
    if (!upstream.ok) {
      console.error(`[${PROVIDER_LABEL} 오류]`, ai.model, upstream.status);
      return res
        .status(502)
        .json({ error: [403, 404].includes(upstream.status)
          ? `${ai.model} 모델의 사용 권한과 설정을 확인해 주세요.`
          : `${PROVIDER_LABEL} API 오류 (${upstream.status})` });
    }

    const data = await upstream.json();
    const text = parseText(data);

    if (USE_OPENAI && data.choices?.[0]?.finish_reason === "length") {
      return res.status(502).json({ error: "리포트가 출력 한도에 도달했습니다. 항목을 나누어 다시 분석해 주세요." });
    }
    if (!text) {
      return res.status(502).json({ error: `${PROVIDER_LABEL}가 빈 응답을 반환했습니다.` });
    }

    res.json({ text, model: (USE_OPENAI ? data.model : data.modelVersion) || ai.model });
  } catch (err) {
    console.error("[analyze 예외]", err.name);
    res.status(500).json({ error: "서버 내부 오류" });
  }
});

app.use("/api", (_req, res) => res.status(404).json({ error: "요청한 항목을 찾을 수 없습니다." }));
app.use((err, _req, res, _next) => {
  res.status(err.status === 413 ? 413 : 400).json({ error: "요청 내용을 확인해 주세요." });
});

// 승인 회원만 앱에 접근할 수 있습니다.
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "..", "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`✅ 서버 실행: http://localhost:${PORT}`);
  console.log(`   제공자: ${PROVIDER_LABEL} | 모델: ${ai.model} | 키: ${ai.keyConfigured ? "설정됨" : "❌ 미설정 (.env 확인)"} | 로그인 검증: ON`);
});
