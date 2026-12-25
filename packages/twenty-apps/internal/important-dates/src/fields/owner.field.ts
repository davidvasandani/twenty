import {
  defineField,
  FieldType,
  OnDeleteAction,
  RelationType,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from '../objects/important-date.object.ts';

export const OWNER = '9f8d6f55-c083-4fd6-9527-d8d86f7a10ee';
export const OWNED_DATES = '2253bad2-d987-40a8-a259-ad2ddc30b7a0';

export default defineField({
  universalIdentifier: OWNER,
  objectUniversalIdentifier: IMPORTANT_DATE,
  type: FieldType.RELATION,
  name: 'owner',
  label: 'Reminder owner',
  icon: 'IconUsers',
  isNullable: true,
  relationTargetObjectMetadataUniversalIdentifier:
    STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS.workspaceMember.universalIdentifier,
  relationTargetFieldMetadataUniversalIdentifier: OWNED_DATES,
  universalSettings: {
    relationType: RelationType.MANY_TO_ONE,
    onDelete: OnDeleteAction.SET_NULL,
    joinColumnName: 'ownerId',
  },
});
