FROM node:22-bookworm-slim AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/web/package*.json apps/web/.npmrc ./
RUN npm ci
COPY apps/web/app app
COPY apps/web/next.config.mjs apps/web/tsconfig.json ./
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /src/.next .next
COPY --from=build /src/node_modules node_modules
COPY --from=build /src/package.json /src/next.config.mjs ./
USER node
EXPOSE 18761
CMD ["node","node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","18761"]
