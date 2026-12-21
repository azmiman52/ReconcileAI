FROM node:22-bookworm-slim AS build
WORKDIR /src
ENV NEXT_TELEMETRY_DISABLED=1
COPY apps/web/package*.json apps/web/.npmrc ./
RUN npm ci
COPY apps/web/app app
COPY apps/web/next.config.mjs apps/web/tsconfig.json ./
RUN npm run build && npm prune --omit=dev

FROM gcr.io/distroless/nodejs22-debian13:nonroot@sha256:985b7a195968208e02e7af9713e0941b395b71a0cc861f218991076a73a28533
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PATH="/nodejs/bin:${PATH}"
COPY --from=build --chown=65532:65532 /src/.next .next
COPY --from=build /src/node_modules node_modules
COPY --from=build /src/package.json /src/next.config.mjs ./
USER 65532:65532
EXPOSE 18761
CMD ["node_modules/next/dist/bin/next","start","-H","0.0.0.0","-p","18761"]
