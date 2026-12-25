import {
  defineApplicationRole,
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as objects,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from './objects/important-date.object.ts';

export default defineApplicationRole({
  universalIdentifier: 'fc536faa-531b-485d-8896-ffae6ed2792e',
  label: 'Important Dates automation',
  canReadAllObjectRecords: false,
  canUpdateAllObjectRecords: false,
  canSoftDeleteAllObjectRecords: false,
  canDestroyAllObjectRecords: false,
  canUpdateAllSettings: false,
  canBeAssignedToAgents: false,
  canBeAssignedToUsers: false,
  canBeAssignedToApiKeys: false,
  objectPermissions: [
    IMPORTANT_DATE,
    objects.person.universalIdentifier,
    objects.workspaceMember.universalIdentifier,
    objects.task.universalIdentifier,
    objects.taskTarget.universalIdentifier,
  ].map((objectUniversalIdentifier) => ({
    objectUniversalIdentifier,
    canReadObjectRecords: true,
    canUpdateObjectRecords: [
      IMPORTANT_DATE,
      objects.task.universalIdentifier,
      objects.taskTarget.universalIdentifier,
    ].includes(objectUniversalIdentifier),
    // Twenty checks soft-delete permission for restore operations too.
    canSoftDeleteObjectRecords:
      objectUniversalIdentifier === objects.task.universalIdentifier ||
      objectUniversalIdentifier === objects.taskTarget.universalIdentifier,
    canDestroyObjectRecords: false,
  })),
});
