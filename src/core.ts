export type SeoTimeMachineMode = 'quick' | 'standard'

export type SeoFieldKey = 'title' | 'description' | 'h1' | 'canonical' | 'robots'

export interface CdxCapture {
  timestamp: string
  original: string
  statusCode: string
  mimeType: string
  digest: string
  length: number | null
}

export interface SeoSnapshot {
  timestamp: string
  date: string
  originalUrl: string
  waybackUrl: string
  title: string | null
  description: string | null
  h1: string | null
  canonical: string | null
  robots: string | null
  headingCount: number
  internalLinkCount: number
  externalLinkCount: number
  schemaCount: number
  wordCount: number
  languageHint: string
  topicHints: string[]
  signals: SnapshotSignal[]
}

export interface SnapshotSignal {
  type: 'spam' | 'parking' | 'technical' | 'topic' | 'limited'
  severity: 'low' | 'medium' | 'high'
  label: string
}

export interface FieldChange {
  field: SeoFieldKey
  label: string
  changeCount: number
  firstValue: string | null
  lastValue: string | null
  uniqueValues: string[]
}

export interface HistoricalUrlSample {
  url: string
  firstSeen: string
  lastSeen: string
  captures: number
  suspicious: boolean
  reason: string | null
}

export interface LiveSnapshot {
  url: string
  status: number | null
  ok: boolean
  title: string | null
  description: string | null
  h1: string | null
  canonical: string | null
  robots: string | null
  schemaCount: number
  wordCount: number
  error: string | null
}

export interface SeoTimeMachineReport {
  input: string
  normalizedDomain: string
  homepageUrl: string
  mode: SeoTimeMachineMode
  generatedAt: string
  limits: {
    source: string
    paidApisUsed: false
    requestedSnapshots: number
    sampledSnapshots: number
    maxHistoricalUrls: number
    cacheRecommendation: string
  }
  wayback: {
    totalHomepageCaptures: number
    firstCapture: string | null
    lastCapture: string | null
    sampledCaptures: number
  }
  score: {
    value: number
    label: string
    confidence: 'low' | 'medium' | 'high'
    reasons: string[]
  }
  snapshots: SeoSnapshot[]
  fieldChanges: FieldChange[]
  historicalUrls: HistoricalUrlSample[]
  suspiciousUrls: HistoricalUrlSample[]
  current: LiveSnapshot
  limitations: string[]
  markdown: string
}

type ExtractedSeo = Omit<
  SeoSnapshot,
  'timestamp' | 'date' | 'originalUrl' | 'waybackUrl' | 'signals'
>

const MODE_CONFIG: Record<SeoTimeMachineMode, { snapshots: number; inventoryLimit: number }> = {
  quick: { snapshots: 5, inventoryLimit: 80 },
  standard: { snapshots: 8, inventoryLimit: 80 },
}

const USER_AGENT = 'Mozilla/5.0'
const ANALYSIS_DEADLINE_MS = 52_000
const CDX_DEADLINE_MS = 26_000
const CDX_TIMEOUT_MS = 12_000
const MIN_FETCH_WINDOW_MS = 1500
const FETCH_BUFFER_MS = 900

const SPAM_TERMS = [
  'casino',
  'kasyno',
  'betting',
  'poker',
  'viagra',
  'cialis',
  'pharma',
  'pills',
  'loan',
  'payday',
  'crypto',
  'forex',
  'adult',
  'porn',
  'escort',
]

const PARKING_TERMS = [
  'domain for sale',
  'buy this domain',
  'this domain is for sale',
  'domena jest na sprzedaz',
  'domena jest na sprzedaż',
  'sedo',
  'bodis',
  'parkingcrew',
  'afternic',
  'hugedomains',
]

const TECHNICAL_BAD_TERMS = ['noindex', 'not found', 'forbidden', 'coming soon', 'under construction']

const FIELD_LABELS: Record<SeoFieldKey, string> = {
  title: 'Title',
  description: 'Meta description',
  h1: 'H1',
  canonical: 'Canonical',
  robots: 'Robots meta',
}

export class SeoTimeMachineError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message)
    this.name = 'SeoTimeMachineError'
  }
}

