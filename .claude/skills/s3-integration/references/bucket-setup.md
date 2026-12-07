# Secure bucket setup (AWS CLI)

For the user to run, with their own credentials and region. Review each command first. These change cloud resources.

```bash
BUCKET=my-app-uploads-dev
REGION=us-east-1

# 1. Create (omit --create-bucket-configuration for us-east-1)
aws s3api create-bucket --bucket "$BUCKET" --region "$REGION" \
  --create-bucket-configuration LocationConstraint="$REGION"

# 2. Block all public access
aws s3api put-public-access-block --bucket "$BUCKET" \
  --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true

# 3. Default encryption (SSE-S3)
aws s3api put-bucket-encryption --bucket "$BUCKET" \
  --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'

# 4. Lifecycle: abort stale multipart uploads
aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" \
  --lifecycle-configuration '{
    "Rules": [{
      "ID": "abort-incomplete-multipart",
      "Status": "Enabled",
      "Filter": {},
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 7 }
    }]
  }'

# 5. TLS-only bucket policy (see iam-policies.md), saved as policy.json
aws s3api put-bucket-policy --bucket "$BUCKET" --policy file://policy.json

# 6. Verify
aws s3api get-public-access-block --bucket "$BUCKET"
aws s3api get-bucket-encryption --bucket "$BUCKET"
```

Optional, only for browser direct uploads (presigned PUT). Restrict to your real origins:

```bash
aws s3api put-bucket-cors --bucket "$BUCKET" --cors-configuration '{
  "CORSRules": [{
    "AllowedOrigins": ["https://app.example.com"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3000
  }]
}'
```

Then set `CLOUD_STORAGE_BUCKET` and `CLOUD_STORAGE_REGION` to match.
