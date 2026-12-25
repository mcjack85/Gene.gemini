"use strict";
let sessionOwner = "";
let leaving = false;
const sessionChannel = typeof BroadcastChannel === "function" ? new BroadcastChannel("gene-session") : null;
function leaveWorkspace() {
  if (leaving) return;
  leaving = true;
  document.body.hidden = true;
  location.replace("/");
}

async function memberFetch(url, options = {}) {
  const res = await fetch(url, { ...options, credentials: "same-origin", cache: "no-store" });
  if (res.status === 401) leaveWorkspace();
  return res;
}

async function recordRequest(path, method = "GET", body = {}) {
  try {
    const res = await memberFetch(path, method === "GET" ? {} : {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "요청을 완료하지 못했습니다.");
    return { data };
  } catch (error) {
    return { error };
  }
}

function memberManagement() {
  const dialog = document.getElementById("members-panel");
  const open = document.getElementById("btn-members");
  const list = document.getElementById("members-list");
  const notice = document.getElementById("members-status");
  const reload = document.getElementById("reload-members");
  const labels = { pending: "승인 대기", approved: "이용 중", suspended: "이용 정지" };
  const order = { pending: 0, approved: 1, suspended: 2 };
  function row(member) {
    const li = document.createElement("li");
    const details = document.createElement("div");
    const email = document.createElement("strong");
    email.textContent = member.email;
    const meta = document.createElement("small");
    meta.textContent = labels[member.status] + " · 인증일 " +
      new Date(member.registered_at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" });
    details.append(email, meta);
    li.append(details);
    for (const status of ["approved", "suspended"]) {
      if (member.status === status) continue;
      const allow = status === "approved";
      const label = allow ? (member.status === "suspended" ? "재승인" : "승인") : "이용 정지";
      const btn = document.createElement("button");
      btn.textContent = label;
      btn.className = allow ? "allow" : "stop";
      btn.setAttribute("aria-label", member.email + " " + label);
      btn.onclick = async () => {
        if (!confirm(member.email + " 계정을 " + label + "하시겠습니까?")) return;
        li.querySelectorAll("button").forEach(b => b.disabled = true);
        const { error } = await recordRequest("/api/members/" + member.user_id, "POST", { status });
        if (error) {
          notice.textContent = error.message;
          li.querySelectorAll("button").forEach(b => b.disabled = false);
        } else {
          await load();
        }
      };
      li.appendChild(btn);
    }
    return li;
  }
  async function load() {
    list.replaceChildren();
    notice.textContent = "회원 목록을 확인하고 있습니다…";
    reload.disabled = true;
    const { data, error } = await recordRequest("/api/members");
    reload.disabled = false;
    if (error) { notice.textContent = error.message; return; }
    notice.textContent = data.length ? "승인 대기 " + data.filter(m => m.status === "pending").length + "명 · 전체 " + data.length + "명"
      : "이메일 인증을 마친 일반 회원이 없습니다.";
    list.append(...data.sort((a, b) => order[a.status] - order[b.status]).map(row));
  }
  const legacy = document.getElementById("legacy-backup");
  try {
    const contents = localStorage.getItem("insurance_products_v1");
    if (contents && Array.isArray(JSON.parse(contents)) && JSON.parse(contents).length) {
      legacy.hidden = false;
      legacy.onclick = () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
        link.download = "insurance-products-legacy.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        notice.textContent = "등록 자료 관리에서 불러오기를 누르고 방금 백업한 파일을 선택하세요.";
      };
    }
  } catch { /* Local product storage is optional. */ }
  open.hidden = false;
  open.onclick = () => { dialog.showModal(); load(); };
  reload.onclick = load;
  document.getElementById("close-members").onclick = () => dialog.close();
  dialog.onclose = () => list.replaceChildren();
}

async function enterWorkspace() {
  if (location.hostname === "mcjack85.github.io") {
    location.replace("https://gene-platform.onrender.com/");
    return null;
  }
  const { data: user, error } = await recordRequest("/api/auth/me");
  if (error || !user?.user_id || user.status !== "approved") {
    if (!leaving) {
      document.body.replaceChildren(document.createTextNode("회원 인증을 확인하지 못했습니다. 새로고침 후 다시 시도하세요."));
      document.body.hidden = false;
    }
    return null;
  }
  sessionOwner = user.user_id;
  document.getElementById("auth-email").textContent = user.email;
  for (const id of ["btn-open-records", "btn-save-consultation"]) document.getElementById(id).classList.remove("hidden");
  if (user.is_admin === true) memberManagement();
  document.getElementById("btn-logout").onclick = async () => {
    document.body.hidden = true;
    try {
      await fetch("/api/auth/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      sessionChannel?.postMessage("logout");
      leaveWorkspace();
    } catch {
      alert("로그아웃에 실패했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      document.body.hidden = false;
    }
  };
  if (sessionChannel) sessionChannel.onmessage = () => leaveWorkspace();
  const check = async () => {
    if (leaving || document.hidden) return;
    const { data } = await recordRequest("/api/auth/me");
    if (!data || data.user_id !== sessionOwner || data.status !== "approved") leaveWorkspace();
  };
  setInterval(check, 60000);
  document.addEventListener("visibilitychange", check);
  window.addEventListener("pagehide", () => { document.body.hidden = true; });
  window.addEventListener("pageshow", e => { if (e.persisted) leaveWorkspace(); });
  return user;
}
