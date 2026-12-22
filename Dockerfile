# The page and the server are built on the processor of the build computer,
# also for another one (docker build --platform linux/arm64): the page is the
# same everywhere, and Go compiles for the processor of the server.
#
# The base images are fixed by their digest, so that every build starts from
# the same ones. For newer ones, see "Updating the base images" in README.md.
FROM --platform=$BUILDPLATFORM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS frontend
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npx ng build

FROM --platform=$BUILDPLATFORM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS backend
ARG TARGETOS TARGETARCH
WORKDIR /src
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/server ./cmd/server && mkdir -m 0700 /data

# Runs as root, because it serves port 443 in the network of the machine.
# compose.yaml takes away every other right.
FROM gcr.io/distroless/static-debian12@sha256:d75cdd72874d4790092fcb1b058493ecf6bb5bf2b2b897045b00ff01d91843f2
COPY --from=backend /out/server /server
COPY --from=frontend /src/dist/lyingcircles/browser /static
COPY --from=backend /data /data
COPY LICENSE THIRD-PARTY-NOTICES.txt /licenses/
COPY --from=frontend /src/dist/lyingcircles/3rdpartylicenses.txt /licenses/
ENV STATIC_DIR=/static
VOLUME /data
# The server asks itself, see cmd/server: the image has no other program.
HEALTHCHECK --interval=30s --timeout=10s --start-period=1m --retries=3 CMD ["/server", "health"]
ENTRYPOINT ["/server"]
