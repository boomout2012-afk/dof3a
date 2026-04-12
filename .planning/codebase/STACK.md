# Technology Stack

**Analysis Date:** 2026-04-11

## Languages

**Primary:**
- TypeScript 5.7+ - All application code (strict mode enabled)

**Secondary:**
- JavaScript - Configuration files (next.config.js, postcss.config.js, tailwind.config.ts)
- SQL - Database schemas and migrations

## Runtime

**Environment:**
- Node.js (no specific version locked, uses npmrc defaults)

**Package Manager:**
- npm 10+ (based on package-lock.json)
- Lockfile: `package-lock.json` (present)

## Frameworks

**Core:**
- Next.js 14.2.21 - App Router framework (App Router only, no pages/ directory)
- React 18.3.1 - UI rendering engine

**Styling:**
- Tailwind CSS 3.4.16 - Utility-first styling
- tailwindcss-animate 1.0.7 - Animation utilities
- class-variance-authority 0.7.1 - Variant-based component styling
- clsx 2.1.1 - Conditional className utility

**Typography & Content:**
- react-markdown 9.0.1 - Markdown rendering for study materials
- remark-gfm 4.0.1 - GitHub Flavored Markdown support
- remark-math 6.0.0 - LaTeX math expression support
- rehype-katex 7.0.1 - KaTeX rendering for math
- KaTeX 0.16.42 - Mathematical typesetting

**Testing:**
- Vitest 4.1.2 - Unit test runner

**Build/Dev:**
- tsx 4.19.0 - TypeScript execution for scripts
- PostCSS 8.4.49 - CSS transformation pipeline
- Autoprefixer 10.4.20 - CSS vendor prefix insertion
- ESLint 8.57.1 - Code linting (Next.js config)
- eslint-config-next 14.2.21 - Next.js ESLint rules

## Key Dependencies

**Critical:**
- @supabase/supabase-js 2.47.0 - PostgreSQL database and auth SDK
- @supabase/ssr 0.5.0 - Server-side rendering support for Supabase auth
- googleapis 171.4.0 - Google APIs client (for Gemini integration)

**Document Processing:**
- pdf-parse 2.4.5 - PDF text extraction (for digital PDFs)
- pdfjs-dist 4.0.379 - PDF.js library for rendering PDF pages
- tesseract.js 7.0.0 - OCR (Optical Character Recognition) for scanned documents

**Database:**
- pg 8.20.0 - PostgreSQL client for direct queries

**UI/UX:**
- lucide-react 0.468.0 - Icon library
- next-themes 0.4.6 - Theme management (dark/light mode)
- canvas-confetti 1.9.4 - Confetti animation effect
- cheerio 1.2.0 - DOM manipulation for HTML parsing

**Environment & Config:**
- dotenv 17.3.1 - Environment variable loading
- open 11.0.0 - Open URLs in browser

## Configuration

**Environment:**
- Configured via `.env.local` (not committed)
- Reference template: `.env.local.example`
- Key public vars prefixed with `NEXT_PUBLIC_` (safe for client-side)

**Build:**
- next.config.js - Next.js configuration (minimal, reactStrictMode enabled)
- tailwind.config.ts - Custom theme extension with RTL support, animations, custom colors
- tsconfig.json - TypeScript strict mode, path aliases (@/* → ./src/*)
- postcss.config.js - PostCSS + Tailwind + Autoprefixer pipeline
- .eslintrc.json - ESLint using Next.js core-web-vitals config

## Platform Requirements

**Development:**
- Node.js runtime
- npm for package management
- TypeScript 5.7+

**Production:**
- Deployment target: Vercel (indicated by .vercelignore and serverless function handling in `src/app/api/chat/route.ts`)
- Edge function compatible (SSR required for Supabase auth)

---

*Stack analysis: 2026-04-11*
