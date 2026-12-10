# Phase 4 — Personal unsigned Cloudinary storage

Decision: no shared Cloudinary account and no Firebase Storage provisioning. Each creator supplies a cloud name, unsigned upload preset and folder (multiple accounts are supported, up to 20). No API key or API secret is needed. Existing single-storage profiles remain readable. Image uploads retain image conversion; audio uploads retain the legacy auto endpoint and MP3 preparation, with the selected folder's /audio suffix.

## Privacy and limitations

- A creator's settings are stored in sermonUsers/{uid}; normal users cannot read or modify another user's settings. The verified administrator has full profile read access under both rulesets. Do not store API secrets in these records.
- Unsigned presets are not secrets or proof of account ownership. Anyone who knows a preset may be able to upload according to its restrictions. Creators should configure allowed formats, file-size limits, moderation and delivery restrictions in their own account; never use the original project's cloud or preset.
- Public delivery URLs are not access-controlled by Firebase. Audience rules protect database records; they cannot prevent direct media URL access or revoke previously shared URLs. Do not upload confidential media with this model. True private delivery is deferred by the approved storage decision.
- No actual Cloudinary upload, Google sign-in, production rules change or deployment is performed. The stored published-rules snapshot is not proof of the currently deployed rules.
- The live application retains USE_FIREBASE=false and connect-src 'none'. Do not remove these gates until explicit release authorization and full live integration tests. The backend candidate rules must be coordinated with the backend before release; do not publish them independently.

## Validation

Run npm test for offline request/configuration checks and npm run test:rules for demo-only rule checks, including both stored rulesets. Browser privacy tests exercise the storage selector, blank editor rows and cross-account isolation. CI runs on development/phase-3.8.2 only, without deployment.
