import { bundledLayout, type Layout, type StorageAdapter, toCanonicalJson } from '@layerbench/core';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setCommunitySource } from '../community/community.js';
import { useToasts } from '../state/toasts.js';
import { bar, carried, freshStorage, key, seed } from '../test/analyze-editing.js';
import { branchWith, communityDoc } from '../test/community.js';
import { keyNamed } from '../test/keys.js';
import { opened, session } from '../test/layout-session.js';
import { renderRoute, toastShown } from '../test/render.js';
import { twoBrowsers } from '../test/two-browsers.js';
import { seedVariant, variantsIn } from '../test/variants.js';
import { encodeInline } from '../url/inline.js';
import { inlineRef } from '../url/params.js';
import { moveVariants } from '../variants/variants.js';

/** Analyze on `ref`, in `storage`, once its first analysis is in. */
async function analyze(ref: string, storage: StorageAdapter = freshStorage()) {
  const route = renderRoute(
    `/analyze?layout=${encodeURIComponent(ref)}&corpus=en-general&sample=1000`,
    { storage },
  );
  await screen.findByRole('list', { name: 'Summary metrics' }, { timeout: 25_000 });
  return { ...route, storage, user: userEvent.setup() };
}

/** Qwerty as storage keeps it. */
const qwertyDoc = toCanonicalJson(bundledLayout('qwerty') as Layout);

const nameField = () => within(bar()).getByLabelText('Name');
const button = (name: string) => within(bar()).getByRole('button', { name });

