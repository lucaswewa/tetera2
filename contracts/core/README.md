# The core's contract

The control plane's contract ([ADR-0002](../../docs/adr/0002-the-control-and-data-planes.md)), as the pinned core publishes it:

- `openapi.json`, the core's OpenAPI document;
- `thing-descriptions.json`, its Things' Descriptions.

`cargo xtask pin core <version>` and `cargo xtask fetch` write them here from the core's release, so a core upgrade is one pull request whose diff shows how the API changed ([ADR-0003](../../docs/adr/0003-repositories-pins-and-deliverables.md)). Never edit them by hand.

The web app's typed client, `web/src/api/generated/core.ts`, is generated from `openapi.json` by openapi-typescript (T1.4):

- `npm run generate` in `web/` makes it, and `cargo xtask pin core <version>` runs that after fetching the contract;
- the gate fails when it isn't what `openapi.json` generates;
- `api/` calls the core through it, with openapi-fetch, so a change to the contract fails the typecheck where the app relies on it.

openapi-typescript 7.13.0 asks for TypeScript 5. An `overrides` entry in `web/package.json` gives it the app's TypeScript 6: it generates the same file with TypeScript 5.9.3 as with 6.0.3, byte for byte.