export async function analyzeSeoTimeMachine(
  input: string,
  mode: SeoTimeMachineMode = 'standard',
): Promise<SeoTimeMachineReport> {
  const normalized = normalizeTarget(input)
  const config = MODE_CONFIG[mode]
  const deadline = Date.now() + ANALYSIS_DEADLINE_MS
  const cdxDeadline = Math.min(deadline, Date.now() + CDX_DEADLINE_MS)

  const homepageCaptures = await getHomepageCaptures(normalized.hostname, config, cdxDeadline)
  const sampledCaptures = sampleCaptures(homepageCaptures, config.snapshots)
  const snapshots = await getSnapshotAnalyses(sampledCaptures, deadline)
  const historicalUrls = getHistoricalUrlInventory(homepageCaptures, config.inventoryLimit)
  const current = await getLiveSnapshot(normalized.homepageUrl, deadline)
  const fieldChanges = getFieldChanges(snapshots)
  const score = scoreDomainHistory(snapshots, historicalUrls, homepageCaptures.length)
  const suspiciousUrls = historicalUrls.filter((item) => item.suspicious).slice(0, 30)

  const reportWithoutMarkdown = {
    input,
    normalizedDomain: normalized.hostname,
    homepageUrl: normalized.homepageUrl,
    mode,
    generatedAt: new Date().toISOString(),
    limits: {
      source: 'Internet Archive Wayback Machine + live homepage crawl',
      paidApisUsed: false as const,
      requestedSnapshots: config.snapshots,
      sampledSnapshots: snapshots.length,
      maxHistoricalUrls: config.inventoryLimit,
      cacheRecommendation: 'Cache per domain for 24h-7d and avoid bulk processing.',
    },
    wayback: {
      totalHomepageCaptures: homepageCaptures.length,
      firstCapture: homepageCaptures[0]?.timestamp ? formatWaybackDate(homepageCaptures[0].timestamp) : null,
      lastCapture: homepageCaptures.at(-1)?.timestamp
        ? formatWaybackDate(homepageCaptures.at(-1)!.timestamp)
        : null,
      sampledCaptures: snapshots.length,
    },
    score,
    snapshots,
    fieldChanges,
    historicalUrls,
    suspiciousUrls,
    current,
    limitations: getLimitations(config.snapshots),
  }

  return {
    ...reportWithoutMarkdown,
    markdown: toMarkdown(reportWithoutMarkdown),
  }
}

function normalizeTarget(input: string): { hostname: string; homepageUrl: string } {
  const trimmed = input.trim()
  if (!trimmed) {
    throw new SeoTimeMachineError('Wpisz domenę albo URL.', 400)
  }

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  let url: URL
  try {
    url = new URL(withProtocol)
  } catch {
    throw new SeoTimeMachineError('Nie rozumiem tego adresu. Użyj domeny w stylu example.com.', 400)
  }

  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new SeoTimeMachineError('Obsługujemy tylko publiczne domeny HTTP/HTTPS.', 400)
  }

  const hostname = url.hostname.toLowerCase()
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.includes(':') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname) ||
    !/^[a-z0-9.-]+$/.test(hostname) ||
    hostname.length > 253 ||
    hostname.split('.').some((part) => !part || part.length > 63)
  ) {
    throw new SeoTimeMachineError('Na razie analizujemy tylko publiczne domeny, nie localhost/IP.', 400)
  }

  return { hostname, homepageUrl: `https://${hostname}/` }
}

async function getHomepageCaptures(
  hostname: string,
  config: { snapshots: number; inventoryLimit: number },
  deadline: number,
): Promise<CdxCapture[]> {
  const hosts = getHostCandidates(hostname)
  const cdxLimit = Math.max(8, Math.ceil(config.inventoryLimit / 2), config.snapshots * 4)
  for (const host of hosts) {
    const homepageCaptures = await queryHomepageCdx(host, cdxLimit, deadline)
    if (homepageCaptures.length > 0) {
      const urlInventoryCaptures =
        timeRemaining(deadline) > 35_000 ? await queryCdxPair(`${host}/*`, Math.min(cdxLimit, 24), deadline) : []
      return dedupeCaptures([...homepageCaptures, ...urlInventoryCaptures]).sort((a, b) =>
        a.timestamp.localeCompare(b.timestamp),
      )
    }

    const captures = await queryCdxPair(`${host}/*`, cdxLimit, deadline)
    if (captures.length > 0) {
      return dedupeCaptures(captures).sort((a, b) => a.timestamp.localeCompare(b.timestamp))
    }
  }
  return []
}

