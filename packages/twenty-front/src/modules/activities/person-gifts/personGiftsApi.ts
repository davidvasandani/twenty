import { SESSION_COOKIE_OPT_IN_HEADER_NAME } from 'twenty-shared/constants';

import { REST_API_BASE_URL } from '@/apollo/constants/RestApiBaseUrl';

export type Gift = {
  id: string;
  title: string;
  notes: string;
  occasion: string;
  link: string;
  status: 'idea' | 'bought' | 'given';
};

export type PersonGiftsData = {
  personIdentity: string;
  revision: number;
  preferences: string;
  gifts: Gift[];
  canEdit: boolean;
};

export type GiftScope = { workspaceId: string; personId: string };

const endpoint = ({ workspaceId, personId }: GiftScope) =>
  `${REST_API_BASE_URL}/person-gifts/${encodeURIComponent(workspaceId)}/${encodeURIComponent(personId)}`;

const headers = { [SESSION_COOKIE_OPT_IN_HEADER_NAME]: '1' };

export const loadPersonGifts = async (
  scope: GiftScope,
  signal: AbortSignal,
): Promise<PersonGiftsData | null | undefined> => {
  const response = await fetch(endpoint(scope), {
    credentials: 'include',
    headers,
    signal,
  });

  if ([401, 403, 404].includes(response.status)) {
    return null;
  }

  return response.ok ? response.json() : undefined;
};

export const savePersonGifts = (
  scope: GiftScope,
  { personIdentity, revision, preferences, gifts }: PersonGiftsData,
) =>
  fetch(endpoint(scope), {
    credentials: 'include',
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ personIdentity, revision, preferences, gifts }),
  });
