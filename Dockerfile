FROM node:22-bookworm-slim

RUN apt-get update \
  && apt-get install -y --no-install-recommends git ca-certificates curl \
  && npm install --global @openai/codex@0.137.0 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package.json ./
COPY apps ./apps
COPY packages ./packages
COPY templates ./templates
COPY docs ./docs
COPY projects ./projects
COPY shared ./shared
COPY infra/docker/entrypoint.sh /usr/local/bin/sharedbrain-entrypoint
COPY AGENTS.md README.md workspace.yaml ./

ENV SHAREDBRAIN_ROOT=/data
ENTRYPOINT ["sharedbrain-entrypoint"]
CMD ["node", "apps/gateway/server.mjs"]
