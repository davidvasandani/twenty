import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { doNotTranslate } from 'twenty-shared/i18n';
import { isDefined } from 'twenty-shared/utils';
import { LightButton } from 'twenty-ui/components/input';
import { IconHistory, IconPlus } from 'twenty-ui/icon';
import { Button } from 'twenty-ui/primitives/input';
import { Dialog } from 'twenty-ui/primitives/surfaces';
import { Text } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';

import {
  LifeEventForm,
  useLifeEventLabels,
} from '@/activities/life-events/LifeEventForm';
import {
  type History,
  type LifeEvent,
  type LifeEventDraft,
  loadHistory,
  saveLifeEvent,
} from '@/activities/life-events/lifeEventsApi';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

const StyledRow = styled.div`
  align-items: center;
  display: flex;
  flex-wrap: wrap;
  gap: ${themeCssVariables.spacing[2]};
  justify-content: space-between;
`;

const StyledEntry = styled.article`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: flex;
  flex-direction: column;
  gap: ${themeCssVariables.spacing[2]};
  margin-top: ${themeCssVariables.spacing[3]};
  overflow-wrap: anywhere;
  padding-top: ${themeCssVariables.spacing[3]};
  white-space: pre-wrap;
`;

type LifeEventsProps = { personId: string };

type View =
  | { mode: 'history' | 'create' }
  | { mode: 'delete' | 'edit'; event: LifeEvent };

type HistoryContentProps = LifeEventsProps & {
  saving: boolean;
  setSaving: (saving: boolean) => void;
};

const HistoryContent = ({
  personId,
  saving,
  setSaving,
}: HistoryContentProps) => {
  const { t, i18n } = useLingui();
  const labels = useLifeEventLabels();
  const [history, setHistory] = useState<History>();
  const [view, setView] = useState<View>({ mode: 'history' });
  const [error, setError] = useState(false);
  const [saveError, setSaveError] = useState<string>();

  useEffect(() => {
    let controller: AbortController;

    const refresh = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const data = await loadHistory(personId, signal).catch(() => undefined);

      if (!signal.aborted) {
        if (data !== undefined) {
          setHistory(data ?? undefined);
          setView((current) => {
            if (
              'event' in current &&
              !data?.events.some(
                (event) => event.id === current.event.id && event.isAuthor,
              )
            ) {
              return { mode: 'history' };
            }

            return current;
          });
        }
        setError(!isDefined(data));
      }
    };

    void refresh();
    window.addEventListener('life-events-changed', refresh);
    window.addEventListener('focus', refresh);

    return () => {
      controller.abort();
      window.removeEventListener('life-events-changed', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [personId]);

  const showHistory = () => {
    setView({ mode: 'history' });
    setSaveError(undefined);
  };

  const save = async (draft: LifeEventDraft | null) => {
    setSaving(true);
    const response = await saveLifeEvent(
      'event' in view ? view.event : undefined,
      draft,
    ).catch(() => undefined);
    setSaving(false);

    if (!response?.ok) {
      setSaveError(
        response?.status === 409
          ? t`This event changed. Reopen the history to see the latest version.`
          : t`Could not save. Check your access to everyone listed and try again.`,
      );
      return;
    }

    showHistory();
    setHistory(undefined);
    window.dispatchEvent(new Event('life-events-changed'));
  };

  if (!isDefined(history)) {
    return (
      <Text role="status">
        {error
          ? t`Could not load life events. Reopen to retry.`
          : t`Loading life events…`}
      </Text>
    );
  }

  const directCount = history.events.filter(
    (event) => event.isAuthor && event.participated,
  ).length;

  return (
    <>
      {error && (
        <Text role="alert">{t`Could not refresh life events. Showing the last saved history.`}</Text>
      )}
      {saveError && <Text role="alert">{saveError}</Text>}
      {view.mode === 'delete' ? (
        <>
          <Text>{t`Delete this event from everyone’s history?`}</Text>
          <StyledEntry>
            {view.event.summary}
            <StyledRow>
              <Button
                color="danger"
                disabled={saving}
                onClick={() => save(null)}
              >{t`Delete for everyone`}</Button>
              <Button
                disabled={saving}
                onClick={showHistory}
              >{t`Cancel`}</Button>
            </StyledRow>
          </StyledEntry>
        </>
      ) : view.mode === 'edit' || view.mode === 'create' ? (
        <LifeEventForm
          person={history.person}
          event={view.mode === 'edit' ? view.event : undefined}
          onCancel={showHistory}
          onSave={save}
          busy={saving}
        />
      ) : (
        <>
          <StyledRow>
            <div>
              <Text weight="semibold">
                {history.person.name || t`Unnamed person`}
              </Text>
              <Text
                size="sm"
                color="secondary"
              >{t`Your direct contacts · ${directCount}`}</Text>
            </div>
            <Button
              color="accent"
              variant="solid"
              startIcon={<IconPlus />}
              onClick={() => setView({ mode: 'create' })}
            >
              {t`Log event`}
            </Button>
          </StyledRow>
          {history.events.length === 0 && (
            <StyledEntry>{t`No life events yet. Log a call, visit or milestone.`}</StyledEntry>
          )}
          {history.events.map((event) => (
            <StyledEntry key={event.id}>
              <StyledRow>
                <Text weight="medium">{labels[event.type]}</Text>
                <Text size="sm" color="secondary">
                  {i18n.date(new Date(event.occurredOn), {
                    dateStyle: 'medium',
                    timeZone: doNotTranslate('UTC'),
                  })}
                </Text>
              </StyledRow>
              <Text>{event.summary}</Text>
              <Text color="secondary" size="sm">
                {event.participants
                  .map((person) => person.name || t`Unnamed person`)
                  .join(', ')}
              </Text>
              <StyledRow>
                <Text color="secondary" size="sm">
                  {[
                    event.participated
                      ? event.isAuthor
                        ? t`You took part`
                        : t`Logger took part`
                      : t`Secondhand`,
                    event.inPerson ? t`In person` : t`Not in person`,
                  ].join(' · ')}
                </Text>
                {event.isAuthor && (
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setView({ mode: 'edit', event })}
                    >{t`Edit`}</Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setView({ mode: 'delete', event })}
                    >{t`Delete`}</Button>
                  </div>
                )}
              </StyledRow>
            </StyledEntry>
          ))}
        </>
      )}
    </>
  );
};

export const LifeEvents = ({ personId }: LifeEventsProps) => {
  const { t } = useLingui();
  const [saving, setSaving] = useState(false);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);

  return (
    <Dialog.Root
      key={currentWorkspaceMember?.id}
      onOpenChange={(open, details) => {
        if (!open && saving) {
          details.cancel();
        }
      }}
    >
      <Dialog.Trigger
        render={<LightButton size="sm" startIcon={<IconHistory />} />}
      >
        {t`Life events`}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop />
        <Dialog.Viewport>
          <Dialog.Popup size="md">
            <Dialog.Header>
              <Dialog.Title>{t`Life events`}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>
              <HistoryContent
                personId={personId}
                saving={saving}
                setSaving={setSaving}
              />
            </Dialog.Body>
            <Dialog.Footer>
              <Dialog.Close
                disabled={saving}
                render={<Button />}
              >{t`Close`}</Dialog.Close>
            </Dialog.Footer>
          </Dialog.Popup>
        </Dialog.Viewport>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
