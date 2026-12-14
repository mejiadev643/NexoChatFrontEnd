# Frontend Next.js. Por defecto el compose usa el target `dev` con hot reload.
FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Dependencias reproducibles desde el lockfile.
# --legacy-peer-deps mantiene compatibilidad con librerías que aún declaran
# peers de React 18 aunque funcionen con React 19.
FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

# Target de desarrollo local: `next dev` escucha en todas las interfaces.
FROM base AS dev
ENV NODE_ENV=development
COPY --from=deps /app/node_modules ./node_modules
COPY . .
COPY docker/entrypoint.sh /usr/local/bin/frontend-entrypoint
RUN chmod +x /usr/local/bin/frontend-entrypoint
EXPOSE 3000
ENTRYPOINT ["frontend-entrypoint"]
CMD ["npm", "run", "dev", "--", "-H", "0.0.0.0"]

# Target de producción opcional (perfil prod del compose).
FROM base AS builder
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_REVERB_HOST
ARG NEXT_PUBLIC_REVERB_PORT
ARG NEXT_PUBLIC_REVERB_APP_KEY
RUN npm run build

FROM base AS prod
ENV NODE_ENV=production
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
EXPOSE 3000
CMD ["node", "server.js"]
