# IP Test Deployment

This runbook deploys the NJAU course planner to one Ubuntu 24.04 server over
plain HTTP. Replace `DEPLOY_HOST` in shell examples with the operator-selected
public IPv4 at execution time. Do not commit that address, SSH keys, or
`.env.production`.

## Boundaries

- Caddy is the only service exposed publicly, on TCP port 80.
- PostgreSQL, FastAPI, and Next.js remain on Docker networks.
- PostgreSQL stores public curricula and offering records only.
- Student screenshots and spreadsheets are processed in the browser and are
  not copied to the server.
- This test stage does not provide HTTPS.

## Connect

Use an authorized local private key:

```bash
ssh -i "$HOME/.ssh/id_ed25519" root@DEPLOY_HOST
```

Never paste a private key or server password into repository files, shell
history, issue comments, or pull requests.

## Install Docker

Run once as root:

```bash
apt-get update
apt-get install -y ca-certificates curl git
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg \
  -o /etc/apt/keyrings/docker.asc
chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" \
  > /etc/apt/sources.list.d/docker.list
apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io \
  docker-buildx-plugin docker-compose-plugin
systemctl enable --now docker
docker version
docker compose version
```

## Clone

The deployment branch must already be pushed:

```bash
git clone --branch codex/production-ip-deployment --single-branch \
  https://github.com/wohuihaohaoaini/njau-course-planner.git \
  /opt/njau-course-planner
cd /opt/njau-course-planner
git status --short
```

If the repository is private, stop and configure a read-only GitHub deploy
key. Do not put a personal access token in the clone URL.

## Deploy

Derive the server source IPv4 and run the guarded script:

```bash
cd /opt/njau-course-planner
export DEPLOY_HOST="$(ip -4 route get 1.1.1.1 | awk '{print $7; exit}')"
./scripts/deploy-production.sh codex/production-ip-deployment
```

The first run creates `.env.production` with a random PostgreSQL password and
mode `600`. Later runs preserve that file and refuse a mismatched public host.

## Inspect

```bash
docker compose --env-file .env.production \
  -f compose.production.yaml ps
docker compose --env-file .env.production \
  -f compose.production.yaml logs --tail=100 migrate api web caddy
ss -lntup
```

Expected public listeners are SSH on 22 and Caddy on 80. Ports 5432, 8000,
and 3000 must not listen on `0.0.0.0` or `[::]`.

Health checks:

```bash
curl --fail http://127.0.0.1/
curl --fail http://127.0.0.1/api/v1/health
curl --fail http://127.0.0.1/api/v1/programs
```

## Update

Push and verify the new deployment branch commit first, then rerun:

```bash
cd /opt/njau-course-planner
export DEPLOY_HOST="$(ip -4 route get 1.1.1.1 | awk '{print $7; exit}')"
./scripts/deploy-production.sh codex/production-ip-deployment
```

The script refuses non-fast-forward Git updates and dirty checkouts.

## Roll Back

Read the previous commit:

```bash
cat deploy/runtime/previous-commit
```

Review it before checking it out. Then rebuild without deleting the database
volume or `.env.production`:

```bash
git checkout PREVIOUS_COMMIT_FROM_THE_RECORDED_FILE
docker compose --env-file .env.production \
  -f compose.production.yaml up -d --build
```

Return to the deployment branch before the next normal update.

## Domain and HTTPS

After the IP test is accepted:

1. Point a domain A record to the server.
2. Replace `NJAU_CORS_ORIGINS` in `.env.production` with the HTTPS domain.
   Keep `NEXT_PUBLIC_API_BASE_URL=/` so browser API requests remain same-origin.
3. Replace the `:80` Caddy site address with the domain.
4. Rebuild the web image and restart the Compose application.
5. Verify Caddy obtained a certificate and HTTP redirects to HTTPS.
