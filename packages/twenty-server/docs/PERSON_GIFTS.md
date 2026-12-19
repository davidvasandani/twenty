# Gifts and preferences

Open any existing Person. The **Gifts and preferences** row previews open gift titles. Expand it to edit sizes, favorite foods or things to avoid. Choose **Add gift idea** and enter a title. Notes, an HTTP or HTTPS link and an occasion are optional. Links open only when clicked.

Idea and Bought appear under **Open ideas**. Change the status to Given to move a gift to **Past gifts**. You can edit past entries and reopen them. A Person can have up to 500 gifts, including past gifts, and 4,000 characters of preferences.

## Access and storage

These details are shared with signed-in members who can read the Person. Members who can update the Person can change the list. Edits apply to the whole list at one revision. If another member saves first, copy your draft before choosing **Reload** and reapplying your changes.

The list lives in a separate workspace-owned table. No Person field, contact note or vCard extension is populated. Device credentials do not grant access to this feature. Text copied manually into an ordinary contact field follows that field's sharing rules.

## Upgrade and rollback

Run the normal [upgrade commands](UPGRADE_COMMANDS.md) before serving the new app. The 2.73 instance command creates core.personGifts. Complete the [Life Events](LIFE_EVENTS.md) workspace upgrade for the internal Person identity. No Person backfill or recreation is required.

A permanently deleted Person leaves an inaccessible list. Reusing the record ID starts a fresh list. Deleting the workspace removes all lists. Roll back application code first and retain the table for recovery. Running the down command destroys all gift and preference data.

For verification, compare the vCard and ETag before and after recording preferences and moving a gift to Given. Check the same Person with a read-only member, then revoke access and reload. Confirm another workspace cannot read or change the list.
