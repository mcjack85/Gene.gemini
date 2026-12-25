// 분석과 보험 매칭의 모델은 서버에서만 결정합니다.
export const ASTRA_MODEL = "gpt-6.3-astra";

export function createAI(env) {
  const provider = (env.LLM_PROVIDER || "gemini").toLowerCase();
  const openai = provider === "openai";
  const key = openai ? env.OPENAI_API_KEY : env.GEMINI_API_KEY;
  const geminiModel = env.GEMINI_MODEL || "gemini-3.6-flash";
  const model = openai ? (env.OPENAI_ANALYSIS_MODEL || ASTRA_MODEL) : geminiModel;
  // 기존 Render의 OPENAI_MODEL은 보험 매칭에 그대로 사용합니다.
  const insuranceModel = openai ? (env.OPENAI_MODEL || "gpt-4o-mini") : geminiModel;

  function request(instruction, prompt, purpose) {
    const insurance = purpose === "insurance";
    const selected = insurance ? insuranceModel : model;
    const temperature = insurance ? 0 : 0.65;
    const reqHeaders = { "Content-Type": "application/json" };

    if (openai) {
      const astra = selected === ASTRA_MODEL;
      reqHeaders.Authorization = `Bearer ${key}`;
      return {
        url: "https://api.openai.com/v1/chat/completions",
        reqHeaders,
        requestBody: JSON.stringify({
          model: selected,
          messages: [
            { role: astra ? "developer" : "system", content: instruction },
            { role: "user", content: prompt }
          ],
          ...(astra ? { reasoning_effort: "medium" } : { temperature, top_p: 0.95 }),
          ...(insurance && { response_format: { type: "json_object" } }),
          max_completion_tokens: 8192,
          store: false
        }),
        parseText: data => data?.choices?.[0]?.message?.content || ""
      };
    }

    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(selected)}:generateContent?key=${key}`,
      reqHeaders,
      requestBody: JSON.stringify({
        systemInstruction: { parts: [{ text: instruction }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature, topP: 0.95, maxOutputTokens: 8192,
          ...(insurance && { responseMimeType: "application/json" })
        }
      }),
      parseText: data => data?.candidates?.[0]?.content?.parts?.map(p => p.text).join("") || ""
    };
  }

  return {
    provider, model, insuranceModel, keyConfigured: Boolean(key),
    report: (instruction, prompt) => request(instruction, prompt, "report"),
    match: (instruction, prompt) => request(instruction, prompt, "insurance")
  };
}