function getHostCandidates(hostname: string): string[] {
  const root = hostname.startsWith('www.') ? hostname.slice(4) : hostname
  return Array.from(new Set([hostname, root, `www.${root}`]))
}

async function queryHomepageCdx(host: string, limit: number, deadline: number): Promise<CdxCapture[]> {
  const httpsCaptures = await queryCdxPair(`https://${host}/`, limit, deadline)
  if (httpsCaptures.length > 0) return httpsCaptures
  return queryCdxPair(`http://${host}/`, limit, deadline)
}

async function queryCdxPair(urlOrPattern: string, limit: number, deadline: number): Promise<CdxCapture[]> {
  const [oldestCaptures, newestCaptures] = await Promise.all([
    queryCdx(urlOrPattern, limit, deadline),
    queryCdx(urlOrPattern, -limit, deadline),
  ])
  return [...oldestCaptures, ...newestCaptures]
}

async function queryCdx(urlOrPattern: string, limit: number, deadline: number): Promise<CdxCapture[]> {
  const params = new URLSearchParams({
    url: urlOrPattern,
    output: 'json',
    limit: String(limit),
  })

  const url = `https://web.archive.org/cdx/search/cdx?${params.toString()}`
  for (let attempt = 0; attempt < 1; attempt += 1) {
    const timeout = timeoutFromDeadline(deadline, CDX_TIMEOUT_MS)
    if (timeout < MIN_FETCH_WINDOW_MS) return []

    try {
      const res = await fetchWithTimeout(url, timeout)
      if (!res.ok) {
        await waitIfBudgetAllows(deadline, 500 + attempt * 700)
        continue
      }

      const json = await res.json().catch(() => null)
      const captures = parseCdxJson(json).filter(
        (capture) => capture.statusCode === '200' && capture.mimeType.toLowerCase().includes('html'),
      )
      if (captures.length > 0 || attempt === 1) return captures
    } catch {
      await waitIfBudgetAllows(deadline, 500 + attempt * 700)
    }
  }

  return []
}

function parseCdxJson(json: unknown): CdxCapture[] {
  if (!Array.isArray(json) || json.length < 2 || !Array.isArray(json[0])) return []
  const headers = json[0].map(String)
  const index = (name: string) => headers.indexOf(name)

  return json.slice(1).flatMap((row) => {
    if (!Array.isArray(row)) return []
    const timestamp = String(row[index('timestamp')] ?? '')
    const original = String(row[index('original')] ?? '')
    if (!timestamp || !original) return []

    const lengthRaw = Number(row[index('length')])
    return [
      {
        timestamp,
        original,
        statusCode: String(row[index('statuscode')] ?? ''),
        mimeType: String(row[index('mimetype')] ?? ''),
        digest: String(row[index('digest')] ?? ''),
        length: Number.isFinite(lengthRaw) ? lengthRaw : null,
      },
    ]
  })
}

