FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
COPY services/api-gateway/package.json services/api-gateway/package.json
RUN pnpm install --filter @adaai/api-gateway...
COPY services/api-gateway services/api-gateway
COPY database/schema database/schema
RUN pnpm --filter @adaai/api-gateway build
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV DB_MIGRATIONS_DIR=/app/migrations
COPY --from=build /app/services/api-gateway/dist ./dist
COPY --from=build /app/services/api-gateway/package.json ./package.json
COPY --from=build /app/database/schema ./migrations
RUN npm install --omit=dev
EXPOSE 4000
CMD ["node","dist/index.js"]
