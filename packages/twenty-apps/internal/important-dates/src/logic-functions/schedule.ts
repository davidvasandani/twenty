import { CoreApiClient } from 'twenty-client-sdk/core';
import { defineLogicFunction } from 'twenty-sdk/define';
import { reconcile } from '../reconcile.ts';

export default defineLogicFunction({
  universalIdentifier: 'b144aa5f-1b12-4572-915e-7369191271aa',
  name: 'refresh-important-dates',
  description:
    'Roll UTC dates forward and reconcile reminders, including missed changes.',
  timeoutSeconds: 300,
  cronTriggerSettings: { pattern: '0 * * * *' },
  handler: async () => reconcile(new CoreApiClient({ runAs: 'application' })),
});
