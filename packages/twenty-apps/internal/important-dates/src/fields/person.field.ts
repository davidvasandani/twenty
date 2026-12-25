import {
  defineField,
  FieldType,
  OnDeleteAction,
  RelationType,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from '../objects/important-date.object.ts';

export const PERSON = 'f7e8caa9-10fc-48f9-8a03-68ff98c8aba7';
export const IMPORTANT_DATES = '50221d80-4ae0-45bb-800a-a0f21d70b3bd';

export default defineField({
  universalIdentifier: PERSON,
  objectUniversalIdentifier: IMPORTANT_DATE,
  type: FieldType.RELATION,
  name: 'person',
  label: 'Person',
  icon: 'IconUser',
  isNullable: true,
  relationTargetObjectMetadataUniversalIdentifier:
    STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.person.universalIdentifier,
  relationTargetFieldMetadataUniversalIdentifier: IMPORTANT_DATES,
  universalSettings: {
    relationType: RelationType.MANY_TO_ONE,
    onDelete: OnDeleteAction.SET_NULL,
    joinColumnName: 'personId',
  },
});
