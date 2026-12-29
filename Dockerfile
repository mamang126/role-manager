# syntax=docker/dockerfile:1

# Tag verificada en Docker Hub (oven/bun): 1.5.0-slim existe (base Debian slim).
ARG BUN_IMAGE=oven/bun:1.5.0-slim

# Etapa 1: instala dependencias y compila la web.
FROM ${BUN_IMAGE} AS build
WORKDIR /app
COPY package.json bun.lock turbo.json ./
COPY apps ./apps
COPY packages ./packages
RUN bun install --frozen-lockfile
RUN bun run build

# Etapa 2: solo lo necesario para ejecutar el servidor.
FROM ${BUN_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3000 \
    DATABASE_PATH=/app/data/role-manager.db
WORKDIR /app

# Usuario sin privilegios (UID/GID fijos). Solo escribe en /app/data.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --no-create-home app \
 && mkdir -p /app/data \
 && chown app:app /app/data

# Las rutas relativas del servidor (web en apps/web/dist, migraciones en packages/db) se conservan.
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/server ./apps/server
COPY --from=build /app/apps/web/dist ./apps/web/dist

USER 10001:10001
EXPOSE 3000

# Usa bun (presente siempre en la imagen) para no depender de curl o wget.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD ["bun", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# Las migraciones de SQLite se aplican al arrancar (packages/db).
CMD ["bun", "apps/server/src/index.ts"]
