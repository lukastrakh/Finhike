# Routing experiment (phase 1, step 2)

Throwaway prototype that measured graph size and 2-night search time. Results
are in SPEC.md ("Reitityskokeen tulokset"). The production import (step 3)
and the search function (step 5) will be rebuilt from this on the routing VPS.

Pipeline (run from repo root, needs `osmium`, `psql` and `.venv` with pyosmium):

```bash
# 1. Download and filter (paths + roads + hiking relations + shelters/parking)
curl -L -o data/osm/finland-latest.osm.pbf https://download.geofabrik.de/europe/finland-latest.osm.pbf
osmium tags-filter data/osm/finland-latest.osm.pbf \
  w/highway=path,footway,track,bridleway,unclassified,residential,tertiary,living_street,secondary,primary,secondary_link,primary_link,tertiary_link,cycleway,pedestrian,steps \
  r/type=route nw/amenity=shelter,parking nw/tourism=wilderness_hut,camp_site -o data/osm/routing-filtered-c.osm.pbf

# 2. Split ways into junction-to-junction edges (CSV)
.venv/bin/python -I scripts/experiments/routing/extract_edges.py data/osm/routing-filtered-c.osm.pbf data/osm/out-c \
  --highways path,footway,track,bridleway,unclassified,residential,tertiary,living_street,secondary,primary,secondary_link,primary_link,tertiary_link,cycleway,pedestrian,steps

# 3. Optional regional cut (Tampere region used in the experiment)
.venv/bin/python -I scripts/experiments/routing/bbox_filter.py data/osm/out-c/edges.csv data/osm/out-c/edges-tre.csv 22.55 60.90 24.97 62.10 edges
.venv/bin/python -I scripts/experiments/routing/bbox_filter.py data/osm/out-c/points.csv data/osm/out-c/points-tre.csv 22.55 60.90 24.97 62.10 points

# 4. Load, prune islands, create search function ($DB = target Postgres URL)
psql "$DB" -f scripts/experiments/routing/schema.sql
psql "$DB" -v edges=data/osm/out-c/edges-tre.csv -v points=data/osm/out-c/points-tre.csv -f scripts/experiments/routing/load.sql
psql "$DB" -v min_vertices=200 -f scripts/experiments/routing/prune.sql
psql "$DB" -f scripts/experiments/routing/search.sql

# 5. One 2-night loop search near Tampere (timings are printed as NOTICEs)
psql "$DB" -c "begin; select * from routing_experiment.search_routes(23.7610, 61.4978); commit;"
```

Known simplifications: day window on weighted ("effort") distance, loop routes
only, placeholder score, no elevation yet, start points = parkings with an
overnight site within one day's distance.
