FROM node:22-alpine AS builder
WORKDIR /app
COPY package.json .npmrc ./
RUN npm install
COPY . .
ARG BACKEND_URL=http://backend:5001
ARG RAG_URL=http://rag-service:5002
ENV BACKEND_URL=$BACKEND_URL RAG_URL=$RAG_URL NEXT_TELEMETRY_DISABLED=1
RUN npm run build
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder /app/public ./public
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