describe('New variant', () => {
  it('asks for a name, keeps what the editor shows beside the layout, and opens it', async () => {
    const { user, storage } = await analyze('qwerty');
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });

    await user.click(button('New variant'));
    const dialog = screen.getByRole('dialog', { name: 'New variant of Qwerty' });
    expect(within(dialog).getByLabelText('Name of the variant')).toHaveValue('Qwerty variant');
    expect(dialog).toHaveTextContent('with its unsaved changes');
    expect(await storage.list('variants')).toEqual([]);
    await user.click(within(dialog).getByRole('button', { name: 'Create variant' }));

    await toastShown(/^Saved Qwerty variant$/);
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty variant'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.queryByText('unsaved')).toBeNull();
    expect(await variantsIn(storage)).toEqual([{ name: 'Qwerty variant', base: 'qwerty' }]);
    expect(await storage.list('layouts')).toEqual([]);

    // Qwerty itself is as it was.
    await user.selectOptions(within(bar()).getByRole('combobox', { name: 'Layout' }), 'qwerty');
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: d') })).toBeInTheDocument();
  }, 60_000);

  it('makes one of a custom layout, whose saved document stays as it is', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    const before = JSON.stringify(await storage.get('layouts', 'mine'));
    const { user } = await analyze('custom:mine', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await user.click(button('New variant'));
    await user.click(screen.getByRole('button', { name: 'Create variant' }));

    await toastShown(/^Saved Mine variant$/);
    expect(await variantsIn(storage)).toEqual([{ name: 'Mine variant', base: 'custom:mine' }]);
    expect(JSON.stringify(await storage.get('layouts', 'mine'))).toBe(before);
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['mine']);
  }, 60_000);

  it.each([
    ['a custom layout', 'custom:mine', 'Mine', 'Mine'],
    ['a variant', 'variant:v', 'Looser', 'Looser (of Mine)'],
  ])(
    'takes the unsaved changes of %s with it, which opens again without them',
    async (_what, ref, name, option) => {
      const storage = freshStorage();
      await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
      await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
      const { user } = await analyze(ref, storage);
      key('Key LHM: d').focus();
      await user.keyboard('ç{Enter}');
      await user.click(button('New variant'));
      await user.click(screen.getByRole('button', { name: 'Create variant' }));

      await toastShown(/^Saved Mine variant$/);
      await waitFor(() => expect(nameField()).toHaveValue('Mine variant'));
      expect(
        await screen.findByRole('button', { name: keyNamed('Key LHM: ç') }),
      ).toBeInTheDocument();
      expect(screen.queryByText('unsaved')).toBeNull();

      await user.selectOptions(within(bar()).getByRole('combobox', { name: 'Layout' }), option);
      await waitFor(() => expect(nameField()).toHaveValue(name));
      expect(
        await screen.findByRole('button', { name: keyNamed('Key LHM: d') }),
      ).toBeInTheDocument();
      expect(screen.queryByText('unsaved')).toBeNull();
    },
    60_000,
  );

  it('takes a change made while it is being stored too, still unsaved', async () => {
    const storage = freshStorage();
    // Signed in, storing one waits on the account, and the layout can be edited meanwhile.
    let answer = () => {};
    const account = new Promise<void>((resolve) => {
      answer = resolve;
    });
    const put = storage.put.bind(storage);
    storage.put = async (...args) => {
      const written = await put(...args);
      if (args[0] === 'variants') await account;
      return written;
    };
    const { user } = await analyze('qwerty', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await user.click(button('New variant'));
    await user.click(screen.getByRole('button', { name: 'Create variant' }));
    key('Key LHI: f').focus();
    await user.keyboard('ñ{Enter}');
    await screen.findByRole('button', { name: keyNamed('Key LHI: ñ') });
    answer();

    await toastShown(/^Saved Qwerty variant$/);
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty variant'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHI: ñ') })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.getByText('unsaved')).toBeInTheDocument();

    await user.click(button('Save'));
    await waitFor(() => expect(screen.queryByText('unsaved')).toBeNull());
    const [{ id }] = await storage.list('variants');
    expect(JSON.stringify((await storage.get('variants', id))?.doc)).toContain('ñ');
  }, 60_000);

  it('makes one of a community layout', async () => {
    setCommunitySource(branchWith(communityDoc('breeze', 'Breeze')));
    const { user, storage } = await analyze('community:breeze');
    await user.click(button('New variant'));
    await user.click(screen.getByRole('button', { name: 'Create variant' }));

    await toastShown(/^Saved Breeze variant$/);
    expect(await variantsIn(storage)).toEqual([
      { name: 'Breeze variant', base: 'community:breeze' },
    ]);
    expect(await storage.list('layouts')).toEqual([]);
  }, 60_000);

  it('makes one beside the variant in hand, of the same layout, under a name no other of its variants has', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Qwerty variant' });
    const { user } = await analyze('variant:v', storage);
    await user.click(button('New variant'));
    const dialog = screen.getByRole('dialog', { name: 'New variant of Qwerty' });
    const field = within(dialog).getByLabelText('Name of the variant');
    await waitFor(() => expect(field).toHaveValue('Qwerty variant 2'));

    await user.clear(field);
    await user.type(field, 'qwerty  Variant');
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'A variant of Qwerty is already called Qwerty variant. Type another name.',
    );
    expect(within(dialog).getByRole('button', { name: 'Create variant' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, 'Tighter');
    await user.click(within(dialog).getByRole('button', { name: 'Create variant' }));

    await toastShown(/^Saved Tighter$/);
    expect(await variantsIn(storage)).toEqual([
      { name: 'Qwerty variant', base: 'qwerty' },
      { name: 'Tighter', base: 'qwerty' },
    ]);
  }, 60_000);

  it('is not offered on a layout a link brought here, which is stored nowhere', async () => {
    const blob = await encodeInline({
      ...(bundledLayout('qwerty') as Layout),
      id: 'someones',
      name: 'Someone’s',
    });
    await analyze(inlineRef(blob));
    expect(nameField()).toHaveValue('Someone’s');
    expect(within(bar()).queryByRole('button', { name: 'New variant' })).toBeNull();
    // The rest of the bar is as on any layout, Settings still after the ways to keep it.
    const controls = [...bar().querySelectorAll('button, select')].filter(
      (it) => !it.closest('dialog'),
    );
    expect(controls.map((it) => it.getAttribute('aria-label') ?? it.textContent)).toEqual([
      'Save',
      'Save as copy',
      'Settings',
      'Layout',
      'Compare',
      'Share link',
    ]);
  }, 60_000);
});