function dedupeCaptures(captures: CdxCapture[]): CdxCapture[] {
  const seen = new Set<string>()
  return captures.filter((capture) => {
    const key = `${capture.timestamp}:${capture.original}:${capture.digest}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function sampleCaptures(captures: CdxCapture[], requested: number): CdxCapture[] {
  if (captures.length <= requested) return captures
  const selected = new Map<number, CdxCapture>()
  const maxIndex = captures.length - 1
  for (let i = 0; i < requested; i += 1) {
    const index = Math.round((i * maxIndex) / (requested - 1))
    selected.set(index, captures[index])
  }
  return Array.from(selected.entries())
    .sort(([a], [b]) => a - b)
    .map(([, capture]) => capture)
}

async function getSnapshotAnalyses(captures: CdxCapture[], deadline: number): Promise<SeoSnapshot[]> {
  const snapshots: SeoSnapshot[] = []
  for (const capture of captures) {
    const timeout = timeoutFromDeadline(deadline, 6500)
    if (timeout < MIN_FETCH_WINDOW_MS) break

    const waybackUrl = `https://web.archive.org/web/${capture.timestamp}id_/${capture.original}`
    try {
      const res = await fetchWithTimeout(waybackUrl, timeout)
      if (!res.ok) continue
      const html = await res.text()
      const seo = extractSeo(html, capture.original)
      snapshots.push({
        timestamp: capture.timestamp,
        date: formatWaybackDate(capture.timestamp),
        originalUrl: capture.original,
        waybackUrl,
        ...seo,
        signals: getSnapshotSignals(seo, capture.original),
      })
      await waitIfBudgetAllows(deadline, 250)
    } catch {
      snapshots.push({
        timestamp: capture.timestamp,
        date: formatWaybackDate(capture.timestamp),
        originalUrl: capture.original,
        waybackUrl,
        title: null,
        description: null,
        h1: null,
        canonical: null,
        robots: null,
        headingCount: 0,
        internalLinkCount: 0,
        externalLinkCount: 0,
        schemaCount: 0,
        wordCount: 0,
        languageHint: 'unknown',
        topicHints: [],
        signals: [{ type: 'limited', severity: 'low', label: 'Nie udało się pobrać tego snapshotu.' }],
      })
    }
  }
  return snapshots
}

function getHistoricalUrlInventory(captures: CdxCapture[], limit: number): HistoricalUrlSample[] {
  const byUrl = new Map<string, CdxCapture[]>()
  for (const capture of captures) {
    const cleaned = stripWaybackNoise(capture.original)
    if (!cleaned) continue
    const current = byUrl.get(cleaned) ?? []
    current.push(capture)
    byUrl.set(cleaned, current)
  }

  return Array.from(byUrl.entries())
    .map(([url, entries]) => {
      const sorted = entries.sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      const suspicious = getSuspiciousUrlReason(url)
      return {
        url,
        firstSeen: formatWaybackDate(sorted[0].timestamp),
        lastSeen: formatWaybackDate(sorted.at(-1)!.timestamp),
        captures: sorted.length,
        suspicious: Boolean(suspicious),
        reason: suspicious,
      }
    })
    .sort((a, b) => b.captures - a.captures)
    .slice(0, limit)
}

async function getLiveSnapshot(homepageUrl: string, deadline: number): Promise<LiveSnapshot> {
  const timeout = timeoutFromDeadline(deadline, 7000)
  if (timeout < MIN_FETCH_WINDOW_MS) {
    return {
      url: homepageUrl,
      status: null,
      ok: false,
      title: null,
      description: null,
      h1: null,
      canonical: null,
      robots: null,
      schemaCount: 0,
      wordCount: 0,
      error: 'Pominięto aktualny crawl, żeby domknąć raport w limicie czasu.',
    }
  }

  try {
    const res = await fetchWithTimeout(homepageUrl, timeout)
    const html = await res.text().catch(() => '')
    const seo = html ? extractSeo(html, homepageUrl) : null
    return {
      url: homepageUrl,
      status: res.status,
      ok: res.ok,
      title: seo?.title ?? null,
      description: seo?.description ?? null,
      h1: seo?.h1 ?? null,
      canonical: seo?.canonical ?? null,
      robots: seo?.robots ?? null,
      schemaCount: seo?.schemaCount ?? 0,
      wordCount: seo?.wordCount ?? 0,
      error: null,
    }
  } catch {
    return {
      url: homepageUrl,
      status: null,
      ok: false,
      title: null,
      description: null,
      h1: null,
      canonical: null,
      robots: null,
      schemaCount: 0,
      wordCount: 0,
      error: 'Nie udało się pobrać aktualnej strony głównej.',
    }
  }
}

async function fetchWithTimeout(url: string, timeoutMs: number, withHeaders = true): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, {
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
      headers: withHeaders
        ? { 'User-Agent': USER_AGENT, Accept: 'text/html,application/json;q=0.9,*/*;q=0.7' }
        : undefined,
    })
  } finally {
    clearTimeout(timeout)
  }
}

