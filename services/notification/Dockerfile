FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm install --omit=dev
COPY . .
USER node
EXPOSE 4002
HEALTHCHECK --interval=15s --timeout=3s CMD wget -qO- http://localhost:${PORT:-4002}/health || exit 1
CMD ["node", "src/server.js"]
