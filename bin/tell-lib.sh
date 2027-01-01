#!/usr/bin/env bash
# Tell-specific helpers (QR authorization).

# HMAC-SHA256(key, msg) -> lowercase hex.
tl_hmac() { # KEY MSG
  printf '%s' "$2" | openssl dgst -sha256 -hmac "$1" -r 2>/dev/null | cut -d' ' -f1
}
tl_pile_key() { # MASTER ID
  tl_hmac "$1" "qr:$2"
}
tl_token() { # MASTER ID POLL ROUND
  tl_hmac "$(tl_pile_key "$1" "$2")" "tok:$2:$3:$4"
}

# Constant-time-ish equality.
tl_eq() { # A B
  [ "$(printf '%s' "$1" | sha256sum)" = "$(printf '%s' "$2" | sha256sum)" ]
}

# Verify a token for (id, poll, round) under MASTER. 0 = valid, 1 = invalid.
tl_verify() { # MASTER ID POLL ROUND TOK
  printf '%s' "$5" | grep -Eq '^[0-9a-f]{64}$' || return 1
  tl_eq "$(tl_token "$1" "$2" "$3" "$4")" "$5"
}

# --- QR provenance (asymmetric signature over the exact poll payload) -----------------
TL_QR_SIG_NS="tell-poll"

# Canonical signing preimage. Reads the QR's payload as "key=value" lines on stdin.
tl_qr_canon() {
  grep -vE '^(sig|kid|post|submit|sealed)=' | LC_ALL=C sort
}
