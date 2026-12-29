# PostgreSQL 17 with the PostGIS core extension on the official Debian image, for linux/amd64 and linux/arm64.
#
# The geometry libraries are ordinary Debian packages (tracked by dpkg, so a rebuild picks up their security updates); only the
# PostGIS module and its extension scripts are copied from a build stage. That leaves out raster, SFCGAL, topology, the geocoder
# and the GDAL stack they need (about 200 MB). Runs like the Alpine image it replaces, but as uid/gid 999 instead of 70.
# See docs/irl/BACKEND.md, "PostGIS image".
ARG POSTGRES_IMAGE=postgres:17-bookworm@sha256:b05ed042e6779f57c6a9b67eb475035c254a7ac8b6dfb1280491aa5bd83da3b8

FROM ${POSTGRES_IMAGE} AS postgis
RUN apt-get update \
    && apt-get install -y --no-install-recommends postgresql-17-postgis-3 \
    && mkdir -p /out/usr/lib/postgresql/17/lib /out/usr/share/postgresql/17/extension \
    && cp /usr/lib/postgresql/17/lib/postgis-3.so /out/usr/lib/postgresql/17/lib/ \
    && cp /usr/share/postgresql/17/extension/postgis.control /usr/share/postgresql/17/extension/postgis--*.sql /out/usr/share/postgresql/17/extension/

FROM ${POSTGRES_IMAGE}
RUN apt-get update \
    && apt-get install -y --no-install-recommends libgeos-c1t64 libproj25 libprotobuf-c1 libjson-c5 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=postgis /out/ /
# Fail the build if PostGIS misses a library. New clusters start with JIT off: on a 1 GB server it only costs memory.
RUN if ldd /usr/lib/postgresql/17/lib/postgis-3.so | grep -q 'not found'; then ldd /usr/lib/postgresql/17/lib/postgis-3.so; exit 1; fi \
    && printf '\njit = off\n' >> /usr/share/postgresql/postgresql.conf.sample
