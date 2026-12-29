# ProofPack

**Local-first evidence packs for real project work.** Every claim, the proof behind it, and an honest list of what is still missing. It runs entirely in your browser: no account, no server, no upload.

**[Open the live application](https://proofpack-one.vercel.app/)** · [Browser audit](qa-results.json)

## App preview

![ProofPack project workspace with evidence, readiness and missing-proof audit](screenshots/07-desktop-preview.png)

*An actual screenshot of the fictional sample project.*

| Desktop dashboard | Mobile review |
| --- | --- |
| ![ProofPack dashboard](screenshots/01-dashboard-empty.png) | <img src="screenshots/08-mobile-preview.png" width="320" alt="Mobile project workspace, with readiness and missing-proof badges" /> |

## Who it is for

| Audience | What to do with ProofPack |
| --- | --- |
| Students and job applicants | Assemble evidence-backed claims for internships, applications and portfolio reviews. |
| Hackathon teams and indie builders | Package runnable links, screenshots, test reports and limitations for a judge or reviewer. |
| Engineers preparing a handoff | Identify missing artifacts before sharing a project's results. |

## Try a complete workflow

1. Open the live app and load the fictional demo, or create your own project.
2. Record a specific project claim and attach the screenshot, result file or reference that supports it.
3. Review the audit flags, manually check the evidence, and fix any unsupported claim.
4. Export the Markdown or ZIP evidence pack, including recorded gaps and hashes, then save a JSON backup if you need to move devices.

The audit is a review aid, not an external certification of the claims.

---

## Why this exists

A portfolio says what you did. It rarely shows it. Recruiters, hackathon judges and admissions readers get a list of adjectives and a GitHub link, and they have no quick way to tell a real project from a confident description of one.

The tools that fix this (Anotly, DevvMe, Fitfolio) are hosted products: you create an account, your evidence lives on their servers, and the output is a profile behind a login. ProofPack takes the opposite position. The evidence stays on your machine, and what you hand over is a portable pack: a Markdown report, a ZIP of the actual captures with sha256 hashes, and a visible list of the claims you could not back up.

The second idea is the useful one. A tool that only helps you present well will let you publish a claim you cannot defend. ProofPack audits first: it flags missing proof, thin proof, claims with numbers and no test report, and evidence you have not actually opened and checked. Then it exports, gaps included.

## What it does

- **Projects** with role, timeframe, repository and demo links.
- **Claims**: one sentence each, typed (feature, performance, reliability, security, impact).
- **Evidence per claim**: screenshots, files, links (repository, live demo, test report, docs) and notes.
- **Missing-proof audit** on every claim, recomputed as you add evidence.
- **Readiness score** across the project, with the exact gaps listed.
- **Markdown report** you can paste into an application or a submission form.
- **ZIP evidence pack**: `report.md`, `manifest.json`, `README.txt`, `evidence/` with sha256 hashes computed in the browser.
- **Backup and restore** as a single JSON file, including the evidence bytes.
- **Installable PWA** with a real offline mode: it opens and works with the network off.
- **Demo project** with invented data, so you can see the whole flow before adding anything real.

## The proof rules

These are the actual rules in `lib/model.ts`. They are deliberately conservative and explainable, not a score out of nowhere.

| Status | When |
| --- | --- |
| **Missing proof** | The claim has no evidence at all. |
| **Thin proof** | Evidence exists but is only a written note, or only links with no captured artifact. A link can rot; a capture cannot. |
| **Proven** | At least one captured artifact (screenshot or file) or a link plus an artifact. |

Flags added on top of the status:

- **"Claim states a number"** when the text matches a supported numeric metric pattern and no test report link or result file is attached.
- **"Not yet checked"** while any evidence item has no manual check recorded. "Mark all checked" records your own check, with a timestamp. ProofPack never invents that timestamp.
- Readiness = (proven + half of thin) / all claims, so thin proof counts for something and missing proof counts for nothing.

## Privacy model

This is a property of the build, not a paragraph in a policy.

- Projects and files are written to IndexedDB in your browser. There is no backend, no database, no API key and no third-party script in the page.
- The page ships a Content-Security-Policy with `connect-src 'self'` and `object-src 'none'`, so the browser itself refuses to send data to another origin. `default-src 'self'` also means no CDN fonts and no remote scripts.
- The service worker only ever caches same-origin URLs.
- The browser audit verifies requests made during the tested workflows are same-origin (apart from local blob/data URLs). Backup imports decode embedded data directly rather than fetching URLs, validate records before writing, and restore a separate copy without overwriting existing projects.
- Clearing site data deletes everything. That is why backup and restore exist.

**What ProofPack does not verify.** It checks link format, not link liveness. It cannot tell whether a screenshot is genuine or a claim is true. It hashes files at export so a reader can confirm the bytes match the report. Anything past that would be invented confidence, and a review tool that fabricates confidence is worse than none.

## Export format

`report.md` looks like this:

```markdown
# Evidence pack — Orbit Notes

Generated 29 Dec 2026, 01:35 by ProofPack 1.0 (local export, no server involved).

## Project
- **Role:** Solo build
- **Repository:** https://github.com/example/orbit-notes

## Proof summary
- Claims: 3
- Proven: 1
- Thin proof: 1
- Missing proof: 1
- Readiness score: 50/100 (proven counts fully, thin counts half)

## Claim 1 — Performance

Cut cold start from 900ms to 240ms by moving note parsing into a worker.

**Status:** Proven

Evidence:
- **Screenshot / image** — `capture.png` (7.9 KB) · sha256 `c028950abe11…` · added 29 Dec 2026 · checked by author 29 Dec 2026
- **Test report** — <https://example.com/orbit-notes/benchmarks> · format checked only, not fetched · added 29 Dec 2026

## What this pack does not claim
- ProofPack does not contact the network. Links below were checked for format only; none were fetched or verified.
- Files were hashed locally at export time so a reader can confirm the bytes they received match this report.
- Nothing here is an external attestation. Every "checked by author" note is the author's own manual check.
```

`manifest.json` is the machine-readable version: project metadata, every claim with its status and gaps, every evidence item with `storedPath` and `sha256`, and the app version. A reader can verify a file with `sha256sum evidence/01-capture.png`.

## Stack

| Layer | Choice |
| --- | --- |
| Framework | Next.js 15, App Router, static export (`output: 'export'`) |
| Language | TypeScript 5.9, `strict` and `noUncheckedIndexedAccess` on, no `any` in the source |
| UI | React 19 client components |
| Storage | IndexedDB, no database package |
| Files | JSZip in the browser, WebCrypto for sha256 |
| Offline | Hand-written service worker, same-origin cache only |
| Styling | Hand-written CSS in `app/globals.css` with a token layer (custom properties for colour, type and radius) |

The hand-written CSS token layer is intentional. The release pins compatible, audited dependency versions; Puppeteer is used only in the local test runner and PostCSS in the build, not for evaluating user uploads.

Type checking runs in two places: `next build` checks types as part of the production build, and `npm run typecheck` runs `tsc --noEmit` on its own.

## Run it

```bash
npm ci --ignore-scripts
npm run dev        # development, http://localhost:3000
npm run build      # static export into out/
npm run serve      # serve the built app on http://127.0.0.1:4173
```

The build is a static export (`output: 'export'`), so `out/` deploys to any static host: GitHub Pages, Netlify, Cloudflare Pages, S3. Nothing server-side is required, and nothing is configured to deploy automatically.

Note: the service worker registers only in a production build, which is why `npm run serve` is the right way to test offline behaviour locally.

## Tests

```bash
npm run typecheck   # tsc --noEmit, strict
npm test            # the browser suite
```

`tests/audit.mjs` drives the real production build in Chrome through Puppeteer. No mocks or substitute pages: assertions read the rendered application, IndexedDB, request log, or files actually downloaded by the browser.

Independent production-build browser run: **32 checks passed, 0 failed** (see [qa-results.json](qa-results.json)). The original supplied checks were rerun, with two additional restore-integrity/security regressions. The evidence, timestamps and screenshots use fictional data. Strict TypeScript and the production static build passed. The dependency lock was reconciled and the final npm audit reported zero known advisories at the time of the check; this is not a guarantee against unknown vulnerabilities.

What the suite covers:

| Area | Checks |
| --- | --- |
| Boot and empty state | App renders the dashboard, CSP meta present and restrictive |
| Core flow | Create project, add claims, attach screenshot, link and note evidence |
| Proof rules | Missing proof, thin proof, metric-without-test-report, "mark all checked" |
| Readiness | Score and counts match the evidence state |
| Exports | Markdown downloads and contains the right sections; ZIP opens with the right entries; sha256 in the manifest matches the bytes inside the ZIP |
| Persistence | Reload restores the project and its evidence |
| PWA | Manifest and icons served, service worker active, app renders offline |
| Mobile | 390 × 844, no horizontal overflow on dashboard or project view |
| Accessibility | axe-core, WCAG 2.1 A and AA: zero violations on both main screens |
| Keyboard | Skip link is the first tab stop |
| Privacy | Same-origin requests in core workflows; hostile backup URL rejected without a request or data changes |
| Backup restore | Imported copy preserves the original project and matches original evidence SHA-256; invalid imported URLs do not fetch or alter storage |
| Error states | Unsupported file type, non-backup JSON import, unknown project id |

The suite expects Chrome at `/usr/bin/google-chrome`. Set `PROOFPACK_CHROME_PATH` for another Chromium binary. Screenshots land in `screenshots/`.

## Architecture

![Architecture diagram](docs/architecture.png)

One browser tab, five layers:

| File | Responsibility |
| --- | --- |
| `lib/types.ts` | `Project`, `Claim`, `Evidence`, audit and backup types |
| `app/page.tsx`, `components/App.tsx` | Shell, hash routing, project state, toasts |
| `components/Dashboard.tsx`, `ProjectView.tsx`, `EvidenceDialog.tsx` | The three screens |
| `components/ui.tsx` | Button, badge, meter, modal, toasts, error boundary |
| `lib/model.ts` | Claim audit rules, status, gaps, validation |
| `lib/db.ts` | IndexedDB adapter (`projects`, `files`) |
| `lib/exporters.ts` | Markdown, ZIP, sha256, downloads |
| `lib/backup.ts` | Full JSON backup and restore |
| `public/sw.js` | App-shell cache for offline |

## Competitive landscape

Checked 29 December 2026. Descriptions are from each product's own homepage, not from a review site.

| Product | What it is | Where ProofPack differs |
| --- | --- | --- |
| [Anotly](https://www.anotly.com/) | "Proof-first hiring platform": structured projects, evidence attached to claims, hiring-readiness feedback, public proof profile. | Hosted account product with a public profile. ProofPack has no account and no profile; the output is a file you own and can attach anywhere. |
| [DevvMe](https://devv.me/) | Evidence-backed proof of work for developers, built from real projects and repository signals, with a proof-of-work profile and résumé bullets. | Turns evidence into a hosted profile and résumé copy. ProofPack stays format-agnostic and exports the evidence itself, with hashes, so it works for hackathons and admissions too. |
| [Fitfolio](https://fitfolio.io/) | Evidence-first career portfolio, "your data stays private", analysis over your documents, fit score. | Also a hosted platform with an analysis layer. ProofPack does no analysis of your content and makes no claims about you; it audits the claim-to-evidence link only. |
| [Devpost](https://devpost.com/) | Hackathon platform with structured project submissions judges read. | Devpost owns the submission. ProofPack produces evidence you can submit to Devpost, a college application or a recruiter, and it works offline in a judging room. |

The genuine difference, in one line: **the audit is adversarial and the output is portable.** Competitors help you present; ProofPack tells you what you cannot prove yet, then hands you a pack that does not depend on anyone's server staying up.

## Limitations

- **One browser, one device.** Data does not sync. Backup and restore is the only way to move it.
- **Links are not checked.** Format only. A dead link is caught by you, not by the app.
- **8 MB per file**, bounded by browser storage. Backup import accepts at most 64 MB; a larger backup cannot currently be restored. Large demo videos do not belong in a pack.
- **sha256 needs a secure context.** On `https://` or `localhost` hashes are computed; elsewhere the report says "sha256 unavailable" rather than inventing one.
- **Accessibility was tested with axe-core, not with screen-reader users.** Automated checks catch structural problems, not the whole experience.
- **Single user, no collaboration, no comments.** Sharing means sending the ZIP.

## Roadmap

- Claim templates per claim type (performance, reliability) with the evidence each one usually needs.
- Side-by-side comparison of two packs for a reviewer.
- Optional PDF rendering of the report.
- Import from a GitHub repository to pre-fill project metadata (would require an explicit network action, off by default).

## License

No license file is included; the public source is available for inspection and no additional license is granted.
