FROM golang:1.26-alpine AS build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/api ./cmd/api
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/migrate ./cmd/migrate

# Image finale alpine (et non distroless) : le preDeployCommand Railway
# (/app/migrate) passe par un shell, et ca-certificates est requis pour les
# appels HTTPS sortants (Open-Meteo, IGN, Overpass, OIDC Apple/Google).
FROM alpine:3.20
RUN apk add --no-cache ca-certificates
COPY --from=build /out/api /app/api
COPY --from=build /out/migrate /app/migrate
EXPOSE 8080
ENTRYPOINT ["/app/api"]
