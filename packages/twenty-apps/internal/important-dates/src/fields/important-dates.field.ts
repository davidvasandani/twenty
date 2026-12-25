import {
  defineField,
  FieldType,
  RelationType,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from '../objects/important-date.object.ts';
import { PERSON, IMPORTANT_DATES } from './person.field.ts';

export default defineField({
  universalIdentifier: IMPORTANT_DATES,
  objectUniversalIdentifier:
    STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.person.universalIdentifier,
  type: FieldType.RELATION,
  name: 'importantDates',
  label: 'Important Dates',
  icon: 'IconCalendarEvent',
  relationTargetObjectMetadataUniversalIdentifier: IMPORTANT_DATE,
  relationTargetFieldMetadataUniversalIdentifier: PERSON,
  universalSettings: { relationType: RelationType.ONE_TO_MANY },
});
