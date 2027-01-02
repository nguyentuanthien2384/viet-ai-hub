FROM node:26-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY *.js ./
COPY controllers/ controllers/
ENV NODE_ENV=production HOST=0.0.0.0 PORT=5001
USER node
EXPOSE 5001
CMD ["node", "app.js"]
