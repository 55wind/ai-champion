#!/usr/bin/env bash
# 브레인파트너 서비스 배포: Parser → Worker → API → Pub/Sub push → Web(Firebase Hosting)
# 사용: PROJECT_ID=project-997c0b43-cf4f-49ad-932 ./infra/deploy.sh [parser|worker|api|pubsub|web|all]
set -euo pipefail

: "${PROJECT_ID:?PROJECT_ID required}"
REGION="${REGION:-asia-northeast3}"
AR="${REGION}-docker.pkg.dev/${PROJECT_ID}/brainpartner"
TAG="${TAG:-$(git rev-parse --short HEAD)}"
TARGET="${1:-all}"
SQL_INSTANCE="${SQL_INSTANCE:-bp-pg-dev}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

API_SA="bp-api@${PROJECT_ID}.iam.gserviceaccount.com"
WORKER_SA="bp-worker@${PROJECT_ID}.iam.gserviceaccount.com"
PARSER_SA="bp-parser@${PROJECT_ID}.iam.gserviceaccount.com"
PUSH_SA="bp-pubsub-push@${PROJECT_ID}.iam.gserviceaccount.com"
WEB_ORIGINS="https://${PROJECT_ID}.web.app,https://${PROJECT_ID}.firebaseapp.com,http://localhost:5173"

gc() { gcloud --project "$PROJECT_ID" "$@"; }
url_of() { gc run services describe "$1" --region "$REGION" --format='value(status.url)'; }

build() { # $1=name $2=context
  gc builds submit "$2" --tag "${AR}/$1:${TAG}" --region "$REGION" --quiet
}

deploy_parser() {
  build parser "$ROOT/services/parser"
  gc run deploy bp-parser --image "${AR}/parser:${TAG}" --region "$REGION" \
    --service-account "$PARSER_SA" --no-allow-unauthenticated --ingress all \
    --memory 1Gi --cpu 1 --concurrency 4 --max-instances 3 --timeout 120 --quiet
  gc run services add-iam-policy-binding bp-parser --region "$REGION" \
    --member "serviceAccount:$WORKER_SA" --role roles/run.invoker --quiet >/dev/null
}

common_env() {
  echo "BP_RUNTIME=gcp,BP_LLM_PROVIDER=gemini,BP_AUTH_MODE=firebase,BP_GCP_PROJECT=${PROJECT_ID},BP_GCP_REGION=${REGION},BP_UPLOAD_BUCKET=${PROJECT_ID}-uploads,BP_REPORT_BUCKET=${PROJECT_ID}-reports,BP_PUBSUB_TOPIC=assessments"
}

deploy_worker() {
  [[ "${SKIP_BUILD:-}" == "1" ]] || build api "$ROOT/services/api"
  local parser_url; parser_url="$(url_of bp-parser)"
  local secrets="BP_DATABASE_URL=database-url:latest"
  # KIPRIS 키 버전이 등록된 경우에만 주입한다(없으면 국내 특허 검색은 skipped로 표시).
  if [[ -n "$(gc secrets versions list kipris-api-key --filter=state=enabled --format='value(name)' 2>/dev/null)" ]]; then
    secrets="${secrets},BP_KIPRIS_API_KEY=kipris-api-key:latest"
  fi
  gc run deploy bp-worker --image "${AR}/api:${TAG}" --region "$REGION" \
    --service-account "$WORKER_SA" --no-allow-unauthenticated \
    --set-env-vars "$(common_env),BP_ROLE=worker,BP_PARSER_URL=${parser_url}" \
    --set-secrets "$secrets" \
    --add-cloudsql-instances "${PROJECT_ID}:${REGION}:${SQL_INSTANCE}" \
    --memory 1Gi --cpu 1 --concurrency 4 --max-instances 5 --timeout 3600 --no-cpu-throttling --quiet
}

deploy_api() {
  [[ "${SKIP_BUILD:-}" == "1" ]] || build api "$ROOT/services/api"
  gc run deploy bp-api --image "${AR}/api:${TAG}" --region "$REGION" \
    --service-account "$API_SA" --allow-unauthenticated \
    --set-env-vars "^@^$(common_env | tr ',' '@')@BP_ROLE=api@BP_REQUIRE_VERIFIED_EMAIL=true@BP_CORS_ORIGINS=${WEB_ORIGINS}" \
    --set-secrets "BP_DATABASE_URL=database-url:latest" \
    --add-cloudsql-instances "${PROJECT_ID}:${REGION}:${SQL_INSTANCE}" \
    --memory 512Mi --cpu 1 --concurrency 40 --max-instances 5 --timeout 60 --quiet
}

deploy_pubsub() {
  local worker_url; worker_url="$(url_of bp-worker)"
  gc run services add-iam-policy-binding bp-worker --region "$REGION" \
    --member "serviceAccount:$PUSH_SA" --role roles/run.invoker --quiet >/dev/null
  local args=(--push-endpoint "${worker_url}/pubsub/assessments" --push-auth-service-account "$PUSH_SA"
    --ack-deadline 600 --min-retry-delay 30s --max-retry-delay 600s
    --dead-letter-topic assessments-dlq --max-delivery-attempts 5)
  if gc pubsub subscriptions describe assessments-worker >/dev/null 2>&1; then
    gc pubsub subscriptions update assessments-worker "${args[@]}"
  else
    gc pubsub subscriptions create assessments-worker --topic assessments "${args[@]}"
  fi
  local num; num="$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')"
  gc pubsub topics add-iam-policy-binding assessments-dlq \
    --member "serviceAccount:service-${num}@gcp-sa-pubsub.iam.gserviceaccount.com" --role roles/pubsub.publisher >/dev/null
  gc pubsub subscriptions add-iam-policy-binding assessments-worker \
    --member "serviceAccount:service-${num}@gcp-sa-pubsub.iam.gserviceaccount.com" --role roles/pubsub.subscriber >/dev/null
}

deploy_web() {
  local api_url; api_url="$(url_of bp-api)"
  ( cd "$ROOT/web" && VITE_API_BASE_URL="$api_url" npm run build )
  ( cd "$ROOT" && PROJECT_ID="$PROJECT_ID" API_ORIGIN="$api_url" node infra/hosting-deploy.mjs )
}

case "$TARGET" in
  parser) deploy_parser ;;
  worker) deploy_worker ;;
  api) deploy_api ;;
  pubsub) deploy_pubsub ;;
  web) deploy_web ;;
  all) deploy_parser; deploy_worker; SKIP_BUILD=1 deploy_api; deploy_pubsub; deploy_web ;;
  *) echo "unknown target $TARGET"; exit 1 ;;
esac
echo "deployed: $TARGET"
