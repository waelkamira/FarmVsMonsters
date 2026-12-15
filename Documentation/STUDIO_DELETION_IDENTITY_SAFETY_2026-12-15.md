# Studio deletion identity and restoration safety

Date: 2026-12-15

## Policy

- A deleted Studio asset identity is permanently reserved by its tombstone.
- Imports, clones, Atlas imports, and package imports must allocate a different identity; they must not remove or overwrite the tombstone.
- Deleted assets, historical files that have been deleted, and deleted identity records are not restorable.
- Unarchive is distinct from restoration: it is allowed only for an asset record that still exists and is currently archived.
- Restoring a historical version is allowed only when the selected revision's owned files and referenced asset dependencies are still available and valid.
- Transaction rollback is retained as protection against a failed multi-file write. It is not a user-facing asset recovery mechanism.

## Changes merged to `main`

| PR | Change |
| --- | --- |
| [#757](https://github.com/waelkamira/FarmVsMonsters/pull/757) | Reserve normalized tombstone identities across Studio asset import, clone, and manifest import paths. |
| [#758](https://github.com/waelkamira/FarmVsMonsters/pull/758) | Remove tombstone restoration paths and `restoredAssetIds`; keep unarchive for an existing archived record. |
| [#759](https://github.com/waelkamira/FarmVsMonsters/pull/759) | Block version restoration when historical files are missing/unsafe or referenced dependencies are missing, unresolved, or archived. |
| [#760](https://github.com/waelkamira/FarmVsMonsters/pull/760) | Add API integration coverage for cutout and Universal package imports, clone collision, and deleted historical-version files. |
| [#761](https://github.com/waelkamira/FarmVsMonsters/pull/761) | Add an API integration test for Atlas identity allocation when the next candidate ID is tombstoned. |

## API integration coverage

The tests use temporary project roots and synthetic registry records. They verify:

- Cutout package import skips a reserved `m001`, allocates `m002`, preserves the old tombstone, and retains the allocated ID on re-import.
- Universal package import skips a reserved ID and leaves its tombstone intact.
- Atlas POST allocates past a tombstone before proceeding to upload validation; the test uses an intentionally empty upload and writes no asset.
- Clone rejects a normalized tombstone collision without changing the registry.
- Version restore rejects a deleted historical file without recreating it or changing the current asset record.
- Existing deletion integration tests verify owned-file cleanup, shared-file retention, dependent-record closure, and transaction rollback using temporary files.

## Validation

For PRs #760 and #761, GitHub Actions completed successfully:

- Full web unit test suite
- Lint
- Production build
- Atlas Phaser browser integration
- Focused gameplay/HUD regression tests
- Studio and Game validation
- Effects regression validation

No real Studio asset or file was deleted, restored, or modified by these integration tests. No tombstone was removed or reused.
