# SEO Time Machine

Free SEO domain history analyzer based on the Internet Archive Wayback Machine.

Live web MVP: https://pokazmnie.pl/narzedzia/seo-time-machine

This repository contains the extracted core analyzer, public TypeScript types, a small CLI and an example Markdown report. The live browser version still runs inside the `pokazmnie.pl` codebase, but the main logic is available here for review and reuse.

## What It Does

SEO Time Machine helps you do a quick historical check of a domain before starting SEO work, buying an aged domain or investigating a suspicious project history.

The MVP checks:

- sampled Wayback Machine captures for a domain,
- historical title, meta description, H1, canonical and robots meta,
- schema presence and approximate word count,
- historical URL samples from the Wayback CDX index,
- parking, spam and topic-drift signals,
- current homepage SEO snapshot,
- a Markdown report that can be copied into notes or given to an AI agent.

## Quick Start

```bash
npm install
npm run build
node dist/cli.js example.com --mode quick
```

After building, you can run the compiled CLI:

```bash
node dist/cli.js example.com --mode quick
node dist/cli.js pokazmnie.pl --mode standard --out report.md
node dist/cli.js wikipedia.org --json
```

The CLI prints Markdown by default. Use `--json` if you want the full structured report.

## Use As A Module

When installed from this repository or used as a workspace package:

```ts
import { analyzeSeoTimeMachine } from '@pokazmnie/seo-time-machine'

const report = await analyzeSeoTimeMachine('example.com', 'quick')

console.log(report.score)
console.log(report.markdown)
```

Main exported types:

- `SeoTimeMachineReport`
- `SeoSnapshot`
- `HistoricalUrlSample`
- `LiveSnapshot`
- `CdxCapture`
- `SeoTimeMachineMode`

## Project Structure

```txt
src/core.ts       core analyzer and report builder
src/index.ts      public exports
src/cli.ts        command-line wrapper
examples/         example Markdown report
```

## Data Sources

The MVP uses only free/public sources:

- Internet Archive Wayback Machine CDX API,
- sampled archived HTML snapshots,
- a live homepage fetch for the current SEO snapshot.

It does not store raw archived HTML by default. The extracted fields are enough for the first report.

## Hosted Limits

The hosted version on `pokazmnie.pl` is intentionally small and polite:

- quick mode: up to 5 archived HTML snapshots,
- standard mode: up to 8 archived HTML snapshots,
- CDX URL/capture records are capped and sampled,
- the request has a strict time budget, so very slow Wayback responses may return a smaller report.

Wayback Machine is a public archive, not a paid SEO database. It can be slow, incomplete or temporarily unavailable.

## What It Does Not Do

This MVP is intentionally free and limited.

- No paid SEO APIs.
- No backlink profile.
- No Ahrefs, Semrush, Majestic or DataForSEO.
- No Google Search Console or GA4 data.
- No rank tracking.
- No login or billing.
- No full reconstruction of archived websites.

The result is a first-pass forensic report, not a final SEO verdict.

## Example Output

See [`examples/example-report.md`](examples/example-report.md).

## Roadmap

- Add parser-focused tests for archived HTML.
- Add a small cache adapter for repeated local runs.
- Add example JSON reports.
- Add an MCP adapter for agent workflows.
- Extract more of the live web UI documentation into this repository.

## Brand

SEO Time Machine is part of the `pokazmnie.pl` SEO automation lab: practical tools, transparent limits, public learning and no hidden paid-data dependency in the first MVP.
