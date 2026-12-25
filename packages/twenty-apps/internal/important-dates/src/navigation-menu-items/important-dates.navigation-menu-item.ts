import {
  defineNavigationMenuItem,
  NavigationMenuItemType,
} from 'twenty-sdk/define';
import { IMPORTANT_DATE } from '../objects/important-date.object.ts';

export default defineNavigationMenuItem({
  universalIdentifier: '1d8509a7-dc39-42ba-9f9e-c83c68410e80',
  position: 0,
  type: NavigationMenuItemType.OBJECT,
  targetObjectUniversalIdentifier: IMPORTANT_DATE,
});
