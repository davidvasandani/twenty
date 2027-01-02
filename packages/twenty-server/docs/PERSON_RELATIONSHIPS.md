# Person relationships

On a Person record, choose **Add relationship**, search for the other person, then choose that person's role. If Bea is Alex's parent, choose **Parent** for Bea on Alex's page. Bea's page will show Alex as **Child**. Godparent and Godchild work the same way. Partner and Sibling read the same on both pages.

Edit from either page to correct the role or change the other person. Confirm removal to remove the relationship from both pages. Both contacts remain. Different types can coexist between the same two people.

## Access

A signed-in workspace member must be able to read both People to see a relationship. Changing it requires update access to both people and any replacement. Access is checked on every request. If another member edits first, check the refreshed list before trying again.

The workspace table uses two Person foreign keys. Its rows are private to the relationships API so generic object queries and contact sync cannot expose the other Person. Deleting a Person hides the relationship until restoration. Permanent deletion removes the relationship.

Merging duplicate People moves relationships to the surviving Person in the merge transaction. Equivalent links collapse and links between the merged People disappear. The merge is blocked if an affected relationship cannot be changed with the current permissions.

## Rollout and verification

Run the [normal upgrade](UPGRADE_COMMANDS.md) before serving the updated app. The 2.75 workspace command creates the empty join table and indexes. Existing installations also need the 2.73 [Life Events](LIFE_EVENTS.md) Person identity upgrade. New workspaces get both when People are created.

1. Add Bea as Alex's parent. Open Bea and try adding Alex as her child. Verify only one row remains.
2. Change the role to Sibling from Bea's page and verify both views. Remove it from Alex's page and reload Bea.
3. Repeat with a read-only member, then revoke access to Bea. Verify the list and a previously saved edit request reveal no hidden contact.
4. To roll back, restore the previous application version and retain each workspace's `person_relationship` table for recovery. Dropping it destroys the links.
