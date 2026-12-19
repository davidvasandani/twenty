import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PersonGifts } from '@/activities/person-gifts/PersonGifts';
import { type PersonGiftsData } from '@/activities/person-gifts/personGiftsApi';

jest.mock('@/apollo/constants/RestApiBaseUrl', () => ({
  REST_API_BASE_URL: '/rest',
}));
jest.mock('@/auth/states/currentWorkspaceMemberState', () => ({
  currentWorkspaceMemberState: {},
}));
jest.mock('@/auth/states/currentWorkspaceState', () => ({
  currentWorkspaceState: {},
}));
let mockImpersonating = false;

jest.mock('@/auth/states/isImpersonatingState', () => ({
  isImpersonatingState: 'impersonating',
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: (state: unknown) =>
    state === 'impersonating' ? mockImpersonating : { id: 'home' },
}));

beforeAll(() => {
  window.PointerEvent ??= MouseEvent as typeof PointerEvent;
});

const originalFetch = globalThis.fetch;
const button = (name: string | RegExp) => screen.getByRole('button', { name });

const setup = (changes: Partial<PersonGiftsData> = {}) => {
  const user = userEvent.setup();
  let data: PersonGiftsData = {
    personIdentity: 'first',
    revision: 0,
    preferences: '',
    gifts: [],
    canEdit: true,
    ...changes,
  };
  const request = jest.fn(async (_url: string, options: RequestInit) => {
    if (options.method === 'PUT') {
      data = {
        ...data,
        ...JSON.parse(String(options.body)),
        revision: data.revision + 1,
      };
    }

    return { ok: true, status: 200, json: async () => data };
  });

  globalThis.fetch = request as unknown as typeof fetch;
  const { rerender } = render(<PersonGifts personId="alex" />);

  return { request, user, rerender };
};

afterEach(() => {
  mockImpersonating = false;
  globalThis.fetch = originalFetch;
});

it('edits and clears preferences on the current record', async () => {
  const { user, request } = setup();

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Edit preferences'));
  await user.type(screen.getByLabelText('Preferences'), 'No peanuts');
  await user.click(button('Save preferences'));
  await screen.findByText('No peanuts');
  expect(request.mock.calls[1][0]).toBe('/rest/person-gifts/home/alex');
  expect(JSON.parse(String(request.mock.calls[1][1].body))).toEqual({
    preferences: 'No peanuts',
    revision: 0,
    gifts: [],
    personIdentity: 'first',
  });
  await user.click(button('Edit preferences'));
  await user.clear(screen.getByLabelText('Preferences'));
  await user.click(button('Save preferences'));
  await screen.findByText('No preferences yet');
});

it('keeps a bought idea open, then retains its details in history and allows reopening', async () => {
  const { user } = setup();

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Add gift idea'));
  expect(button('Save gift')).toBeDisabled();
  await user.type(screen.getByLabelText('Title'), 'Poems');
  await user.type(screen.getByLabelText('Notes'), 'Hardcover');
  await user.type(screen.getByLabelText('Occasion'), 'Birthday');
  const link = screen.getByLabelText('Link');

  await user.type(link, 'file:///tmp/book');
  expect(button('Save gift')).toBeDisabled();
  await user.clear(link);
  await user.type(link, 'https://example.org/book');
  await user.click(screen.getByRole('radio', { name: 'Bought' }));
  await user.click(button('Save gift'));
  await screen.findByText('Bought');
  await user.click(button('Gifts and preferences'));
  expect(screen.getByText('Poems')).toBeInTheDocument();
  await user.click(button('Gifts and preferences'));
  await user.click(button('Edit Poems'));
  await user.click(screen.getByRole('radio', { name: 'Given' }));
  await user.click(button('Save gift'));
  await screen.findByText('No open ideas');
  await user.click(button(/Past gifts/));
  expect(screen.getByText('Hardcover')).toBeInTheDocument();
  expect(screen.getByText('Birthday')).toBeInTheDocument();
  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    'https://example.org/book',
  );
  await user.click(button('Edit Poems'));
  await user.click(screen.getByRole('radio', { name: 'Idea' }));
  await user.click(button('Save gift'));
  await screen.findByText('No past gifts');
  await user.click(button(/Open ideas/));
  expect(screen.getByText('Poems')).toBeInTheDocument();
});

