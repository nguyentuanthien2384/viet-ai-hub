FROM node:26-alpine AS builder
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 BACKEND_URL=http://backend:5001 RAG_URL=http://rag-service:5002
COPY --from=builder --chown=node:node /app/.next/standalone ./
RUN mkdir -p /accounts && chown node:node /accounts
ENV HUB_USERS_DIR=/accounts NEXT_TELEMETRY_DISABLED=1
USER node
EXPOSE 3000
CMD ["node", "server.js"]