function extractSeo(html: string, pageUrl: string): ExtractedSeo {
  const title = cleanText(matchFirst(html, /<title[^>]*>([\s\S]*?)<\/title>/i))
  const metaTags = [...html.matchAll(/<meta\b[^>]*>/gi)].map((match) => match[0])
  const linkTags = [...html.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0])
  const headingTags = [...html.matchAll(/<h[1-6]\b[^>]*>/gi)]

  const description = cleanText(
    getAttr(
      metaTags.find((tag) => getAttr(tag, 'name')?.toLowerCase() === 'description') ?? '',
      'content',
    ),
  )
  const robots = cleanText(
    getAttr(metaTags.find((tag) => getAttr(tag, 'name')?.toLowerCase() === 'robots') ?? '', 'content'),
  )
  const canonical = cleanText(
    getAttr(linkTags.find((tag) => getAttr(tag, 'rel')?.toLowerCase().split(/\s+/).includes('canonical')) ?? '', 'href'),
  )
  const h1 = cleanText(matchFirst(html, /<h1\b[^>]*>([\s\S]*?)<\/h1>/i))
  const text = htmlToText(html)
  const links = extractLinks(html, pageUrl)

  return {
    title,
    description,
    h1,
    canonical,
    robots,
    headingCount: headingTags.length,
    internalLinkCount: links.internal,
    externalLinkCount: links.external,
    schemaCount: (html.match(/application\/ld\+json/gi) ?? []).length,
    wordCount: countWords(text),
    languageHint: guessLanguage(text),
    topicHints: getTopicHints(`${title ?? ''} ${description ?? ''} ${h1 ?? ''} ${text}`),
  }
}

function getAttr(tag: string, attr: string): string | null {
  const single = new RegExp(`${attr}\\s*=\\s*'([^']*)'`, 'i').exec(tag)
  if (single?.[1]) return decodeEntities(single[1])
  const double = new RegExp(`${attr}\\s*=\\s*"([^"]*)"`, 'i').exec(tag)
  if (double?.[1]) return decodeEntities(double[1])
  const unquoted = new RegExp(`${attr}\\s*=\\s*([^\\s>]+)`, 'i').exec(tag)
  return unquoted?.[1] ? decodeEntities(unquoted[1]) : null
}

function matchFirst(input: string, pattern: RegExp): string | null {
  return pattern.exec(input)?.[1] ?? null
}

function cleanText(input: string | null | undefined): string | null {
  if (!input) return null
  const text = decodeEntities(input.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
  return text || null
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\s+/g, ' ')
    .trim()
}

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
}

function extractLinks(html: string, pageUrl: string): { internal: number; external: number } {
  let internal = 0
  let external = 0
  const base = safeUrl(pageUrl)
  for (const match of html.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    const href = match[1]
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue
    const url = safeUrl(href, base ?? undefined)
    if (!url || !base) continue
    if (url.hostname === base.hostname) internal += 1
    else external += 1
  }
  return { internal, external }
}

function safeUrl(input: string, base?: URL): URL | null {
  try {
    return new URL(input, base)
  } catch {
    return null
  }
}

function countWords(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length
}

function guessLanguage(text: string): string {
  const lower = text.toLowerCase()
  const polishHits = [' oraz ', ' jest ', ' dla ', ' strona ', ' kontakt ', ' usługi ', ' firma '].filter((term) =>
    lower.includes(term),
  ).length
  const englishHits = [' and ', ' the ', ' for ', ' website ', ' contact ', ' services ', ' company '].filter((term) =>
    lower.includes(term),
  ).length
  if (/[ąćęłńóśźż]/i.test(text) || polishHits > englishHits) return 'pl'
  if (englishHits > polishHits) return 'en'
  return 'unknown'
}

function getTopicHints(text: string): string[] {
  const lower = text.toLowerCase()
  const topics = [
    { label: 'local/business', terms: ['kontakt', 'firma', 'usługi', 'services', 'company', 'about us'] },
    { label: 'blog/content', terms: ['blog', 'article', 'wpis', 'category', 'author'] },
    { label: 'ecommerce', terms: ['shop', 'cart', 'koszyk', 'sklep', 'product', 'checkout'] },
    { label: 'parking/domain-sale', terms: PARKING_TERMS },
    { label: 'spam-risk', terms: SPAM_TERMS },
  ]

  return topics.filter((topic) => topic.terms.some((term) => lower.includes(term))).map((topic) => topic.label)
}

