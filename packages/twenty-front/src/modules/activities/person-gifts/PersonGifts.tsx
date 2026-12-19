import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useEffect, useState } from 'react';
import { isDefined } from 'twenty-shared/utils';
import {
  IconChevronDown,
  IconChevronUp,
  IconEdit,
  IconExternalLink,
  IconPlus,
} from 'twenty-ui/icon';
import { Button, Field, Textarea } from 'twenty-ui/primitives/input';
import { Text } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';

import { GiftForm, useGiftLabels } from '@/activities/person-gifts/GiftForm';
import {
  type Gift,
  type GiftScope as GiftListProps,
  type PersonGiftsData,
  loadPersonGifts,
  savePersonGifts,
} from '@/activities/person-gifts/personGiftsApi';
import { currentWorkspaceMemberState } from '@/auth/states/currentWorkspaceMemberState';
import { currentWorkspaceState } from '@/auth/states/currentWorkspaceState';
import { isImpersonatingState } from '@/auth/states/isImpersonatingState';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';

const MAX_GIFTS = 500;

const StyledSection = styled.section`
  border-bottom: 1px solid ${themeCssVariables.border.color.light};
  flex: none;
  max-height: 50vh;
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
`;

const StyledPreview = styled.div`
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
`;

const StyledDetails = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
  padding: ${themeCssVariables.spacing[2]} ${themeCssVariables.spacing[1]};
  white-space: pre-wrap;
`;

const StyledGift = styled.article`
  border-top: 1px solid ${themeCssVariables.border.color.light};
  display: grid;
  gap: ${themeCssVariables.spacing[1]};
  grid-template-columns: minmax(0, 1fr);
  padding-top: ${themeCssVariables.spacing[2]};
