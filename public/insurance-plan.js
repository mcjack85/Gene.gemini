// 등록 상품 선택과 AI 비교가 동일한 상품 분류와 건수를 사용합니다.
function fillInsuranceLines(select, plans, selected = "") {
  select.replaceChildren(new Option("전체 분류 (" + plans.length + ")", ""));
  for (const line of [...INSURANCE_LINES, "미분류"]) {
    const count = plans.filter(p => p.line === line).length;
    if (count) select.add(new Option(line + " (" + count + ")", line));
  }
  if (plans.some(p => p.line === selected)) select.value = selected;
}

(() => {
  const el = id => document.getElementById(id);
  const dialog = el("plan-dialog");
  const line = el("plan-line");
  const insurer = el("plan-insurer");
  const product = el("plan-product");
  const options = el("plan-options");
  const status = el("plan-status");
  let plans = [], catalog = [];
  let active;
  let company;
  let requestedId;
  let requestedOptions = [];
  let request = 0;

  function selectedOptions() {
    const checked = new Set([...options.querySelectorAll("input:checked")].map(input => input.value));
    return active.options.filter(option => checked.has(option.id));
  }

  function noSelection() {
    if (!active.options.length) return "선택 가능한 특약 조합은 등록되지 않았습니다.";
    return active.bundled ? "기본 구성(의무부가 포함)" : "선택특약 미선택";
  }

  function displaySummary() {
    el("plan-summary-name").textContent = [active.insurer, active.name, active.line, active.version].join(" · ");
    const names = selectedOptions().flatMap(option => option.names);
    el("plan-summary-riders").replaceChildren(...(names.length ? names : [noSelection()]).map(name => {
      const row = document.createElement("li");
      row.textContent = name;
      return row;
    }));
  }

  function displayProduct(plan) {
    active = plan;
    options.replaceChildren();
    el("plan-config").hidden = !active;
    if (!active) return;
    el("plan-riders-title").textContent = active.options.length ? "특약 선택" : "상품 안내";
    el("plan-config").querySelector("details").open = !active.options.length || !!active.bundled;
    el("plan-base").textContent = active.base;
    el("plan-date").textContent = active.checked;
    el("plan-source").href = active.url;
    if (active.exclusive && active.options.length) {
      const none = document.createElement("input");
      none.type = "radio";
      none.name = "plan-combination";
      none.value = "none";
      none.checked = true;
      const label = document.createElement("label");
      label.append(none, "주계약만 선택");
      options.append(label);
    }
    for (const option of active.options) {
      const label = document.createElement("label");
      const checkbox = document.createElement("input");
      checkbox.type = active.exclusive ? "radio" : "checkbox";
      if (active.exclusive) checkbox.name = "plan-combination";
      checkbox.value = option.id;
      checkbox.checked = !active.exclusive && active.id === requestedId && requestedOptions.includes(option.id);
      const text = document.createElement("span");
      const names = document.createElement("strong");
      names.textContent = option.names.join(" + ");
      const terms = document.createElement("small");
      terms.textContent = option.condition;
      text.append(names, terms);
      label.append(checkbox, text);
      options.append(label);
    }
    displaySummary();
  }

  function choice(label, value, detail) {
    const button = document.createElement("button");
    button.type = "button";
    button.value = value;
    button.textContent = label;
    button.setAttribute("aria-pressed", "false");
    if (detail) {
      const sub = document.createElement("small");
      sub.textContent = detail;
      button.append(sub);
    }
    return button;
  }
  function mark(group, value) {
    for (const button of group.children) button.setAttribute("aria-pressed", String(button.value === value));
  }
  function listProducts(selected) {
    company = selected;
    mark(insurer, company);
    displayProduct();
    const products = catalog.filter(p => p.insurer === company);
    product.replaceChildren(...products.map(p => choice(p.name, p.id, p.line + " · " + p.version)));
    el("plan-product-step").hidden = !products.length;
  }
  function selectProduct(id) {
    mark(product, id);
    displayProduct(catalog.find(p => p.insurer === company && p.id === id));
  }

  window.loadInsurancePlans = async () => {
    const token = await getAccessToken();
    const res = await fetch(API_BASE + "/api/insurance/plans", {
      headers: token ? { Authorization: "Bearer " + token } : {}, cache: "no-store"
    });
    if (!res.ok) throw new Error(res.status === 401 ? "로그인 후 다시 조회해 주세요." : "특약 자료를 불러올 수 없습니다.");
    const { plans } = await res.json();
    const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" });
    return [...plans, ...window.getReviewedInsuranceProducts()].filter(p => p.checked <= today);
  };

  function showCatalog(presetId) {
    catalog = plans.filter(p => !line.value || p.line === line.value);
    const companies = [...new Set(catalog.map(p => p.insurer))].sort((a,b) => a.localeCompare(b, "ko"));
    insurer.replaceChildren(...companies.map(name => choice(name, name)));
    const preset = catalog.find(p => p.id === presetId);
    listProducts(preset?.insurer);
    if (preset) selectProduct(preset.id);
    status.textContent = catalog.length
      ? "보험사 " + companies.length + "곳 · 등록 상품 " + catalog.length + "개 · 주요 보장 기준 분류"
      : "등록된 상품이 없습니다.";
    el("plan-fields").hidden = !catalog.length;
  }

  line.onchange = () => showCatalog();
  async function load() {
    const seq = ++request;
    active = null;
    el("plan-fields").hidden = true;
    el("plan-retry").hidden = true;
    line.disabled = true;
    status.textContent = "등록 상품을 불러오는 중입니다.";
    try {
      const data = await window.loadInsurancePlans();
      if (seq !== request || !dialog.open) return;
      plans = data;
      fillInsuranceLines(line, plans, plans.find(p => p.id === requestedId)?.line);
      line.disabled = false;
      showCatalog(requestedId);
    } catch (error) {
      if (seq !== request || !dialog.open) return;
      status.textContent = error.message || "특약 자료를 불러올 수 없습니다.";
      el("plan-retry").hidden = false;
    }
  }

  document.addEventListener("click", event => {
    const entry = event.target.closest("[data-open-plan]");
    if (!entry) return;
    requestedId = entry.dataset.openPlan;
    requestedOptions = (entry.dataset.matchOptions || "").split(",");
    dialog.showModal();
    load();
  });
  insurer.onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.value !== company) listProducts(button.value);
    el("plan-product-title").focus();
  };
  product.onclick = event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (active?.id !== button.value) selectProduct(button.value);
    el("plan-riders-title").focus();
  };
  options.onchange = displaySummary;
  el("plan-close").onclick = () => dialog.close();
  el("plan-retry").onclick = load;
  window.addEventListener("storage", event => {
    if (dialog.open && (!event.key || event.key === PRODUCTS_KEY)) load();
  });
  el("plan-download").onclick = () => {
    if (!active) return;
    const chosen = selectedOptions();
    const lines = [
      "보험 상담용 구성안", active.insurer, active.name, active.line, active.version,
      "", "보장 범위와 상품 안내", active.base, "", "선택한 특약",
      ...(chosen.length ? chosen.flatMap(item => [...item.names, item.condition, ""]) : [noSelection()]),
      "", "보험사 자료 확인일 " + active.checked, active.url,
      "가입 가능 여부와 보험료는 보험사가 가입 조건과 선택한 조합을 확인한 뒤 결정합니다."
    ];
    const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n")], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = active.insurer + "-보험구성안.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
})();
