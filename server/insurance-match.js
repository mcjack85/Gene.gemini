import coverages from "../public/insurance-coverages.js";

// The model gets only anonymous rows with approved coverage codes. Never accept
// a report, customer fields, registration notes, URLs, or a custom prompt here.
const checks = {
  scope: "어떤 경우에 지급되며 제외되는 경우는 무엇인가요?",
  limit: "지급 횟수와 금액에 어떤 한도가 있나요?",
  start: "언제부터 보장되며 감액 기간이 있나요?",
  rider: "추가로 가입해야 하거나 함께 선택해야 하는 특약은 무엇인가요?",
  renewal: "갱신 주기와 보험료가 바뀌는 조건은 무엇인가요?"
};

const instruction = `보험사별로 상담에서 먼저 비교할 상품을 고르세요. JSON 객체만 반환하세요.
입력은 선택한 담보 사전(needs), 가장 중요한 담보(priority, 없으면 null), 익명 상품(products)입니다.
company는 보험사 그룹, id는 상품 번호, base는 주계약 또는 의무부가가 포함된 기본 구성, riders는 선택 특약, reviewed는 설계사가 확인한 담보(주계약·특약 구분 미확인)입니다.
각 회사 안에서 우선 담보가 있는 상품을 먼저, 다음으로 요구 담보가 폭넓게 확인된 상품을 선호하세요.
비슷하면 특약을 추가하지 않아도 되는 범위를 고려하세요. 보험사마다 한 상품을 고르고, 그 상품에서 확인된 핵심 담보 코드 하나(focus)와 가장 유용한 확인 질문 코드(check)를 붙이세요.
질문 목록: ${JSON.stringify(checks)}. rider는 focus가 선택 특약인 경우에만 쓰세요.
누락된 보장, 가격, 가입 가능성, 고객 특성은 추측하지 마세요. 예시 형식: {"picks":[{"id":0,"focus":"medical","check":"scope"}]}`;

const fields = (obj, keys) => obj && typeof obj === "object" && !Array.isArray(obj)
  && Object.keys(obj).length === keys.length && keys.every(k => Object.hasOwn(obj, k));
const validCodes = codes => Array.isArray(codes) && codes.length <= Object.keys(coverages).length
  && codes.every(k => typeof k === "string" && Object.hasOwn(coverages, k)) && new Set(codes).size === codes.length;

export async function matchInsurance(body, choose) {
  if (!fields(body, ["needs", "priority", "products"])) return null;
  const { needs, priority, products } = body;
  if (!validCodes(needs) || !needs.length || !(priority === null || needs.includes(priority))
    || !Array.isArray(products) || !products.length || products.length > 200) return null;

  const groups = new Map();
  const rows = [];
  for (const [id, product] of products.entries()) {
    if (!fields(product, ["company", "base", "riders", "reviewed"])) return null;
    const { company, base, riders, reviewed } = product;
    if (!Number.isInteger(company) || company < 0 || company >= products.length
      || ![base, riders, reviewed].every(validCodes)) return null;
    const matched = [...base, ...riders, ...reviewed];
    if (!matched.length || !validCodes(matched) || !matched.every(k => needs.includes(k))) return null;
    if (!groups.has(company)) groups.set(company, []);
    groups.get(company).push({ id, matched, baseCount: base.length });
    rows.push({ id, company, base, riders, reviewed });
  }

  // Make the priority and extent of documented coverage hard constraints.
  const compare = (a, b) => Number(b.matched.includes(priority)) - Number(a.matched.includes(priority))
    || b.matched.length - a.matched.length;
  const ordered = [...groups.values()].map(group => group.sort((a, b) => compare(a, b) || b.baseCount - a.baseCount))
    .sort((a, b) => compare(a[0], b[0]));
  const fallback = reason => ({ mode: "rules", reason, groups: ordered.map(group => ({ ids: group.map(p => p.id) })) });
  if (!choose) return fallback("unconfigured");

  try {
    const labels = Object.fromEntries(needs.map(k => [k, coverages[k]]));
    const raw = await choose(instruction, JSON.stringify({ needs: labels, priority, products: rows }));
    const { picks } = JSON.parse(raw);
    if (!Array.isArray(picks) || picks.length !== ordered.length) return fallback("invalid");
    const result = [];
    for (const group of ordered) {
      const pick = picks.find(p => group.some(item => item.id === p?.id));
      const item = group.find(p => p.id === pick?.id);
      if (!item || compare(item, group[0]) !== 0 || !item.matched.includes(pick.focus)
        || typeof pick.check !== "string" || !Object.hasOwn(checks, pick.check)
        || (pick.check === "rider" && !products[pick.id].riders.includes(pick.focus))) return fallback("invalid");
      result.push({
        ids: [item.id, ...group.filter(p => p !== item).map(p => p.id)],
        focus: pick.focus, question: checks[pick.check]
      });
    }
    return { mode: "ai", groups: result };
  } catch {
    return fallback("unavailable");
  }
}
