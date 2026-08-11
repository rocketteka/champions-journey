# Champions Journey ↔ Live LMS

The live workbook stack from [CRM-vibecoding](https://github.com/aza9908/CRM-vibecoding) lives in `lms/` and is branded for Champion's Journey.

## What integrates

| CJ surface | LMS surface |
|------------|-------------|
| `/app/live.html` — join by code (CJ UI) | `POST /sessions/join` + redirect to `/[locale]/live/:id` |
| Profile → Live / Start live | LMS join + teacher lessons |
| CRM session → «Запустить live-тетрадь» | `/[locale]/teacher/lessons` |

Env (CJ Vite):

```bash
VITE_LMS_WEB_URL=http://localhost:3000
VITE_LMS_API_URL=http://localhost:3001
```

LMS API `.env` must allow the CJ origin:

```bash
WEB_ORIGIN=http://localhost:3000,http://localhost:5173
```

## Run locally

```bash
# infra
cd lms && docker compose up -d
cp apps/api/.env.example apps/api/.env   # fill JWT secrets + GROQ (optional)
npm install
npm run db:migrate
npm run dev:api   # :3001
npm run dev:web   # :3000

# CJ PWA (separate terminal)
cd .. && npm run dev   # :5173
```

Students: Home → **Live-урок** → code + name → workbook.  
Teachers: CRM session or Profile → **Запустить live** → LMS lessons dashboard.

Join from CJ posts to the LMS API, then opens the live workbook with a `#cj_pt=`
hash handoff (origins differ, so localStorage cannot carry the participant JWT).

## Security notes (pre-integration review)

Fixed in this tree:

- Teacher `focus:set` is org-scoped
- Student answers go to teacher room only
- Public join ignores spoofed `userId`
- Groq key scrubbed from `.env.example`
- `POST /auth/logout` clears refresh cookie

Still open: refresh-token revoke store, rate limits, access token in localStorage (XSS).
