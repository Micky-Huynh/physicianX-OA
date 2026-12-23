# CV to job matches

A physician uploads a CV, checks the profile we draft from it, and sees how all 12 sample jobs fit and why.

## Run it

You need Node 22 or newer and a free [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env.local   # then add your GEMINI_API_KEY
npm run dev
```

Open http://127.0.0.1:3000 and upload a PDF from `fixtures/cvs/`. It is read straight away and opens for review. If you add several, the first one opens and the others wait on the home screen. Use synthetic CVs only.

`INTERFAZE_API_KEY` is optional. It adds OCR for scanned CVs and a backup reader if Gemini is down. Set `EXTRACTION_MODE=interfaze` to have it read every CV first, with Gemini seeing only its transcription.

## How it works

1. **Read.** The server checks the file, then Gemini returns a structured draft. Scans go through Interfaze OCR first.
2. **Verify.** Code checks that the AI's quotes appear in the PDF and say what they are cited for. Being eligible for a visa is kept apart from needing support, and a "maybe" place apart from a firm one. Unsupported, ambiguous or outdated details are flagged for review.
3. **Review.** The physician fixes or confirms fields. Anything left flagged counts as unknown, never as a yes or no.
4. **Match.** Plain code scores each job. The AI never sets a score.

The match % adds up points for specialty (35), practice focus (15), experience (15), skills (15), location (10), work type (5) and languages (5), using only what the job asks for. A location or work type the physician hasn't answered is left out of the score, and coverage shows how much could be checked. Licences, boards, visas and required experience are checked separately, so a high % can still have a blocker. The weights are a starting judgment, not fitted to hiring data.

## Saved matches

Confirming a profile saves all 12 matches to `saved-matches/`, one JSON file per CV: rank, score, status, tags, comments, requirement checks and the points breakdown. Updating the profile or the TN switch replaces that file. **Download JSON** gives you the same data. The folder is gitignored because the reasons and file names can reveal details about a physician.

On Cloudflare the same JSON goes to private KV storage and is deleted after 7 days.

## Deploy to Cloudflare

The app runs on Cloudflare Workers through OpenNext. Use the Workers Paid plan: reading a PDF took 6 to 57 ms of CPU here, and the free plan allows 10 ms per request.

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npm run cf:deploy
```

Anyone with the link can use the site. The first deploy creates the KV storage. `INTERFAZE_API_KEY` is optional and set the same way.

To try it locally first, put `GEMINI_API_KEY` in `.dev.vars`, then run `npm run cf:preview`.

- **Daily limit:** about 200 CV reads across the whole site, to protect the Gemini quota. Change it in `cloudflare/guard.ts`.
- **Limits per visitor:** 10 CVs and 30 saves a minute, counted separately in each Cloudflare location.
- **Requests:** posts from other sites and oversized files are refused before the app runs. Security headers are set on every page and API response.
- **Keys:** always deploy with `npm run cf:deploy`. OpenNext copies `.env.local` into its build, and this command removes it and checks that no local key is left.

## Code map

| Path | Purpose |
|---|---|
| `src/server/` | PDF checks, AI providers and fallback |
| `src/lib/draft.ts` | Prompt, AI output format and evidence checks |
| `src/lib/evidence.ts` | Rules for what a quote does and doesn't support |
| `src/lib/profile.ts` | Profile format |
| `src/lib/jobs.ts` | How each posting is interpreted. `jobs.json` is unchanged |
| `src/lib/matching.ts` | Scoring and requirement checks |
| `src/lib/analytics.ts` | The three events and their allowed properties |
| `src/lib/match-export.ts` | Format of the saved JSON |
| `src/components/` | Upload, review and results screens |
| `cloudflare/` | Limits, request checks and security headers for the hosted demo |
| `src/app/globals.css` | Colours, type and shapes matched to physicianx.com |

## Analytics

Events print to the browser console. None can contain CV content.

| Event | Question it answers |
|---|---|
| `extraction_finished` | Are CVs being read, and how fast? |
| `profile_confirmed` | How much did the physician have to fix? |
| `match_explanation_opened` | Which matches do people want explained? |

## Checks

```bash
npm test            # offline, with AI calls faked
npm run typecheck
npm run lint
BASE_URL=http://127.0.0.1:3000 node scripts/live-check.mjs   # real AI calls; needs the dev server running
```

### Extraction eval

Compares Gemini reading the PDF with Gemini reading Interfaze's transcription, against hand-written answers for the three sample CVs.

```bash
npm run eval:extraction                                    # offline: scorer tests, then replays recorded drafts with current rules
npm run eval:extraction:live -- --tier core                # shows the planned calls
npm run eval:extraction:live -- --tier core --confirm      # makes them
```

Direct Gemini stays the default: accuracy was about the same (F1 0.98 and 0.97) and it was over twice as fast. Interfaze is worth using for scans, where it leaves far fewer fields to review. Neither version passed every gate on both formats. See the [decision](evals/extraction/reports/DECISION.md) for the errors and limits.

The seven benchmark physicians in `tests/benchmark.test.ts` were known during development. They catch regressions but don't prove ranking quality.

## Limits

- Not ready for real CVs. That needs sign-in, provider data agreements, and retention and deletion rules. The hosted demo is public, with basic rate limits only.
- Refreshing the page starts over. Match results stay on disk, but the app doesn't load them back in.
- Quote checks prove that text is in the CV, not that the AI understood it. The review step covers that gap.
- Credentials are compared with postings, not verified.
