FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --filter @adaai/web...
COPY apps/web apps/web
RUN pnpm --filter @adaai/web build
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# Next standalone server uses HOSTNAME as its bind address. The container's
# default HOSTNAME is its container ID, which is not reachable from the host.
ENV HOSTNAME=0.0.0.0
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static ./apps/web/.next/static
EXPOSE 3000
CMD ["node","apps/web/server.js"]
