#!/usr/bin/env bash
# 브레인파트너 GCP 환경 구성 (기획서 §9, §10.2)
# 사용: PROJECT_ID=brainpartner-dev BILLING_ACCOUNT=XXXX ./infra/setup.sh
# 여러 번 실행해도 되도록 이미 존재하는 리소스는 건너뛴다.
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID required}"
REGION="${REGION:-asia-northeast3}"
ENV_NAME="${ENV_NAME:-dev}"
UPLOAD_BUCKET="${UPLOAD_BUCKET:-${PROJECT_ID}-uploads}"
REPORT_BUCKET="${REPORT_BUCKET:-${PROJECT_ID}-reports}"
AR_REPO="${AR_REPO:-brainpartner}"

gc() { gcloud --project "$PROJECT_ID" "$@"; }
exists() { "$@" >/dev/null 2>&1; }

if ! exists gcloud projects describe "$PROJECT_ID"; then
  gcloud projects create "$PROJECT_ID" --name="BrainPartner ${ENV_NAME}" --labels="app=brainpartner,env=${ENV_NAME}"
fi
if [[ -n "${BILLING_ACCOUNT:-}" ]]; then
  gcloud billing projects link "$PROJECT_ID" --billing-account "$BILLING_ACCOUNT"
fi

gc services enable \
  run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  pubsub.googleapis.com firestore.googleapis.com storage.googleapis.com \
  aiplatform.googleapis.com documentai.googleapis.com discoveryengine.googleapis.com \
  secretmanager.googleapis.com iam.googleapis.com iamcredentials.googleapis.com \
  firebase.googleapis.com identitytoolkit.googleapis.com firebasehosting.googleapis.com \
  logging.googleapis.com monitoring.googleapis.com cloudtrace.googleapis.com

PROJECT_NUMBER="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"

# ---- 서비스 계정 분리 (§10.2) ----
for sa in bp-api bp-worker bp-parser bp-pubsub-push; do
  exists gc iam service-accounts describe "${sa}@${PROJECT_ID}.iam.gserviceaccount.com" \
    || gc iam service-accounts create "$sa" --display-name "BrainPartner ${sa}"
done
API_SA="bp-api@${PROJECT_ID}.iam.gserviceaccount.com"
WORKER_SA="bp-worker@${PROJECT_ID}.iam.gserviceaccount.com"
PARSER_SA="bp-parser@${PROJECT_ID}.iam.gserviceaccount.com"
PUSH_SA="bp-pubsub-push@${PROJECT_ID}.iam.gserviceaccount.com"

bind() { gcloud projects add-iam-policy-binding "$PROJECT_ID" --member "serviceAccount:$1" --role "$2" --condition=None >/dev/null; }
bind "$API_SA" roles/datastore.user
bind "$API_SA" roles/pubsub.publisher
bind "$API_SA" roles/firebaseauth.viewer
bind "$WORKER_SA" roles/datastore.user
bind "$WORKER_SA" roles/aiplatform.user
bind "$WORKER_SA" roles/documentai.apiUser
bind "$WORKER_SA" roles/discoveryengine.viewer
bind "$WORKER_SA" roles/secretmanager.secretAccessor
# API는 private key 없이 signed URL을 만들기 위해 자기 자신에 대한 signBlob 권한이 필요하다.
gc iam service-accounts add-iam-policy-binding "$API_SA" --member "serviceAccount:$API_SA" \
  --role roles/iam.serviceAccountTokenCreator >/dev/null
# Pub/Sub 서비스 에이전트가 push 인증 토큰을 발급할 수 있게 한다.
gc iam service-accounts add-iam-policy-binding "$PUSH_SA" \
  --member "serviceAccount:service-${PROJECT_NUMBER}@gcp-sa-pubsub.iam.gserviceaccount.com" \
  --role roles/iam.serviceAccountTokenCreator >/dev/null

# 조직 정책으로 기본 서비스 계정 자동 권한이 꺼진 프로젝트에서도 Cloud Build가 동작하도록 권한을 준다.
BUILD_SA="${PROJECT_NUMBER}-compute@developer.gserviceaccount.com"
for role in roles/cloudbuild.builds.builder roles/logging.logWriter roles/artifactregistry.writer roles/storage.objectViewer; do
  bind "$BUILD_SA" "$role"
done

# ---- Firestore ----
exists gc firestore databases describe --database="(default)" \
  || gc firestore databases create --location="$REGION" --type=firestore-native
gc firestore indexes composite create --collection-group=assessments \
  --field-config field-path=tenant_id,order=ascending --field-config field-path=idea_group_id,order=ascending \
  >/dev/null 2>&1 || true

# ---- Cloud Storage (§10.2 수명주기·버킷 권한) ----
cat > /tmp/bp-lifecycle.json <<'JSON'
{"rule":[{"action":{"type":"Delete"},"condition":{"age":90,"matchesPrefix":["tenants/"]}}]}
JSON
for b in "$UPLOAD_BUCKET" "$REPORT_BUCKET"; do
  exists gcloud storage buckets describe "gs://$b" \
    || gcloud storage buckets create "gs://$b" --project "$PROJECT_ID" --location "$REGION" \
         --uniform-bucket-level-access --public-access-prevention
  gcloud storage buckets update "gs://$b" --lifecycle-file=/tmp/bp-lifecycle.json >/dev/null
done
cat > /tmp/bp-cors.json <<JSON
[{"origin":["https://${PROJECT_ID}.web.app","https://${PROJECT_ID}.firebaseapp.com","http://localhost:5173"],
  "method":["PUT"],"responseHeader":["Content-Type","x-goog-content-length-range"],"maxAgeSeconds":3600}]
JSON
gcloud storage buckets update "gs://$UPLOAD_BUCKET" --cors-file=/tmp/bp-cors.json >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$UPLOAD_BUCKET" --member "serviceAccount:$API_SA" --role roles/storage.objectCreator >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$UPLOAD_BUCKET" --member "serviceAccount:$WORKER_SA" --role roles/storage.objectViewer >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$REPORT_BUCKET" --member "serviceAccount:$WORKER_SA" --role roles/storage.objectAdmin >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$REPORT_BUCKET" --member "serviceAccount:$API_SA" --role roles/storage.objectAdmin >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$UPLOAD_BUCKET" --member "serviceAccount:$API_SA" --role roles/storage.objectAdmin >/dev/null

# ---- Pub/Sub ----
exists gc pubsub topics describe assessments || gc pubsub topics create assessments
exists gc pubsub topics describe assessments-dlq || gc pubsub topics create assessments-dlq

# ---- Artifact Registry ----
exists gc artifacts repositories describe "$AR_REPO" --location "$REGION" \
  || gc artifacts repositories create "$AR_REPO" --repository-format=docker --location "$REGION"

# ---- Secret Manager (값은 별도로 추가) ----
exists gc secrets describe kipris-api-key || gc secrets create kipris-api-key --replication-policy=user-managed --locations="$REGION"

echo "setup done: project=$PROJECT_ID region=$REGION"
