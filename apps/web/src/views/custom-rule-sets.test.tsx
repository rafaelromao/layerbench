import {
  bundledLayout,
  getPreset,
  type Rule,
  type RuleSet,
  type StorageAdapter,
  toCanonicalJson,
} from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { AnalyzeRequest, Progress, RelabelRequest, ReportDTO } from '../engine/protocol.js';
import { MemoryStorage } from '../test/memory-storage.js';
import { RecordingClient } from '../test/recording-client.js';
import { openSettings, rankingSays, renderRoute, testClient, toastShown } from '../test/render.js';

/** Storage holding one custom rule set, Strict, under the id `strict`. */
async function withStrict(): Promise<MemoryStorage> {
  const storage = new MemoryStorage();
  await storage.put('rulesets', 'strict', { ...getPreset('cyanophage'), name: 'Strict' });
  return storage;
}

/** Hold back every read of a custom rule set until `release` is called. */
function holdRuleSets(storage: StorageAdapter): { release: () => void } {
  const get = storage.get.bind(storage);
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  storage.get = async (collection, id) => {
    if (collection === 'rulesets') await held;
    return get(collection, id);
  };
  return { release };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Storage holding the Layouts Doc set saved as `id`, each of its rules as `change` makes it, and
 * where in the set its SFB is.
 */
async function withChanged(
  id: string,
  change: (rule: Rule) => Rule | Rule[],
): Promise<{ storage: MemoryStorage; sfb: number }> {
  const preset = getPreset('layouts_doc');
  const storage = new MemoryStorage();
  await storage.put('rulesets', id, {
    ...preset,
    id,
    name: id,
    rules: preset.rules.flatMap(change),
  });
  return { storage, sfb: preset.rules.findIndex((r) => r.id === 'sfb') };
}

/** SFB with bounds that do not ascend, and every other rule as it is. */
const steepSfb = (r: Rule): Rule =>
  r.id === 'sfb' ? { ...r, bands: { direction: 'lower_is_better', bounds: [1, 0.5] } } : r;

/** A rule as the Composer once made it on two visits, `custom_1` each time: SFB on one hand. */
const composedTwice = (r: Rule): Rule[] =>
  r.id === 'sfb'
    ? [r, { ...r, id: 'custom_1', label: 'custom_1' }, { ...r, id: 'custom_1', label: 'Mine' }]
    : [r];

/**
 * The engine, answering until told to `hold`: from then on every analysis waits until the view
 * gives it up, and nothing kept stands in for one.
 */
class HoldingClient extends RecordingClient {
  hold = false;

  constructor() {
    super(testClient(), true);
  }

  override analyze(
    request: AnalyzeRequest,
    opts: { signal?: AbortSignal; onProgress?: (p: Progress) => void } = {},
  ): Promise<ReportDTO> {
    if (!this.hold) return super.analyze(request, opts);
    this.analyses.push(request);
    return new Promise((_, reject) => {
      opts.signal?.addEventListener('abort', () =>
        reject(new DOMException('aborted', 'AbortError')),
      );
    });
  }

  override async peek(request: AnalyzeRequest): Promise<ReportDTO | null> {
    return this.hold ? null : super.peek(request);
  }

  override async relabel(request: RelabelRequest): Promise<ReportDTO | null> {
    return this.hold ? null : super.relabel(request);
  }
}

/** Whether a Sources list on the page leads with the cyanophage-like definition of LSB. */
const cyanophageLsb = () =>
  screen
    .getAllByRole('list', { name: 'Sources', hidden: true })
    .map((l) => l.firstElementChild?.textContent ?? '')
    .some((t) => t.includes('"Lat Stretch Bigrams" — the cyanophage-like definition'));

describe('A custom rule set named by a link', () => {
  it.each(['analyze', 'compare'])(
    'analyzes a large layout with a private corpus and custom rules in %s',
    async (route) => {
      const storage = await withStrict();
      const engine = testClient();
      const text = Array.from(
        { length: 30 },
        () => 'The quick brown fox jumps over the lazy dog.',
      ).join(' ');
      const corpus = await engine.buildCustomCorpus(text, 'Private notes', 'en');
      await storage.put('corpora', 'private-notes', await engine.corpusDocument(corpus.id));
      await storage.put(
        'layouts',
        'large',
        toCanonicalJson({
          ...bundledLayout('qwerty')!,
          id: 'large',
          name: 'Large',
          description: 'x'.repeat(2_000_001),
        }),
      );
      const client = new RecordingClient(engine);
      renderRoute(
        `/${route}?layout=custom:large${route === 'compare' ? '&b=colemak' : ''}&corpus=custom:private-notes&rules=custom:strict&sample=10000`,
        { client, storage },
      );
      await waitFor(
        () => {
          expect(
            client.analyses.some(
              (request) =>
                request.layout.name === 'Large' &&
                request.settings.rules.name === 'Strict' &&
                request.settings.corpus.startsWith('custom:private-notes@'),
            ),
          ).toBe(true);
        },
        { timeout: 25_000 },
      );
    },
    60_000,
  );

  it('is waited for in Analyze: nothing is analyzed on other rules while it is read', async () => {
    const storage = await withStrict();
    const { release } = holdRuleSets(storage);
    const client = new RecordingClient();
    renderRoute('/analyze?layout=qwerty&rules=custom:strict', { client, storage });

    expect(await screen.findByRole('status', { name: 'Analyzing' })).toBeInTheDocument();
    await pause(300);
    expect(client.analyses).toHaveLength(0);

    release();
    await waitFor(() => expect(client.analyses.length).toBeGreaterThan(0));
    expect(client.analyses.every((r) => r.settings.rules.name === 'Strict')).toBe(true);
  });

  it('leaves no numbers of the set before on show in Analyze while it is read', async () => {
    const user = userEvent.setup();
    const storage = await withStrict();
    renderRoute('/analyze?layout=qwerty&sample=10000', { storage });
    await waitFor(() => expect(screen.queryByText(/^Simulating/)).not.toBeInTheDocument(), {
      timeout: 20_000,
    });

    holdRuleSets(storage);
    const picker = within(await openSettings()).getByRole('combobox', { name: 'Rule set' });
    await user.selectOptions(picker, 'custom:strict');
    expect(await screen.findByText(/^Simulating/)).toBeInTheDocument();
  }, 30_000);

  it('is waited for by the Library, which neither scores nor remembers a ranking until then', async () => {
    const storage = await withStrict();
    const { release } = holdRuleSets(storage);
    const client = new RecordingClient();
    renderRoute('/library?sample=1000&rules=custom:strict', { client, storage });

    await rankingSays(/once the rule set strict is read/);
    // Longer than the Library lets the page settle before it scores.
    await pause(1200);
    expect(client.analyses).toHaveLength(0);
    const remembered = JSON.parse(localStorage.getItem('layerbench:ranking') ?? '{}');
    for (const [context, ranking] of Object.entries<{ summaries: object }>(remembered)) {
      if (context.includes('custom:strict')) expect(ranking.summaries).toEqual({});
    }

    release();
    await waitFor(() => expect(client.analyses.length).toBeGreaterThan(0), { timeout: 5000 });
    expect(client.analyses.every((r) => r.settings.rules.name === 'Strict')).toBe(true);
  });

  it('is ranked by in the Library once saved in Rules, and again once saved over', async () => {
    const user = userEvent.setup();
    const client = new RecordingClient();
    const { currentPath, currentSearch } = renderRoute('/library?sample=1000', {
      client,
      storage: new MemoryStorage(),
    });
    const nav = await screen.findByRole('navigation', { name: 'Main' });
    const go = async (view: string) => {
      await user.click(within(nav).getByRole('link', { name: view }));
      await waitFor(() => expect(currentPath()).toBe(`/${view.toLowerCase()}`));
    };
    /** Untick a rule and save the set, then have the Library score by it. */
    const saveWithout = async (rule: string) => {
      await user.click(await screen.findByLabelText(`Enable ${rule}`));
      const name = screen.getByLabelText('Rule set name');
      await user.clear(name);
      await user.type(name, 'Mine');
      await user.click(screen.getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(screen.queryByText('unsaved changes')).toBeNull());
      await waitFor(() => expect(currentSearch()).toContain('rules=custom%3Amine'));
      client.analyses.length = 0;
      await go('Library');
      expect(currentSearch()).toContain('rules=custom%3Amine');
      await waitFor(() => expect(client.analyses.length).toBeGreaterThan(0), { timeout: 10_000 });
      return client.analyses.map((r) => r.settings.rules);
    };
    /** The rules of a set that are off, by the names Rules gives them. */
    const off = (rules: RuleSet) =>
      rules.rules.filter((r) => r.enabled === false).map((r) => r.label);

    await go('Rules');
    for (const rules of await saveWithout('Same finger bigrams')) {
      expect(rules.name).toBe('Mine');
      expect(off(rules)).toContain('Same finger bigrams');
      expect(off(rules)).not.toContain('SFB distance');
    }

    // Rules opens on the set in force, and the same set saved with other contents is scored again.
    await go('Rules');
    expect(await screen.findByLabelText('Rule set')).toHaveValue('custom:mine');
    for (const rules of await saveWithout('SFB distance')) {
      expect(off(rules)).toEqual(expect.arrayContaining(['Same finger bigrams', 'SFB distance']));
    }
  }, 60_000);

  it('that is not saved here is said so in Analyze, and nothing is analyzed', async () => {
    const client = new RecordingClient();
    renderRoute('/analyze?layout=qwerty&rules=custom:gone', {
      client,
      storage: new MemoryStorage(),
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not analyze: rule set gone is not saved here',
    );
    expect(client.analyses).toHaveLength(0);
    const picker = within(await openSettings()).getByRole('combobox', { name: 'Rule set' });
    expect(picker).toHaveDisplayValue('gone (not saved here)');
  });

  it('that needs fixing is said so in Analyze, with what to fix, and nothing is analyzed', async () => {
    const { storage, sfb } = await withChanged('steep', steepSfb);
    const client = new RecordingClient();
    renderRoute('/analyze?layout=qwerty&rules=custom:steep', { client, storage });

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Could not analyze: rule set steep needs fixing in Rules before it is used:',
    );
    expect(alert).toHaveTextContent(`0.5 is not above 1 → at rules[${sfb}].bands.bounds[1]`);
    await pause(300);
    expect(client.analyses).toHaveLength(0);
  });

  it('is analyzed when two of its composed rules were numbered alike', async () => {
    const { storage } = await withChanged('twice', composedTwice);
    const client = new RecordingClient();
    renderRoute('/analyze?layout=qwerty&rules=custom:twice', { client, storage });
    await waitFor(() => expect(client.analyses).toHaveLength(1));
    const ids = client.analyses[0].settings.rules.rules.map((r) => r.id);
    expect(ids.filter((id) => id.startsWith('custom_'))).toEqual(['custom_1', 'custom_2']);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('that needs fixing is said so in Compare and the Library, and nothing is analyzed', async () => {
    const { storage } = await withChanged('steep', steepSfb);
    const compareClient = new RecordingClient();
    const compare = renderRoute('/compare?layout=qwerty&b=colemak&rules=custom:steep', {
      client: compareClient,
      storage,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'rule set steep needs fixing in Rules before it is used',
    );
    expect(compareClient.analyses).toHaveLength(0);
    compare.unmount();

    const libraryClient = new RecordingClient();
    renderRoute('/library?sample=1000&rules=custom:steep', { client: libraryClient, storage });
    await rankingSays(/Could not score the layouts: rule set steep needs fixing in Rules/);
    expect(libraryClient.analyses).toHaveLength(0);
  });

  it('that is not saved here is said so in Compare and the Library', async () => {
    const compare = renderRoute('/compare?layout=qwerty&b=colemak&rules=custom:gone', {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('rule set gone is not saved here');
    compare.unmount();

    renderRoute('/library?sample=1000&rules=custom:gone', {
      client: new RecordingClient(),
      storage: new MemoryStorage(),
    });
    await rankingSays(/Could not score the layouts: rule set gone is not saved here/);
  });

  it('is cited in Analyze as the preset it counts as', async () => {
    renderRoute('/analyze?layout=qwerty&sample=10000&rules=custom:strict', {
      storage: await withStrict(),
    });
    await screen.findByText('Lat stretch bigrams (column pairs)', undefined, { timeout: 25_000 });
    // Its LSB card leads with the cyanophage-like definition, as the preset's does.
    expect(cyanophageLsb()).toBe(true);
  });

  it('is still cited in Analyze while the numbers on show are its, another set’s on the way', async () => {
    const user = userEvent.setup();
    const client = new HoldingClient();
    renderRoute('/analyze?layout=qwerty&sample=10000&rules=custom:strict', {
      client,
      storage: await withStrict(),
    });
    await screen.findByText('Lat stretch bigrams (column pairs)', undefined, { timeout: 25_000 });
    expect(cyanophageLsb()).toBe(true);

    // The Layouts Doc set is asked for, and its numbers held back.
    client.hold = true;
    const picker = within(await openSettings()).getByRole('combobox', { name: 'Rule set' });
    await user.selectOptions(picker, 'layouts_doc');
    await waitFor(() =>
      expect(client.analyses.some((r) => r.settings.rules.id === 'layouts_doc')).toBe(true),
    );

    // Strict's numbers are still on show, and with them Strict's sources, not the Layouts Doc's.
    expect(screen.getByText('Lat stretch bigrams (column pairs)')).toBeInTheDocument();
    expect(cyanophageLsb()).toBe(true);
  });

  it('is offered by name in every picker, beside the presets', async () => {
    renderRoute('/analyze?layout=qwerty', {
      client: new RecordingClient(),
      storage: await withStrict(),
    });
    const picker = within(await openSettings()).getByRole('combobox', { name: 'Rule set' });
    const custom = within(picker).getByRole('group', { name: 'Custom' });
    expect(await within(custom).findByRole('option', { name: 'Strict' })).toHaveValue(
      'custom:strict',
    );
  });
});

describe('The Rules page', () => {
  it('shows why a custom set will not open, with nothing to edit or save', async () => {
    renderRoute('/rules?rules=custom:gone', { storage: new MemoryStorage() });

    expect(await screen.findByRole('alert')).toHaveTextContent('rule set gone is not saved here');
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByText('Same finger bigrams')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Rule set' })).toHaveDisplayValue(
      'gone (not saved here)',
    );
  });

  it('keeps showing what it saved while the custom set is read back', async () => {
    const user = userEvent.setup();
    const storage = new MemoryStorage();
    const { currentSearch } = renderRoute('/rules', { storage });
    await screen.findByText('Same finger bigrams');

    const sfb = screen.getByLabelText('Enable Same finger bigrams');
    await user.click(sfb);
    expect(sfb).not.toBeChecked();
    const { release } = holdRuleSets(storage);
    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'Mine');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await toastShown(/^Saved rule set mine$/);
    await waitFor(() => expect(currentSearch()).toContain('rules=custom%3Amine'));
    expect(screen.getByLabelText('Enable Same finger bigrams')).not.toBeChecked();
    // An edit after saving is not lost to the custom set when it is read back.
    await user.click(screen.getByLabelText('Enable SFB distance'));
    release();
    await pause(50);
    expect(screen.getByLabelText('Enable Same finger bigrams')).not.toBeChecked();
    expect(screen.getByLabelText('Enable SFB distance')).not.toBeChecked();
    expect(screen.getByText('unsaved changes')).toBeInTheDocument();
  });

  it('opens a custom set that needs fixing, names each problem, and saves it only once fixed', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('steep', steepSfb);
    const saved = await storage.get('rulesets', 'steep');
    renderRoute('/rules?rules=custom:steep', { storage });
    await screen.findByText('Same finger bigrams');

    // Each problem is named, with the rule and the field it is in, at the top and on its rule.
    const problems = screen.getByRole('alert', { name: 'Problems to fix' });
    expect(problems).toHaveTextContent('This rule set has a problem to fix before it can be saved');
    expect(within(problems).getByRole('listitem')).toHaveTextContent(
      'Same finger bigrams, bands.bounds[1]: bounds go up, each above the one before: 0.5 is not above 1',
    );
    const row = screen.getByLabelText('Enable Same finger bigrams').closest('tr') as HTMLElement;
    expect(within(row).getByText(/0\.5 is not above 1/)).toBeInTheDocument();
    // Opened as it was saved, and not saved over.
    expect(screen.getByLabelText('Band bounds for Same finger bigrams')).toHaveValue('1, 0.5');
    expect(screen.queryByText('unsaved changes')).not.toBeInTheDocument();
    expect(await storage.get('rulesets', 'steep')).toEqual(saved);

    // Saved as it is, it would not open again: it is not saved.
    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'steep');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Not saved: the set has a problem to fix, listed at the top of the page$/);
    expect(await storage.get('rulesets', 'steep')).toEqual(saved);

    const bounds = screen.getByLabelText('Band bounds for Same finger bigrams');
    await user.clear(bounds);
    await user.type(bounds, '0.5, 1');
    await user.tab();
    expect(screen.queryByRole('alert', { name: 'Problems to fix' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Saved rule set steep$/);
    const fixed = await storage.get('rulesets', 'steep');
    const rules = fixed?.doc.rules as Rule[];
    expect(rules.find((r) => r.id === 'sfb')?.bands?.bounds).toEqual([0.5, 1]);
  });

  it('opens a set whose composed rules were numbered alike, and says which id each has now', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('twice', composedTwice);
    const saved = await storage.get('rulesets', 'twice');
    renderRoute('/rules?rules=custom:twice', { storage });
    await screen.findByText('Mine');

    // Nothing to fix, nothing edited, and nothing written: only told.
    expect(screen.queryByRole('alert', { name: 'Problems to fix' })).not.toBeInTheDocument();
    expect(screen.queryByText('unsaved changes')).not.toBeInTheDocument();
    const note = screen.getByRole('note', { name: 'Rules given a new id' });
    expect(
      within(note)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Mine: custom_1 is now custom_2']);
    expect(await storage.get('rulesets', 'twice')).toEqual(saved);

    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'twice');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Saved rule set twice$/);
    expect(screen.queryByRole('note', { name: 'Rules given a new id' })).not.toBeInTheDocument();
    const rules = (await storage.get('rulesets', 'twice'))?.doc.rules as Rule[];
    expect(rules.filter((r) => r.id.startsWith('custom_')).map((r) => [r.id, r.label])).toEqual([
      ['custom_1', 'custom_1'],
      ['custom_2', 'Mine'],
    ]);
  });

  it('says so no more once storage has the set saved with the new ids', async () => {
    const { storage } = await withChanged('twice', composedTwice);
    // The copy signed in to, saved from another browser: the same rules, each with its own id.
    const { storage: account } = await withChanged('twice', (r) =>
      composedTwice(r).map((c) => (c.label === 'Mine' ? { ...c, id: 'custom_2' } : c)),
    );
    const { swapStorage } = renderRoute('/rules?rules=custom:twice', { storage });
    await screen.findByRole('note', { name: 'Rules given a new id' });
    swapStorage(account);
    await screen.findByText('Mine');
    await waitFor(() =>
      expect(screen.queryByRole('note', { name: 'Rules given a new id' })).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Mine')).toBeInTheDocument();
  });

  it('says so of a set that has something else to fix too', async () => {
    const { storage } = await withChanged('both', (r) => composedTwice(steepSfb(r)));
    renderRoute('/rules?rules=custom:both', { storage });
    await screen.findByText('Mine');
    expect(screen.getByRole('note', { name: 'Rules given a new id' })).toHaveTextContent(
      'Mine: custom_1 is now custom_2',
    );
    const problems = screen.getByRole('alert', { name: 'Problems to fix' });
    expect(problems).toHaveTextContent('0.5 is not above 1');
    expect(problems).not.toHaveTextContent('already');
  });

  it('opens a set with two rules of one id, either of which is changed or removed alone', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('twice', (r) =>
      r.id === 'sfb' ? [r, { ...r, label: 'SFB again' }] : r,
    );
    renderRoute('/rules?rules=custom:twice', { storage });
    await screen.findByText('SFB again');

    const problems = screen.getByRole('alert', { name: 'Problems to fix' });
    expect(within(problems).getByRole('listitem')).toHaveTextContent(
      /^SFB again, id: "sfb" is the id of rules\[\d+\] already: give each rule an id of its own$/,
    );
    await user.click(screen.getByLabelText('Enable Same finger bigrams'));
    expect(screen.getByLabelText('Enable Same finger bigrams')).not.toBeChecked();
    expect(screen.getByLabelText('Enable SFB again')).toBeChecked();

    await user.click(screen.getByLabelText('Remove SFB again'));
    await waitFor(() => expect(screen.queryByText('SFB again')).not.toBeInTheDocument());
    expect(screen.getByLabelText('Enable Same finger bigrams')).not.toBeChecked();
    expect(screen.queryByRole('alert', { name: 'Problems to fix' })).not.toBeInTheDocument();
  });

  it('shows each of two rules of one id with its own bounds once the other is removed', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('twice', (r) =>
      r.id === 'sfb'
        ? [
            { ...r, score: { weight: 2 } },
            {
              ...r,
              label: 'SFB again',
              bands: { ...r.bands, bounds: [0.6, 1.2] },
              score: { weight: 5 },
            },
          ]
        : r,
    );
    renderRoute('/rules?rules=custom:twice', { storage });
    await screen.findByText('SFB again');
    expect(screen.getByLabelText('Band bounds for SFB again')).toHaveValue('0.6, 1.2');
    expect(screen.getByLabelText('Score weight for SFB again')).toHaveValue(5);

    await user.click(screen.getByLabelText('Remove Same finger bigrams'));
    await waitFor(() => expect(screen.queryByText('Same finger bigrams')).not.toBeInTheDocument());
    // Its row takes the place of the one removed, and still shows its own bounds and weight.
    expect(screen.getByLabelText('Band bounds for SFB again')).toHaveValue('0.6, 1.2');
    expect(screen.getByLabelText('Score weight for SFB again')).toHaveValue(5);
  });

  it('opens a set saved with a rule the engine could not analyze, which is fixed by turning it off', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('skips', (r) =>
      r.id === 'sfs' ? { ...r, ngram: { n: 2, skip: 4 } } : r,
    );
    renderRoute('/rules?rules=custom:skips', { storage });
    await screen.findByText('Same finger skipgrams');

    expect(screen.getByRole('alert', { name: 'Problems to fix' })).toHaveTextContent(
      'Same finger skipgrams, ngram.skip: a skipgram skips 1, 2 or 3 keys, not 4',
    );
    await user.click(screen.getByLabelText('Enable Same finger skipgrams'));
    expect(screen.queryByRole('alert', { name: 'Problems to fix' })).not.toBeInTheDocument();
    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'skips');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Saved rule set skips$/);
    const rules = (await storage.get('rulesets', 'skips'))?.doc.rules as Rule[];
    expect(rules.find((r) => r.id === 'sfs')?.enabled).toBe(false);
  });

  it('does not save a rule ticked on that the engine could not analyze', async () => {
    const user = userEvent.setup();
    const { storage } = await withChanged('skips', (r) =>
      r.id === 'sfs' ? { ...r, enabled: false, ngram: { n: 2, skip: 4 } } : r,
    );
    const saved = await storage.get('rulesets', 'skips');
    renderRoute('/rules?rules=custom:skips', { storage });
    await screen.findByText('Same finger skipgrams');
    // Off, it is not counted, and the set opens with nothing to fix.
    expect(screen.queryByRole('alert', { name: 'Problems to fix' })).not.toBeInTheDocument();

    await user.click(screen.getByLabelText('Enable Same finger skipgrams'));
    expect(screen.getByRole('alert', { name: 'Problems to fix' })).toHaveTextContent(
      'Same finger skipgrams, ngram.skip: a skipgram skips 1, 2 or 3 keys, not 4',
    );
    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'skips');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Not saved: the set has a problem to fix, listed at the top of the page$/);
    expect(await storage.get('rulesets', 'skips')).toEqual(saved);
  });

  it('opens a custom set as it was last saved, after another set was looked at', async () => {
    const user = userEvent.setup();
    const storage = await withStrict();
    renderRoute('/rules?rules=custom:strict', { storage });
    await screen.findByText('Same finger bigrams');
    expect(screen.getByLabelText('Enable Same finger bigrams')).toBeChecked();

    await user.click(screen.getByLabelText('Enable Same finger bigrams'));
    const name = screen.getByLabelText('Rule set name');
    await user.clear(name);
    await user.type(name, 'Strict');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await toastShown(/^Saved rule set strict$/);

    const picker = screen.getByRole('combobox', { name: 'Rule set' });
    await user.selectOptions(picker, 'cyanophage');
    await waitFor(() => expect(screen.getByLabelText('Enable Same finger bigrams')).toBeChecked());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Rule set' }), 'custom:strict');
    await pause(50);
    expect(screen.getByLabelText('Enable Same finger bigrams')).not.toBeChecked();
  });
});
