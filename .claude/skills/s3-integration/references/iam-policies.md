# IAM and bucket policy templates

Replace `<bucket>` and `<account-id>`. These are templates for the user to apply, not commands to run.

## Application permission (attach to the task role or IAM user)

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ObjectAccess",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::<bucket>/*"
    }
  ]
}
```

Add only if the code lists objects:

```json
{
  "Sid": "ListBucket",
  "Effect": "Allow",
  "Action": "s3:ListBucket",
  "Resource": "arn:aws:s3:::<bucket>"
}
```

If the bucket uses SSE-KMS, also grant `kms:GenerateDataKey` and `kms:Decrypt` on that key.

To limit the app to one prefix, narrow the resource to `arn:aws:s3:::<bucket>/uploads/*`. The prefix must match the `folder` passed to `upload()`.

## Bucket policy: require TLS

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "DenyInsecureTransport",
      "Effect": "Deny",
      "Principal": "*",
      "Action": "s3:*",
      "Resource": ["arn:aws:s3:::<bucket>", "arn:aws:s3:::<bucket>/*"],
      "Condition": { "Bool": { "aws:SecureTransport": "false" } }
    }
  ]
}
```

## Trust policy for an ECS task role

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": { "Service": "ecs-tasks.amazonaws.com" },
      "Action": "sts:AssumeRole"
    }
  ]
}
```

For EC2 use `ec2.amazonaws.com`. For EKS use IRSA with a role scoped to the service account.

## Notes

- Do not use `s3:*` or `Resource: "*"`.
- Do not grant `s3:PutObjectAcl` or `s3:PutBucketPolicy`. The app never needs them.
- Test the policy with the IAM policy simulator or a real upload and delete before relying on it.
