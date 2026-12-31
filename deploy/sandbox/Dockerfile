# La imagen del entorno de pruebas: la web, la API y el acceso simulado en un solo contenedor.
# No sirve para producción. Se explica en docs/equipo/entorno-de-pruebas.md.
# Se construye desde la raíz: docker build -f deploy/sandbox/Dockerfile .

FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS go
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/sandbox ./cmd/localauth ./cmd/api

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS web
WORKDIR /src
# LIBOX_ENV va también aquí: las páginas que no dependen de la visita se escriben al compilar, y
# tienen que llevar el aviso del entorno de pruebas.
ENV LIBOX_ENV=sandbox LIBOX_STANDALONE=1 NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY next.config.ts postcss.config.mjs tsconfig.json ./
COPY src/ src/
RUN npm run build

FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=go /out/ ./
COPY --from=web /src/.next/standalone/ web/
COPY --from=web /src/.next/static/ web/.next/static/
COPY local/fixtures.json ./
USER node
CMD ["./sandbox"]