function getSnapshotSignals(seo: ExtractedSeo, originalUrl: string): SnapshotSignal[] {
  const text = `${seo.title ?? ''} ${seo.description ?? ''} ${seo.h1 ?? ''} ${seo.topicHints.join(' ')} ${originalUrl}`.toLowerCase()
  const signals: SnapshotSignal[] = []

  const spamHits = SPAM_TERMS.filter((term) => text.includes(term))
  if (spamHits.length > 0) {
    signals.push({ type: 'spam', severity: 'high', label: `Podejrzane słowa: ${spamHits.slice(0, 4).join(', ')}` })
  }

  const parkingHits = PARKING_TERMS.filter((term) => text.includes(term))
  if (parkingHits.length > 0) {
    signals.push({ type: 'parking', severity: 'medium', label: 'Snapshot wygląda jak parking lub sprzedaż domeny.' })
  }

  const technicalHits = TECHNICAL_BAD_TERMS.filter((term) => text.includes(term))
  if (technicalHits.length > 0) {
    signals.push({ type: 'technical', severity: 'medium', label: `Sygnał techniczny: ${technicalHits[0]}` })
  }

  if (!seo.title && !seo.h1 && seo.wordCount < 50) {
    signals.push({ type: 'limited', severity: 'low', label: 'Mało treści do interpretacji w tym snapshotcie.' })
  }

  return signals
}

function getSuspiciousUrlReason(url: string): string | null {
  const lower = url.toLowerCase()
  const hit = SPAM_TERMS.find((term) => lower.includes(term))
  if (hit) return `Podejrzany segment URL: ${hit}`
  if (lower.includes('/wp-content/') || lower.includes('/wp-includes/')) return 'Widoczny historyczny zasób WordPress.'
  if (lower.includes('/tag/') || lower.includes('/category/')) return null
  if (/[?&](s|q)=/.test(lower)) return 'Historyczny URL wyszukiwarki wewnętrznej.'
  return null
}

function stripWaybackNoise(url: string): string | null {
  const parsed = safeUrl(url)
  if (!parsed) return null
  parsed.hash = ''
  return parsed.toString()
}

function getFieldChanges(snapshots: SeoSnapshot[]): FieldChange[] {
  const fields: SeoFieldKey[] = ['title', 'description', 'h1', 'canonical', 'robots']
  return fields.map((field) => {
    const values = snapshots.map((snapshot) => snapshot[field]).filter(Boolean) as string[]
    const uniqueValues = Array.from(new Set(values.map((value) => value.trim()))).filter(Boolean)
    return {
      field,
      label: FIELD_LABELS[field],
      changeCount: Math.max(0, uniqueValues.length - 1),
      firstValue: values[0] ?? null,
      lastValue: values.at(-1) ?? null,
      uniqueValues: uniqueValues.slice(0, 6),
    }
  })
}

function scoreDomainHistory(
  snapshots: SeoSnapshot[],
  historicalUrls: HistoricalUrlSample[],
  captureCount: number,
): SeoTimeMachineReport['score'] {
  let value = 100
  const reasons: string[] = []
  const highRiskSignals = snapshots.flatMap((snapshot) => snapshot.signals).filter((signal) => signal.severity === 'high')
  const parkingSignals = snapshots.flatMap((snapshot) => snapshot.signals).filter((signal) => signal.type === 'parking')
  const suspiciousUrlCount = historicalUrls.filter((url) => url.suspicious).length
  const topicSets = new Set(snapshots.flatMap((snapshot) => snapshot.topicHints))

  if (captureCount === 0) {
    return {
      value: 0,
      label: 'Brak danych Wayback',
      confidence: 'low',
      reasons: ['Wayback nie zwrócił historii homepage dla tej domeny.'],
    }
  }

  if (snapshots.length < 3) {
    value -= 22
    reasons.push('Mało snapshotów do porównania, więc pewność raportu jest niska.')
  }
  if (highRiskSignals.length > 0) {
    value -= Math.min(45, highRiskSignals.length * 18)
    reasons.push('W historycznych snapshotach pojawiły się sygnały spamowe.')
  }
  if (parkingSignals.length > 0) {
    value -= Math.min(22, parkingSignals.length * 8)
    reasons.push('Domena wyglądała kiedyś jak parking albo oferta sprzedaży.')
  }
  if (suspiciousUrlCount > 0) {
    value -= Math.min(30, suspiciousUrlCount * 5)
    reasons.push('W historycznym inventory są podejrzane adresy URL.')
  }
  if (topicSets.size >= 4) {
    value -= 12
    reasons.push('Historia sugeruje kilka różnych tematów domeny.')
  }

  value = Math.max(0, Math.min(100, value))
  const confidence = snapshots.length >= 8 ? 'high' : snapshots.length >= 4 ? 'medium' : 'low'
  const label = value >= 82 ? 'Wygląda czysto' : value >= 58 ? 'Do ręcznego sprawdzenia' : 'Podwyższone ryzyko'

  return {
    value,
    label,
    confidence,
    reasons: reasons.length > 0 ? reasons : ['Nie znaleziono mocnych sygnałów ryzyka w próbkowanej historii.'],
  }
}

