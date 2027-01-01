#!/usr/bin/env bash
# Core of the `register` composite action.
set -euo pipefail

action_dir="$(cd "$(dirname "$0")" && pwd)"
REG="${TELL_BIN:-$action_dir/../../../bin}/register"
[ -x "$REG" ] || { echo "::error::register code not found at $REG"; exit 1; }

# DATA resolves to the CALLING repo's workspace (this step's CWD) — never the action's checkout.
: "${TELL_YML:=tell.yml}"; : "${TELL_FPR_FILE:=keys/tell.fpr}"
[ -f "$TELL_YML" ] || { echo "::error::no Tell identity at '$TELL_YML' in the calling repo — add your own tell.yml; refusing to register another Tell's identity"; exit 1; }
[ -f "$TELL_FPR_FILE" ] || { echo "::error::no signer fingerprint at '$TELL_FPR_FILE' — run bin/tell-bootstrap and commit keys/tell.fpr"; exit 1; }
export TELL_YML TELL_FPR_FILE ATLAS_REPO

umask 077
if [ -n "${TELL_SIGNER_KEY:-}" ]; then
  keyf="$(mktemp)"
  printf '%s\n' "$TELL_SIGNER_KEY" > "$keyf"
  trap 'shred -u "$keyf" 2>/dev/null || rm -f "$keyf"' EXIT
  export TELL_SIGNER_KEY_FILE="$keyf"
else
  echo "::warning::no signer-key — the registration commit can't be signed; the ownership claim won't verify against $(cat "$TELL_FPR_FILE")"
fi

# `pr` prints the entry to paste when GH_TOKEN is blank, or opens the signed PR otherwise.
"$REG" pr
