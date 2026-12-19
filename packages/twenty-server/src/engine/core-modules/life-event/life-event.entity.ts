import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { type LifeEventInput } from 'src/engine/core-modules/life-event/life-event.input';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { WorkspaceRelatedEntity } from 'src/engine/workspace-manager/types/workspace-related-entity.type';

@Entity({ name: 'lifeEvent', schema: 'core' })
@WasIntroducedInUpgrade({
  upgradeCommandName: '2.73.0_AddLifeEventFastInstanceCommand_1797675064317',
})
@Index('IDX_LIFE_EVENT_PEOPLE', { synchronize: false })
@Index('IDX_LIFE_EVENT_WORKSPACE_DATE', ['workspaceId', 'occurredOn'])
export class LifeEventEntity
  extends WorkspaceRelatedEntity
  implements LifeEventInput
{
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  authorId: string;

  @Column({ type: 'integer', default: 1 })
  revision: number;

  @Column({ type: 'varchar' })
  type: LifeEventInput['type'];

  @Column({ type: 'date' })
  occurredOn: string;

  @Column({ type: 'text' })
  summary: string;

  @Column({ type: 'uuid', array: true })
  personIds: string[];

  @Column({ type: 'jsonb' })
  personIdentities: Record<string, string>;

  @Column({ type: 'boolean' })
  participated: boolean;

  @Column({ type: 'boolean' })
  inPerson: boolean;
}
