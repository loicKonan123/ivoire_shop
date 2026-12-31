FROM node:24-bookworm-slim AS build
WORKDIR /srv
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json ./
RUN npm ci --no-fund --no-audit
COPY . .
ARG API_INTERNAL_URL=http://api:8000
RUN npm run build

FROM node:24-bookworm-slim
WORKDIR /srv
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build --chown=node:node /srv/.next/standalone ./
USER node
EXPOSE 3000
CMD ["node", "server.js"]
