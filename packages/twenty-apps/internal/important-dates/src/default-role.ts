import {
  defineApplicationRole,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as objects,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from './objects/important-date.object.ts';

export default defineApplicationRole({
  universalIdentifier: 'fc536faa-531b-485d-8896-ffae6ed2792e',
  label: 'Important Dates automation',
  canUpdateAllSettings: false,
  canBeAssignedToAgents: false,
  canBeAssignedToUsers: false,
  canBeAssignedToApiKeys: false,
  recordsPermissions: {
    canReadAllRecords: false,
    canCreateAllRecords: false,
    canUpdateAllRecords: false,
    canSoftDeleteAllRecords: false,
    canDestroyAllRecords: false,
    objects: [
      {
        objectUniversalIdentifier: objects.person.universalIdentifier,
        canReadAllRecords: true,
      },
      {
        objectUniversalIdentifier: objects.workspaceMember.universalIdentifier,
        canReadAllRecords: true,
      },
      {
        objectUniversalIdentifier: IMPORTANT_DATE,
        canReadAllRecords: true,
        canCreateAllRecords: false,
        canUpdateAllRecords: true,
      },
      ...[objects.task, objects.taskTarget].map(({ universalIdentifier }) => ({
        objectUniversalIdentifier: universalIdentifier,
        canReadAllRecords: true,
        canCreateAllRecords: true,
        canUpdateAllRecords: true,
        // Twenty checks soft-delete permission for restore operations too.
        canSoftDeleteAllRecords: true,
      })),
    ],
  },
});
