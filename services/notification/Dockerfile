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
RUN npm ci --omit=dev -w services/notification && npm cache clean --force

COPY services/notification services/notification
WORKDIR /app/services/notification

USER node
EXPOSE 4002
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:${PORT:-4002}/health || exit 1
CMD ["node", "src/server.js"]