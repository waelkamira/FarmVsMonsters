# Legacy package schemas

These Draft 2020-12 schemas describe the producer-facing JSON files used by the
legacy plant and monster package importers:

- `manifest.schema.json`
- `plant-def.schema.json`
- `monster-def.schema.json`
- `pvz-rig.schema.json`
- `pvz-effects.schema.json`

The `examples/valid/` and `examples/invalid/` folders contain one example for
each schema. Invalid examples have a neighboring `.expected.json` file naming
the expected validator diagnostic code. Run `npm run package:schema:check` to
validate every example and the committed P001/M003 JSON files against these
schemas.

Schema conformance checks JSON shape and declared vocabularies; it does not
prove that a package renders correctly or behaves equivalently at runtime.
Continue to run the package validator and the applicable runtime conformance
tests before accepting a package.
