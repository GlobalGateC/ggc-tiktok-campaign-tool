# GGC TikTok Campaign Tool

A private dashboard for Global Gate Consulting. The team sets up a campaign, the AI suggests topics and makes short videos in English and Spanish, the team reviews and approves them, and downloads the approved videos to post on TikTok by hand.

Built by ASTRA-11.

## What is where

| Folder | What it holds |
|---|---|
| `dashboard/` | The website (Next.js). Deploy this folder to Vercel: set **Root Directory** to `dashboard`. |
| `supabase/migrations/` | The database setup, run in order in the Supabase SQL editor. |
| `tools/` | Small command-line helpers (add a team member, check the database, make one video). |
| `workflows/` | The video-making procedure in plain language. |

## Settings

Copy `.env.example` to `.env` and fill it in. Never commit `.env`. On Vercel the same names go under Project, Settings, Environment Variables, plus `CRON_SECRET` and `AI_MODE`.

## Run it on your computer

```
cd dashboard
npm install
npm run dev
```

Tests: `npm test`.
