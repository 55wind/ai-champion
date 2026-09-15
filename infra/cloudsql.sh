#!/usr/bin/env bash
# Cloud SQL for PostgreSQL + pgvector 구성 (§9.2). setup.sh 이후 1회 실행.
# Cloud SQL 사용자 계정은 superuser가 아니므로 테이블의 FORCE ROW LEVEL SECURITY가 적용된다.
set -euo pipefail
: "${PROJECT_ID:?PROJECT_ID required}"
REGION="${REGION:-asia-northeast3}"
INSTANCE="${INSTANCE:-bp-pg-dev}"
DB="${DB:-brainpartner}"
USER_NAME="${USER_NAME:-bp_app}"

gc() { gcloud --project "$PROJECT_ID" "$@"; }

gc sql databases describe "$DB" --instance "$INSTANCE" >/dev/null 2>&1 || gc sql databases create "$DB" --instance "$INSTANCE"

if ! gc secrets describe database-url >/dev/null 2>&1; then
  PASS="$(openssl rand -base64 30 | tr -dc 'A-Za-z0-9' | head -c 32)"
  gc sql users create "$USER_NAME" --instance "$INSTANCE" --password "$PASS"
  CONN="${PROJECT_ID}:${REGION}:${INSTANCE}"
  gc secrets create database-url --replication-policy=user-managed --locations="$REGION"
  printf 'postgresql://%s:%s@/%s?host=/cloudsql/%s' "$USER_NAME" "$PASS" "$DB" "$CONN" \
    | gc secrets versions add database-url --data-file=-
fi

for sa in bp-api bp-worker; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:${sa}@${PROJECT_ID}.iam.gserviceaccount.com" \
    --role roles/cloudsql.client --condition=None >/dev/null
done
gc secrets add-iam-policy-binding database-url --member "serviceAccount:bp-worker@${PROJECT_ID}.iam.gserviceaccount.com" --role roles/secretmanager.secretAccessor >/dev/null
gc secrets add-iam-policy-binding database-url --member "serviceAccount:bp-api@${PROJECT_ID}.iam.gserviceaccount.com" --role roles/secretmanager.secretAccessor >/dev/null
gc secrets add-iam-policy-binding kipris-api-key --member "serviceAccount:bp-worker@${PROJECT_ID}.iam.gserviceaccount.com" --role roles/secretmanager.secretAccessor >/dev/null
echo "cloudsql ready: ${PROJECT_ID}:${REGION}:${INSTANCE}/${DB}"
