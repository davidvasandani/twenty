import { defineObject, FieldType } from 'twenty-sdk/define';

export const IMPORTANT_DATE = 'ab0e3b02-79cb-4e48-a6fa-d81e228e2a19';
export const NAME = '134532cf-36b1-496e-9775-0149c59872b8';
export const DAY = 'd38e3785-ad34-426e-8409-8792d205bb56';
export const ANNUAL = '93052431-c493-449e-994d-7b233eb55e13';
export const LEAD = '650d37ea-b1d1-40d4-a859-e0316081b164';
export const NEXT = 'cb99507e-03c2-4114-9c6b-a0a107443643';
export const ISSUE = 'b24a9950-838e-4477-93dd-31e7641a1b31';

export default defineObject({
  universalIdentifier: IMPORTANT_DATE,
  nameSingular: 'importantDate',
  namePlural: 'importantDates',
  labelSingular: 'Important Date',
  labelPlural: 'Important Dates',
  icon: 'IconCalendarEvent',
  description: 'Birthdays, anniversaries and one-time follow-ups.',
  labelIdentifierFieldMetadataUniversalIdentifier: NAME,
  fields: [
    {
      universalIdentifier: NAME,
      type: FieldType.TEXT,
      name: 'name',
      label: 'Occasion',
      icon: 'IconAbc',
    },
    {
      universalIdentifier: DAY,
      type: FieldType.TEXT,
      name: 'calendarDay',
      label: 'Date (YYYY-MM-DD or MM-DD)',
      icon: 'IconCalendar',
      description: 'Use MM-DD only for annual dates when the year is unknown.',
    },
    {
      universalIdentifier: ANNUAL,
      type: FieldType.BOOLEAN,
      name: 'annual',
      label: 'Repeat annually',
      icon: 'IconRepeat',
      defaultValue: false,
    },
    {
      universalIdentifier: LEAD,
      type: FieldType.NUMBER,
      name: 'reminderDays',
      label: 'Days before',
      icon: 'IconBell',
      description:
        'Leave empty for no task. Choose an owner and enter 0 for the day itself or 1 to 364 for advance notice.',
      isNullable: true,
    },
    {
      universalIdentifier: NEXT,
      type: FieldType.DATE,
      name: 'nextOccurrence',
      label: 'Next occurrence (UTC)',
      icon: 'IconCalendarEvent',
      isNullable: true,
      isUIEditable: false,
    },
    {
      universalIdentifier: ISSUE,
      type: FieldType.TEXT,
      name: 'inputIssue',
      label: 'Needs attention',
      icon: 'IconAlertCircle',
      isUIEditable: false,
    },
  ],
});
