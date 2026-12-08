# One image: Node 24 runs the .ts sources directly; the Vite-built pages are served from dist/web (paths relative to /app).
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY --from=build /app/dist/web ./dist/web
USER node
# Cloud Run sets PORT; settings and secrets come from the service's environment, never from a .env in the image.
CMD ["node", "src/main.ts"]
