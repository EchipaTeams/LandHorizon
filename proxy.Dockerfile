# The reverse proxy: Caddy with the rate-limit plugin (caddy-ratelimit), which the stock image lacks.
# The plugin is pinned to a commit, so a rebuild can't pull in different code.
FROM caddy:2.11.9-builder AS build
RUN xcaddy build --with github.com/mholt/caddy-ratelimit@5625512f24f6f59d6f64fb3aafe5eecff0b286db

FROM caddy:2.11.9
COPY --from=build /usr/bin/caddy /usr/bin/caddy
