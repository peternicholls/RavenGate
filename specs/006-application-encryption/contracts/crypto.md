# Encryption contract

## Session

After bilateral SAS confirmation, exchange validated ephemeral P-256 public keys on the established ordered data channel. Derive bits with WebCrypto ECDH, then derive an AES-256-GCM key with HKDF-SHA-256, empty salt and the PRD context `p2pt-e2ee-v1 || share_id || fp_sender || fp_receiver`. Specify byte encodings and exact lengths in the interoperability fixture before implementation. Bind the context to the verified DTLS fingerprints. The sender generates a fresh 16-byte session salt with `crypto.getRandomValues` and sends it on the verified channel. Never persist keys or shared secrets.

## Chunk

Use the PRD chunk frame. The nonce is the first 12 bytes of WebCrypto HMAC-SHA-256 keyed by the session salt over ASCII `p2pt-chunk-nonce-v1` followed by unsigned big-endian 64-bit file ID and chunk index. File IDs start at one and increase within a session. Authenticate the exact first 52 bytes of the frame. The tag occupies bytes 52–67. Reject unknown flags, malformed lengths, mismatched nonce, wrong session, invalid tag and out-of-range placement before committing bytes. Optional CRC-32C has diagnostic value only.

## Retransmission and review

Never encrypt different plaintext or different authenticated header bytes under the same key and nonce. Retransmit the identical saved ciphertext frame while available, or establish a fresh key and salt before re-encrypting. In particular, do not change the message sequence or header on a retransmitted encrypted frame. A new connection context creates new keys and salt before resuming verified ranges.

The truncated HMAC construction has a finite 96-bit output space. Unique inputs alone do not prove collision-free outputs. Review the PRD's stronger uniqueness wording and the allowed maximum per-key volume before release. The security review must document a bounded collision risk and appropriate limits or obtain an approved protocol amendment. Do not silently change the nonce formula. Define explicit negotiation of v1 and v1.5 and assign unambiguous post-SAS key exchange frame codes through the protocol review. No automatic downgrade.
