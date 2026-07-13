// SecureVault Mock Data & Initial Local Database Seeds

export const INITIAL_FILES = [
  {
    id: "f8c3d9a1-0b5c-4e8a-9d2f-6b7c8d9e0a1b",
    title: "QuantumX Shader Pack (v4.2)",
    price: 49.99,
    default_uses_per_key: 5,
    seller_id: "seller@securevault.io",
    is_active: true,
    created_at: "2026-06-15T10:30:00Z",
    storage_key: "uploads/quantum_shaders_v4.2.enc",
    declared_hash: "8f4a2d1e9c8b7a6f5e4d3c2b1a0f9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a21",
    description: "High-performance GPU-optimized shader compiler routines designed for cryptographic render-pipeline validation.",
    creator: "quantum-labs@securevault.io",
    what_is_this: "A compiled shader packet containing HLSL/GLSL binaries packaged under SecureVault DRM. It enforces active hardware-locking to prevent distribution crack attempts on game/simulation client devices.",
    origin_location: "AWS S3 Build Pipeline & GitHub Enterprise repository `/quantum-labs/shader-core`"
  },
  {
    id: "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    title: "SynthForce Audio Synthesis Core",
    price: 129.50,
    default_uses_per_key: 3,
    seller_id: "seller@securevault.io",
    is_active: true,
    created_at: "2026-06-20T14:45:00Z",
    storage_key: "uploads/synthforce_audio_core.enc",
    declared_hash: "a4f8d2e1c9b8a7f6e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a3f2",
    description: "Next-generation software synthesizer core written in C++ with advanced audio routing modules.",
    creator: "synthforce-team@securevault.io",
    what_is_this: "An audio hardware synthesizer driver module for custom DSP environments. Integrated with SecureVault API wrapper routines to bind verification attempts to a single motherboard signature profile.",
    origin_location: "SynthForce secure server deployment node `synthforce.io/builds`"
  },
  {
    id: "d9e8f7a6-b5c4-d3e2-f1a0-b9c8d7e6f5a4",
    title: "SecureGuard Anti-Cheat Module (Rust)",
    price: 19.99,
    default_uses_per_key: 10,
    seller_id: "seller@securevault.io",
    is_active: true,
    created_at: "2026-06-25T09:15:00Z",
    storage_key: "uploads/secureguard_rust.enc",
    declared_hash: "e5d4c3b2a1f0e9d8c7b6a5f4e3d2c1b0a9f8e7d6c5b4a3f2e1d0c9b8a7f6e5d4",
    description: "Lightweight anti-debugger injection detection library targeting Windows/Linux binary wrappers.",
    creator: "secureguard-systems@securevault.io",
    what_is_this: "A low-level Rust module providing active process-tamper scanning, IsDebuggerPresent hook checks, and background thread memory sanitization. Employs hardware-locked decryption confirming handshakes to prevent bypasses.",
    origin_location: "Rust Cargo private registry `/secureguard-systems/anti-cheat`"
  }
];

export const INITIAL_KEYS = [
  {
    key_string: "SV-7F2A-9K1D-3M8Q-XZ01",
    file_id: "f8c3d9a1-0b5c-4e8a-9d2f-6b7c8d9e0a1b",
    uses_remaining: 5,
    status: "active",
    issued_at: "2026-07-01T08:22:15Z"
  },
  {
    key_string: "SV-A3C9-8K2B-5M1Q-WY99",
    file_id: "a1b2c3d4-e5f6-7a8b-9c0d-1e2f3a4b5c6d",
    uses_remaining: 3,
    status: "active",
    issued_at: "2026-07-02T12:05:00Z"
  },
  {
    key_string: "SV-4D88-7X1Z-9P4W-BC02",
    file_id: "d9e8f7a6-b5c4-d3e2-f1a0-b9c8d7e6f5a4",
    uses_remaining: 0,
    status: "exhausted",
    issued_at: "2026-06-28T18:40:33Z"
  },
  {
    key_string: "SV-REV0-9999-VOID-KEYS",
    file_id: "d9e8f7a6-b5c4-d3e2-f1a0-b9c8d7e6f5a4",
    uses_remaining: 8,
    status: "revoked",
    issued_at: "2026-06-29T15:10:00Z"
  }
];

export const INITIAL_AUDIT_LOGS = {
  "SV-7F2A-9K1D-3M8Q-XZ01": [
    {
      id: 1,
      ip_address: "192.168.1.45",
      hwid_hash: "hwid-22b9a7c3d4e5f6g7h8i9j0k1l2m3n4",
      action: "verify_attempt",
      result: "success",
      created_at: "2026-07-01T09:12:04Z"
    }
  ],
  "SV-4D88-7X1Z-9P4W-BC02": [
    {
      id: 10,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "verify_attempt",
      result: "success",
      created_at: "2026-06-28T19:00:15Z"
    },
    {
      id: 11,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "decrypt_confirmed",
      result: "success",
      created_at: "2026-06-28T19:01:02Z"
    },
    {
      id: 12,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "verify_attempt",
      result: "success",
      created_at: "2026-06-29T10:30:22Z"
    },
    {
      id: 13,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "decrypt_confirmed",
      result: "success",
      created_at: "2026-06-29T10:31:10Z"
    },
    {
      id: 14,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "verify_attempt",
      result: "success",
      created_at: "2026-06-30T11:15:00Z"
    },
    {
      id: 15,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "decrypt_confirmed",
      result: "success",
      created_at: "2026-06-30T11:16:05Z"
    },
    {
      id: 16,
      ip_address: "103.45.12.18",
      hwid_hash: "hwid-99c8d7b6a5f4e3d2c1b0a9f8e7d6c5",
      action: "verify_attempt",
      result: "exhausted",
      created_at: "2026-07-01T15:22:40Z"
    },
    // Fraud/Abuse Attempt: Try from a different HWID
    {
      id: 17,
      ip_address: "24.110.15.89",
      hwid_hash: "hwid-diff-hwid-555555555555555",
      action: "verify_attempt",
      result: "hwid_mismatch",
      created_at: "2026-07-02T16:45:00Z"
    }
  ],
  "SV-REV0-9999-VOID-KEYS": [
    {
      id: 20,
      ip_address: "89.207.132.4",
      hwid_hash: "hwid-88888888888888888888888888",
      action: "verify_attempt",
      result: "revoked",
      created_at: "2026-06-30T08:12:00Z"
    }
  ]
};
