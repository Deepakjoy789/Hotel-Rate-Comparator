FROM node:22-bookworm-slim AS builder

WORKDIR /app

COPY package.json package-lock.json* ./
COPY backend/package.json ./backend/package.json
COPY frontend/package.json ./frontend/package.json
COPY tsconfig.base.json ./

RUN npm ci --workspace=backend --include-workspace-root

COPY backend/tsconfig.json ./backend/tsconfig.json
COPY backend/src ./backend/src

RUN npm --workspace=backend run build

FROM node:22-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json* ./
COPY backend/package.json ./backend/package.json

RUN npm ci --workspace=backend --omit=dev --ignore-scripts=false

COPY --from=builder /app/backend/dist ./backend/dist

EXPOSE 3001
CMD ["node", "backend/dist/server.js"]