describe('Save on a variant', () => {
  it.each(['qwerty', 'custom:mine'])(
    'writes over the variant of %s with nothing asked, and makes no custom layout',
    async (base) => {
      const storage = freshStorage();
      await seedVariant(storage, 'v', { base, name: 'Looser' });
      const { user, currentSearch } = await analyze('variant:v', storage);
      key('Key LHM: d').focus();
      await user.keyboard('ç{Enter}');
      await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });

      await user.click(button('Save'));
      await toastShown(/^Saved Looser$/);
      expect(screen.queryByRole('dialog')).toBeNull();
      await waitFor(() => expect(screen.queryByText('unsaved')).toBeNull());
      expect(await storage.list('layouts')).toEqual([]);
      expect(await variantsIn(storage)).toEqual([{ name: 'Looser', base }]);
      expect(JSON.stringify((await storage.get('variants', 'v'))?.doc)).toContain('ç');
      await waitFor(async () => expect((await carried(currentSearch()))?.id).toBe('variant:v'));
    },
    60_000,
  );

  it('has no Submit beside it: a variant is promoted before it is submitted', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    expect(within(bar()).queryByRole('button', { name: 'Submit' })).toBeNull();
    await user.click(button('Promote'));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Promote' }));
    await toastShown(/^Saved Looser$/);
    expect(await within(bar()).findByRole('button', { name: 'Submit' })).toBeInTheDocument();
  }, 60_000);

  it('has Cancel give back what was saved, which Undo takes back', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await user.click(await within(bar()).findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: d') })).toBeInTheDocument();
    expect(screen.queryByText('unsaved')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.getByText('unsaved')).toBeInTheDocument();
  }, 60_000);
});

describe('The Layout picker', () => {
  const picker = () => within(bar()).getByRole('combobox', { name: 'Layout' });
  const optionsOf = (group: string) =>
    within(within(picker()).getByRole('group', { name: group }))
      .getAllByRole('option')
      .map((o) => o.textContent);

  it('lists the variants of each layout after it, naming both, and opens the one picked', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v1', { base: 'qwerty', name: 'Tighter' });
    await seedVariant(storage, 'v2', { base: 'qwerty', name: 'Looser' });
    await seedVariant(storage, 'v3', { base: 'custom:mine', name: 'Wide' });
    const { user, currentSearch } = await analyze('colemak', storage);

    await within(picker()).findByRole('option', { name: 'Looser (of Qwerty)' });
    const bundled = optionsOf('Bundled');
    const at = bundled.indexOf('Qwerty');
    expect(bundled.slice(at, at + 3)).toEqual([
      'Qwerty',
      'Looser (of Qwerty)',
      'Tighter (of Qwerty)',
    ]);
    expect(optionsOf('Custom')).toEqual(['Mine', 'Wide (of Mine)']);

    await user.selectOptions(picker(), 'Looser (of Qwerty)');
    await waitFor(() => expect(nameField()).toHaveValue('Looser'));
    expect(
      within(picker()).getByRole('option', { name: 'Looser (of Qwerty)', selected: true }),
    ).toBeInTheDocument();
    await waitFor(async () => expect((await carried(currentSearch()))?.id).toBe('variant:v2'));
  }, 60_000);

  it('lists those whose layout is not there in a group of their own, and opens one', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:gone', name: 'Lost' });
    const { user } = await analyze('qwerty', storage);
    await within(picker()).findByRole('option', { name: 'Lost (of gone)' });
    expect(optionsOf('Variants of layouts not listed')).toEqual(['Lost (of gone)']);
    await user.selectOptions(picker(), 'Lost (of gone)');
    await waitFor(() => expect(nameField()).toHaveValue('Lost'));
  }, 60_000);

  it('tells apart two of one layout that share a name', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'aaaa-1', { base: 'qwerty', name: 'Same' });
    await seedVariant(storage, 'bbbb-1', { base: 'qwerty', name: 'Same' });
    await analyze('qwerty', storage);
    await within(picker()).findByRole('option', { name: 'Same (of Qwerty, aaaa)' });
    expect(optionsOf('Bundled')).toContain('Same (of Qwerty, bbbb)');
  }, 60_000);
});

