# Cortex XSIAM Study Lab

Practice platform for the Palo Alto Networks **XSIAM Engineer** and **XSIAM Analyst** certifications.

- Two tracks, each with a Learning Center (use-case questions) and ExamTopics bank (with original exhibits), per-option explanations, bookmarks and retry.
- Username/password accounts (open sign-up), progress saved per account, per-track leaderboards graded on the server.
- Admin page: reset passwords, enable/disable, promote/demote admins, reset progress, delete users.

## Setup (Vercel)
1. In the Vercel project: **Storage → Create Database → Upstash (Redis)**, connect it to this project (adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`).
2. Redeploy. The first admin registers as `amirulwazi` using the one-time admin setup code.

## Layout
- `index.html` – the app
- `api/` – serverless functions (auth, data, progress, leaderboard, admin)
- `private/` – question banks, served only to signed-in users through `/api/data`

Practice questions are unofficial; verify against Palo Alto Networks documentation.

Created by Ts. Amirul Wazi.
