# Test S3 locally with MinIO

Lets you run the real adapter and the smoke test without an AWS account.

```bash
docker run -d --name minio -p 9000:9000 -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin -e MINIO_ROOT_PASSWORD=minioadmin \
  minio/minio server /data --console-address ":9001"

# create the bucket (console at http://localhost:9001, or with the AWS CLI)
AWS_ACCESS_KEY_ID=minioadmin AWS_SECRET_ACCESS_KEY=minioadmin \
  aws --endpoint-url http://localhost:9000 s3 mb s3://dev-uploads
```

`.env`:

```
STORAGE_DRIVER=s3
CLOUD_STORAGE_BUCKET=dev-uploads
CLOUD_STORAGE_REGION=us-east-1
CLOUD_STORAGE_ACCESS_KEY=minioadmin
CLOUD_STORAGE_SECRET_KEY=minioadmin
CLOUD_STORAGE_ENDPOINT=http://localhost:9000
```

The adapter sets `forcePathStyle: true` when an endpoint is given, which MinIO requires.

Smoke test: log in, `POST /api/v1/files` with a multipart `file` field, open the returned presigned URL, and check the object appears in the MinIO console.

Limits: MinIO does not enforce AWS IAM policies, so it cannot confirm your least-privilege policy. Test that against a real dev bucket. Remove the container and the credentials above when done, since they are the well-known defaults.
