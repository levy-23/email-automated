#!/usr/bin/env bash
set -euo pipefail

# ============================================================
# Email Automated — Cloud Run Deployment Script
# ============================================================
# Prerequisites:
#   - gcloud CLI installed and authenticated (`gcloud auth login`)
#   - Project set: `gcloud config set project email-automated-62`
#   - Docker installed (for local builds) OR use Cloud Build
# ============================================================

PROJECT_ID="email-automated-62"
REGION="us-central1"
SERVICE_NAME="email-automated"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$SERVICE_NAME/$SERVICE_NAME"

DB_INSTANCE_NAME="email-automated-db"
DB_NAME="email_automated"
DB_USER="emailauto"
DB_TIER="db-f1-micro"  # Cheapest tier; upgrade for production traffic

# ---- Helper ----
step() { echo -e "\n\033[1;34m=> $1\033[0m"; }

# ============================================================
# 1. Enable required APIs
# ============================================================
step "Enabling GCP APIs..."
gcloud services enable \
  run.googleapis.com \
  sqladmin.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  --project="$PROJECT_ID"

# ============================================================
# 2. Create Artifact Registry repository (idempotent)
# ============================================================
step "Creating Artifact Registry repository..."
gcloud artifacts repositories describe "$SERVICE_NAME" \
  --location="$REGION" --project="$PROJECT_ID" 2>/dev/null || \
gcloud artifacts repositories create "$SERVICE_NAME" \
  --repository-format=docker \
  --location="$REGION" \
  --project="$PROJECT_ID"

# ============================================================
# 3. Create Cloud SQL instance (if it doesn't exist)
# ============================================================
step "Creating Cloud SQL Postgres instance..."
if ! gcloud sql instances describe "$DB_INSTANCE_NAME" --project="$PROJECT_ID" 2>/dev/null; then
  gcloud sql instances create "$DB_INSTANCE_NAME" \
    --database-version=POSTGRES_16 \
    --edition=ENTERPRISE \
    --tier="$DB_TIER" \
    --region="$REGION" \
    --project="$PROJECT_ID" \
    --storage-auto-increase \
    --assign-ip \
    --require-ssl

  # Create database and user
  gcloud sql databases create "$DB_NAME" \
    --instance="$DB_INSTANCE_NAME" --project="$PROJECT_ID"

  DB_PASS="$(openssl rand -base64 24)"
  gcloud sql users create "$DB_USER" \
    --instance="$DB_INSTANCE_NAME" --project="$PROJECT_ID" \
    --password="$DB_PASS"

  echo ""
  echo "  !! IMPORTANT: Database password is: $DB_PASS"
  echo "  !! Save it — you won't see it again."
  echo ""
else
  echo "  Cloud SQL instance '$DB_INSTANCE_NAME' already exists, skipping."
fi

# Get the connection name for Cloud Run
DB_CONNECTION_NAME=$(gcloud sql instances describe "$DB_INSTANCE_NAME" \
  --project="$PROJECT_ID" --format="value(connectionName)")
echo "  Connection name: $DB_CONNECTION_NAME"

# ============================================================
# 4. Create secrets in Secret Manager (if they don't exist)
# ============================================================
step "Setting up Secret Manager secrets..."

SECRETS=(
  "DATABASE_URL"
  "GOOGLE_CLIENT_ID"
  "GOOGLE_CLIENT_SECRET"
  "JWT_SECRET"
  "ENCRYPTION_KEY"
)

for secret in "${SECRETS[@]}"; do
  if ! gcloud secrets describe "$secret" --project="$PROJECT_ID" 2>/dev/null; then
    echo "  Creating secret: $secret"
    gcloud secrets create "$secret" --project="$PROJECT_ID" --replication-policy="automatic"
    echo ""
    echo "  !! Set the value with:"
    echo "  !! echo -n 'VALUE' | gcloud secrets versions add $secret --data-file=- --project=$PROJECT_ID"
    echo ""
  else
    echo "  Secret '$secret' already exists."
  fi
done

# ============================================================
# 5. Build and push Docker image
# ============================================================
step "Building and pushing Docker image..."
gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet

docker build --platform linux/amd64 -t "$IMAGE:latest" .
docker push "$IMAGE:latest"

# ============================================================
# 6. Deploy to Cloud Run
# ============================================================
step "Deploying to Cloud Run..."

# Get the Cloud Run service account for secret access
SA_EMAIL="$(gcloud iam service-accounts list \
  --project="$PROJECT_ID" \
  --filter="email:compute@developer.gserviceaccount.com" \
  --format="value(email)")"

# Grant secret access to the service account
for secret in "${SECRETS[@]}"; do
  gcloud secrets add-iam-policy-binding "$secret" \
    --project="$PROJECT_ID" \
    --member="serviceAccount:$SA_EMAIL" \
    --role="roles/secretmanager.secretAccessor" \
    --quiet 2>/dev/null || true
done

# Grant Cloud SQL Client role
gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/cloudsql.client" \
  --quiet 2>/dev/null || true

gcloud run deploy "$SERVICE_NAME" \
  --image="$IMAGE:latest" \
  --region="$REGION" \
  --project="$PROJECT_ID" \
  --platform=managed \
  --allow-unauthenticated \
  --port=8080 \
  --memory=512Mi \
  --cpu=1 \
  --min-instances=0 \
  --max-instances=3 \
  --add-cloudsql-instances="$DB_CONNECTION_NAME" \
  --set-secrets="DATABASE_URL=DATABASE_URL:latest,GOOGLE_CLIENT_ID=GOOGLE_CLIENT_ID:latest,GOOGLE_CLIENT_SECRET=GOOGLE_CLIENT_SECRET:latest,JWT_SECRET=JWT_SECRET:latest,ENCRYPTION_KEY=ENCRYPTION_KEY:latest" \
  --set-env-vars="NODE_ENV=production,PUBSUB_TOPIC=projects/$PROJECT_ID/topics/gmail-push,GOOGLE_REDIRECT_URI=https://email-automated-gs6wqs5gfq-uc.a.run.app/auth/google/callback,BASE_URL=https://email-automated-gs6wqs5gfq-uc.a.run.app"

# ============================================================
# 7. Print summary
# ============================================================
step "Deployment complete!"
SERVICE_URL=$(gcloud run services describe "$SERVICE_NAME" \
  --region="$REGION" --project="$PROJECT_ID" \
  --format="value(status.url)")

echo ""
echo "  Service URL: $SERVICE_URL"
echo ""
echo "  Next steps:"
echo "  1. Set secret values (if first deploy) — see step 4 output above"
echo "  2. Update GOOGLE_REDIRECT_URI env var:"
echo "     gcloud run services update $SERVICE_NAME --region=$REGION --set-env-vars=GOOGLE_REDIRECT_URI=$SERVICE_URL/auth/google/callback,BASE_URL=$SERVICE_URL"
echo "  3. Add $SERVICE_URL/auth/google/callback to OAuth redirect URIs in GCP Console"
echo "  4. Update Pub/Sub push subscription endpoint to $SERVICE_URL/webhooks/gmail"
echo "  5. Update deployment.json URLs and redeploy the add-on"
echo ""
