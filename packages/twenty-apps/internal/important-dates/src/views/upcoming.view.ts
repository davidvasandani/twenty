import {
  defineView,
  ViewType,
  ViewFilterOperand,
  ViewSortDirection,
} from 'twenty-sdk/define';
import {
  IMPORTANT_DATE,
  NAME,
  NEXT,
  ISSUE,
  LEAD,
} from '../objects/important-date.object.ts';
import { OWNER } from '../fields/owner.field.ts';
import { PERSON } from '../fields/person.field.ts';

export default defineView({
  universalIdentifier: '39df432c-90fa-4546-b154-6826f8fed0b7',
  name: 'Upcoming',
  objectUniversalIdentifier: IMPORTANT_DATE,
  type: ViewType.TABLE,
  icon: 'IconCalendarEvent',
  position: 0,
  fields: [
    {
      universalIdentifier: '5f6773e1-c30f-4b5b-b5db-d101cdce7ab7',
      fieldMetadataUniversalIdentifier: NAME,
      position: 0,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: '7f7ae1d5-0f9e-4c0d-af8a-ccd3fd8a48d2',
      fieldMetadataUniversalIdentifier: PERSON,
      position: 1,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '7436b2bb-a86a-4c14-abbd-f99a3b099a16',
      fieldMetadataUniversalIdentifier: NEXT,
      position: 2,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '32cf4781-ed4e-4864-a8e4-eb2045782282',
      fieldMetadataUniversalIdentifier: OWNER,
      position: 3,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '4009cd38-edc5-4392-8898-865af7414193',
      fieldMetadataUniversalIdentifier: LEAD,
      position: 4,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '07f8f545-6e2d-4d81-84d2-6d22af11e30c',
      fieldMetadataUniversalIdentifier: ISSUE,
      position: 5,
      isVisible: true,
      size: 220,
    },
  ],
  filters: [
    {
      universalIdentifier: 'cb74a86d-b589-47b5-8045-c7d35604f992',
      fieldMetadataUniversalIdentifier: NEXT,
      operand: ViewFilterOperand.IS_NOT_EMPTY,
      value: '',
    },
  ],
  sorts: [
    {
      universalIdentifier: '5a084a29-9289-4059-9e9c-47eef07e0693',
      fieldMetadataUniversalIdentifier: NEXT,
      direction: ViewSortDirection.ASC,
    },
  ],
});
