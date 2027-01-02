import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { format } from 'date-fns';
import { useEffect, useState } from 'react';
import { AppPath, StandardObjectNameSingular } from 'twenty-shared/types';
import { getAppPath, isDefined } from 'twenty-shared/utils';
import { SelectInput } from 'twenty-ui/components/input';
import { IconExternalLink, IconPlus, IconX } from 'twenty-ui/icon';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Textarea,
} from 'twenty-ui/primitives/input';
import { Text } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';
import { useDebounce } from 'use-debounce';

import {
  type LifeEvent,
  type LifeEventDraft,
  type Participant,
  loadParticipants,
} from '@/activities/life-events/lifeEventsApi';
import { useObjectRecordSearchRecords } from '@/object-record/hooks/useObjectRecordSearchRecords';

const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: minmax(0, 1fr);
`;

const StyledPeople = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[1]};
`;

const StyledPerson = styled.div`
  align-items: center;
  display: flex;
  max-width: 100%;
`;

const StyledOption = styled.label`
  align-items: center;
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const useLifeEventLabels = () => {
  const { t } = useLingui();

  return {
    call: t`Call`,
    visit: t`Visit`,
    dinner: t`Dinner`,
    graduation: t`Graduation`,
    other: t`Other`,
  };
};

type PersonLinkProps = { id: string; name: string };

export const PersonLink = ({ id, name }: PersonLinkProps) => {
  const { t } = useLingui();

  return (
    <Button
      size="sm"
      variant="ghost"
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t`View ${name} in a new tab`}
      href={getAppPath(AppPath.RecordShowPage, {
        objectNameSingular: StandardObjectNameSingular.Person,
        objectRecordId: id,
      })}
    >
      <IconExternalLink />
    </Button>
  );
};

type ParticipantOptionsProps = {
  loadPeople?: typeof loadParticipants;
  ids: string;
  busy: boolean;
  onSelect: (person: Participant) => void;
};

export const ParticipantOptions = ({
  loadPeople = loadParticipants,
  ids,
  busy,
  onSelect,
}: ParticipantOptionsProps) => {
  const { t } = useLingui();
  const [people, setPeople] = useState<Participant[] | null>();

  // Resolve the name and immutable identity together before offering a match.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const load = async () => {
      const matches = await loadPeople(ids.split(','), signal).catch(
        () => null,
      );
      if (!signal.aborted) {
        setPeople(matches);
      }
    };

    void load();
    return () => controller.abort();
  }, [ids, loadPeople]);

  if (!isDefined(people)) {
    return people === null ? t`Could not search people` : t`Searching…`;
  }

  if (people.length === 0 && loadPeople !== loadParticipants) {
    return t`No other people found`;
  }

  return ids.split(',').map((id) => {
    const person = people.find((match) => match.id === id);

    return isDefined(person) ? (
      <StyledPerson key={id}>
        <Button
          disabled={busy}
          variant="ghost"
          size="sm"
          startIcon={<IconPlus />}
          onClick={() => onSelect(person)}
        >
          {person.name || t`Unnamed person`}
        </Button>
        <PersonLink id={id} name={person.name} />
      </StyledPerson>
    ) : null;
  });
};

type LifeEventFormProps = {
  person: Participant;
  event?: LifeEvent;
  busy: boolean;
  onCancel: () => void;
  onSave: (draft: LifeEventDraft) => void;
};

export const LifeEventForm = ({
  person,
  event,
  busy,
  onCancel,
  onSave,
}: LifeEventFormProps) => {
  const { t } = useLingui();
  const labels = useLifeEventLabels();
  const [draft, setDraft] = useState<LifeEventDraft>(
    () =>
      event ?? {
        type: 'call',
        occurredOn: format(new Date(), 'yyyy-MM-dd'),
        summary: '',
        participated: false,
        inPerson: false,
        participants: [person],
      },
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
    filter: draft.participants.length
      ? { not: { id: { in: draft.participants.map(({ id }) => id) } } }
      : undefined,
    limit: 10,
    fetchPolicy: 'network-only',
  });
  const participants = draft.participants;
  const matches = searchRecords.filter(
    (record) =>
      !participants.some((selected) => selected.id === record.recordId),
  );
  const update = (changes: Partial<LifeEventDraft>) =>
    setDraft({ ...draft, ...changes });

  return (
    <StyledFields>
      <SelectInput<LifeEventDraft['type']>
        label={t`Type`}
        disabled={busy}
        options={(Object.keys(labels) as LifeEventDraft['type'][]).map(
          (value) => ({ value, label: labels[value] }),
        )}
        value={draft.type}
        onValueChange={(type) => update({ type })}
      />
      <Field.Root>
        <Field.Label>{t`Occurrence date`}</Field.Label>
        <Input
          type="date"
          disabled={busy}
          value={draft.occurredOn}
          onChange={(event) => update({ occurredOn: event.target.value })}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>{t`Summary`}</Field.Label>
        <Textarea
          rows={3}
          disabled={busy}
          maxLength={2000}
          value={draft.summary}
          onValueChange={(summary) => update({ summary })}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>{t`People`}</Field.Label>
        <Input
          value={search}
          placeholder={t`Search people`}
          onValueChange={setSearch}
          disabled={busy || participants.length >= 100}
        />
      </Field.Root>
      <StyledPeople>
        {participants.map(({ id, name }) => (
          <StyledPerson key={id}>
            <Button
              disabled={busy}
              size="sm"
              endIcon={<IconX />}
              aria-label={t`Remove ${name}`}
              onClick={() =>
                update({
                  participants: participants.filter(
                    (person) => person.id !== id,
                  ),
                })
              }
            >
              {name || t`Unnamed person`}
            </Button>
            <PersonLink id={id} name={name} />
          </StyledPerson>
        ))}
      </StyledPeople>
      {search.trim() && query === search.trim() && (
        <StyledPeople>
          {isDefined(error)
            ? t`Could not search people`
            : loading
              ? t`Searching…`
              : matches.length === 0 && !hasNextPage
                ? t`No other people found`
                : Array.from(
                    { length: Math.ceil(matches.length / 100) },
                    (_, index) => {
                      const ids = matches
                        .slice(index * 100, index * 100 + 100)
                        .map(({ recordId }) => recordId)
                        .join(',');

                      return (
                        <ParticipantOptions
                          key={ids}
                          ids={ids}
                          busy={busy}
                          onSelect={(person) => {
                            update({ participants: [...participants, person] });
                            setSearch('');
                          }}
                        />
                      );
                    },
                  )}
          {hasNextPage && !loading && !isDefined(error) && (
            <Button
              size="sm"
              loading={isFetchingMoreRecords}
              disabled={busy || isFetchingMoreRecords}
              onClick={() => fetchMoreRecords()}
            >
              {t`Show more people`}
            </Button>
          )}
        </StyledPeople>
      )}
      <StyledOption>
        <Checkbox
          disabled={busy}
          checked={draft.participated}
          onCheckedChange={(participated) => update({ participated })}
        />
        {t`I took part`}
      </StyledOption>
      <StyledOption>
        <Checkbox
          disabled={busy}
          checked={draft.inPerson}
          onCheckedChange={(inPerson) => update({ inPerson })}
        />
        {t`In person`}
      </StyledOption>
      <Text color="secondary" size="sm">
        {t`Only events you took part in count as direct contact. Members who can see everyone listed can read this event.`}
      </Text>
      <StyledPeople>
        <Button
          color="accent"
          variant="solid"
          loading={busy}
          disabled={
            busy ||
            !draft.summary.trim() ||
            !draft.occurredOn ||
            participants.length === 0
          }
          onClick={() => onSave(draft)}
        >
          {isDefined(event) ? t`Save changes` : t`Save event`}
        </Button>
        <Button disabled={busy} onClick={onCancel}>{t`Cancel`}</Button>
      </StyledPeople>
    </StyledFields>
  );
};
