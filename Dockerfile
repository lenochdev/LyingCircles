# The page and the server are built on the processor of the build computer,
# also for another one (docker build --platform linux/arm64): the page is the
# same everywhere, and Go compiles for the processor of the server.
FROM --platform=$BUILDPLATFORM node:24-alpine AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build

FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS backend
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server && mkdir -m 0700 /data

# Runs as root, because it serves port 443 in the network of the machine.
# compose.yaml takes away every other right.
FROM gcr.io/distroless/static-debian12
COPY --from=backend /out/server /server
COPY --from=frontend /src/dist/lyingcircles/browser /static
COPY --from=backend /data /data
ENV STATIC_DIR=/static
VOLUME /data
ENTRYPOINT ["/server"]
