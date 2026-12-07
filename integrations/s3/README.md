# S3 storage integration (optional)

Adds an AWS S3 backend for file uploads. Core ships with the local-disk driver (`STORAGE_DRIVER=local`); the S3
adapter is not compiled or installed until you copy it in. Follow the steps in order; each ends with a check so
you know it worked before moving on.

> Prefer the Claude skill? `s3-integration` (in `.claude/skills/`) runs these same steps and then reviews your
> setup against S3 best practices. This README is the manual path.

## When to use this

Use S3 when uploads must survive restarts and redeploys, or be shared by more than one API instance. Local disk
is fine for development and a single server, but it is lost in ephemeral containers.

## Prerequisites

| Need                                                            | How to check                                                  |
| --------------------------------------------------------------- | ------------------------------------------------------------- |
| Project already runs on core (`pnpm dev` works)                 | `curl http://localhost:5200/health/live` returns `status: ok` |
| Node 22.13+ (`.nvmrc` pins 24) and pnpm 12                      | `node -v`, `pnpm -v`                                          |
| An AWS account, or Docker for local MinIO (see Step 0)          | `aws --version` / `docker --version`                          |
| Permission to create a bucket and an IAM policy (AWS only)      | Ask your AWS admin if unsure                                  |
| A clean git working tree, so the install is one reviewable diff | `git status`                                                  |

## Step 0: Get a bucket and credentials

Pick one.

**A. Real AWS (staging/production)**

1. Create a **private** bucket in the region you will run in. Keep "Block all public access" on. Commands:
   `.claude/skills/s3-integration/references/bucket-setup.md`.
2. Create credentials, in order of preference:
   - **IAM role** (ECS task role, EC2 instance profile, EKS IRSA): nothing to copy; leave the access/secret keys
     empty in Step 3.
   - **IAM user** for local or non-AWS hosts: create an access key for a user that has only the policy below.
3. Attach this minimum policy (replace `<bucket>`):

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
         "Resource": "arn:aws:s3:::<bucket>/*"
       }
     ]
   }
   ```

**B. Local MinIO (development, no AWS account)**

```bash
docker run -d --name minio -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin -e MINIO_ROOT_PASSWORD=minioadmin \
  minio/minio server /data --console-address ":9001"
```

Open http://localhost:9001 (login `minioadmin` / `minioadmin`) and create a bucket named `dev-uploads`.
Check: the console lists the bucket.

## Step 1: Copy the adapter and its test

From the repo root:

```bash
cp integrations/s3/src/s3-storage.service.ts src/modules/file/storage/s3-storage.service.ts
cp integrations/s3/tests/s3-storage.test.ts  tests/unit/s3-storage.test.ts
```

Do not edit the copied files. Check: `git status` shows the two new files.

## Step 2: Install the AWS SDK

Versions are pinned in `deps.json`:

```bash
pnpm add @aws-sdk/client-s3@3.1147.0 @aws-sdk/s3-request-presigner@3.1147.0
```

Check: both packages appear under `dependencies` in `package.json`, and `pnpm-lock.yaml` changed.

## Step 3: Configure environment

Add the values from `env.fragment` to your **`.env`** (never commit real keys; `.env` is git-ignored):

```bash
STORAGE_DRIVER=s3
CLOUD_STORAGE_BUCKET=my-bucket
CLOUD_STORAGE_REGION=us-east-1
CLOUD_STORAGE_ACCESS_KEY=...
CLOUD_STORAGE_SECRET_KEY=...
```

| Variable                                   | Required        | Notes                                                                                              |
| ------------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------- |
| `STORAGE_DRIVER`                           | yes             | `s3`                                                                                               |
| `CLOUD_STORAGE_BUCKET`                     | yes             | Bucket name                                                                                        |
| `CLOUD_STORAGE_REGION`                     | yes             | Must be the bucket's region, or you get redirect/signature errors                                  |
| `CLOUD_STORAGE_ACCESS_KEY` / `_SECRET_KEY` | both or neither | Leave **both empty** on AWS-hosted runtimes to use the IAM role. Setting only one fails at startup |
| `CLOUD_STORAGE_ENDPOINT`                   | MinIO/R2 only   | e.g. `http://localhost:9000`. Enables path-style addressing automatically                          |

MinIO values: bucket `dev-uploads`, region `us-east-1`, keys `minioadmin`/`minioadmin`,
endpoint `http://localhost:9000`.

Also add the variable **names** (no secrets) to `.env.example` so teammates know they exist.

## Step 4: Verify

1. `pnpm typecheck && pnpm lint` passes.
2. `pnpm test` passes, including `s3-storage.test.ts` (the SDK is mocked there, so this checks the adapter logic
   only, not your bucket).
3. Start the API: `pnpm dev`. Expected: it boots with no storage error.
4. Real upload test:

   ```bash
   # log in (seed users come from `pnpm seed`; password defaults to Passw0rd!)
   TOKEN=$(curl -s -X POST localhost:5200/api/v1/auth/login \
     -H 'Content-Type: application/json' \
     -d '{"email":"admin@bopl.dev","password":"Passw0rd!"}' | node -p "JSON.parse(require('fs').readFileSync(0)).data.accessToken")

   curl -s -X POST localhost:5200/api/v1/files -H "Authorization: Bearer $TOKEN" -F "file=@./some-image.png"
   ```

   Expected: HTTP 201 with `data.file.key` like `uploads/<uuid>-some-image.png` and a long `data.file.url`
   (a presigned URL containing `X-Amz-Signature`).

5. Open `data.file.url` in a browser. Expected: the file downloads. After the URL's expiry (1 hour) it must stop
   working.
6. The object is in the bucket (AWS console, or the MinIO console).

Allowed file types and size: PNG, JPEG, WEBP, PDF, up to 5 MB each.

## What you should see when it is wrong

| Symptom                                                      | Cause and fix                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------- |
| Startup error: "S3 integration is not installed"             | Step 1 not done: the adapter file is missing                                |
| Startup error about bucket, region or keys                   | Missing required env, or only one of the two keys set                       |
| `Cannot find package '@aws-sdk/client-s3'`                   | Step 2 not done                                                             |
| Upload returns 5xx, log says `AccessDenied`                  | The IAM policy lacks `s3:PutObject` on `<bucket>/*`, or wrong bucket name   |
| URL opens but says `AccessDenied` or `SignatureDoesNotMatch` | Expired URL, wrong secret key, or server clock skew                         |
| `PermanentRedirect` / 301                                    | `CLOUD_STORAGE_REGION` differs from the bucket's region                     |
| `Could not load credentials`                                 | Keys empty but no IAM role/profile available (common on a laptop): set keys |

More cases: `.claude/skills/s3-integration/references/troubleshooting.md`.

## Security notes

- Keep the bucket private. Files are served through short-lived presigned URLs.
- Never commit keys. In production prefer an IAM role over static keys.
- Presigned URLs are bearer tokens: do not log them.
- Full checklist: `.claude/skills/s3-integration/references/best-practices.md`.

## Roll back

```bash
rm src/modules/file/storage/s3-storage.service.ts tests/unit/s3-storage.test.ts
pnpm remove @aws-sdk/client-s3 @aws-sdk/s3-request-presigner
```

and set `STORAGE_DRIVER=local` (or remove the `CLOUD_STORAGE_*` lines). Files already in S3 stay there; local
driver keys have the same shape, but the bytes are not copied between drivers.

## In CI

The `s3-integration` job in `.github/workflows/ci.yml` performs Steps 1 to 2 in a clean checkout and runs the
typecheck, the adapter test and a driver-load check, so this folder cannot rot unnoticed.