it('hides writes for a reader and clears details when access is revoked', async () => {
  const { user, request } = setup({ canEdit: false, preferences: 'Tea' });

  await user.click(await screen.findByText('Gifts and preferences'));
  expect(screen.getByText('Tea')).toBeInTheDocument();
  expect(screen.queryByText('Edit preferences')).not.toBeInTheDocument();
  expect(screen.queryByText('Add gift idea')).not.toBeInTheDocument();
  request.mockResolvedValueOnce({
    ok: false,
    status: 403,
    json: async () => ({}) as PersonGiftsData,
  });
  fireEvent.focus(window);
  await screen.findByText('Could not load gifts and preferences.');
  expect(screen.queryByText('Tea')).not.toBeInTheDocument();
});

it('keeps stale changes out of a newer list and drops drafts on navigation', async () => {
  const { user, request, rerender } = setup();

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Edit preferences'));
  await user.type(screen.getByLabelText('Preferences'), 'Tea');
  request.mockResolvedValueOnce({
    ok: false,
    status: 409,
    json: async () => ({}) as PersonGiftsData,
  });
  await user.click(button('Save preferences'));
  await screen.findByText(/Someone changed/);
  expect(screen.getByLabelText('Preferences')).toHaveValue('Tea');
  rerender(<PersonGifts personId="sam" />);
  await user.click(await screen.findByText('Gifts and preferences'));
  expect(screen.queryByDisplayValue('Tea')).not.toBeInTheDocument();
  expect(request.mock.calls.at(-1)?.[0]).toBe('/rest/person-gifts/home/sam');
});

it('retains a draft across a failed refresh and a successful retry', async () => {
  const { user, request } = setup();

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Add gift idea'));
  await user.type(screen.getByLabelText('Title'), 'Poems');
  request.mockRejectedValueOnce(new Error());
  fireEvent.focus(window);
  await screen.findByText('Could not refresh gifts and preferences.');
  await user.click(button('Retry'));
  expect(screen.getByLabelText('Title')).toHaveValue('Poems');
  await user.click(button('Save gift'));
  await screen.findByText('Poems');
});

it('counts past gifts toward the limit and still allows editing', async () => {
  const { user } = setup({
    gifts: Array.from({ length: 500 }, (_, index) => ({
      id: String(index),
      title: `Book ${index}`,
      notes: '',
      occasion: '',
      link: '',
      status: index === 0 ? 'bought' : 'given',
    })),
  });

  await user.click(await screen.findByText('Gifts and preferences'));
  expect(screen.getByText(/limit of 500 gifts/)).toBeInTheDocument();
  expect(screen.queryByText('Add gift idea')).not.toBeInTheDocument();
  await user.click(button('Edit Book 0'));
  expect(screen.getByLabelText('Title')).toHaveValue('Book 0');
});

it('does not request household details during impersonation', () => {
  mockImpersonating = true;
  const { request } = setup();

  expect(request).not.toHaveBeenCalled();
  expect(screen.queryByText('Loading gifts…')).not.toBeInTheDocument();
});

it('reports an unsuccessful save when a member loses edit access', async () => {
  const { user, request } = setup({ preferences: 'Tea' });

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Edit preferences'));
  await user.type(screen.getByLabelText('Preferences'), ' and coffee');
  request.mockResolvedValueOnce({
    ok: false,
    status: 403,
    json: async () => ({}) as PersonGiftsData,
  });
  request.mockResolvedValueOnce({
    ok: true,
    status: 200,
    json: async () => ({
      personIdentity: 'first',
      canEdit: false,
      preferences: 'Tea',
      revision: 1,
      gifts: [],
    }),
  });
  await user.click(button('Save preferences'));
  await screen.findByText('Tea');
  expect(screen.getByRole('alert')).toHaveTextContent('Changes were not saved');
  expect(screen.queryByText('Edit preferences')).not.toBeInTheDocument();
});

it('removes the previous reload action while a retry is pending', async () => {
  const { user, request } = setup();

  await user.click(await screen.findByText('Gifts and preferences'));
  await user.click(button('Edit preferences'));
  request.mockRejectedValueOnce(new Error());
  await user.click(button('Save preferences'));
  await screen.findByText('Reload');
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  request.mockImplementationOnce(async () => {
    await pending;
    throw new Error();
  });
  await user.click(button('Save preferences'));
  expect(screen.queryByText('Reload')).not.toBeInTheDocument();
  expect(button('Cancel')).toBeDisabled();
  finish();
  await screen.findByText('Reload');
});
