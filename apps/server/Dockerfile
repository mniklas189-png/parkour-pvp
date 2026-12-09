# Optional container image for hosts other than Render (Fly.io, Railway, a VPS...).
# Build from the repository root:  docker build -f apps/server/Dockerfile -t vector-rush-server .
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/client/package.json apps/client/
RUN npm ci --ignore-scripts
COPY packages/shared packages/shared
COPY apps/server apps/server
RUN npm run build -w @vr/server

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/apps/server/dist/server.js ./server.js
ENV PORT=8787
EXPOSE 8787
CMD ["node", "server.js"]
