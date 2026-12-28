import express from "express";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";

// A publishable key identifies the Supabase project. All data requests run as
// the signed-in user, with RLS. Never put a secret or service role key here.
const PROJECT = "https://nhnqeenfddiajolwigag.supabase.co";
const PUBLISHABLE = "sb_publishable_KKhA8-1kIGFg6PnvzIIYiw_Evo4W7iG";
const COOKIE = "__Host-gene";
const cookieOptions = { path: "/", secure: true, sameSite: "lax", httpOnly: true };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function sessionToken(req) {
  const raw = req.headers.cookie?.split(/;\s*/).find(v => v.startsWith(COOKIE + "="));
  const token = raw?.slice(COOKIE.length + 1);
  return token && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? token : "";
}

export function mountMembers(app, { env = process.env, fetcher = fetch, directory }) {
  const base = env.SUPABASE_URL || PROJECT;
  const key = env.SUPABASE_PUBLISHABLE_KEY || (base === PROJECT ? PUBLISHABLE : "");
  if (!key.startsWith("sb_publishable_") || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)) {
    throw new Error("Supabase 프로젝트 주소와 공개 키를 확인하세요.");
  }
  const origin = env.APP_ORIGIN || "https://gene-platform.onrender.com";
  const route = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(() => {
    if (!res.headersSent) res.status(503).json({ error: "인증 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." });
  });
  const fail = (res, status, error) => res.status(status).json({ error });
  async function api(path, { token, method = "GET", body, representation } = {}) {
    const headers = { apikey: key, "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    if (representation) headers.Prefer = "return=representation";
    const response = await fetcher(base + path, {
      method, headers, body: body == null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000), redirect: "error"
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  }

  async function membership(token) {
    if (!token) return null;
    // PostgREST validates the token. The RPC checks auth.sessions, verified
    // email, password sign-in and the current approval in one transaction.
    const r = await api("/rest/v1/rpc/gene_membership", { token, method: "POST", body: {} });
    if (r.status === 401 || r.status === 403) return null;
    if (!r.ok || !Array.isArray(r.data)) throw new Error("membership unavailable");
    return r.data.length === 1 && uuid.test(r.data[0].user_id) ? r.data[0] : null;
  }
  async function revoke(token) {
    if (!token) return;
    const r = await api("/auth/v1/logout?scope=local", { token, method: "POST" });
    if (!r.ok && r.status !== 401) throw new Error("signout unavailable");
  }

  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    res.set({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" });
    if (!["HEAD", "GET"].includes(req.method)) {
      if (req.headers.origin !== origin || !req.is("application/json")) {
        return fail(res, 403, "서비스 화면에서 다시 요청해 주세요.");
      }
    }
    next();
  });

  const router = express.Router();
  const attempts = new Map();
  setInterval(() => {
    for (const [ip, slot] of attempts) if (slot.until <= Date.now()) attempts.delete(ip);
  }, 60000).unref();

  router.post("/logout", route(async (req, res) => {
    res.clearCookie(COOKIE, cookieOptions);
    await revoke(sessionToken(req));
    res.json({ ok: true });
  }));
  router.post(["/signup", "/resend", "/login"], route(async (req, res) => {
    const now = Date.now();
    let slot = attempts.get(req.ip);
    if (!slot || slot.until <= now) {
      slot = { count: 0, mails: 0, until: now + 600000 };
      attempts.set(req.ip, slot);
    }
    const login = req.path === "/login";
    if (++slot.count > 30 || (!login && ++slot.mails > 6)) {
      return fail(res, 429, "요청이 많습니다. 10분 뒤 다시 시도해 주세요.");
    }
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = req.body?.password;
    if (email.length > 254 || !emailPattern.test(email)) return fail(res, 400, "이메일 주소를 확인해 주세요.");
    if (req.path !== "/resend" && (typeof password !== "string" || !password.length || password.length > 128)) {
      return fail(res, 400, "비밀번호를 확인해 주세요.");
    }
    if (!login) {
      const signup = req.path === "/signup";
      if (signup && password.length < 10) return fail(res, 400, "비밀번호를 10자 이상 입력해 주세요.");
      // Verification must not create an application session. No exchange of
      // the single-use authorization code; sign in with the password instead.
      const destination = encodeURIComponent(origin + "/");
      const path = (signup ? "/auth/v1/signup" : "/auth/v1/resend") + "?redirect_to=" + destination;
      const body = signup
        ? { email, password, code_challenge: randomBytes(32).toString("base64url"), code_challenge_method: "s256" }
        : { email, type: "signup" };
      const r = await api(path, { method: "POST", body });
      const code = r.data?.error_code || r.data?.code;
      if (r.status === 429) return fail(res, 429, "인증 메일 발송 한도에 도달했습니다. 잠시 후 다시 시도해 주세요.");
      if (code === "weak_password") return fail(res, 400, "더 안전한 비밀번호를 입력해 주세요.");
      if (!r.ok && !["user_already_exists", "email_exists"].includes(code)) {
        return fail(res, 503, "인증 메일을 보내지 못했습니다. 이메일 주소를 확인하거나 관리자에게 메일 설정 확인을 요청하세요.");
      }
      return res.json({ ok: true });
    }

    const r = await api("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
    if (r.status === 429) return fail(res, 429, "로그인 시도가 많습니다. 잠시 후 다시 시도해 주세요.");
    if (r.data?.error_code === "email_not_confirmed") return fail(res, 403, "가입한 이메일에서 인증을 먼저 마쳐 주세요.");
    if (!r.ok || !r.data?.access_token) return fail(res, 401, "이메일 또는 비밀번호를 확인해 주세요.");
    const token = r.data.access_token;
    const member = await membership(token);
    if (!r.data.user?.email_confirmed_at || member?.status !== "approved" || member.user_id !== r.data.user.id) {
      await revoke(token);
      return fail(res, 403, member?.status === "pending" ? "이 계정은 추가 확인이 필요합니다. 관리자에게 문의해 주세요."
        : member?.status === "suspended" ? "이용이 정지된 계정입니다. 관리자에게 문의해 주세요."
        : "인증된 회원 정보를 확인하지 못했습니다. 관리자에게 문의해 주세요.");
    }
    res.cookie(COOKIE, token, { ...cookieOptions, maxAge: Math.min(3600, r.data.expires_in || 3600) * 1000 });
    res.json({ ok: true });
  }));
  app.use("/api/auth", express.json({ limit: "4kb" }), router);

  // Public resources contain no app state. The app HTML and every business
  // endpoint below pass through the same gate, including SPA fallback routes.
  for (const file of ["login.css", "login.js", "manifest.webmanifest", "sw.js",
    "icons/icon-192.png", "icons/icon-512.png", "icons/icon-512-maskable.png",
    "insurance.css", "insurance-coverages.js", "insurance-advisor.js", "insurance-plan.js",
    "insurance-match.js", "insurance.js", "members.js", "members.css", "config.js",
    "pdf-import.css", "pdf-import.js", "pdf-reader.mjs"]) {
    app.get("/" + file, (_req, res) => res.sendFile(file, { root: directory }));
  }
  // Local browser-only PDF rendering. No request handler accepts a PDF.
  const pdfRoot = fileURLToPath(new URL("./node_modules/pdfjs-dist/", import.meta.url));
  for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs", "pdf.renderer.min.mjs"]) {
    app.get("/pdfjs/" + file, (_req, res) => res.type("application/javascript")
      .sendFile("legacy/build/" + file, { root: pdfRoot }));
  }
  for (const folder of ["cmaps", "standard_fonts", "wasm"]) {
    app.use("/pdfjs/" + folder, express.static(pdfRoot + folder, { index: false, redirect: false }));
  }
  app.use(route(async (req, res, next) => {
    const token = sessionToken(req);
    const member = await membership(token);
    if (member?.status !== "approved") {
      if (token) res.clearCookie(COOKIE, cookieOptions);
      if (req.path.startsWith("/api/") || req.method !== "GET") return fail(res, 401, "로그인이 필요합니다.");
      res.set("Content-Security-Policy", "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
      return res.sendFile("login.html", { root: directory });
    }
    req.member = member;
    req.sessionToken = token;
    next();
  }));
  app.use(express.json({ limit: "1mb" }));
  app.get("/api/auth/me", (req, res) => res.json(req.member));

  app.use("/api/members", (req, res, next) => {
    if (req.member.is_admin !== true) return fail(res, 403, "관리자만 회원을 관리할 수 있습니다.");
    next();
  });
  app.get("/api/members", route(async (req, res) => {
    const r = await api("/rest/v1/gene_members?select=user_id,email,status,registered_at&is_admin=eq.false&order=registered_at.desc", { token: req.sessionToken });
    if (!r.ok) return fail(res, 403, "회원 목록을 조회할 수 없습니다.");
    res.json(r.data);
  }));
  app.post("/api/members/:id", route(async (req, res) => {
    const id = req.params.id, status = req.body?.status;
    if (!uuid.test(id) || id === req.member.user_id || !["approved", "suspended"].includes(status)) {
      return fail(res, 400, "변경할 회원과 상태를 확인해 주세요.");
    }
    const r = await api("/rest/v1/gene_members?user_id=eq." + id + "&is_admin=eq.false&select=user_id,status", {
      token: req.sessionToken, method: "PATCH", body: { status }, representation: true
    });
    if (!r.ok || r.data?.length !== 1) return fail(res, 403, "회원 상태를 변경하지 못했습니다.");
    res.json(r.data[0]);
  }));

  app.get("/api/records", route(async (req, res) => {
    const r = await api("/rest/v1/consultations?select=*&consultant_id=eq." + req.member.user_id + "&order=created_at.desc", { token: req.sessionToken });
    if (!r.ok) return fail(res, 403, "내 상담기록을 읽을 수 없습니다.");
    res.json(r.data);
  }));
  app.post("/api/records", route(async (req, res) => {
    const { client_alias, client_info, client_note, gene_states, mutation_count, ai_report, ai_model } = req.body || {};
    const body = { consultant_id: req.member.user_id, client_alias, client_info, client_note, gene_states,
      mutation_count: Number(mutation_count) || 0, ai_report, ai_model };
    const r = await api("/rest/v1/consultations", { method: "POST", token: req.sessionToken, body });
    if (!r.ok) return fail(res, 400, "상담기록을 저장하지 못했습니다.");
    res.status(201).json({ ok: true });
  }));
  app.delete("/api/records/:id", route(async (req, res) => {
    if (!uuid.test(req.params.id)) return fail(res, 400, "기록을 확인해 주세요.");
    const r = await api("/rest/v1/consultations?id=eq." + req.params.id + "&consultant_id=eq." + req.member.user_id, {
      method: "DELETE", token: req.sessionToken, representation: true
    });
    if (!r.ok || r.data?.length !== 1) return fail(res, 404, "삭제할 기록이 없습니다.");
    res.json({ ok: true });
  }));
}
