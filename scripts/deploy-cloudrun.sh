#!/usr/bin/env bash
set -euo pipefail

# One-command Google Cloud Run deploy for Twiggy Genie Backend (FastAPI + /mcp)
# Usage:
#   export GCP_PROJECT=your-gcp-project-id
#   export DATABASE_URL="postgresql://..."   # Neon or Supabase Postgres
#   export GEMINI_API_KEY="AIza..."
#   ./scripts/deploy-cloudrun.sh

SERVICE_NAME="${SERVICE_NAME:-twiggy-genie-api}"
REGION="${REGION:-asia-south1}"

: "${GCP_PROJECT:?Set GCP_PROJECT to your Google Cloud project ID}"
: "${DATABASE_URL:?Set DATABASE_URL to your Neon or Supabase Postgres connection string}"
: "${GEMINI_API_KEY:?Set GEMINI_API_KEY to your Google Gemini API key}"

echo "Deploying ${SERVICE_NAME} to Google Cloud Run (${REGION})..."

gcloud run deploy "${SERVICE_NAME}" \
  --project "${GCP_PROJECT}" \
  --region "${REGION}" \
  --source ./backend \
  --allow-unauthenticated \
  --min-instances 1 \
  --max-instances 5 \
  --memory 1Gi \
  --timeout 300 \
  --set-env-vars "DATABASE_URL=${DATABASE_URL},GEMINI_API_KEY=${GEMINI_API_KEY},GEMINI_MODEL=gemini-2.5-flash,CORS_ORIGINS=*,SIMULATOR_STAGE_SECONDS=12"

URL=$(gcloud run services describe "${SERVICE_NAME}" --project "${GCP_PROJECT}" --region "${REGION}" --format="value(status.url)")
echo ""
echo "Backend live at: ${URL}"
echo "Health check:    ${URL}/health"
echo "MCP endpoint:    ${URL}/mcp"
echo "Next step: Set BACKEND_URL=${URL} in your Vercel frontend project!"
