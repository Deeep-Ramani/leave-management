---
name: s3-integration
description: Use when the user wants to enable, configure, review, harden or troubleshoot AWS S3 (or S3-compatible MinIO/R2) file storage in this project — e.g. "use S3 for uploads", "set STORAGE_DRIVER=s3", "what IAM policy do I need", "make the bucket secure", "presigned URL expired / SignatureDoesNotMatch", "test S3 locally", "move uploads to direct-to-S3". Installs the optional integrations/s3 adapter deterministically, then applies S3 best practices.
---

# S3 integration

## Goal

File storage runs on S3 with a private bucket, least-privilege credentials, validated uploads and no secrets in the repo, and core stays free of AWS code until the integration is installed. Two jobs, in order: **install** the adapter (mechanical), then **review** against best practices (judgement).

Core ships with the local-disk driver. The S3 adapter lives in `integrations/s3/` and is not compiled or installed until copied in. `integrations/s3/` is the single source of truth: never retype adapter code from memory or from this skill.

## Precedence

- `security-coverage` wins on what may be exposed or logged. `input-validation` owns upload validation (size, type, magic bytes). `error-handling` owns error codes and messages. This skill points to them and does not restate them.
- Never edit `integrations/s3/src/` as part of an install. Adapter changes are a separate change with their own tests (see "Known gaps" in `references/best-practices.md`).

## Phase 1: Discover (read-only)

Run `bash .claude/skills/s3-integration/scripts/check-s3.sh`. It reports, without changing anything:

- whether the adapter is copied into `src/modules/file/storage/`
- whether the `@aws-sdk/*` packages are in `package.json`
- which env vars are set in `.env` (names only, never values)
- any `@aws-sdk` import outside the adapter

Also read `src/modules/file/storage/index.ts` and `src/config/env.ts` to confirm the driver wiring still matches `integrations/s3/README.md`. If it does not, stop and report the difference.

Ask the user only for project decisions the files cannot answer:

1. Credentials: IAM role (AWS-hosted runtime) or static keys (local, non-AWS host)? Or MinIO/R2 with an endpoint?
2. Bucket name and region (or confirmation the bucket exists).
3. Are uploads small (server-side, current design) or large/browser-direct? See "Large files" in `references/best-practices.md`.

## Phase 2: Install (deterministic; skip if already installed)

Follow `integrations/s3/README.md` exactly:

1. Copy the files in its table (adapter and test) to their destinations. Do not modify them.
2. `pnpm add` the exact versions in `integrations/s3/deps.json`.
3. Merge `integrations/s3/env.fragment` into `.env`. Leave secrets as placeholders and never write real credentials. If the user chose an IAM role, leave both keys empty. Add the same names, without values, to `.env.example` if missing.
4. Set `STORAGE_DRIVER=s3`.

If any step does not match what is on disk, stop and report. Do not improvise a workaround. Running the install twice must produce an identical diff.

## Phase 3: Review against best practices

Walk `references/best-practices.md` against the real project and report each item as done, missing or not applicable. Apply only what the user agrees to. The bucket and IAM items are configuration outside the repo: give the commands from `references/bucket-setup.md` and `references/iam-policies.md` and let the user run them. Do not run AWS CLI commands that change cloud resources yourself.

Minimum bar before calling it done:

- Bucket is private (Block Public Access on); files are served through presigned URLs.
- Credentials are an IAM role, or static keys that exist only in the runtime environment.
- IAM allows only `PutObject`, `GetObject`, `DeleteObject` on `arn:aws:s3:::<bucket>/*`.
- Object keys never contain unsanitised user input, and the database stores the key, not the URL.
- Upload size and type limits are enforced before the bytes reach S3.

## Phase 4: Verify

1. `pnpm typecheck && pnpm lint`
2. Run the S3 unit test (SDK mocked).
3. Start the app with `STORAGE_DRIVER=s3`: it must boot, and without the adapter it must fail with the "integration is not installed" message.
4. Smoke test against a real bucket or MinIO (`references/local-minio.md`): `POST /api/v1/files`, open the returned URL, then delete the object.
5. Re-run `check-s3.sh`: no `@aws-sdk` outside the adapter.

If step 4 cannot run (no bucket, no credentials), say it was not verified. Do not report it as passing.

## References

- `references/best-practices.md`: the checklist and the reasons behind each item.
- `references/iam-policies.md`: IAM policy, bucket policy and trust-policy templates.
- `references/bucket-setup.md`: AWS CLI commands for a secure bucket (user runs them).
- `references/local-minio.md`: MinIO via Docker for testing without an AWS account.
- `references/troubleshooting.md`: error message to cause to fix.
