import { SESSION_COOKIE_OPT_IN_HEADER_NAME } from 'twenty-shared/constants';
import { doNotTranslate } from 'twenty-shared/i18n';
import { isDefined } from 'twenty-shared/utils';

import { type Participant } from '@/activities/life-events/lifeEventsApi';
import { REST_API_BASE_URL } from '@/apollo/constants/RestApiBaseUrl';

export type Role =
  | 'parent'
  | 'child'
  | 'partner'
  | 'sibling'
  | 'godparent'
  | 'godchild';
type Person = Participant & { canEdit: boolean };
export type Relationship = {
  id: string;
  revision: number;
  role: Role;
  other: Person;
};
export type RelationshipList = {
  person: Person;
  relationships: Relationship[];
};
export type RelationshipScope = { workspaceId: string; personId: string };

const endpoint = ({ workspaceId, personId }: RelationshipScope) =>
  `${REST_API_BASE_URL}/person-relationships/${encodeURIComponent(workspaceId)}/${encodeURIComponent(personId)}`;
const headers = { [SESSION_COOKIE_OPT_IN_HEADER_NAME]: '1' };

export const loadRelationships = async (
  scope: RelationshipScope,
  signal: AbortSignal,
): Promise<RelationshipList | null | undefined> => {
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

export const loadRelationshipCandidates = async (
  scope: RelationshipScope,
  ids: string[],
  signal: AbortSignal,
): Promise<Participant[]> => {
  const response = await fetch(`${endpoint(scope)}/candidates`, {
    credentials: 'include',
    method: 'POST',
    signal,
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(ids),
  });
  if ([401, 403, 404].includes(response.status)) {
    return [];
  }
  if (!response.ok) {
    throw new Error(doNotTranslate('Could not verify relationship candidates'));
  }
  return response.json();
};

export const saveRelationship = (
  scope: RelationshipScope,
  original: Relationship | undefined,
  draft: { personIdentity: string; other: Participant; role: Role } | null,
) =>
  fetch(
    isDefined(original)
      ? `${endpoint(scope)}/${original.id}?revision=${original.revision}`
      : endpoint(scope),
    {
      credentials: 'include',
      method: !isDefined(draft) ? 'DELETE' : original ? 'PUT' : 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: draft
        ? JSON.stringify({
            personIdentity: draft.personIdentity,
            otherId: draft.other.id,
            otherIdentity: draft.other.identity,
            role: draft.role,
          })
        : undefined,
    },
  );
