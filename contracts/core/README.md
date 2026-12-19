# The core's contract

The control plane's contract ([ADR-0002](../../docs/adr/0002-the-control-and-data-planes.md)), as the pinned core publishes it:

- `openapi.json`, the core's OpenAPI document;
- `thing-descriptions.json`, its Things' Descriptions.

`cargo xtask pin core <version>` and `cargo xtask fetch` write them here from the core's release, so a core upgrade is one pull request whose diff shows how the API changed ([ADR-0003](../../docs/adr/0003-repositories-pins-and-deliverables.md)). Never edit them by hand.

The folder is empty until the core's first release. The typed TypeScript client will be generated from `openapi.json` then; openapi-typescript, the generator Tetera uses, doesn't yet accept TypeScript 6.
