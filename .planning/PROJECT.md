# Dof3a (دفعة)

## What This Is

AI-powered study helper for Sudanese Year 12 Certificate students (الشهادة السودانية). Provides subject-aware chat with RAG-backed answers, auto-generated quizzes, study guides, and past exam papers — all bilingual (Arabic primary, English secondary) with an RTL-first dark-themed UI.

## Core Value

Students get accurate, curriculum-aligned answers to their study questions — powered by RAG over ingested course materials, not generic AI hallucinations.

## Requirements

### Validated

- ✓ AI chat with RAG retrieval from ingested course documents — existing
- ✓ Subject-aware conversations (sciences/arts academic paths) — existing
- ✓ Auto-generated quizzes with grading and score tracking — existing
- ✓ Study guide generation from course materials — existing
- ✓ Past exam papers archive — existing
- ✓ Supabase auth (signup, login, profiles) — existing
- ✓ Student onboarding with academic path selection — existing
- ✓ Bilingual support (Arabic/English) with language preference — existing
- ✓ RTL-first dark theme UI (Cosmic Focus design) — existing
- ✓ Document ingestion pipeline (PDF + OCR) — existing
- ✓ Streaming chat responses via SSE — existing
- ✓ Dashboard with progress tracking — existing
- ✓ Security hardening (CVE patch, auth, Zod, headers, CSP, XSS fix) — v1.0
- ✓ Daily usage limits with tunable caps — v1.0
- ✓ Mobile navbar fix, 404, robots.txt, privacy policy — v1.0
- ✓ Rate limiting, prompt injection guardrails — v1.0

### Active

- [ ] French subject bilingual format (Arabic instructions + French content)
- [ ] Quiz alignment with exam guide topics and past paper patterns
- [ ] Past papers library (browse/download by subject and year)
- [ ] AI-generated solutions for papers without official solutions
- [ ] Ingest past papers into RAG for better quiz and chat quality

### Out of Scope

- Mobile native app — web-first, mobile later
- Paid tier / payment integration — launching free
- Admin dashboard — manage via Supabase dashboard directly
- Real-time collaboration — individual study tool
- OAuth social login — email/password via Supabase auth is sufficient

## Current Milestone: v1.1 Exam Alignment & Past Papers

**Goal:** Make quizzes match real Sudan Certificate exams and give students access to past papers with solutions.

**Target features:**
- Fix French subject to use Arabic+French bilingual format
- Align quiz generation with exam guide topics and past paper patterns
- Past papers library — browse/download organized by subject and year
- AI-generated solutions for papers without official solutions
- Ingest exam papers into RAG for better quiz and chat quality

**Source:** https://hussamabdin.com/edsudan/ (papers saved to Drive, ingested via Colab)

## Context

- v1.0 shipped: security hardening, usage limits, mobile fixes — live at dof3a.vercel.app
- Student feedback: French exams should be bilingual (Arabic+French), quizzes ask wrong topics
- Past papers from hussamabdin.com/edsudan/ are the key source for exam alignment
- Papers saved to Google Drive first (downloading is slow), ingested via Colab notebook
- AI provider: Google Gemini API (server-side only, via GEMINI_API_KEY)
- Database: Supabase (PostgreSQL + pgvector for 768-dim embeddings, RLS enabled)

## Constraints

- **Tech stack**: Next.js 14 App Router, TypeScript, Tailwind, Supabase — no changes
- **Budget**: Free launch, no paid services beyond existing Gemini API + Supabase free tier
- **Usage limits**: Must be tunable without redeployment (Supabase config table)
- **Security**: Must address all confirmed audit findings before launch
- **RTL**: Arabic-first, all new UI must respect RTL layout

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Usage limits stored in Supabase table | Tunable without redeployment, no Redis/Upstash needed | — Pending |
| Verify audit findings against code before fixing | Black-box audit may have false positives | — Pending |
| Free launch with flat daily limits | Protect API costs while validating with real students | — Pending |

## Evolution

This document evolves at phase transitions and milestone boundaries.

**After each phase transition** (via `/gsd-transition`):
1. Requirements invalidated? -> Move to Out of Scope with reason
2. Requirements validated? -> Move to Validated with phase reference
3. New requirements emerged? -> Add to Active
4. Decisions to log? -> Add to Key Decisions
5. "What This Is" still accurate? -> Update if drifted

**After each milestone** (via `/gsd-complete-milestone`):
1. Full review of all sections
2. Core Value check — still the right priority?
3. Audit Out of Scope — reasons still valid?
4. Update Context with current state

---
*Last updated: 2026-04-12 after milestone v1.1 start*