function getLimitations(requestedSnapshots: number): string[] {
  return [
    `Raport analizuje próbkę do ${requestedSnapshots} snapshotów, a nie pełną historię każdej podstrony.`,
    'Wayback Machine może nie mieć wszystkich wersji strony, plików CSS, JS, obrazów i podstron.',
    'To nie jest backlink checker: narzędzie nie pokazuje linków przychodzących ani anchor textów.',
    'Raport nie używa GSC, GA4, DataForSEO, Ahrefs, Semrush ani innych płatnych źródeł.',
    'Wynik jest wskazówką do audytu, nie automatycznym wyrokiem o jakości domeny.',
  ]
}

function toMarkdown(report: Omit<SeoTimeMachineReport, 'markdown'>): string {
  const lines = [
    `# SEO Time Machine: ${report.normalizedDomain}`,
    '',
    `Generated: ${report.generatedAt}`,
    `Mode: ${report.mode}`,
    `Score: ${report.score.value}/100 - ${report.score.label}`,
    `Confidence: ${report.score.confidence}`,
    '',
    '## Wayback summary',
    '',
    `- CDX records returned (capped): ${report.wayback.totalHomepageCaptures}`,
    `- First capture: ${report.wayback.firstCapture ?? 'n/a'}`,
    `- Last capture: ${report.wayback.lastCapture ?? 'n/a'}`,
    `- Sampled snapshots: ${report.wayback.sampledCaptures}`,
    '',
    '## Risk notes',
    '',
    ...report.score.reasons.map((reason) => `- ${reason}`),
    '',
    '## SEO field changes',
    '',
    ...report.fieldChanges.map((change) => `- ${change.label}: ${change.changeCount} change(s)`),
    '',
    '## Sampled timeline',
    '',
    ...report.snapshots.flatMap((snapshot) => [
      `### ${snapshot.date}`,
      '',
      `- URL: ${snapshot.originalUrl}`,
      `- Title: ${snapshot.title ?? 'n/a'}`,
      `- H1: ${snapshot.h1 ?? 'n/a'}`,
      `- Meta description: ${snapshot.description ?? 'n/a'}`,
      `- Canonical: ${snapshot.canonical ?? 'n/a'}`,
      `- Signals: ${snapshot.signals.map((signal) => signal.label).join('; ') || 'none'}`,
      '',
    ]),
    '## Suspicious historical URLs',
    '',
    ...(report.suspiciousUrls.length > 0
      ? report.suspiciousUrls.map((item) => `- ${item.url} (${item.reason})`)
      : ['- None in sampled inventory.']),
    '',
    '## Limitations',
    '',
    ...report.limitations.map((item) => `- ${item}`),
  ]
  return lines.join('\n')
}

function formatWaybackDate(timestamp: string): string {
  if (timestamp.length < 8) return timestamp
  return `${timestamp.slice(0, 4)}-${timestamp.slice(4, 6)}-${timestamp.slice(6, 8)}`
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function timeoutFromDeadline(deadline: number, desiredMs: number): number {
  const remaining = timeRemaining(deadline) - FETCH_BUFFER_MS
  return Math.max(0, Math.min(desiredMs, remaining))
}

async function waitIfBudgetAllows(deadline: number, desiredMs: number): Promise<void> {
  const remaining = timeRemaining(deadline) - FETCH_BUFFER_MS
  if (remaining <= 0) return
  await wait(Math.min(desiredMs, remaining))
}

function timeRemaining(deadline: number): number {
  return Math.max(0, deadline - Date.now())
}
