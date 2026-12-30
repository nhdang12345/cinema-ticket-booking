# Build context là thư mục gốc repo để dùng package-lock.json của monorepo
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY services/api/package.json services/api/
COPY services/payment/package.json services/payment/
COPY services/notification/package.json services/notification/
RUN npm ci -w apps/web
COPY apps/web apps/web
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL
WORKDIR /app/apps/web
RUN npm run build

FROM node:22-alpine AS ssr
WORKDIR /app
COPY apps/web/package.json ./
COPY --from=build /app/apps/web/server ./server
COPY --from=build /app/apps/web/dist/index.html ./dist/index.html
ENV PORT=4174
USER node
CMD ["node", "server/start.js"]

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
