import assert from 'node:assert/strict';
import test from 'node:test';
import {
  STANDARD_OBJECT_UNIVERSAL_IDENTIFIERS as objects,
  ViewFilterOperand,
  ViewSortDirection,
} from 'twenty-sdk/define';

import role from '../src/default-role.ts';
import related from '../src/fields/important-dates.field.ts';
import person from '../src/fields/person.field.ts';
import { OWNER } from '../src/fields/owner.field.ts';
import change from '../src/logic-functions/change.ts';
import schedule from '../src/logic-functions/schedule.ts';
import { IMPORTANT_DATE, NEXT } from '../src/objects/important-date.object.ts';
import upcoming from '../src/views/upcoming.view.ts';

test('Person points back to the editable date relation', () => {
  assert.ok(
    related.config.type === 'RELATION' && person.config.type === 'RELATION',
  );
  assert.equal(
    related.config.objectUniversalIdentifier,
    objects.person.universalIdentifier,
  );
  assert.equal(
    related.config.relationTargetObjectMetadataUniversalIdentifier,
    IMPORTANT_DATE,
  );
  assert.equal(
    related.config.relationTargetFieldMetadataUniversalIdentifier,
    person.config.universalIdentifier,
  );
  assert.equal(
    person.config.relationTargetFieldMetadataUniversalIdentifier,
    related.config.universalIdentifier,
  );
});

test('Upcoming excludes missing days, orders by occurrence and includes Person and owner', () => {
  const { filters, sorts, fields } = upcoming.config;
  assert.equal(filters?.[0].fieldMetadataUniversalIdentifier, NEXT);
  assert.equal(filters?.[0].operand, ViewFilterOperand.IS_NOT_EMPTY);
  assert.equal(sorts?.[0].fieldMetadataUniversalIdentifier, NEXT);
  assert.equal(sorts?.[0].direction, ViewSortDirection.ASC);
  for (const id of [NEXT, OWNER, person.config.universalIdentifier]) {
    assert.ok(
      fields?.some(
        (field) =>
          field.fieldMetadataUniversalIdentifier === id && field.isVisible,
      ),
    );
  }
});

test('only automation can use the role, with no Notes or contact writes', () => {
  assert.equal(role.config.canBeAssignedToUsers, false);
  assert.equal(role.config.canBeAssignedToApiKeys, false);
  const permissions = role.config.recordsPermissions;
  assert.ok(permissions);
  assert.equal(permissions.canCreateAllRecords, false);
  assert.equal(permissions.canReadAllRecords, false);
  assert.equal(permissions.canUpdateAllRecords, false);
  assert.equal(permissions.canSoftDeleteAllRecords, false);
  assert.equal(permissions.canDestroyAllRecords, false);
  const entries = permissions.objects ?? [];
  assert.deepEqual(
    entries
      .filter((entry) => entry.canCreateAllRecords ?? entry.canUpdateAllRecords)
      .map((entry) => entry.objectUniversalIdentifier),
    [objects.task.universalIdentifier, objects.taskTarget.universalIdentifier],
  );
  assert.deepEqual(
    entries
      .filter((entry) => entry.canUpdateAllRecords)
      .map((entry) => entry.objectUniversalIdentifier),
    [
      IMPORTANT_DATE,
      objects.task.universalIdentifier,
      objects.taskTarget.universalIdentifier,
    ],
  );
  assert.deepEqual(
    entries
      .filter((entry) => entry.canSoftDeleteAllRecords)
      .map((entry) => entry.objectUniversalIdentifier),
    [objects.task.universalIdentifier, objects.taskTarget.universalIdentifier],
  );
  assert.ok(
    !entries.some(
      (entry) =>
        entry.objectUniversalIdentifier === objects.note.universalIdentifier ||
        entry.canDestroyAllRecords,
    ),
  );
});

test('hourly catch-up backs up change notifications and derived writes do not retrigger updates', () => {
  assert.equal(schedule.config.cronTriggerSettings?.pattern, '0 * * * *');
  const trigger = change.config.databaseEventTriggerSettings;
  assert.equal(trigger?.eventName, 'importantDate.*');
  assert.deepEqual(trigger?.updatedFields, [
    'personId',
    'ownerId',
    'calendarDay',
    'annual',
    'reminderDays',
  ]);
});
