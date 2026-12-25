"use strict";
const el = id => document.getElementById(id);
const field = el("email"), password = el("password"), confirmPassword = el("confirmation");
const submit = el("submit"), feedback = el("feedback");
let mode = "login";

function message(text, ok = false) {
  feedback.textContent = text;
  feedback.hidden = !text;
  feedback.className = ok ? "ok" : "";
}

function show(modeName) {
  mode = modeName;
  const signup = mode === "signup", resend = mode === "resend";
  el("tab-login").setAttribute("aria-pressed", String(mode === "login"));
  el("tab-signup").setAttribute("aria-pressed", String(signup));
  el("heading").textContent = signup ? "회원가입" : resend ? "인증 메일 재발송" : "회원 로그인";
  el("detail").textContent = signup ? "이메일 인증을 마치면 관리자에게 승인 요청이 전달됩니다."
    : resend ? "회원가입에 사용한 이메일 주소를 입력하세요." : "관리자 승인을 받은 계정으로 로그인하세요.";
  el("password-fields").hidden = password.disabled = resend;
  el("repeat").hidden = confirmPassword.disabled = !signup;
  confirmPassword.required = signup;
  password.autocomplete = signup ? "new-password" : "current-password";
  password.minLength = signup ? 10 : 1;
  password.placeholder = signup ? "10자 이상 입력" : "비밀번호 입력";
  password.value = confirmPassword.value = "";
  password.type = "password";
  el("reveal").setAttribute("aria-pressed", "false");
  el("reveal").setAttribute("aria-label", "비밀번호 표시");
  submit.textContent = signup ? "가입하고 인증 메일 받기" : resend ? "인증 메일 보내기" : "로그인";
  el("resend").textContent = resend ? "로그인으로 돌아가기" : "인증 메일 다시 받기";
  message("");
}
el("tab-login").onclick = () => show("login");
el("tab-signup").onclick = () => show("signup");
el("resend").onclick = () => show(mode === "resend" ? "login" : "resend");
el("reveal").onclick = () => {
  const visible = password.type === "password";
  password.type = visible ? "text" : "password";
  el("reveal").setAttribute("aria-pressed", String(visible));
  el("reveal").setAttribute("aria-label", visible ? "비밀번호 숨기기" : "비밀번호 표시");
};

el("account").onsubmit = async event => {
  event.preventDefault();
  if (submit.disabled) return;
  if (mode === "signup" && password.value !== confirmPassword.value) {
    message("두 비밀번호가 일치하지 않습니다."); confirmPassword.focus(); return;
  }
  const body = { email: field.value.trim() };
  if (mode !== "resend") body.password = password.value;
  const buttons = document.querySelectorAll("button");
  buttons.forEach(button => button.disabled = true);
  message("요청을 처리하고 있습니다…", true);
  try {
    const res = await fetch("/api/auth/" + mode, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      message(data.error || "요청을 처리하지 못했습니다.");
    } else if (mode === "login") {
      location.replace("/");
    } else {
      show("login");
      message("받은편지함에서 인증 링크를 열어 주세요. 인증과 관리자 승인을 마치면 로그인할 수 있습니다. 메일이 보이지 않으면 스팸함을 확인하세요.", true);
    }
  } catch {
    message("서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.");
  } finally {
    buttons.forEach(button => button.disabled = false);
  }
};

const params = new URLSearchParams(location.search);
const fragment = new URLSearchParams(location.hash.slice(1));
if (location.search || location.hash) history.replaceState(null, "", "/");
if (params.has("error") || fragment.has("error")) message("인증 링크가 만료됐거나 이미 사용되었습니다. 로그인하거나 새 메일을 요청하세요.");
else if (params.has("code") || fragment.get("type") === "signup") message("인증 링크를 열었습니다. 관리자 승인 후 비밀번호로 로그인하세요.", true);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });

const helix = el("helix");
for (let i = 0; i < 58; i++) {
  const x = i * 11, wave = Math.sin(i / 5.2), y = 202 - i * 1.12;
  const r = 4 + 1.75 * Math.cos(i / 5.2);
  const draw = (tag, attrs) => {
    const part = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, value] of Object.entries(attrs)) part.setAttribute(name, value);
    helix.appendChild(part);
  };
  const a = y - wave * 75, b = y + wave * 75;
  draw("line", { x1:x-8, y1:a, x2:x+8, y2:b, stroke:"#6c94e7", "stroke-width":2.6, opacity:.44 });
  draw("circle", { cx:x-8, cy:a, r, fill:"#426ae3", opacity:.83 });
  draw("circle", { cx:x+8, cy:b, r:8-r, fill:"#109fbb", opacity:.83 });
}
