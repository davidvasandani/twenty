import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import { type PersonGiftsInput } from 'src/engine/core-modules/person-gifts/person-gifts.input';
import { WasIntroducedInUpgrade } from 'src/engine/core-modules/upgrade/decorators/was-introduced-in-upgrade.decorator';
import { WorkspaceRelatedEntity } from 'src/engine/workspace-manager/types/workspace-related-entity.type';

@Entity({ name: 'personGifts', schema: 'core' })
@WasIntroducedInUpgrade({
  upgradeCommandName: '2.73.0_AddPersonGiftsFastInstanceCommand_1797700902051',
})
@Index(
  'IDX_PERSON_GIFTS_OWNER',
  ['workspaceId', 'personId', 'personIdentity'],
  { unique: true },
)
export class PersonGiftsEntity
  extends WorkspaceRelatedEntity
  implements PersonGiftsInput
{
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  personId: string;

  @Column({ type: 'uuid' })
  personIdentity: string;

  @Column({ type: 'integer' })
  revision: number;

  @Column({ type: 'text' })
  preferences: string;

  @Column({ type: 'jsonb' })
  gifts: PersonGiftsInput['gifts'];
}
