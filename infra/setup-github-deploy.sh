#!/usr/bin/env bash
# Lets GitHub Actions deploy to the Google Cloud project without a stored Google key
# (Workload Identity Federation): GitHub signs a short lived token for each run, and Google
# trusts it only for this repository on main. Run once, by hand, with gcloud signed in as an
# owner of the project. Safe to run again: anything that already exists is left as it is.
set -euo pipefail

PROJECT=alwaysonlingo
PROJECT_NUMBER=290055998223
REGION=europe-west1
REPOSITORY=mannuKremer/AlwaysOnLingo
# The repository's numeric id: it survives a rename and cannot be taken by someone who
# creates a repository with the same name later.
REPOSITORY_ID=1407354075
POOL=github
PROVIDER=alwaysonlingo
DEPLOYER=github-deploy
DEPLOYER_EMAIL="$DEPLOYER@$PROJECT.iam.gserviceaccount.com"
# The identity the packs service runs as on Cloud Run.
RUNTIME_EMAIL="$PROJECT_NUMBER-compute@developer.gserviceaccount.com"

gcloud config set project "$PROJECT" >/dev/null

exists() { "$@" >/dev/null 2>&1; }

if ! exists gcloud iam workload-identity-pools describe "$POOL" --location=global; then
  gcloud iam workload-identity-pools create "$POOL" --location=global \
    --display-name="GitHub Actions"
fi

if ! exists gcloud iam workload-identity-pools providers describe "$PROVIDER" \
  --location=global --workload-identity-pool="$POOL"; then
  # Only runs of this repository on main get through: a pull request or another branch cannot deploy.
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" \
    --location=global --workload-identity-pool="$POOL" \
    --display-name="AlwaysOnLingo on main" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository_id == '$REPOSITORY_ID' && assertion.ref == 'refs/heads/main'"
fi

if ! exists gcloud iam service-accounts describe "$DEPLOYER_EMAIL"; then
  gcloud iam service-accounts create "$DEPLOYER" \
    --display-name="Deploys from GitHub Actions ($REPOSITORY)"
fi

# What a deploy may do, and nothing more.
for role in \
  roles/run.developer \
  roles/firebasehosting.admin \
  roles/firebase.viewer \
  roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --condition=None --quiet \
    --member="serviceAccount:$DEPLOYER_EMAIL" --role="$role" >/dev/null
done

# Push images to the one Docker repository the service uses.
gcloud artifacts repositories add-iam-policy-binding cloud-run-source-deploy \
  --location="$REGION" --member="serviceAccount:$DEPLOYER_EMAIL" \
  --role=roles/artifactregistry.writer >/dev/null

# Start new revisions as the service's runtime identity (and only that one).
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_EMAIL" \
  --member="serviceAccount:$DEPLOYER_EMAIL" --role=roles/iam.serviceAccountUser >/dev/null

# Runs that pass the provider's condition may act as the deployer.
gcloud iam service-accounts add-iam-policy-binding "$DEPLOYER_EMAIL" \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/$REPOSITORY_ID" \
  >/dev/null

echo "Provider: projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
echo "Deployer: $DEPLOYER_EMAIL"
