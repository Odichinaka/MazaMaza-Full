# Self-hosted road routing (OSRM) for Maza-Maza: car routes and empty-road times for Rivers State.
# Built from OpenStreetMap data, so there are no API keys, fees or usage limits. Deploy it in Coolify as a
# second application from this repo (base directory: deploy/osrm), then set the app's ROUTING_URL to it.
# Rebuild every month or two to pick up new roads. To cover another area, change BBOX (west,south,east,north).

# 1. Download Nigeria from Geofabrik and cut out the service area (Rivers State and about 10 km around it).
FROM debian:bookworm-slim AS clip
RUN apt-get update \
 && apt-get install -y --no-install-recommends osmium-tool wget ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /data
ARG REGION_URL=https://download.geofabrik.de/africa/nigeria-latest.osm.pbf
ARG BBOX=6.30,4.20,7.70,5.83
RUN wget -q -O region.osm.pbf "$REGION_URL" \
 && osmium extract --strategy=smart -b "$BBOX" region.osm.pbf -o area.osm.pbf \
 && rm region.osm.pbf

# 2. Turn it into a routing graph for cars and serve it on port 5000.
FROM ghcr.io/project-osrm/osrm-backend:v6.0.0
COPY --from=clip /data/area.osm.pbf /data/area.osm.pbf
RUN osrm-extract -p /opt/car.lua /data/area.osm.pbf \
 && osrm-partition /data/area.osrm \
 && osrm-customize /data/area.osrm \
 && rm /data/area.osm.pbf
EXPOSE 5000
CMD ["osrm-routed", "--algorithm", "mld", "--max-table-size", "100", "/data/area.osrm"]
