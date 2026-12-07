# S3 best practices (checklist)

Each item: what to do, then why. Mark each as done / missing / n.a. when reviewing.

## Bucket

- [ ] **Block all public access** (all four settings) and keep ACLs disabled (Object Ownership: bucket owner enforced).
  Why: files are served by presigned URL, so nothing needs to be public. A public bucket is the most common S3 leak.
- [ ] **Default encryption on** (SSE-S3 is the default for new buckets; use SSE-KMS only if you need key audit or control).
- [ ] **Deny non-TLS requests** with a bucket policy (`aws:SecureTransport`). Template in `iam-policies.md`.
- [ ] **Lifecycle rules**: abort incomplete multipart uploads after 7 days; expire temporary prefixes; transition cold data if relevant.
  Why: abandoned multipart parts are billed and invisible in the console listing.
- [ ] **Versioning** if accidental deletes matter, together with a lifecycle rule that expires old versions. Otherwise leave off.
- [ ] One bucket per environment (dev, staging, prod). Never point dev at the production bucket.
- [ ] **CORS only if the browser talks to S3 directly** (presigned PUT). Restrict origins and methods. Server-side uploads need none.

## Credentials and IAM

- [ ] **Prefer an IAM role** (ECS task role, EC2 instance profile, EKS IRSA). Leave `CLOUD_STORAGE_ACCESS_KEY` and `_SECRET_KEY` empty so the default credential chain is used.
- [ ] If static keys are unavoidable: a dedicated IAM user for this app only, rotated, stored in the platform secret manager, never in git, an image or logs. `.env` stays git-ignored.
- [ ] **Least privilege**: `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject` on `arn:aws:s3:::<bucket>/*`. Add `s3:ListBucket` on the bucket ARN only if code lists objects (it does not today).
- [ ] CI that needs AWS uses OIDC federation, not stored keys.
- [ ] Set both keys or neither. The env schema rejects a single key, so a half-configured pair fails at boot instead of silently falling back to the wrong identity.

## Keys and metadata

- [ ] **Generated keys only**: `folder/uuid-sanitizedName`. Never use raw user input as a key or prefix, and never allow `..` or leading `/`.
- [ ] **Store the key in the database, not the URL.** Presigned URLs expire; generate a fresh one on read.
- [ ] Keep keys opaque and stable. Do not encode user ids, emails or other personal data in a key (keys appear in logs and URLs).
- [ ] Set `ContentType` from the server-validated type (magic-byte check), never trust the client header alone.
- [ ] Serve user content as a download unless you must render it: user-uploaded HTML or SVG rendered inline from your storage domain is a stored-XSS risk. Use `ResponseContentDisposition: attachment` when signing the GET.

## Presigned URLs

- [ ] Short expiry (the adapter default is 3600 s). Shorter for sensitive files.
- [ ] Remember the cap: a URL stops working when the signing credentials expire, even if `expiresIn` is longer. With an IAM role the effective lifetime is bounded by the role session (often shorter than you set). Maximum is 7 days with long-term IAM user keys.
- [ ] A presigned URL is a bearer token: anyone holding it can fetch the file until it expires. Do not log URLs or put them in analytics.
- [ ] Access control happens when the URL is issued, so check authorization (owner, role) in the endpoint that returns it. Using `authenticate` alone only proves who the caller is.

## Uploads

- [ ] Enforce size and type limits before S3 (existing multer limits and magic-byte check). Owned by the `input-validation` skill.
- [ ] Current design buffers the file in memory (multer memory storage). Fine for small files; cap `UPLOAD` size constants accordingly.
- [ ] **Large files or many concurrent uploads**: switch to presigned PUT or multipart from the browser (or `@aws-sdk/lib-storage` `Upload` server-side), so the API does not hold the bytes. This changes the `StorageService` port and needs its own design and tests.
- [ ] Virus scanning for untrusted public uploads (S3 event to a scanner), if the threat model needs it.

## Reliability and cost

- [ ] Delete the object **after** the database transaction commits, and tolerate failure (log and let lifecycle or a cleanup job collect orphans). `DeleteObject` on a missing key succeeds, so retries are safe.
- [ ] Set client timeouts and a bounded retry count (SDK default is 3 attempts) so a slow S3 does not hold request threads.
- [ ] Create the client once (the adapter does this in its constructor). Do not build a client per request.
- [ ] Region must match the bucket. A wrong region gives redirect or signature errors.
- [ ] Tag or prefix objects by tenant or feature for cost reports and targeted lifecycle rules.

## Observability

- [ ] Log key and operation on failure, never URLs or credentials (see `security-coverage`).
- [ ] Optional: CloudTrail data events or S3 server access logs for the bucket on sensitive data.

## Known gaps in the current adapter

These are improvements, not install steps. Each is a separate change under `integrations/s3/` with tests:

- No `ServerSideEncryption` parameter on `PutObject` (relies on bucket default encryption, which is fine unless you need KMS).
- Buffer-based upload only (see "Large files").
- Fixed `forcePathStyle: true` whenever an endpoint is set (correct for MinIO, check the provider for R2 and others).
