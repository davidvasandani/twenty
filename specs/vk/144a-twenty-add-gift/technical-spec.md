# Gift ideas and preferences for People · 144a-twenty-add-gift

## Behavior
An authorized household member can open an existing Person and read or edit free text preferences, including sizes, favorite foods and things to avoid. A gift has a required title, optional notes, web link and occasion, and a status of Idea (default), Bought or Given. Show Idea and Bought together, with Given available separately on the same page. Editing status in either direction preserves details and identity.

## Boundaries
Use independent storage keyed by workspace and Person, with no changes to the Person or contact projection. Resolve the current Person through access-controlled workspace reads for every request and require update rights for writes. Scope edits to the exact parent and gift. Protect against cross-workspace access, stale records, blank titles, arbitrary URL schemes and unknown statuses. Avoid device contact metadata changes and new sync fields.

## Verification
Test persistence contracts, lifecycle including reopening, workspace and Person permissions, existing records, empty states and invalid inputs. Verify default contact sync and exported vCards contain only ordinary contact data. Document deployment, rollback and limitations.
