import { defineView, ViewType } from 'twenty-sdk/define';
import {
  IMPORTANT_DATE,
  NAME,
  NEXT,
  ISSUE,
  LEAD,
  DAY,
  ANNUAL,
} from '../objects/important-date.object.ts';
import { OWNER } from '../fields/owner.field.ts';
import { PERSON } from '../fields/person.field.ts';

export default defineView({
  universalIdentifier: '37b701d5-c1e5-4522-8ab8-d8abd906ee43',
  name: 'All dates',
  objectUniversalIdentifier: IMPORTANT_DATE,
  type: ViewType.TABLE,
  icon: 'IconList',
  position: 1,
  fields: [
    {
      universalIdentifier: '6e995e9b-3e7b-4987-ba9a-c14d2e1d94cc',
      fieldMetadataUniversalIdentifier: NAME,
      position: 0,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: 'b2a8f52c-2fb6-4311-8334-57d07b034194',
      fieldMetadataUniversalIdentifier: PERSON,
      position: 1,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: 'e2e25abe-5d7a-4405-927b-20b581f2f0af',
      fieldMetadataUniversalIdentifier: DAY,
      position: 2,
      isVisible: true,
      size: 220,
    },
    {
      universalIdentifier: '94143375-1992-49aa-9cb3-7939c295634b',
      fieldMetadataUniversalIdentifier: ANNUAL,
      position: 3,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '5dafea8e-36cf-4910-b4ca-7b0bdf04bc33',
      fieldMetadataUniversalIdentifier: OWNER,
      position: 4,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: 'b9b0aa58-4369-49d6-98be-5d1d4ad75486',
      fieldMetadataUniversalIdentifier: LEAD,
      position: 5,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: 'ec80508d-5b6b-4f28-8c23-1644e305d756',
      fieldMetadataUniversalIdentifier: NEXT,
      position: 6,
      isVisible: true,
      size: 170,
    },
    {
      universalIdentifier: '85445962-e949-4e69-8473-7ef810c3bfee',
      fieldMetadataUniversalIdentifier: ISSUE,
      position: 7,
      isVisible: true,
      size: 220,
    },
  ],
});
