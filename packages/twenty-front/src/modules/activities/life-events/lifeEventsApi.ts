import { SESSION_COOKIE_OPT_IN_HEADER_NAME } from 'twenty-shared/constants';
import { doNotTranslate } from 'twenty-shared/i18n';
import { isDefined } from 'twenty-shared/utils';

import { REST_API_BASE_URL } from '@/apollo/constants/RestApiBaseUrl';

export type Participant = { id: string; identity: string; name: string };

export type LifeEventDraft = {
  type: 'call' | 'visit' | 'dinner' | 'graduation' | 'other';
  occurredOn: string;
  summary: string;
  participated: boolean;
  inPerson: boolean;
  participants: Participant[];
};

export type LifeEvent = LifeEventDraft & {
  id: string;
  revision: number;
  isAuthor: boolean;
};

export type History = { person: Participant; events: LifeEvent[] };

const endpoint = `${REST_API_BASE_URL}/life-events`;
const headers = { [SESSION_COOKIE_OPT_IN_HEADER_NAME]: '1' };

export const loadParticipants = async (
  ids: string[],
  signal: AbortSignal,
): Promise<Participant[]> => {
  const response = await fetch(`${endpoint}/participants`, {
    credentials: 'include',
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(ids),
    signal,
  });
  if (!response.ok) {
    throw new Error(doNotTranslate('Could not load participants'));
  }
  return response.json();
};

export const loadHistory = async (
  personId: string,
  signal: AbortSignal,
): Promise<History | null | undefined> => {
  const response = await fetch(
    `${endpoint}?personId=${encodeURIComponent(personId)}`,
    {
      credentials: 'include',
      headers,
      signal,
    },
  );

  if ([401, 403, 404].includes(response.status)) {
    return null;
  }

  return response.ok ? response.json() : undefined;
};

export const saveLifeEvent = async (
  event: LifeEvent | undefined,
  draft: LifeEventDraft | null,
) => {
  const url = isDefined(event)
    ? `${endpoint}/${event.id}?revision=${event.revision}`
    : endpoint;

  return fetch(url, {
    credentials: 'include',
    method: !isDefined(draft) ? 'DELETE' : isDefined(event) ? 'PUT' : 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: isDefined(draft)
      ? JSON.stringify({
          type: draft.type,
          occurredOn: draft.occurredOn,
          summary: draft.summary.trim(),
          participated: draft.participated,
          inPerson: draft.inPerson,
          personIdentities: Object.fromEntries(
            draft.participants.map(({ id, identity }) => [id, identity]),
          ),
          personIds: draft.participants.map((person) => person.id),
        })
      : undefined,
  });
};