`;

type Editor = { list: PersonGiftsData } & (
  | { type: 'preferences'; value: string }
  | { type: 'gift'; gift?: Gift }
);

const GiftList = ({ workspaceId, personId }: GiftListProps) => {
  const { t } = useLingui();
  const labels = useGiftLabels();
  const [expanded, setExpanded] = useState(false);
  const [list, setList] = useState<PersonGiftsData>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [editor, setEditor] = useState<Editor>();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [past, setPast] = useState(false);

  useEffect(() => {
    let controller: AbortController;

    const refresh = async () => {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      const data = await loadPersonGifts(
        { workspaceId, personId },
        signal,
      ).catch(() => undefined);

      if (signal.aborted) {
        return;
      }
      setLoadFailed(!isDefined(data));
      if (data === undefined) {
        return;
      }

      setList(data ?? undefined);
      setEditor((current) =>
        data?.canEdit && current?.list.personIdentity === data.personIdentity
          ? current
          : undefined,
      );
    };

    void refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('person-gifts-changed', refresh);

    return () => {
      controller.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('person-gifts-changed', refresh);
    };
  }, [personId, workspaceId]);

  const reload = () => window.dispatchEvent(new Event('person-gifts-changed'));
  const cancel = () => {
    setEditor(undefined);
    setSaveError(undefined);
  };

  const save = async (changes: PersonGiftsData) => {
    setSaving(true);
    setSaveError(undefined);
    const response = await savePersonGifts(
      { workspaceId, personId },
      changes,
    ).catch(() => undefined);

    setSaving(false);
    if (response?.ok) {
      if (editor?.type === 'gift' && !editor.gift) {
        setPast(changes.gifts[0].status === 'given');
      }
      cancel();
      setList(undefined);
      reload();
      return;
    }
    if ([401, 403, 404].includes(response?.status ?? 0)) {
      setEditor(undefined);
      setList(undefined);
      setSaveError(
        t`Changes were not saved. Check your access to this Person.`,
      );
      reload();
      return;
    }
    setSaveError(
      response?.status === 409
        ? t`Someone changed this list. Reload to see their changes.`
        : t`Could not save. Check the details and try again.`,
    );
  };

  if (!isDefined(list)) {
    return (
      <StyledSection>
        {saveError && <Text role="alert">{saveError}</Text>}
        {loadFailed ? (
          <StyledRow>
            <Text role="alert">{t`Could not load gifts and preferences.`}</Text>
            <Button
              size="sm"
              disabled={saving}
              onClick={reload}
            >{t`Retry`}</Button>
          </StyledRow>
        ) : (
          <Text role="status">{t`Loading gifts…`}</Text>
        )}
      </StyledSection>
    );
  }

  const open = list.gifts.filter(({ status }) => status !== 'given');
  const given = list.gifts.filter(({ status }) => status === 'given');
  const visible = past ? given : open;

  const saveGift = (original: PersonGiftsData, gift: Gift) => {
    const exists = original.gifts.some(({ id }) => id === gift.id);
    const gifts = exists
      ? original.gifts.map((item) => (item.id === gift.id ? gift : item))
      : [gift, ...original.gifts];

    void save({ ...original, gifts });
  };

  return (
    <StyledSection>
      <StyledRow>
        <Button
          size="sm"
          variant="ghost"
          disabled={saving || isDefined(editor)}
          aria-expanded={expanded}
          startIcon={expanded ? <IconChevronUp /> : <IconChevronDown />}
          onClick={() => setExpanded(!expanded)}
        >
          {t`Gifts and preferences`}
        </Button>
        {!expanded && (
          <StyledPreview>
            <Text color="secondary" size="sm">
              {open.map(({ title }) => title).join(' · ') || t`No open ideas`}
            </Text>
          </StyledPreview>
        )}
      </StyledRow>
      {loadFailed && (
        <StyledRow>
          <Text role="alert">{t`Could not refresh gifts and preferences.`}</Text>
          <Button
            size="sm"
            disabled={saving}
            onClick={reload}
          >{t`Retry`}</Button>
        </StyledRow>
      )}
      {expanded && (
        <StyledDetails>
          {saveError && (
            <StyledRow>
              <Text role="alert">{saveError}</Text>
              <Button
                size="sm"
                disabled={saving}
                onClick={() => {
                  cancel();
                  setList(undefined);
                  reload();
                }}
              >{t`Reload`}</Button>
            </StyledRow>
          )}
          {editor?.type === 'preferences' ? (
            <>
              <Field.Root>
                <Field.Label>{t`Preferences`}</Field.Label>
                <Textarea
                  rows={3}
                  disabled={saving}
                  value={editor.value}
                  maxLength={4000}
                  placeholder={t`Sizes, favorite snacks, foods to avoid`}
                  onValueChange={(value) => setEditor({ ...editor, value })}
                />
              </Field.Root>
              <StyledRow>
                <Button disabled={saving} onClick={cancel}>{t`Cancel`}</Button>
                <Button
                  variant="solid"
                  color="accent"
                  disabled={saving}
                  loading={saving}
                  onClick={() =>
                    save({ ...editor.list, preferences: editor.value })
                  }
                >{t`Save preferences`}</Button>
              </StyledRow>
            </>
          ) : editor?.type === 'gift' ? (
            <GiftForm
              gift={editor.gift}
              busy={saving}
              onCancel={cancel}
              onSave={(gift) => saveGift(editor.list, gift)}
            />
          ) : (
            <>
              <StyledRow>
                <Text weight="semibold">{t`Preferences`}</Text>
                {list.canEdit && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={saving}
                    startIcon={<IconEdit />}
                    onClick={() =>
                      setEditor({
                        type: 'preferences',
                        list,
                        value: list.preferences,
                      })
                    }
                  >{t`Edit preferences`}</Button>
                )}
              </StyledRow>
              <Text>{list.preferences || t`No preferences yet`}</Text>
              <StyledRow>
                <Button
                  size="sm"
                  color={!past ? 'accent' : 'neutral'}
                  aria-pressed={!past}
                  onClick={() => setPast(false)}
                >
                  {t`Open ideas`} ({open.length})
                </Button>
                <Button
                  size="sm"
                  color={past ? 'accent' : 'neutral'}
                  aria-pressed={past}
                  onClick={() => setPast(true)}
                >
                  {t`Past gifts`} ({given.length})
                </Button>
                {list.canEdit && list.gifts.length >= MAX_GIFTS && (
                  <Text color="secondary">{t`This list has reached the limit of 500 gifts, including past gifts.`}</Text>
                )}
                {list.canEdit && list.gifts.length < MAX_GIFTS && (
                  <Button
                    size="sm"
                    disabled={saving}
                    startIcon={<IconPlus />}
                    onClick={() => setEditor({ type: 'gift', list })}
                  >{t`Add gift idea`}</Button>
                )}
              </StyledRow>
              {visible.length === 0 && (
                <Text color="secondary">
                  {past ? t`No past gifts` : t`No open ideas`}
                </Text>
              )}
              {visible.map((gift) => (
                <StyledGift key={gift.id}>
                  <StyledRow>
                    <Text weight="semibold">{gift.title}</Text>
                    <Text color="secondary">{labels[gift.status]}</Text>
                    {gift.occasion && <Text>{gift.occasion}</Text>}
                    {gift.link && (
                      <Button
                        variant="link"
                        size="sm"
                        href={gift.link}
                        target="_blank"
                        rel="noopener noreferrer"
                        endIcon={<IconExternalLink />}
                      >{t`Open link`}</Button>
                    )}
                    {list.canEdit && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={saving}
                        aria-label={t`Edit ${gift.title}`}
                        onClick={() => setEditor({ type: 'gift', gift, list })}
                      >{t`Edit`}</Button>
                    )}
                  </StyledRow>
                  {gift.notes && <Text>{gift.notes}</Text>}
                </StyledGift>
              ))}
            </>
          )}
        </StyledDetails>
      )}
    </StyledSection>
  );
};

type PersonGiftsProps = { personId: string };

export const PersonGifts = ({ personId }: PersonGiftsProps) => {
  const currentWorkspace = useAtomStateValue(currentWorkspaceState);
  const currentWorkspaceMember = useAtomStateValue(currentWorkspaceMemberState);
  const isImpersonating = useAtomStateValue(isImpersonatingState);

  return currentWorkspace && currentWorkspaceMember && !isImpersonating ? (
    <GiftList
      key={`${currentWorkspace.id}:${currentWorkspaceMember.id}:${personId}`}
      workspaceId={currentWorkspace.id}
      personId={personId}
    />
  ) : null;
};
