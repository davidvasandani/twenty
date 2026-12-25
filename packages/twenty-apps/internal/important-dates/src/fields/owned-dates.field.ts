import {
  defineField,
  FieldType,
  RelationType,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from '../objects/important-date.object.ts';
import { OWNER, OWNED_DATES } from './owner.field.ts';

export default defineField({
  universalIdentifier: OWNED_DATES,
  objectUniversalIdentifier:
    STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.workspaceMember.universalIdentifier,
  type: FieldType.RELATION,
  name: 'ownedImportantDates',
  label: 'Dates I handle',
  icon: 'IconCalendarEvent',
  relationTargetObjectMetadataUniversalIdentifier: IMPORTANT_DATE,
  relationTargetFieldMetadataUniversalIdentifier: OWNER,
  universalSettings: { relationType: RelationType.ONE_TO_MANY },
});
