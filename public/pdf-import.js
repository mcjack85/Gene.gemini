// The file stays in this browser. Only validated panel keys reach the app.
(() => {
  const el = id => document.getElementById(id);
  const field = el("pdf-file"), area = el("pdf-import"), status = el("pdf-status");
  const dialog = el("pdf-dialog"), heading = el("pdf-heading"), message = el("pdf-message");
  const progress = el("pdf-progress"), notice = el("pdf-notice"), review = el("pdf-review");
  const cancel = el("pdf-cancel"), apply = el("pdf-apply");
  const gender = mode => mode === "MALE" ? "남성" : "여성";
  const config = {
    MALE: MALE_GENE_DATABASE, FEMALE: FEMALE_GENE_DATABASE,
    tables: reportTables, methylationIds, methylationCodes
  };
  let job, pending;

  function hasInput() {
    return Object.keys(currentSelectedLevels).length || lastAiResult || !el("legacy-apoe").hidden ||
      !["", "고객 님"].includes(el("user-name").value.trim()) ||
      !["", gender(currentGenderMode)].includes(el("user-info").value.trim()) ||
      el("user-note").value.trim() || el("batch-input").value.trim();
  }

  function closeDialog() {
    job?.abort();
    job = pending = null;
    review.replaceChildren();
    dialog.close();
  }

  function commit({ mode, levels, items }) {
    setGenderMode(mode);
    el("user-name").value = "";
    el("user-info").value = gender(mode);
    el("user-note").value = "";
    updateGeneLevels(levels);
    const count = Object.keys(levels).length;
    const missing = items.filter(item => !levels[item.id]).map(item => item.id);
    status.textContent = `${gender(mode)} 검사 ${count}/${items.length}개 입력 완료. ` +
      (missing.length ? `미입력 항목을 확인해 주세요. ${missing.join(", ")}` : "분석 전에 원본과 대조해 주세요.");
    status.classList.toggle("pdf-warning", missing.length > 0);
    status.hidden = false;
    closeDialog();
  }

  function updateCount() {
    const count = Object.keys(pending.levels).length;
    apply.disabled = !count;
    apply.textContent = `${count}개 선택 적용`;
  }

  function showReview(result, replacing) {
    pending = result;
    const { mode, levels, items, scanned, incomplete } = result;
    heading.textContent = `${gender(mode)} 검사 · ${Object.keys(levels).length}/${items.length}개 자동 선택`;
    message.textContent = (scanned ? "스캔본은 글자가 잘못 읽힐 수 있습니다. " : "") +
      "원본과 대조하고 필요한 값을 수정해 주세요.";
    const warnings = [];
    if (incomplete) warnings.push("일부 표나 값을 확인하지 못했습니다. 미선택 항목은 비워 둡니다.");
    if (replacing) warnings.push("적용하면 현재 검사값과 고객 정보, 상담 메모가 교체됩니다. 저장된 기록은 유지됩니다.");
    notice.textContent = warnings.join(" ");
    notice.hidden = !warnings.length;
    progress.hidden = true;
    for (const item of [...items].sort((a, b) => Number(!!b.issue) - Number(!!a.issue))) {
      const { id, issue, pages, previews } = item;
      const row = document.createElement("div");
      row.className = "pdf-row" + (issue ? " pdf-warning" : "");
      const name = document.createElement("label");
      const select = document.createElement("select");
      select.id = "pdf-level-" + id;
      name.htmlFor = select.id;
      name.textContent = id;
      const source = document.createElement("div");
      const detail = document.createElement("small");
      detail.textContent = [issue, pages.length && pages.join(", ") + "쪽"].filter(Boolean).join(" · ");
      source.append(detail);
      for (const { number, preview } of previews) {
        preview.setAttribute("aria-label", `원본 ${number}쪽 ${id}`);
        preview.title = `${number}쪽 ${id}`;
        source.append(preview);
      }
      select.add(new Option("미선택", ""));
      const gene = config[mode].find(g => g.id === id);
      if (gene) {
        for (const [key, value] of Object.entries(gene.levels)) select.add(new Option(value.genotype, key));
      } else {
        for (const code of methylationCodes) select.add(new Option(code, code));
      }
      select.value = levels[id] || "";
      select.addEventListener("change", () => {
        if (select.value) levels[id] = select.value;
        else delete levels[id];
        row.classList.toggle("pdf-warning", !select.value);
        updateCount();
      });
      row.append(name, source, select);
      review.append(row);
    }
    review.hidden = apply.hidden = false;
    review.scrollTop = 0;
    updateCount();
  }

  async function start(files) {
    if (dialog.open || !files.length) return;
    const file = files[0];
    const multiple = files.length !== 1;
    const current = job = new AbortController();
    heading.textContent = "검사결과지 읽는 중";
    message.textContent = "기기에서 PDF를 여는 중입니다.";
    progress.removeAttribute("value");
    progress.hidden = false;
    review.hidden = apply.hidden = notice.hidden = true;
    cancel.textContent = "취소";
    dialog.showModal();
    let reader;
    try {
      reader = await import("./pdf-reader.mjs");
      if (multiple) throw new reader.ReportError("한 번에 결과지 PDF 한 부만 선택해 주세요.");
      current.signal.throwIfAborted();
      const result = await reader.readReport(file, config, {
        signal: current.signal,
        progress(number, total) {
          progress.max = total;
          progress.value = number;
          message.textContent = `${total}쪽 중 ${number}쪽을 확인하고 있습니다.`;
        }
      });
      if (current.signal.aborted) return;
      job = null;
      const replacing = hasInput();
      if (replacing || result.scanned || result.incomplete) showReview(result, replacing);
      else commit(result);
    } catch (error) {
      if (current.signal.aborted) return;
      heading.textContent = "결과지를 불러오지 못했습니다";
      message.textContent = reader && error instanceof reader.ReportError ? error.message :
        "파일을 읽을 수 없습니다. PDF 원본과 인터넷 연결을 확인한 뒤 최신 브라우저에서 다시 시도해 주세요.";
      progress.hidden = true;
      cancel.textContent = "닫기";
    }
  }

  el("pdf-choose").addEventListener("click", () => field.click());
  field.addEventListener("change", () => {
    const files = Array.from(field.files);
    field.value = "";
    start(files);
  });
  area.addEventListener("dragover", event => {
    event.preventDefault();
    area.classList.add("pdf-over");
  });
  area.addEventListener("dragleave", () => area.classList.remove("pdf-over"));
  area.addEventListener("drop", event => {
    event.preventDefault();
    area.classList.remove("pdf-over");
    start(Array.from(event.dataTransfer.files));
  });
  dialog.addEventListener("cancel", event => {
    event.preventDefault();
    closeDialog();
  });
  cancel.addEventListener("click", closeDialog);
  apply.addEventListener("click", () => { if (pending) commit(pending); });
})();
