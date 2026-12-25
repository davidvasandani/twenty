import { CoreApiClient } from 'twenty-client-sdk/core';
import { defineLogicFunction } from 'twenty-sdk/define';
import { reconcile } from '../reconcile.ts';

export default defineLogicFunction({
  universalIdentifier: '7ac6920b-84b3-4a29-a738-8f02b99ae967',
  name: 'on-important-date-change',
  description: 'Refresh Upcoming and pending tasks when dates change.',
  timeoutSeconds: 300,
  databaseEventTriggerSettings: {
    eventName: 'importantDate.*',
    updatedFields: [
      'personId',
      'ownerId',
      'calendarDay',
      'annual',
      'reminderDays',
    ],
    batchMode: true,
  },
  handler: async () => reconcile(new CoreApiClient({ runAs: 'application' })),
});
