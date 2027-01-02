import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { StandardObjectNameSingular } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';
import { SelectInput } from 'twenty-ui/components/input';
import { IconEdit, IconPlus, IconTrash, IconUser } from 'twenty-ui/icon';
import { Button, Field, Input } from 'twenty-ui/primitives/input';
import { ListItem } from 'twenty-ui/primitives/navigation';
import { Text } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';
import { useDebounce } from 'use-debounce';

import {
  ParticipantOptions,
  PersonLink,
} from '@/activities/life-events/LifeEventForm';
import { type Participant } from '@/activities/life-events/lifeEventsApi';
import {
  type Relationship,
  type RelationshipList,
  type RelationshipScope as RelationshipsProps,
  type Role,
  loadRelationships,
  loadRelationshipCandidates,
  saveRelationship,
} from '@/activities/person-relationships/personRelationshipsApi';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { isImpersonatingState } from '@/auth/states/isImpersonatingState';
import { useObjectRecordSearchRecords } from '@/object-record/hooks/useObjectRecordSearchRecords';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

const StyledSection = styled.section`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  display: grid;
  flex: none;
  gap: ${themeCssVariables.spacing[1]};
  grid-template-columns: minmax(0, 1fr);
  max-height: 38vh;
  overflow-y: auto;
  padding: ${themeCssVariables.spacing[1]} ${themeCssVariables.spacing[3]};
  @media print {
    display: none;
  }
`;

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  overflow-wrap: anywhere;
`;

type PersonPickerProps = {
  refreshVersion: number;
  workspaceId: string;
  personId: string;
  busy: boolean;
  onSelect: (person: Participant) => void;
};

const PersonPicker = ({
  workspaceId,
  personId,
  busy,
  onSelect,
  refreshVersion,
}: PersonPickerProps) => {
  const { t } = useLingui();
  const loadPeople = useCallback(
    async (ids: string[], signal: AbortSignal) => {
      const batches = Array.from(
        { length: Math.ceil(ids.length / 100) },
        (_, index) =>
          loadRelationshipCandidates(
            { workspaceId, personId },
            ids.slice(index * 100, index * 100 + 100),
            signal,
          ),
      );

      return (await Promise.all(batches)).flat();
    },
    [workspaceId, personId],
  );
  const [search, setSearch] = useState('');
  const [query] = useDebounce(search.trim(), 250);
  const {
    searchRecords,
    loading,
    error,
    hasNextPage,
    fetchMoreRecords,
    isFetchingMoreRecords,
  } = useObjectRecordSearchRecords({
    objectNameSingulars: [StandardObjectNameSingular.Person],
    searchInput: query,
    skip: !query,
    filter: { not: { id: { in: [personId] } } },
    limit: 10,
    fetchPolicy: 'network-only',
  });
  const ids = searchRecords
    .map((record) => record.recordId)
    .filter((id) => id !== personId);

  return (
    <>
      <Field.Root>
        <Field.Label>{t`Related person`}</Field.Label>
        <Input
          value={search}
          onValueChange={setSearch}
          placeholder={t`Search people`}
          disabled={busy}
        />
      </Field.Root>
      {!busy && query && query === search.trim() && (
        <StyledRow>
          {error ? (
            t`Could not search people`
          ) : loading ? (
            t`Searching…`
          ) : ids.length === 0 ? (
            t`No other people found`
          ) : (
            <ParticipantOptions
              key={`${refreshVersion}:${ids.join(',')}`}
              ids={ids.join(',')}
              loadPeople={loadPeople}
              busy={busy}
              onSelect={onSelect}
            />
          )}
          {hasNextPage && !loading && !error && (
            <Button
              size="sm"
              disabled={busy || isFetchingMoreRecords}
              onClick={() => fetchMoreRecords()}
            >{t`Show more people`}</Button>
          )}
        </StyledRow>
      )}
    </>
  );
};

type Editor = {
  personIdentity: string;
  original?: Relationship;
  other?: Participant;
  role: Role;
  removing?: boolean;
};

const reload = () =>
  window.dispatchEvent(new Event('person-relationships-changed'));

const Relationships = ({ workspaceId, personId }: RelationshipsProps) => {
  const { t } = useLingui();
  const labels = {
    parent: t`Parent`,
    child: t`Child`,
    partner: t`Partner`,
    sibling: t`Sibling`,
    godparent: t`Godparent`,
    godchild: t`Godchild`,
  };
  const [refreshing, setRefreshing] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [list, setList] = useState<RelationshipList | null>();
  const [editor, setEditor] = useState<Editor>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [failed, setFailed] = useState(false);

  const getSelected = useEffectEvent(() => editor?.other);

  useEffect(() => {
    let controller: AbortController;
    const refresh = async () => {
      setRefreshing(true);
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const selected = getSelected();
      const scope = { workspaceId, personId };
      const [data, candidates] = await Promise.all([
        loadRelationships(scope, signal).catch(() => undefined),
        selected
          ? loadRelationshipCandidates(scope, [selected.id], signal).catch(
              () => undefined,
            )
          : [],
      ]);

      if (signal.aborted) {
        return;
      }
      setRefreshing(false);
      if (data === null) {
        setList(null);
        setEditor(undefined);
        setFailed(false);
        return;
      }
      if (!isDefined(data) || !isDefined(candidates)) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setList(data);
      setRefreshVersion((version) => version + 1);
      setEditor((current) => {
        if (
          !current ||
          current.other !== selected ||
          !data.person.canEdit ||
          data.person.identity !== current.personIdentity
        ) {
          return undefined;
        }
        const original = current.original;
        if (
          original &&
          !data.relationships.some(
            (row) =>
              row.id === original.id &&
              row.revision === original.revision &&
              row.other.canEdit,
          )
        ) {
          return undefined;
        }
        if (selected) {
          const [other] = candidates;
          if (
            !isDefined(other) ||
            other.id !== selected.id ||
            other.identity !== selected.identity
          ) {
            return undefined;
          }
          return { ...current, other };
        }
        return current;
      });
    };

    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('person-relationships-changed', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('person-relationships-changed', refresh);
    };
  }, [workspaceId, personId]);

  const selected = editor?.other;

  if (refreshing && (!editor || selected)) {
    return (
      <StyledSection>
        <Text role="status">{t`Loading relationships…`}</Text>
      </StyledSection>
    );
  }

  if (failed) {
    return (
      <StyledSection>
        <StyledRow>
          <Text role="alert">{t`Could not load relationships.`}</Text>
          <Button size="sm" onClick={reload}>{t`Retry`}</Button>
        </StyledRow>
      </StyledSection>
    );
  }
  if (!list || (!list.person.canEdit && !list.relationships.length)) {
    return null;
  }

  const cancel = () => {
    setEditor(undefined);
    setError(undefined);
  };
  const save = async () => {
    if (!editor?.other || busy || refreshing) {
      return;
    }
    setBusy(true);
    setError(undefined);
    const response = await saveRelationship(
      { workspaceId, personId },
      editor.original,
      editor.removing
        ? null
        : {
            personIdentity: editor.personIdentity,
            other: editor.other,
            role: editor.role,
          },
    ).catch(() => undefined);

    setBusy(false);
    if (response?.ok) {
      cancel();
      reload();
    } else if ([401, 403, 404, 409].includes(response?.status ?? 0)) {
      setEditor(undefined);
      setList(undefined);
      setError(
        response?.status === 409
          ? t`This relationship already exists or has changed. Check the list and try again.`
          : t`Could not save. Check your access to both people.`,
      );
      reload();
    } else {
      setError(t`Could not save the relationship. Try again.`);
    }
  };
  const name = selected?.name || t`Unnamed person`;

  return (
    <StyledSection aria-label={t`Relationships`}>
      <StyledRow>
        <Text weight="semibold">{t`Relationships`}</Text>
        {list.person.canEdit && !editor && (
          <Button
            size="sm"
            variant="ghost"
            disabled={refreshing}
            startIcon={<IconPlus />}
            onClick={() => {
              cancel();
              setEditor({
                personIdentity: list.person.identity,
                role: 'parent',
              });
            }}
          >{t`Add relationship`}</Button>
        )}
      </StyledRow>
      {error && <Text role="alert">{error}</Text>}
      {editor ? (
        <>
          {editor.removing ? (
            <Text>{t`Remove the ${labels[editor.role]} relationship with ${name} from both people?`}</Text>
          ) : (
            <>
              {selected ? (
                <StyledRow>
                  <Text>{name}</Text>
                  <Button
                    size="sm"
                    disabled={busy || refreshing}
                    onClick={() => setEditor({ ...editor, other: undefined })}
                  >{t`Change person`}</Button>
                </StyledRow>
              ) : (
                <PersonPicker
                  refreshVersion={refreshVersion}
                  workspaceId={workspaceId}
                  personId={personId}
                  busy={busy || refreshing}
                  onSelect={(other) => setEditor({ ...editor, other })}
                />
              )}
              <SelectInput<Role>
                label={t`Related person’s role`}
                disabled={busy}
                value={editor.role}
                onValueChange={(role) => setEditor({ ...editor, role })}
                options={(Object.keys(labels) as Role[]).map((value) => ({
                  value,
                  label: labels[value],
                }))}
              />
            </>
          )}
          <StyledRow>
            <Button
              size="sm"
              disabled={busy}
              onClick={cancel}
            >{t`Cancel`}</Button>
            <Button
              size="sm"
              color={editor.removing ? 'danger' : 'accent'}
              variant="solid"
              loading={busy}
              disabled={busy || refreshing || !selected}
              onClick={save}
            >
              {editor.removing ? t`Remove relationship` : t`Save relationship`}
            </Button>
          </StyledRow>
        </>
      ) : (
        list.relationships.map((original) => {
          const { role, other } = original;
          const label = other.name || t`Unnamed person`;

          return (
            <ListItem
              key={original.id}
              startIcon={<IconUser />}
              description={labels[role]}
              actionsVisibility="always"
              actions={
                <>
                  <PersonLink id={other.id} name={label} />
                  {list.person.canEdit && other.canEdit && (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={refreshing}
                        aria-label={t`Edit ${labels[role]} relationship with ${label}`}
                        onClick={() =>
                          setEditor({
                            personIdentity: list.person.identity,
                            original,
                            role,
                            other,
                          })
                        }
                      >
                        <IconEdit />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={refreshing}
                        aria-label={t`Remove ${labels[role]} relationship with ${label}`}
                        onClick={() =>
                          setEditor({
                            personIdentity: list.person.identity,
                            original,
                            role,
                            other,
                            removing: true,
                          })
                        }
                      >
                        <IconTrash />
                      </Button>
                    </>
                  )}
                </>
              }
            >
              {label}
            </ListItem>
          );
        })
      )}
    </StyledSection>
  );
};

type PersonRelationshipsProps = { personId: string };

export const PersonRelationships = ({ personId }: PersonRelationshipsProps) => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const isImpersonating = useAtomStateValue(isImpersonatingState);

  return currentWorkspace && currentWorkspaceMember && !isImpersonating ? (
    <Relationships
      key={`${currentWorkspace.id}:${currentWorkspaceMember.id}:${personId}`}
      workspaceId={currentWorkspace.id}
      personId={personId}
    />
  ) : null;
};
