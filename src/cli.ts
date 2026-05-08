#!/usr/bin/env node

import { writeFile } from 'node:fs/promises'
import { analyzeSeoTimeMachine, SeoTimeMachineError, type SeoTimeMachineMode } from './index.js'

interface CliOptions {
  target: string | null
  mode: SeoTimeMachineMode
  json: boolean
  out: string | null
}

function printHelp() {
  console.log(`SEO Time Machine

Free SEO domain history report based on Wayback Machine.

Usage:
  seo-time-machine <domain-or-url> [--mode quick|standard] [--json] [--out report.md]

Examples:
  seo-time-machine example.com
  seo-time-machine pokazmnie.pl --mode quick --out report.md
  seo-time-machine wikipedia.org --json

Notes:
  - quick mode samples up to 5 archived HTML snapshots
  - standard mode samples up to 8 archived HTML snapshots
  - Wayback/CDX is a free public source and can be incomplete or temporarily unavailable
`)
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    target: null,
    mode: 'quick',
    json: false,
    out: null,
  }

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]

    if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    }

    if (arg === '--json') {
      options.json = true
      continue
    }

    if (arg === '--mode') {
      const value = argv[i + 1]
      if (value !== 'quick' && value !== 'standard') {
        throw new Error('Invalid --mode. Use quick or standard.')
      }
      options.mode = value
      i += 1
      continue
    }

    if (arg === '--out') {
      const value = argv[i + 1]
      if (!value) throw new Error('Missing value for --out.')
      options.out = value
      i += 1
      continue
    }

    if (arg.startsWith('-')) {
      throw new Error(`Unknown option: ${arg}`)
    }

    if (!options.target) {
      options.target = arg
      continue
    }

    throw new Error(`Unexpected argument: ${arg}`)
  }

  return options
}

async function main() {
  const options = parseArgs(process.argv.slice(2))

  if (!options.target) {
    printHelp()
    process.exit(1)
  }

  const report = await analyzeSeoTimeMachine(options.target, options.mode)
  const output = options.json ? JSON.stringify(report, null, 2) : report.markdown

  if (options.out) {
    await writeFile(options.out, output, 'utf8')
    console.error(`Saved report to ${options.out}`)
    return
  }

  console.log(output)
}

main().catch((error: unknown) => {
  if (error instanceof SeoTimeMachineError) {
    console.error(error.message)
    process.exit(error.status >= 500 ? 2 : 1)
  }

  console.error(error instanceof Error ? error.message : 'Unexpected error')
  process.exit(2)
})
