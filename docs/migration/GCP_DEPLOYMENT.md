# GCP Deployment, 3-Branch Subdomain Mapping & Rollback Guide

## 3-Branch Domain Mapping (`<YOUR_DOMAIN.me>`)

| Git Branch | Environment | Frontend URL | API URL | HelpBot Bridge URL |
|---|---|---|---|---|
| `master` | Production (`prod`) | `https://app.<YOUR_DOMAIN.me>` | `https://api.<YOUR_DOMAIN.me>` | `https://helpbot.<YOUR_DOMAIN.me>` |
| `release-candidate` | Staging (`rc`) | `https://rc.<YOUR_DOMAIN.me>` | `https://rc-api.<YOUR_DOMAIN.me>` | `https://rc-helpbot.<YOUR_DOMAIN.me>` |
| `develop` | Development (`dev`) | `https://dev.<YOUR_DOMAIN.me>` | `https://dev-api.<YOUR_DOMAIN.me>` | `https://dev-helpbot.<YOUR_DOMAIN.me>` |

## DNS & TLS Checklist

1. Create `A` records for `app`, `api`, `helpbot`, `rc`, `rc-api`, `rc-helpbot`, `dev`, `dev-api`, `dev-helpbot` pointing to your GCP VM static external IP.
2. Issue wildcard or SAN TLS certificates via Certbot (`certbot --nginx`) and load `infrastructure/nginx/campusdesk.conf` with `<YOUR_DOMAIN.me>` substituted.
3. Firewall rules: allow only TCP `80` and `443` publicly. Never expose TCP `3306`, `4000`, `8080`, or `8200` on external interfaces.

## GitHub Actions & GCP Workload Identity Federation (WIF)

Configure the following GitHub Environment variables (`dev`, `rc`, `production`) — never commit secrets to git:
- `PUBLIC_DOMAIN`: `<YOUR_DOMAIN.me>`
- `GCP_WIF_PROVIDER`: `projects/<PROJECT_NUM>/locations/global/workloadIdentityPools/<POOL>/providers/<PROVIDER>`
- `GCP_DEPLOY_SA`: `campusdesk-deployer@<PROJECT_ID>.iam.gserviceaccount.com`
- `GCP_REGION`: e.g. `asia-south1`
- `AR_REPO`: `<REGION>-docker.pkg.dev/<PROJECT_ID>/campusdesk`
- `GCP_VM_NAME` / `GCP_ZONE`: target Compute Engine VM name and zone

## Instant Rollback Procedure

Every deployment uses immutable commit-SHA image tags (`${IMAGE_TAG}`). To roll back to a previous known-good commit SHA:

```bash
cd /opt/campusdesk/<env>
IMAGE_TAG=<PREVIOUS_KNOWN_GOOD_SHA> docker compose -f docker-compose.gcp.yml up -d
./scripts/health-check.sh http://127.0.0.1:4000 http://127.0.0.1:8080
```
