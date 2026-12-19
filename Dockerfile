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
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server && mkdir -m 0700 /data

# Runs as root, because it serves port 443 in the network of the machine.
# compose.yaml takes away every other right.
FROM gcr.io/distroless/static-debian12
COPY --from=backend /out/server /server
COPY --from=frontend /src/dist/lyingcircles/browser /static
COPY --from=backend /data /data
ENV STATIC_DIR=/static
VOLUME /data
ENTRYPOINT ["/server"]