describe('Promote', () => {
  /** The dialog Promote opens for `name`. */
  const promoting = (name: string) => screen.getByRole('dialog', { name: `Promote ${name}` });

  it('stands in the place of Save as copy while a variant is open, and only then', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    const names = () =>
      within(bar())
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim());
    expect(names()[names().indexOf('Save') + 1]).toBe('Promote');
    expect(names()).not.toContain('Save as copy');

    await user.selectOptions(within(bar()).getByRole('combobox', { name: 'Layout' }), 'qwerty');
    await waitFor(() => expect(nameField()).toHaveValue('Qwerty'));
    expect(names()).toContain('Save as copy');
    expect(names()).not.toContain('Promote');
  }, 60_000);

  it('makes a custom layout of what the editor shows and opens it, the variant kept as it was saved', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const before = JSON.stringify(await storage.get('variants', 'v'));
    const { user } = await analyze('variant:v', storage);
    key('Key LHM: d').focus();
    await user.keyboard('ç{Enter}');
    await screen.findByRole('button', { name: keyNamed('Key LHM: ç') });

    await user.click(button('Promote'));
    const dialog = promoting('Looser');
    const field = within(dialog).getByLabelText('Name of the custom layout');
    expect(field).toHaveValue('Looser');
    expect(within(dialog).getByRole('radio', { name: 'Keep the variant' })).toBeChecked();
    // A name another custom layout has is refused.
    await user.clear(field);
    await user.type(field, 'mine');
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'A custom layout is already called Mine. Type another name.',
    );
    expect(within(dialog).getByRole('button', { name: 'Promote' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, 'On its own');
    await user.click(within(dialog).getByRole('button', { name: 'Promote' }));

    await toastShown(/^Saved On its own$/);
    await waitFor(() => expect(nameField()).toHaveValue('On its own'));
    expect(await screen.findByRole('button', { name: keyNamed('Key LHM: ç') })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'On its own', selected: true })).toBeInTheDocument();
    const made = await storage.get('layouts', 'on-its-own');
    expect(JSON.stringify(made?.doc)).toContain('ç');
    // It is a layout of its own: nothing in it says it was a variant, or of which layout.
    expect(JSON.stringify(made?.doc)).not.toMatch(/variant|mine/i);
    expect(JSON.stringify(await storage.get('variants', 'v'))).toBe(before);
  }, 60_000);

  it('removes the variant when asked to, and says so where it could not', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    await seedVariant(storage, 'w', { base: 'qwerty', name: 'Tighter' });
    const { user } = await analyze('variant:v', storage);
    const promoteAndRemove = async (name: string) => {
      await user.click(button('Promote'));
      const dialog = promoting(name);
      await user.click(within(dialog).getByRole('radio', { name: 'Remove the variant' }));
      await user.click(within(dialog).getByRole('button', { name: 'Promote' }));
    };
    await promoteAndRemove('Looser');
    await waitFor(async () => expect(await variantsIn(storage)).toHaveLength(1));
    const picker = within(bar()).getByRole('combobox', { name: 'Layout' });
    await waitFor(() => expect(picker).toHaveValue('custom:looser'));
    await waitFor(() =>
      expect(within(picker).queryByRole('option', { name: 'Looser (of Qwerty)' })).toBeNull(),
    );

    await user.selectOptions(picker, 'Tighter (of Qwerty)');
    await waitFor(() => expect(nameField()).toHaveValue('Tighter'));
    vi.spyOn(storage, 'delete').mockRejectedValueOnce(new Error('no'));
    await promoteAndRemove('Tighter');
    await toastShown(/^Saved Tighter; the variant was not removed, and is still beside Qwerty$/);
    expect(await variantsIn(storage)).toEqual([{ name: 'Tighter', base: 'qwerty' }]);
  }, 60_000);

  it('offers a name no layout has', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'looser', { name: 'Looser' });
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    await screen.findByRole('option', { name: 'Looser' });
    await user.click(button('Promote'));
    expect(within(promoting('Looser')).getByLabelText('Name of the custom layout')).toHaveValue(
      'Looser 2',
    );
  }, 60_000);
});

