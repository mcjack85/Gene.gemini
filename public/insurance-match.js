(() => {
  const el = id => document.getElementById(id);
  const dialog = el("match-dialog"), form = el("match-form"), submit = el("match-submit");
  const line = el("match-line");
  const insurer = el("match-insurer"), priority = el("match-priority"), budget = el("match-budget");
  const status = el("match-status"), results = el("match-results");
  const labels = COVERAGE_CATEGORIES;
  const names = keys => keys.map(key => labels[key]).join(", ");
  const checked = selector => [...form.querySelectorAll(selector + " input:checked")].map(input => input.value);
  const requested = () => checked("fieldset");
  const existing = () => checked("#match-existing");
  function targets() {
    const omit = existing();
    return requested().filter(key => !omit.includes(key));
  }
  const optionsFor = (plan, keys) => plan.options.filter(o => o.covers?.some(k => keys.includes(k)));
  const hasRider = (plan, key) => plan.optionalCovers?.includes(key) || optionsFor(plan, [key]).length > 0;
  let plans = [], catalog = [], revision = 0;

  function node(tag, text, className) {
    const item = document.createElement(tag);
    item.textContent = text;
    if (className) item.className = className;
    return item;
  }

  function checkbox(container, key, selected) {
    const label = document.createElement("label");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = key;
    box.checked = selected;
    label.append(box, labels[key]);
    container.append(label);
  }

  function update() {
    ++revision;
    results.replaceChildren();
    const chosen = requested();
    const omit = existing().filter(key => chosen.includes(key));
    const needs = targets();
    for (const box of form.querySelectorAll("fieldset input")) {
      box.parentElement.classList.toggle("is-excluded", omit.includes(box.value));
    }
    const held = el("match-existing");
    if ([...held.querySelectorAll("input")].map(i => i.value).join() !== chosen.join()) {
      held.replaceChildren();
      for (const key of chosen) checkbox(held, key, omit.includes(key));
    }
    el("match-held").hidden = !chosen.length;
    el("match-held-title").textContent = omit.length ? "기존 가입으로 제외 · " + names(omit) : "이미 가입한 보장 제외";
    const prev = priority.value;
    priority.replaceChildren(new Option("전체 담보 균형", ""));
    for (const key of needs) priority.add(new Option(labels[key], key));
    priority.value = needs.includes(prev) ? prev : "";
    priority.disabled = needs.length < 2;
    submit.disabled = !needs.length || !catalog.length;
    status.textContent = !chosen.length ? "비교할 보장을 한 개 이상 선택하세요."
      : !needs.length ? "기존 보장을 제외하면 비교할 담보가 없습니다." : "";
  }

  function filterCatalog(reset = false) {
    catalog = plans.filter(p => !line.value || p.line === line.value);
    const companies = [...new Set(catalog.map(p => p.insurer))].sort((a, b) => a.localeCompare(b, "ko"));
    const message = el("match-catalog");
    message.textContent = "비교 대상 · 보험사 " + companies.length + "곳 · 상품 " + catalog.length + "개";
    const unreviewed = loadProducts().length - plans.filter(p => p.saleUrl).length;
    if (unreviewed > 0) message.textContent += " · 미검토·판매 종료 등 " + unreviewed + "개 제외";
    const selectedCompany = insurer.value;
    insurer.replaceChildren(new Option("전체 보험사", ""));
    for (const name of companies) insurer.add(new Option(name, name));
    if (!reset && companies.includes(selectedCompany)) insurer.value = selectedCompany;
    const selected = reset ? [] : requested();
    const active = el("match-needs"), extra = el("match-unlisted");
    active.replaceChildren();
    extra.replaceChildren();
    for (const key of Object.keys(labels)) {
      const available = catalog.some(p => p.covers.includes(key) || hasRider(p, key));
      if (!available && line.value) continue;
      checkbox(available ? active : extra, key, selected.includes(key));
    }
    el("match-extra").hidden = !extra.children.length;
    budget.disabled = !catalog.some(p => p.premium);
    if (budget.disabled) budget.value = "";
    el("match-budget-info").textContent = budget.disabled
      ? "이 분류에는 월 예시 보험료가 없어 예산 비교를 사용할 수 없습니다."
      : "예산을 입력하면 월 예시 보험료가 예산 이내인 상품만 비교합니다. 예시별 산출 조건을 확인하세요.";
    update();
  }

  async function load() {
    const seq = ++revision;
    submit.disabled = true;
    results.replaceChildren();
    status.textContent = "";
    const message = el("match-catalog");
    message.textContent = "상품 자료를 확인하고 있습니다.";
    form.hidden = true;
    try {
      const data = await window.loadInsurancePlans();
      if (!dialog.open || seq !== revision) return;
      plans = data.filter(p => Array.isArray(p.covers));
      fillInsuranceLines(line, plans, line.value);
      filterCatalog();
      form.hidden = false;
    } catch {
      if (seq === revision) message.textContent = "자료를 불러오지 못했습니다. 로그인과 서버 연결을 확인해 주세요.";
    }
  }

  function link(label, url) {
    const a = node("a", label);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }

  function renderProduct(row, needs, pick) {
    const { plan, base, riders, reviewed, matched } = row;
    const card = node("article", "", "match-card");
    const missing = needs.filter(k => !matched.includes(k));
    const title = node("h4", plan.name);
    const extent = missing.length ? "일부 확인" : "전체 확인";
    card.append(title, node("p", plan.line + " · " + plan.version + " · " + plan.checked + " 자료", "match-source"),
      node("strong", extent + " · 요청 담보 " + needs.length + "개 중 " + matched.length + "개"));
    if (base.length) card.append(node("p", (plan.bundled ? "기본 구성(의무부가 포함) · " : "기본 보장 · ") + names(base)));
    if (riders.length) card.append(node("p", "특약 선택 시 · " + names(riders)));
    if (reviewed.length) card.append(node("p", "설계사 확인 · " + names(reviewed) + " (주계약·특약 구분 확인 필요)"));
    if (priority.value) card.append(node("p", "우선 보장 · " + labels[priority.value] +
      (matched.includes(priority.value) ? " 확인" : " 미확인"), matched.includes(priority.value) ? "match-priority" : "match-missing"));
    if (missing.length) card.append(node("p", "자료에서 미확인 · " + names(missing), "match-missing"));
    if (plan.premium) card.append(node("p", "월 예시 보험료 · " + plan.premium.toLocaleString("ko-KR") + "원"));
    if (pick?.question) card.append(node("p", "AI 확인 질문 · " + labels[pick.focus] + " — " + pick.question, "match-check"));
    const evidence = node("details", "");
    evidence.append(node("summary", "보장 근거와 조건 보기"), node("p", plan.base));
    const options = optionsFor(plan, riders);
    for (const o of options) evidence.append(node("p", o.names.join(" + ")), node("p", o.condition));
    evidence.append(link("보장 자료 ↗", plan.url));
    if (plan.saleUrl) evidence.append(" · ", link("판매 자료 ↗", plan.saleUrl));
    card.append(evidence);
    if (plan.options.length) {
      const open = node("button", options.length ? "관련 특약을 담아 구성 보기" : "주계약과 특약 선택");
      open.type = "button";
      open.dataset.openPlan = plan.id;
      open.dataset.matchOptions = options.map(o => o.id).join(",");
      card.append(open);
    }
    return card;
  }

  function show(data, rows, needs, exclusions) {
    const heading = data.mode === "ai" ? "AI 매칭" : data.reason === "unconfigured"
      ? "AI 키 미설정 · 담보 조건 비교" : "AI 응답을 확인하지 못해 담보 조건으로 비교했습니다.";
    status.textContent = heading + " · 보험사 " + data.groups.length + "곳 · 상품 " + rows.length + "개" + exclusions;
    results.append(node("p", "보험사별로 우선 보장과 일치하는 담보 수를 고려해 한 상품씩 먼저 보여 드립니다.", "match-source"));
    for (const group of data.groups) {
      const [id, ...others] = group.ids;
      const section = node("section", "", "match-group");
      section.append(node("h3", rows[id].plan.insurer), renderProduct(rows[id], needs, group));
      if (others.length) {
        const more = node("details", "");
        more.append(node("summary", "같은 보험사의 다른 후보 " + others.length + "개"));
        for (const i of others) more.append(renderProduct(rows[i], needs));
        section.append(more);
      }
      results.append(section);
    }
  }

  form.onsubmit = async event => {
    event.preventDefault();
    const needs = targets();
    if (!needs.length || submit.disabled) return;
    const rows = [], companies = new Map();
    let unknown = 0, over = 0;
    for (const plan of catalog) {
      if (insurer.value && insurer.value !== plan.insurer) continue;
      const covered = needs.filter(key => plan.covers.includes(key));
      const riders = needs.filter(key => !covered.includes(key) && hasRider(plan, key));
      if (!covered.length && !riders.length) continue;
      if (budget.value && !plan.premium) { ++unknown; continue; }
      if (budget.value && plan.premium > budget.valueAsNumber) { ++over; continue; }
      if (!companies.has(plan.insurer)) companies.set(plan.insurer, companies.size);
      rows.push({ plan, company: companies.get(plan.insurer), matched: [...covered, ...riders],
        base: plan.saleUrl ? [] : covered, riders, reviewed: plan.saleUrl ? covered : [] });
    }
    const exclusions = (unknown ? " · 보험료 미등록 " + unknown + "개 제외" : "") + (over ? " · 예산 초과 " + over + "개 제외" : "");
    results.replaceChildren();
    if (!rows.length || rows.length > 200) {
      status.textContent = !rows.length ? "조건에 맞는 상품 자료가 없습니다. 보험사·담보·예산을 조정하거나 검토 자료를 추가하세요." + exclusions
        : "후보가 200개를 넘습니다. 보험사를 선택해 범위를 좁혀 주세요.";
      status.focus();
      return;
    }
    const seq = ++revision;
    const payload = { needs, priority: priority.value || null,
      products: rows.map(({ company, base, riders, reviewed }) => ({ company, base, riders, reviewed })) };
    submit.disabled = true;
    status.textContent = "보험사별로 비교할 상품을 찾고 있습니다…";
    try {
      const token = await getAccessToken();
      if (seq !== revision) return;
      const res = await fetch(API_BASE + "/api/insurance/match", {
        method: "POST", cache: "no-store",
        headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (seq !== revision || !dialog.open) return;
      if (res.ok) show(data, rows, needs, exclusions);
      else status.textContent = data.error || "상품 매칭을 완료하지 못했습니다.";
    } catch {
      if (seq === revision) status.textContent = "상품 매칭에 실패했습니다. 연결을 확인하고 다시 실행하세요.";
    } finally {
      if (seq === revision) {
        submit.disabled = false;
        status.focus({ preventScroll: true });
        status.scrollIntoView({ block: "start" });
      }
    }
  };

  form.oninput = event => event.target === line ? filterCatalog(true) : update();
  for (const button of document.querySelectorAll("[data-open-ai-match]")) {
    button.onclick = () => {
      form.reset();
      for (const detail of form.querySelectorAll("details")) detail.open = false;
      dialog.showModal();
      dialog.scrollTop = 0;
      load();
    };
  }
  el("match-close").onclick = () => dialog.close();
  dialog.onclose = () => { ++revision; results.replaceChildren(); };
  el("advisor-dialog").addEventListener("close", () => { if (dialog.open) load(); });
  window.addEventListener("storage", event => {
    if (dialog.open && (!event.key || event.key === PRODUCTS_KEY)) load();
  });
})();
