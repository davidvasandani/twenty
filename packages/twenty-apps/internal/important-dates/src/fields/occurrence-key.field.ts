import {
  defineField,
  FieldType,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';

export default defineField({
  universalIdentifier: '66de01fd-2015-463c-bc01-27823b5da34c',
  objectUniversalIdentifier:
    STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.task.universalIdentifier,
  name: 'importantDateKey',
  label: 'Important Date reference',
  type: FieldType.TEXT,
  icon: 'IconCalendarEvent',
  isNullable: true,
  isUIEditable: false,
});
