import { styled } from '@linaria/react';
import { useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { getUrlSafely, isDefined } from 'twenty-shared/utils';
import {
  Button,
  Field,
  Input,
  Radio,
  RadioGroup,
  Textarea,
} from 'twenty-ui/primitives/input';
import { Text } from 'twenty-ui/primitives/typography';
import { themeCssVariables } from 'twenty-ui/theme';
import { v4 } from 'uuid';

import { type Gift } from '@/activities/person-gifts/personGiftsApi';

const StyledFields = styled.div`
  display: grid;
  gap: ${themeCssVariables.spacing[3]};
  grid-template-columns: minmax(0, 1fr);
  max-width: 100%;
`;

const StyledActions = styled.div`
  display: flex;
  gap: ${themeCssVariables.spacing[2]};
`;

export const useGiftLabels = () => {
  const { t } = useLingui();

  return { idea: t`Idea`, bought: t`Bought`, given: t`Given` };
};

type GiftFormProps = {
  gift?: Gift;
  busy: boolean;
  onCancel: () => void;
  onSave: (gift: Gift) => void;
};

export const GiftForm = ({ gift, busy, onCancel, onSave }: GiftFormProps) => {
  const { t } = useLingui();
  const labels = useGiftLabels();
  const [draft, setDraft] = useState<Gift>(
    () =>
      gift ?? {
        id: v4(),
        title: '',
        notes: '',
        link: '',
        occasion: '',
        status: 'idea',
      },
  );
  const link = draft.link.trim();
  const validLink =
    !link || (/^https?:\/\//i.test(link) && isDefined(getUrlSafely(link)));

  return (
    <StyledFields>
      <Field.Root>
        <Field.Label>{t`Title`}</Field.Label>
        <Input
          required
          maxLength={200}
          disabled={busy}
          value={draft.title}
          onValueChange={(title) => setDraft({ ...draft, title })}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>{t`Notes`}</Field.Label>
        <Textarea
          rows={2}
          maxLength={2000}
          disabled={busy}
          value={draft.notes}
          onValueChange={(notes) => setDraft({ ...draft, notes })}
        />
      </Field.Root>
      <Field.Root>
        <Field.Label>{t`Link`}</Field.Label>
        <Input
          type="url"
          maxLength={2048}
          disabled={busy}
          value={draft.link}
          onValueChange={(link) => setDraft({ ...draft, link })}
        />
        {!validLink && (
          <Text role="alert">{t`Enter a link starting with https:// or http://.`}</Text>
        )}
      </Field.Root>
      <Field.Root>
        <Field.Label>{t`Occasion`}</Field.Label>
        <Input
          maxLength={120}
          disabled={busy}
          value={draft.occasion}
          onValueChange={(occasion) => setDraft({ ...draft, occasion })}
        />
      </Field.Root>
      <div>
        <Text>{t`Status`}</Text>
        <RadioGroup<Gift['status']>
          aria-label={t`Status`}
          orientation="horizontal"
          disabled={busy}
          value={draft.status}
          onValueChange={(status) => setDraft({ ...draft, status })}
        >
          {(['idea', 'bought', 'given'] as const).map((status) => (
            <Radio key={status} value={status}>
              {labels[status]}
            </Radio>
          ))}
        </RadioGroup>
      </div>
      <StyledActions>
        <Button disabled={busy} onClick={onCancel}>{t`Cancel`}</Button>
        <Button
          variant="solid"
          color="accent"
          loading={busy}
          disabled={busy || !draft.title.trim() || !validLink}
          onClick={() => onSave(draft)}
        >{t`Save gift`}</Button>
      </StyledActions>
    </StyledFields>
  );
};
