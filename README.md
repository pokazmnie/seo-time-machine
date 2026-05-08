# SEO Time Machine

Free SEO domain history MVP based on the Internet Archive Wayback Machine.

Live tool: https://pokazmnie.pl/narzedzia/seo-time-machine

## What it does

SEO Time Machine helps you do a quick historical check of a domain before starting SEO work, buying an aged domain, or investigating a suspicious project history.

The first MVP checks:

- sampled Wayback Machine captures for a domain,
- historical title, meta description, H1, canonical and robots meta,
- schema presence and approximate word count,
- historical URL samples from the Wayback CDX index,
- parking, spam and topic-drift signals,
- current homepage SEO snapshot,
- a Markdown report that can be copied into notes or given to an AI agent.

## What it does not do

This MVP is intentionally free and limited.

- No paid SEO APIs.
- No backlink profile.
- No Ahrefs, Semrush, Majestic or DataForSEO.
- No Google Search Console or GA4 data.
- No rank tracking.
- No login or billing.
- No full reconstruction of archived websites.

The result is a first-pass forensic report, not a final SEO verdict.

## Data sources

The MVP uses:

- Internet Archive Wayback Machine CDX API,
- sampled archived HTML snapshots,
- a live homepage fetch for the current SEO snapshot.

It does not store raw archived HTML by default. The useful extracted fields are enough for the first report.

## Why the limits exist

Wayback Machine is a public, free archive. It is not a paid SEO database and it does not provide a guaranteed SLA for this use case.

That means:

- not every domain has historical captures,
- some captures are incomplete,
- JavaScript-heavy sites may be hard to interpret,
- CDX requests can be slow or temporarily unavailable,
- large bulk processing would be unfair to public infrastructure.

The hosted MVP therefore uses sampling, small request limits and caching-friendly behavior.

Current hosted limits:

- quick mode: up to 5 archived HTML snapshots,
- standard mode: up to 8 archived HTML snapshots,
- CDX URL/capture records are capped and sampled,
- the request has a strict time budget, so very slow Wayback responses may return a smaller report.

## Current status

The first web implementation lives inside the `pokazmnie.pl` codebase and is exposed as:

https://pokazmnie.pl/narzedzia/seo-time-machine

This repository is the public home for the extracted standalone version, documentation and future CLI/MCP adapter.

## Roadmap

- Extract the core engine into this repository.
- Add a small CLI wrapper.
- Add example reports.
- Add tests for parsing archived HTML.
- Add MCP tools for agent workflows.
- Add a blog post explaining the build process.

## Brand

SEO Time Machine is part of the `pokazmnie.pl` SEO automation lab: practical tools, transparent limits, public learning and no hidden paid-data dependency in the first MVP.
