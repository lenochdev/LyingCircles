FROM node:24-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build

FROM golang:1.27-alpine AS backend
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/ ./cmd/server ./cmd/central && mkdir /data

# Zentrale Webseite, bei der sich Spielserver anmelden: compose.central.yaml
FROM gcr.io/distroless/static-debian12:nonroot AS central
COPY --from=backend /out/central /central
COPY --from=frontend /src/dist/lyingcircles/browser /static
COPY --from=backend --chown=nonroot:nonroot /data /data
ENV STATIC_DIR=/static
VOLUME /data
ENTRYPOINT ["/central"]

# Spielserver, der sich bei einer Zentrale anmeldet: compose.host.yaml
FROM gcr.io/distroless/static-debian12:nonroot AS host
COPY --from=livekit/livekit-server:v1.14.0 /livekit-server /livekit-server
COPY --from=backend /out/server /server
COPY --from=backend --chown=nonroot:nonroot /data /data
VOLUME /data
ENTRYPOINT ["/server"]

# Webseite und Spiele zusammen unter eigener Domain: compose.yaml
FROM gcr.io/distroless/static-debian12:nonroot AS site
COPY --from=backend /out/server /server
COPY --from=frontend /src/dist/lyingcircles/browser /static
ENV STATIC_DIR=/static
EXPOSE 8080
ENTRYPOINT ["/server"]
