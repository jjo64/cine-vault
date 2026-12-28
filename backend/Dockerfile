# Imagen base para compilación
FROM node:20-alpine AS builder

WORKDIR /app

# Instalar dependencias
COPY package*.json ./
COPY prisma ./prisma/
RUN npm install

# Copiar código fuente
COPY . .

# Generar cliente Prisma y compilar TypeScript
RUN npx prisma generate
RUN npm run build

# Etapa intermedia solo para dependencias de producción y Prisma Client
FROM node:20-alpine AS prod-deps

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/
RUN npm install --omit=dev --ignore-scripts
RUN npx prisma generate

# Imagen de producción (ligera y sin npm/corepack/yarn para evitar CVEs de herramientas de build)
FROM node:20-alpine

RUN apk add --no-cache tini \
  && rm -rf /usr/local/lib/node_modules/npm \
            /usr/local/lib/node_modules/corepack \
            /usr/local/bin/npm \
            /usr/local/bin/npx \
            /usr/local/bin/corepack \
            /opt/yarn* \
            /usr/local/bin/yarn \
            /usr/local/bin/yarnpkg

WORKDIR /app

COPY --chown=node:node --from=prod-deps /app/package*.json ./
COPY --chown=node:node --from=prod-deps /app/prisma ./prisma
COPY --chown=node:node --from=prod-deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist
USER node

ENTRYPOINT ["/sbin/tini", "--"]

CMD ["node", "dist/src/server.js"]
