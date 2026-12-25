FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
ARG NEXT_PUBLIC_RMS_API_ORIGIN=http://127.0.0.1:8000
ARG NEXT_PUBLIC_BASE_PATH=
ENV NEXT_PUBLIC_RMS_API_ORIGIN=$NEXT_PUBLIC_RMS_API_ORIGIN \
    NEXT_PUBLIC_BASE_PATH=$NEXT_PUBLIC_BASE_PATH \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ARG NEXT_PUBLIC_BASE_PATH=
ENV BASE_PATH=$NEXT_PUBLIC_BASE_PATH
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3001 HOSTNAME=0.0.0.0
RUN addgroup -S rms && adduser -S rms -G rms
COPY --from=build --chown=rms:rms /app/.next/standalone ./
COPY --from=build --chown=rms:rms /app/.next/static ./.next/static
COPY --from=build --chown=rms:rms /app/public ./public
USER rms
EXPOSE 3001
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- "http://127.0.0.1:3001${BASE_PATH:-/}" >/dev/null || exit 1
CMD ["node", "server.js"]
