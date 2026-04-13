# ---- Stage 1: Install dependencies ----
FROM node:22-slim AS deps

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# ---- Stage 2: Generate Prisma client + compile TypeScript ----
FROM deps AS build

COPY prisma/ prisma/
COPY prisma.config.ts ./
COPY src/ src/
COPY tsconfig.json ./

# Prisma generate needs DATABASE_URL at build time (just for the schema, not a real connection)
ENV DATABASE_URL="postgresql://placeholder:placeholder@localhost:5432/placeholder"
RUN pnpm prisma generate
RUN pnpm build

# ---- Stage 3: Production image ----
FROM node:22-slim AS runtime

RUN apt-get update -y && apt-get install -y openssl && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.33.0 --activate

WORKDIR /app

# Copy production dependencies
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

# Copy built output and Prisma artifacts
COPY --from=build /app/dist/ dist/
COPY --from=build /app/src/generated/ src/generated/
COPY --from=build /app/prisma/ prisma/
COPY --from=build /app/prisma.config.ts prisma.config.ts

# Copy static assets
COPY public/ public/

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

# Run migrations then start the server
CMD ["sh", "-c", "pnpm prisma migrate deploy && node dist/index.js"]
