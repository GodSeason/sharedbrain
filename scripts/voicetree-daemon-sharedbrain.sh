#!/usr/bin/env bash
set -euo pipefail

export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:$PATH"
export CODEX_HOME="$HOME/.codex-voicetree"
export VOICETREE_HOME_PATH="$HOME/.voicetree-sharedbrain"
: "${SHAREDBRAIN_PROJECT_WSL_PATH:?Set SHAREDBRAIN_PROJECT_WSL_PATH to the SharedBrain workspace path inside WSL.}"
: "${SHAREDBRAIN_VOICETREE_ROOT_WSL:?Set SHAREDBRAIN_VOICETREE_ROOT_WSL to a separately licensed VoiceTree checkout.}"
export VOICETREE_PROJECT_PATH="$SHAREDBRAIN_PROJECT_WSL_PATH"
export VOICETREE_PERSIST_STATE="1"
export VT_GRAPHD_NODE_BIN="/usr/bin/node"

cd "$SHAREDBRAIN_VOICETREE_ROOT_WSL"
exec ./packages/systems/voicetree-cli/bin/vt serve \
  --project "$VOICETREE_PROJECT_PATH"
