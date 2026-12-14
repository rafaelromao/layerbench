/** Shared wire contract. Values are bounded enums except IDs in a verified public catalog. */
const ROUTES = ['library', 'analyze', 'compare', 'rules', 'corpus', 'guide', 'other'] as const;
const LANGUAGES = ['en', 'pt', 'es', 'fr', 'it', 'de', 'code', 'mixed', 'other'] as const;
const LAYOUT_TYPES = ['bundled', 'community', 'custom'] as const;
const FORMATS = ['json', 'yaml', 'zmk', 'text', 'png', 'svg', 'other'] as const;
const SHARE = {
  route: ['analyze', 'compare'],
  layoutType: ['public', 'custom'],
} as const;

const FIELDS = {
  landing_opened: {},
  page_loaded: {
    source: ['unknown', 'github', 'layerbench', 'external'],
    duration: ['under-100ms', '100-500ms', '500-2000ms', 'over-2000ms', 'unknown'],
  },
  app_opened: { route: ROUTES },
  feature_opened: { feature: [...ROUTES, 'editor', 'export', 'storage'] },
  layout_opened: { layoutType: LAYOUT_TYPES, publicId: 'public-id' },
  layout_created: { template: ['blank', 'default', 'copy', 'other'] },
  layout_saved: { destination: ['local', 'github'] },
  layout_imported: { format: FORMATS },
  layout_exported: { format: FORMATS },
  analysis_completed: {
    language: LANGUAGES,
    duration: ['under-100ms', '100-500ms', '500-2000ms', 'over-2000ms'],
  },
  comparison_opened: {
    aType: LAYOUT_TYPES,
    aPublicId: 'public-id',
    bType: LAYOUT_TYPES,
    bPublicId: 'public-id',
  },
  rules_customized: {},
  corpus_selected: { language: LANGUAGES, corpusType: ['bundled', 'custom'] },
  share_created: SHARE,
  share_opened: SHARE,
  github_signin_completed: {},
  community_layout_submitted: {},
  operation_failed: {
    operation: ['import', 'export', 'analysis', 'share', 'save', 'signin', 'submit'],
    category: ['invalid', 'unavailable', 'network', 'other'],
  },
  landing_cta_clicked: { cta: ['open-app', 'guide', 'github'] },
} as const;

/** Server-generated diagnostic only: deliberately excluded from the client event allowlist. */
export const THROTTLE_MARKER = 'ingestion_throttled';

export const MAX_BATCH_EVENTS = 20;
export const MAX_BATCH_BYTES = 8192;
export type EventName = keyof typeof FIELDS;
export type AnalyticsTier = 'essential' | 'optional';

/** Proposed audience-measurement scope; legal approval is required before activation. */
export const EVENT_TIERS = {
  landing_opened: 'essential',
  page_loaded: 'optional',
  app_opened: 'essential',
  feature_opened: 'essential',
  layout_opened: 'optional',
  layout_created: 'optional',
  layout_saved: 'optional',
  layout_imported: 'optional',
  layout_exported: 'optional',
  analysis_completed: 'optional',
  comparison_opened: 'optional',
  rules_customized: 'optional',
  corpus_selected: 'optional',
  share_created: 'optional',
  share_opened: 'optional',
  github_signin_completed: 'optional',
  community_layout_submitted: 'optional',
  operation_failed: 'optional',
  landing_cta_clicked: 'optional',
} as const satisfies Record<EventName, AnalyticsTier>;

type FieldValue<T> = T extends readonly (infer V)[] ? V : T extends 'public-id' ? string : never;
export type Dimensions<N extends EventName> = {
  [K in keyof (typeof FIELDS)[N]]: FieldValue<(typeof FIELDS)[N][K]>;
};
export type AnalyticsEvent = {
  [N in EventName]: { name: N; dimensions: Dimensions<N> };
}[EventName];
export interface AnalyticsBatch {
  version: 1;
  events: AnalyticsEvent[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasKeys(value: Record<string, unknown>, keys: string[]): boolean {
  return (
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
  );
}

function isName(name: unknown): name is EventName {
  return typeof name === 'string' && Object.hasOwn(FIELDS, name);
}

/** Leave community IDs empty until the collector can independently verify their catalog.
 * A custom layout never has an ID, even if its local ID matches a public one.
 */
function validLayout(type: string, id: string): boolean {
  return type === 'bundled' ? id !== '' : id === '';
}

export function siteAllows(site: string, name: EventName): boolean {
  return (
    name === 'page_loaded' ||
    (site === 'landing') === (name === 'landing_opened' || name === 'landing_cta_clicked')
  );
}

export function languageBucket(value: string | undefined) {
  return LANGUAGES.find((language) => language === value) ?? 'other';
}
export function durationBucket(ms: number): Dimensions<'analysis_completed'>['duration'] {
  return ms < 100
    ? 'under-100ms'
    : ms < 500
      ? '100-500ms'
      : ms < 2000
        ? '500-2000ms'
        : 'over-2000ms';
}

/** Reconstruct the event from allowed primitives; never forward the incoming object. */
export function parseEvent(value: unknown, publicIds: ReadonlySet<string>): AnalyticsEvent | null {
  if (!record(value) || !hasKeys(value, ['name', 'dimensions'])) return null;
  const { name, dimensions } = value;
  if (!isName(name) || !record(dimensions)) return null;
  const schema = FIELDS[name];
  if (!hasKeys(dimensions, Object.keys(schema))) return null;
  const clean: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(schema)) {
    const field = dimensions[key];
    if (typeof field !== 'string') return null;
    if (allowed === 'public-id') {
      if (field !== '' && !publicIds.has(field)) return null;
    } else if (!(allowed as readonly string[]).includes(field)) {
      return null;
    }
    clean[key] = field;
  }
  if (name === 'layout_opened' && !validLayout(clean.layoutType, clean.publicId)) return null;
  if (
    name === 'comparison_opened' &&
    (!validLayout(clean.aType, clean.aPublicId) || !validLayout(clean.bType, clean.bPublicId))
  ) {
    return null;
  }
  return { name, dimensions: clean } as AnalyticsEvent;
}

export function parseBatch(value: unknown, publicIds: ReadonlySet<string>): AnalyticsBatch | null {
  if (!record(value) || !hasKeys(value, ['version', 'events']) || value.version !== 1) return null;
  if (
    !Array.isArray(value.events) ||
    !value.events.length ||
    value.events.length > MAX_BATCH_EVENTS
  ) {
    return null;
  }
  const events: AnalyticsEvent[] = [];
  for (const item of value.events) {
    const event = parseEvent(item, publicIds);
    if (!event) return null;
    events.push(event);
  }
  return { version: 1, events };
}

export function routeName(pathname: string): (typeof ROUTES)[number] {
  switch (pathname.replace(/\/$/, '')) {
    case '':
    case '/library':
      return 'library';
    case '/analyze':
      return 'analyze';
    case '/compare':
      return 'compare';
    case '/rules':
      return 'rules';
    case '/corpus':
      return 'corpus';
    case '/guide':
      return 'guide';
    default:
      if (pathname.startsWith('/guide/')) return 'guide';
      if (pathname.startsWith('/layout/')) return 'analyze';
      if (pathname.startsWith('/compare/')) return 'compare';
      return 'other';
  }
}
