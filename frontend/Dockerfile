# RMS web app (Next.js). Built as a standalone server; see the `web` service in ../docker-compose.yml.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-alpine AS build
WORKDIR /app
# Values the browser uses are inlined at build time (NEXT_PUBLIC_*), so they are build arguments.
ARG NEXT_PUBLIC_API_URL=http://localhost:8000
ARG NEXT_PUBLIC_ONLINE_BRANCH=
# "development" shows the demo quick-login buttons on the sign-in page.
ARG NEXT_PUBLIC_APP_ENV=production
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_PUBLIC_ONLINE_BRANCH=$NEXT_PUBLIC_ONLINE_BRANCH \
    NEXT_PUBLIC_APP_ENV=$NEXT_PUBLIC_APP_ENV \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S rms && adduser -S rms -G rms
COPY --from=build --chown=rms:rms /app/.next/standalone ./
COPY --from=build --chown=rms:rms /app/.next/static ./.next/static
COPY --from=build --chown=rms:rms /app/public ./public
USER rms
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:3000/login >/dev/null || exit 1
CMD ["node", "server.js"]
