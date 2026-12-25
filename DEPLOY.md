# 배포 가이드

외부(인터넷)에서 접속 가능한 주소로 올리는 방법입니다. 민감정보(키)는 **코드에 넣지 않고** 각 플랫폼의 환경변수에 입력합니다.

> ⚠️ 유전·건강정보를 다루는 서비스입니다. 실서비스로 배포하기 전 **HTTPS 적용(대부분 플랫폼 기본 제공)**, **개인정보 처리방침/동의**, **접근권한 관리**를 반드시 점검하세요.

---

## 방법 A. Render (추천 · 무료 · GitHub 연동)

1. **GitHub에 올리기**
   ```bash
   cd C:\Users\mcjac\gene-platform
   git init && git add . && git commit -m "init: gene platform"
   # GitHub에서 빈 저장소 생성 후:
   git remote add origin https://github.com/<내계정>/gene-platform.git
   git branch -M main && git push -u origin main
   ```
2. [render.com](https://render.com) 가입 → **New ▸ Blueprint** → 방금 올린 저장소 선택
   - 루트의 `render.yaml` 을 자동 인식합니다.
3. 배포 설정에서 **환경변수 입력**:
   - 기본 `LLM_PROVIDER=openai`에서는 `OPENAI_API_KEY`를 입력합니다. `OPENAI_ANALYSIS_MODEL=gpt-6.3-astra`는 리포트, `OPENAI_MODEL=gpt-4o-mini`는 보험 상품 매칭에 사용합니다.
   - Gemini를 선택할 경우 `LLM_PROVIDER=gemini`와 `GEMINI_API_KEY`를 설정합니다.
   - 아래 회원 인증 설정을 확인하고 `APP_ORIGIN`에 실제 서비스 주소를 지정합니다.
4. **Create** → 몇 분 뒤 `https://gene-platform-xxxx.onrender.com` 발급. 끝.

> 무료 플랜은 일정 시간 미사용 시 잠들었다가 첫 요청에 수십 초 깨어나는 특성이 있습니다. 상시 가동이 필요하면 유료 플랜 또는 Railway를 쓰세요.

---

## 방법 B. Railway (GitHub 없이 CLI로 바로)

```bash
npm i -g @railway/cli
railway login
cd C:\Users\mcjac\gene-platform
railway init
railway up
```
- 대시보드에서 **Root Directory = `server`**, 환경변수 `LLM_PROVIDER`와 해당 API 키를 설정합니다.

---

## 방법 C. Docker (어디서나 동일)

저장소에 `Dockerfile` 이 있습니다. Docker를 지원하는 어떤 호스팅(Fly.io, Cloud Run, 자체 서버)에서도 그대로 빌드됩니다.
```bash
docker build -t gene-platform .
docker run -p 3000:3000 -e GEMINI_API_KEY=... gene-platform
```

---

## 회원 인증과 Gmail 발송

1. 기존 설치는 연결된 Supabase 서울 프로젝트를 사용합니다. 새 설치에서는 `supabase/migrations`의 SQL을 순서대로 적용하고 서버에 `SUPABASE_URL`과 `SUPABASE_PUBLISHABLE_KEY`를 함께 지정합니다. 서비스 역할 키는 사용하지 않습니다.
2. 첫 가입 전에 Supabase SQL Editor에서 `insert into gene_private.owner_email(email) values ('admin@example.com');`을 실제 관리자 이메일로 한 번 실행합니다. 지정된 이메일이 인증되어야 관리자 계정이 됩니다. 최초 가입자나 가입 요청의 메타데이터에 권한을 주지 않습니다.
3. Supabase Authentication에서 이메일 가입과 Confirm email을 켭니다. Site URL은 운영 서비스 주소로 설정합니다. 서버의 `APP_ORIGIN`은 같은 주소로 끝에 슬래시 없이 입력합니다. 현재 주소는 `https://gene-platform.onrender.com`입니다.
4. Authentication의 SMTP 설정에서 Custom SMTP를 켭니다. 발신 주소와 사용자명은 발송용 Gmail 주소로 지정하고, 호스트 `smtp.gmail.com`, 포트 `465`, 비밀번호는 2단계 인증 후 발급한 [Google 앱 비밀번호](https://myaccount.google.com/apppasswords)를 사용합니다. SMTP 비밀값은 Supabase 대시보드에서만 입력하세요. Workspace 정책에서 앱 비밀번호를 허용해야 합니다.
5. SMTP 연결 전에는 Supabase 내장 메일이 팀 주소에만 제한적으로 발송됩니다. 신규 가입자가 메일의 링크로 인증을 마치면 Supabase의 `gene_member_confirmed` 트리거가 가입을 자동 승인합니다. 인증 전에는 로그인이 차단되고 인증 후에는 비밀번호로 로그인할 수 있는지 점검하세요. SQL Editor에서 `supabase/checks/verified_signup.sql` 전체를 실행하면 외부 발송 없이 가입과 정지 동작을 검사하고 임시 데이터를 롤백합니다.
6. 비밀번호 로그인 후 발급된 토큰은 Secure, HttpOnly 속성의 호스트 전용 쿠키로 전달됩니다. 서버는 PostgREST가 검증한 JWT와 현재 DB 세션을 확인합니다. 인증서가 있는 같은 출처로 배포합니다. Render 외 프록시 환경에서는 IP 제한에 사용하는 신뢰 프록시 수를 인프라에 맞추세요.

## 보험 공시 조회 설정

Render 서비스의 **Environment**에서 `DATA_GO_KR_SERVICE_KEY`에 공공데이터포털 일반 인증키(Decoding)를 등록합니다. 같은 계정에서 [예금보험공사 예금자보호 금융상품](https://www.data.go.kr/data/3037352/openapi.do)과 [금융위원회 실손보험정보](https://www.data.go.kr/data/15094797/openapi.do)의 활용을 각각 신청하세요.

서버가 시작될 때 처음 수집하고, 이후 실행 중에는 매일 한국 시간 오후 1시 10분이 지난 뒤 다시 수집합니다. Render 무료 서비스가 쉬고 있으면 다음 실행 시 갱신합니다. 출처별로 마지막 페이지까지 성공한 자료를 검색에 반영합니다. 화면에서 공시 기준일·등록일과 수집 시간을 구별해 확인할 수 있습니다.

재시작 후에도 마지막 성공 자료를 보관하려면 서버 환경변수 `INSURANCE_DATABASE_URL`에 PostgreSQL 연결 문자열을 등록하세요. 기존 Supabase 프로젝트에서는 **Connect → Session pooler**의 연결 문자열을 사용할 수 있습니다. 서버의 DB 계정은 첫 실행 시 `insurance_catalog` 스키마와 `snapshots` 테이블을 생성할 권한이 필요합니다. 연결 문자열은 서버에만 저장하세요. DB를 설정하지 않으면 실행 중에는 메모리에 보관하며, 재시작 후 다시 수집합니다.

확인은 메인 화면의 **보험사별 공시 상품 조회** 또는 **보험상품 관리 → 보험사별 공시 상품 조회**에서 할 수 있습니다. 실손보험은 확인할 담보·가입 연령·성별을 선택하면 공시된 기준 보험료가 표시됩니다. 보호대상 목록은 예금보험공사 등재 범위이며 판매중단일이 비어 있으면 판매 여부를 미확인으로 표시합니다.