describe('Delete variant', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks first, and then deletes it and opens the layout it was of', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    const asked = vi.spyOn(window, 'confirm').mockReturnValueOnce(false);
    await user.click(button('Delete variant'));
    expect(asked).toHaveBeenLastCalledWith('Delete Looser? Mine stays as it is.');
    expect(await variantsIn(storage)).toHaveLength(1);
    expect(nameField()).toHaveValue('Looser');

    asked.mockReturnValueOnce(true);
    await user.click(button('Delete variant'));
    await toastShown(/^Deleted Looser$/);
    await waitFor(() => expect(nameField()).toHaveValue('Mine'));
    expect(await variantsIn(storage)).toEqual([]);
    expect(await storage.list('layouts')).toHaveLength(1);
    expect(within(bar()).queryByRole('button', { name: 'Delete variant' })).toBeNull();
    await waitFor(() =>
      expect(within(bar()).queryByRole('option', { name: 'Looser (of Mine)' })).toBeNull(),
    );
  }, 60_000);

  it('goes to the Library where the layout it was of is gone', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:gone', name: 'Lost' });
    const { user, currentPath } = await analyze('variant:v', storage);
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(button('Delete variant'));
    expect(asked).toHaveBeenLastCalledWith('Delete Lost?');
    await waitFor(() => expect(currentPath()).toBe('/library'));
    expect(await variantsIn(storage)).toEqual([]);
  }, 60_000);

  it('opens the layout it is of by now, renamed in another tab since', async () => {
    const storage = freshStorage();
    await seed(storage, 'qwerty', 'mine', { name: 'Mine' });
    await seedVariant(storage, 'v', { base: 'custom:mine', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    const { s } = session('custom:mine', { storage });
    await s.save({ ...(await opened(s)).layout, name: 'Ours' });
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(button('Delete variant'));
    await waitFor(() =>
      expect(asked).toHaveBeenLastCalledWith('Delete Looser? Ours stays as it is.'),
    );
    await waitFor(() => expect(nameField()).toHaveValue('Ours'));
    expect(await variantsIn(storage)).toEqual([]);
  }, 60_000);

  it.each([
    ['is no layout', { base: 'qwerty', layout: { name: 'Broken' } }],
    [
      'will not compile',
      {
        base: 'qwerty',
        layout: { ...qwertyDoc, name: 'Broken', geometry: { preset: 'no-such-board' } },
      },
    ],
  ])(
    'is offered for one that %s too, which will not open',
    async (_why, doc) => {
      const storage = freshStorage();
      await storage.put('variants', 'v', doc);
      renderRoute('/analyze?layout=variant%3Av&sample=1000', { storage });
      expect(await screen.findByText('This layout cannot be opened.')).toBeInTheDocument();
      const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
      await userEvent.click(await screen.findByRole('button', { name: 'Delete variant' }));
      await waitFor(() =>
        expect(asked).toHaveBeenLastCalledWith('Delete Broken? Qwerty stays as it is.'),
      );
      await toastShown(/^Deleted Broken$/);
      expect(await storage.list('variants')).toEqual([]);
      await screen.findByRole('region', { name: 'Layout' }, { timeout: 25_000 });
      await waitFor(() => expect(nameField()).toHaveValue('Qwerty'), { timeout: 25_000 });
    },
    60_000,
  );

  it('is not offered for a variant that is not here, nor for any other layout that will not open', async () => {
    const { push } = renderRoute('/analyze?layout=variant%3Agone&sample=1000', {
      storage: freshStorage(),
    });
    expect(await screen.findByText('variant gone is not saved here')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete variant' })).toBeNull();
    push('/analyze?layout=custom%3Agone&sample=1000');
    expect(await screen.findByText('layout gone is not saved here')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete variant' })).toBeNull();
  }, 60_000);

  it.each([
    ['', {}],
    [', in a way this version of the app cannot read', { geometry: { preset: 'of-tomorrow' } }],
  ])(
    'deletes nothing where another browser saved it since%s, however often it is asked',
    async (_how, change) => {
      const { account, laptop, phone } = twoBrowsers();
      await seedVariant(laptop.storage, 'v', { base: 'qwerty', name: 'Looser' });
      const { user } = await analyze('variant:v', phone.storage);
      const edited = { base: 'qwerty', name: 'Looser', description: 'on the laptop', ...change };
      await seedVariant(laptop.storage, 'v', edited as Parameters<typeof seedVariant>[2]);
      const stored = await account.get('variants', 'v');
      const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
      for (const times of [1, 2]) {
        useToasts.setState({ toasts: [] });
        await user.click(button('Delete variant'));
        await toastShown(/^Delete failed: the stored document changed since it was read$/);
        expect(asked).toHaveBeenCalledTimes(times);
      }
      expect(await account.get('variants', 'v')).toEqual(stored);
      expect(nameField()).toHaveValue('Looser');
    },
    60_000,
  );

  it('deletes one another browser only moved to another layout, and opens that', async () => {
    const { account, laptop, phone } = twoBrowsers();
    await seedVariant(laptop.storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', phone.storage);
    await moveVariants(laptop.storage, 'qwerty', 'dvorak');
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(button('Delete variant'));
    await toastShown(/^Deleted Looser$/);
    expect(asked).toHaveBeenLastCalledWith('Delete Looser? Dvorak stays as it is.');
    expect(await account.list('variants')).toEqual([]);
    await waitFor(() => expect(nameField()).toHaveValue('Dvorak'));
  }, 60_000);

  it('deletes nothing that will not open where another browser saved it since', async () => {
    const { account, laptop, phone } = twoBrowsers();
    const doc = { base: 'qwerty', layout: { name: 'Broken' } };
    await laptop.storage.put('variants', 'v', doc);
    renderRoute('/analyze?layout=variant%3Av&sample=1000', { storage: phone.storage });
    const remove = await screen.findByRole('button', { name: 'Delete variant' });
    await laptop.storage.put('variants', 'v', { ...doc, layout: { name: 'Mended' } });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await userEvent.click(remove);
    await toastShown(/^Delete failed: the stored document changed since it was read$/);
    expect(await account.list('variants')).toHaveLength(1);
  }, 60_000);

  it('stays on it, saying why, where it cannot be deleted', async () => {
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'qwerty', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.spyOn(storage, 'delete').mockRejectedValueOnce(new Error('changed since'));
    await user.click(button('Delete variant'));
    await toastShown(/^Delete failed: changed since$/);
    expect(nameField()).toHaveValue('Looser');
  }, 60_000);
});

describe('A variant of a layout the Library has changed', () => {
  afterEach(() => vi.restoreAllMocks());
  const picker = () => within(bar()).getByRole('combobox', { name: 'Layout' });

  it('is the bundled one’s once a community layout is bundled', async () => {
    // Colemak comes with the app; the variant was made while it was the community's.
    setCommunitySource(branchWith());
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:colemak', name: 'Looser' });
    const { user } = await analyze('variant:v', storage);
    const option = await within(picker()).findByRole('option', { name: 'Looser (of Colemak)' });
    expect(option.previousElementSibling).toHaveValue('colemak');
    expect(within(picker()).queryByRole('group', { name: /^Variants/ })).toBeNull();

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(button('Delete variant'));
    await waitFor(() => expect(nameField()).toHaveValue('Colemak'));
  }, 60_000);

  it('stays as it was made when the community’s layout is changed', async () => {
    setCommunitySource(branchWith(communityDoc('breeze', 'Breeze')));
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:breeze', name: 'Looser', from: 'dvorak' });
    const before = JSON.stringify(await storage.get('variants', 'v'));
    const now = communityDoc('breeze', 'Breeze 2', { description: 'Changed since.' });
    setCommunitySource(branchWith(now));
    await analyze('variant:v', storage);
    await within(picker()).findByRole('option', { name: 'Looser (of Breeze 2)' });
    expect(JSON.stringify(await storage.get('variants', 'v'))).toBe(before);
  }, 60_000);

  it('is kept once that is gone: opened, promoted and removed from the pickers’ own group', async () => {
    setCommunitySource(branchWith());
    const storage = freshStorage();
    await seedVariant(storage, 'v', { base: 'community:gone', name: 'Lost' });
    const { user } = await analyze('qwerty', storage);
    await user.selectOptions(
      picker(),
      await within(picker()).findByRole('option', { name: 'Lost (of gone)' }),
    );
    await waitFor(() => expect(nameField()).toHaveValue('Lost'));
    await user.click(button('New variant'));
    const another = screen.getByRole('dialog', { name: 'New variant of gone' });
    expect(within(another).getByLabelText('Name of the variant')).toHaveValue('gone variant');
    await user.click(within(another).getByRole('button', { name: 'Cancel' }));
    await user.click(button('Promote'));
    const dialog = screen.getByRole('dialog', { name: 'Promote Lost' });
    await user.click(within(dialog).getByRole('radio', { name: 'Remove the variant' }));
    await user.click(within(dialog).getByRole('button', { name: 'Promote' }));
    await toastShown(/^Saved Lost$/);
    expect(await variantsIn(storage)).toEqual([]);
    expect((await storage.list('layouts')).map((e) => e.id)).toEqual(['lost']);
  }, 60_000);
});
