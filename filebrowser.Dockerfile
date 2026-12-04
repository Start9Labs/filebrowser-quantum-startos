ARG QUANTUM_RUNTIME
FROM ${QUANTUM_RUNTIME} AS runtime

FROM golang:1.27.4-alpine@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS backend
WORKDIR /src
RUN apk add --no-cache gcc musl-dev patch
COPY upstream-project/backend ./backend
COPY patches/*.patch ./patches/
RUN set -eu; for file in patches/*.patch; do patch -p1 --fuzz=0 < "$file"; done
WORKDIR /src/backend
RUN go mod download && go run ./scripts/setup-gofitz-cgo
ENV CGO_ENABLED=1
ARG VERSION
ARG REVISION
RUN go build -tags analytics,mupdf,musl -ldflags="-w -s \
    -X 'github.com/gtsteffaniak/filebrowser/backend/internal/version.Version=${VERSION}' \
    -X 'github.com/gtsteffaniak/filebrowser/backend/internal/version.CommitSHA=${REVISION}'" \
    -o filebrowser .

FROM runtime
COPY --from=backend --chown=1000:1000 /src/backend/filebrowser /home/filebrowser/filebrowser
