# FarmVsMonsters package schemas

These schemas use JSON Schema Draft 2020-12 and describe the closed version-1.0 package envelopes:

- `universal-package.schema.json` — universal assets, components, capabilities, relationships, resources, dependencies, compatibility, and preview metadata.
- `universal-stage-package.schema.json` — stage package envelope and the existing stage encounter configuration.

All object contracts explicitly close undeclared properties. The universal schema's component and capability vocabularies are checked against the runtime registries in CI. The stage schema's stage, monster, and plant field vocabularies are checked against the runtime stage validator.

## Examples

The `examples/` directory contains:
- Valid universal package manifest
- Invalid universal package with an unknown field
- Invalid universal package with an unknown capability type
- Valid universal stage package
- Invalid stage package with an unknown field

The universal example is a manifest, not a complete ZIP archive. Its resource path `resources/sample-herb-preview.png` must be included in the package when the example is used as a real package. Runtime validation also checks cross-references, resource presence and bytes, Phaser compatibility, and capability support; JSON Schema validation alone does not replace those checks.

Run the schema drift and example checks from `web/`:

```bash
npm run package:schema:check
```
