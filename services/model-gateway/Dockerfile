FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /app
COPY package.json pnpm-workspace.yaml ./
COPY services/model-gateway/package.json services/model-gateway/package.json
RUN pnpm install --filter @adaai/model-gateway...
COPY services/model-gateway services/model-gateway
RUN pnpm --filter @adaai/model-gateway build
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/services/model-gateway/dist ./dist
COPY --from=build /app/services/model-gateway/package.json ./package.json
RUN npm install --omit=dev
EXPOSE 4100
CMD ["node","dist/index.js"]
