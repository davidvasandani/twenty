import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PersonRelationships } from '@/activities/person-relationships/PersonRelationships';

jest.mock('@/apollo/constants/RestApiBaseUrl', () => ({
  REST_API_BASE_URL: '/rest',
}));
jest.mock('@/auth/states/currentWorkspaceMemberState', () => ({
  currentWorkspaceMemberState: {},
}));
jest.mock('@/auth/states/currentWorkspaceState', () => ({
  currentWorkspaceState: {},
}));
const mockImpersonating = false;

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
jest.mock('@/object-record/hooks/useObjectRecordSearchRecords', () => ({
  useObjectRecordSearchRecords: () => ({
    searchRecords: [{ recordId: 'alex' }, { recordId: 'sam' }],
    loading: false,
  }),
}));

const ALEX = { id: 'alex', name: 'Alex', identity: 'first', canEdit: true };
const SAM = { id: 'sam', name: 'Sam', identity: 'second', canEdit: true };
const LINK = { id: 'link', role: 'parent', other: SAM, revision: 2 };
const setup = (relationships: (typeof LINK)[] = [], canEdit = true) => {
  const user = userEvent.setup();
  const data = {
    person: { ...ALEX, canEdit },
    relationships,
    lookupFailed: false,
    matches: [SAM],
  };
  const request = jest.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/candidates')) {
      return { ok: !data.lookupFailed, json: async () => data.matches };
    }
    if (options.method === 'POST') {
      data.relationships = [LINK];
    }
    if (options.method === 'DELETE') {
      data.relationships = [];
    }

    return { ok: true, json: async () => ({ ...data }) };
  });
  globalThis.fetch = request as unknown as typeof fetch;
  const { rerender } = render(<PersonRelationships personId="alex" />);

  return { user, request, data, rerender };
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

it('selects a person and submits both identities with the role of the other person', async () => {
  const { user, request } = setup();

  await user.click(await screen.findByText('Add relationship'));
  expect(button('Save relationship')).toBeDisabled();
  await user.type(screen.getByLabelText('Related person'), 'Sam');
  await user.click(await screen.findByRole('button', { name: 'Sam' }));
  await user.click(button('Save relationship'));
  await screen.findByText('Parent');
  const write = request.mock.calls.find(
    ([url, options]) => url.endsWith('/alex') && options.method === 'POST',
  );

  expect(write?.[0]).toBe('/rest/person-relationships/home/alex');
  expect(JSON.parse(String(write?.[1].body))).toEqual({
    personIdentity: 'first',
    otherIdentity: 'second',
    otherId: 'sam',
    role: 'parent',
  });
});

it('edits the original revision and asks before removing from both pages', async () => {
  const { user, request } = setup([LINK]);
  await screen.findByText('Parent');
  await user.click(button('Edit Parent relationship with Sam'));
  await user.click(screen.getByText('Parent'));
  await user.click(await screen.findByText('Sibling'));
  await user.click(button('Save relationship'));
  await screen.findByText('Add relationship');
  const target = '/rest/person-relationships/home/alex/link?revision=2';
  expect(request).toHaveBeenCalledWith(
    target,
    expect.objectContaining({
      method: 'PUT',
      body: expect.stringContaining('"role":"sibling"'),
    }),
  );
  await user.click(button('Remove Parent relationship with Sam'));
  expect(screen.getByText(/from both people/)).toBeInTheDocument();
  await user.click(button('Remove relationship'));
  await screen.findByText('Add relationship');
  expect(request).toHaveBeenCalledWith(
    target,
    expect.objectContaining({ method: 'DELETE' }),
  );
  expect(screen.queryByText('Sam')).not.toBeInTheDocument();
});

it('shows the role without write controls to a reader', async () => {
  setup([LINK], false);
  await screen.findByText('Parent');
  expect(screen.getByRole('link')).toHaveAccessibleName(
    'View Sam in a new tab',
  );
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

it('clears an editor when access is revoked', async () => {
  const { user, data } = setup([LINK]);
  await screen.findByText('Parent');
  await user.click(button('Edit Parent relationship with Sam'));
  data.relationships = [];
  fireEvent.focus(window);
  await screen.findByText('Add relationship');
  expect(screen.queryByText('Sam')).not.toBeInTheDocument();
});

it('discards a draft if the current Person was replaced under the same ID', async () => {
  const { user, data } = setup();
  await user.click(await screen.findByText('Add relationship'));
  data.person = { ...ALEX, identity: 'replacement' };
  fireEvent.focus(window);
  await screen.findByText('Add relationship');
  expect(screen.queryByText('Save relationship')).not.toBeInTheDocument();
});

it('rechecks open search results even when the search index returns the same IDs', async () => {
  const { user, data, request } = setup();
  await user.click(await screen.findByText('Add relationship'));
  await user.type(screen.getByLabelText('Related person'), 'Sam');
  await screen.findByRole('button', { name: 'Sam' });
  data.matches = [];
  let resume = () => {};
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  request.mockImplementationOnce(async () => {
    await pending;
    return { ok: true, json: async () => ({ ...data }) };
  });
  fireEvent.focus(window);
  expect(screen.queryByRole('button', { name: 'Sam' })).not.toBeInTheDocument();
  expect(screen.getByLabelText('Related person')).toBeDisabled();
  resume();
  await waitFor(() =>
    expect(screen.getByLabelText('Related person')).toBeEnabled(),
  );
  await waitFor(() =>
    expect(screen.queryByText('Sam')).not.toBeInTheDocument(),
  );
  expect(screen.getByLabelText('Related person')).toHaveValue('Sam');
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
});

it('identifies which of two roles with the same person is being removed', async () => {
  const { user, request } = setup([
    LINK,
    { ...LINK, id: 'second', role: 'godparent' },
  ]);
  await user.click(
    await screen.findByRole('button', {
      name: 'Remove Godparent relationship with Sam',
    }),
  );
  expect(
    screen.getByText(
      'Remove the Godparent relationship with Sam from both people?',
    ),
  ).toBeInTheDocument();
  await user.click(button('Remove relationship'));
  expect(request).toHaveBeenCalledWith(
    '/rest/person-relationships/home/alex/second?revision=2',
    expect.objectContaining({ method: 'DELETE' }),
  );
});

it('hides stale names on lookup errors and refreshes the confirmation on retry', async () => {
  const { user, data } = setup([LINK]);
  await user.click(
    await screen.findByRole('button', {
      name: 'Remove Parent relationship with Sam',
    }),
  );
  data.lookupFailed = true;
  fireEvent.focus(window);
  await screen.findByText('Retry');
  expect(screen.queryByText(/Sam/)).not.toBeInTheDocument();
  expect(screen.queryByText('Remove relationship')).not.toBeInTheDocument();
  data.matches = [{ ...SAM, name: 'Samuel' }];
  data.lookupFailed = false;
  await user.click(button('Retry'));
  await screen.findByText(
    'Remove the Parent relationship with Samuel from both people?',
  );
});

it('hides names, roles and links while focus revalidation is pending', async () => {
  const { request, data } = setup([LINK]);
  await screen.findByText('Parent');
  let resume = () => {};
  const pending = new Promise<void>((resolve) => {
    resume = resolve;
  });
  request.mockImplementationOnce(async () => {
    await pending;
    return { ok: true, json: async () => ({ ...data }) };
  });
  fireEvent.focus(window);
  expect(screen.queryByText('Sam')).not.toBeInTheDocument();
  expect(screen.queryByText('Parent')).not.toBeInTheDocument();
  expect(screen.queryByRole('link')).not.toBeInTheDocument();
  resume();
  await screen.findByText('Parent');
});
