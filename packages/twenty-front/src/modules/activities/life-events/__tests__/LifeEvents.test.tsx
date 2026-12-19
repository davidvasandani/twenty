import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { LifeEvents } from '@/activities/life-events/LifeEvents';
import { type LifeEvent } from '@/activities/life-events/lifeEventsApi';

jest.mock('@/apollo/constants/RestApiBaseUrl', () => ({
  REST_API_BASE_URL: '/rest',
}));
jest.mock('@/auth/states/currentWorkspaceMemberState', () => ({
  currentWorkspaceMemberState: {},
}));
jest.mock('@/ui/utilities/state/jotai/hooks/useAtomStateValue', () => ({
  useAtomStateValue: () => ({ id: 'member' }),
}));
const mockMore = jest.fn();

jest.mock('@/object-record/hooks/useObjectRecordSearchRecords', () => ({
  useObjectRecordSearchRecords: () => ({
    searchRecords: [{ recordId: 'sam', label: 'Sam' }],
    loading: false,
    hasNextPage: true,
    fetchMoreRecords: mockMore,
  }),
}));

const ALEX = { id: 'alex', identity: 'first', name: 'Alex' };
const EVENT: LifeEvent = {
  id: 'event',
  revision: 2,
  type: 'graduation',
  occurredOn: '2026-06-10',
  summary: 'Finished university',
  participated: false,
  inPerson: false,
  participants: [ALEX],
  isAuthor: true,
};

const originalFetch = globalThis.fetch;

const openHistory = async (events: LifeEvent[]) => {
  const user = userEvent.setup();
  const request = jest.fn();

  request.mockImplementation(async (url: string) => ({
    ok: true,
    json: async () =>
      url.endsWith('/participants')
        ? [{ id: 'sam', name: 'Sam', identity: 'second' }]
        : { person: ALEX, events },
  }));
  globalThis.fetch = request;
  render(<LifeEvents personId="alex" />);
  await user.click(screen.getByRole('button', { name: 'Life events' }));
  await screen.findByText('Log event');

  return { user, request };
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

it('prefills the current person and submits one call with two participants', async () => {
  const { user, request } = await openHistory([]);

  await user.click(screen.getByRole('button', { name: 'Log event' }));
  expect(
    screen.getByRole('button', { name: 'Remove Alex' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Save event' })).toBeDisabled();
  await user.type(screen.getByLabelText('Summary'), 'Called about the trip');
  await user.type(screen.getByPlaceholderText('Search people'), 'Sam');
  await user.click(await screen.findByRole('button', { name: 'Sam' }));
  await user.click(screen.getByText('I took part'));
  await user.click(screen.getByRole('button', { name: 'Save event' }));
  await screen.findByText('Log event');
  expect(request.mock.calls[2][0]).toBe('/rest/life-events');
  expect(request.mock.calls[2][1].method).toBe('POST');
  expect(JSON.parse(request.mock.calls[2][1].body)).toMatchObject({
    personIds: ['alex', 'sam'],
    personIdentities: { alex: 'first', sam: 'second' },
    type: 'call',
    participated: true,
    inPerson: false,
    summary: 'Called about the trip',
  });
});

it('excludes secondhand milestones and other loggers from my direct contacts', async () => {
  await openHistory([
    EVENT,
    { ...EVENT, id: 'call', type: 'call', participated: true },
    { ...EVENT, id: 'other', participated: true, isAuthor: false },
  ]);

  expect(screen.getByText(/Secondhand/)).toBeInTheDocument();
  expect(screen.getByText(/Your direct contacts · 1/)).toBeInTheDocument();
  expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(2);
});

it('edits the same event and asks before deleting for everyone', async () => {
  const { user, request } = await openHistory([EVENT]);

  await user.click(screen.getByText('Edit'));
  await user.type(screen.getByLabelText('Summary'), ' in June');
  await user.click(screen.getByText('Save changes'));
  await user.click(await screen.findByText('Delete'));
  expect(request.mock.calls[1][0]).toBe('/rest/life-events/event?revision=2');
  expect(request.mock.calls[1][1].method).toBe('PUT');
  expect(request).toHaveBeenCalledTimes(3);
  await user.click(screen.getByText('Delete for everyone'));
  expect(request.mock.calls[3][0]).toBe('/rest/life-events/event?revision=2');
  expect(request.mock.calls[3][1].method).toBe('DELETE');
});

it('preserves a draft on network failure and clears it when access is revoked', async () => {
  const { user, request } = await openHistory([EVENT]);

  await user.click(screen.getByText('Edit'));
  await user.type(screen.getByLabelText('Summary'), ' this week');
  request.mockRejectedValueOnce(new Error('offline'));
  fireEvent.focus(window);
  await screen.findByText(/Could not refresh life events/);
  expect(screen.getByLabelText('Summary')).toHaveValue(
    'Finished university this week',
  );

  request.mockResolvedValueOnce({ ok: false, status: 403 });
  fireEvent.focus(window);
  await screen.findByText(/Could not load life events/);
  expect(screen.queryByLabelText('Summary')).not.toBeInTheDocument();
});

it('lets a user reach more matching people', async () => {
  const { user } = await openHistory([]);

  await user.click(screen.getByText('Log event'));
  await user.type(screen.getByPlaceholderText('Search people'), 'Sam');
  await screen.findByRole('button', { name: 'Sam' });
  expect(
    screen.getByRole('link', { name: 'View Sam in a new tab' }),
  ).toHaveAttribute('href', expect.stringContaining('sam'));
  await user.click(screen.getByText('Show more people'));
  expect(mockMore).toHaveBeenCalledTimes(1);
});

it('locks the submitted draft while saving and allows retry after failure', async () => {
  const { user, request } = await openHistory([EVENT]);
  let finish!: () => void;
  const pending = new Promise<void>((resolve) => {
    finish = resolve;
  });

  await user.click(screen.getByText('Edit'));
  request.mockReturnValueOnce(pending.then(() => ({ ok: false, status: 409 })));
  await user.click(screen.getByText('Save changes'));
  expect(screen.getByText('Close').closest('button')).toBeDisabled();
  await user.keyboard('{Escape}');
  expect(screen.getByLabelText('Summary')).toBeDisabled();
  expect(screen.getByLabelText('Occurrence date')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Remove Alex' })).toBeDisabled();
  finish();
  await screen.findByText(/This event changed/);
  expect(screen.getByLabelText('Summary')).toBeEnabled();
});
