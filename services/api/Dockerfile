# Build context là thư mục gốc repo để dùng package-lock.json của monorepo
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PATH=/app/node_modules/.bin:$PATH

COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/api/package.json services/api/
COPY services/payment/package.json services/payment/
COPY services/notification/package.json services/notification/
RUN npm ci --omit=dev -w services/api && npm cache clean --force

COPY services/api services/api
WORKDIR /app/services/api
RUN chmod +x scripts/start.sh

USER node
EXPOSE 4000
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=5 \
  CMD wget -qO- http://localhost:${PORT:-4000}/health/ready || exit 1

CMD ["./scripts/start.sh"]