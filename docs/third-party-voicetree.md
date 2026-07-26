# Optional VoiceTree integration

The public SharedBrain repository does **not** include the VoiceTree source code.

## Why

VoiceTree is distributed under Business Source License 1.1 with:

- upstream: <https://github.com/voicetreelab/voicetree>;
- change date stated by upstream: 2030-01-26;
- change license stated by upstream: Apache License 2.0;
- current additional-use grant limited to non-production use.

BSL 1.1 is source-available, but it is not an OSI open-source license before its change date. Bundling that tree would make the SharedBrain repository mixed-license and would prevent us from describing the complete distribution as Apache-2.0 open source.

## Current SharedBrain behavior

- UniBrain has its own local renderer under `apps/desktop/SharedBrainDesktop/Assets/UniBrain`.
- The product continues to work when no VoiceTree checkout exists.
- `SharedBrainVoiceTreeBridge.vendorInfo()` reports a native fallback when the optional source tree is absent.
- The legacy RPC adapter remains available for developers who separately install VoiceTree and explicitly configure it.

## Developer opt-in

If a developer independently obtains VoiceTree:

1. review the upstream license;
2. keep its checkout outside the SharedBrain public repository;
3. configure `SHAREDBRAIN_VOICETREE_PROJECT_PATH` and the daemon URL;
4. set `SHAREDBRAIN_PROJECT_WSL_PATH` and `SHAREDBRAIN_VOICETREE_ROOT_WSL` inside WSL when using the optional helper scripts;
5. start the external daemon manually in an authorized development environment.

SharedBrain does not grant production, hosted-service, trademark, or redistribution rights for VoiceTree. Those rights must come from the upstream licensor.
