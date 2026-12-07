# Routing experiment (phase 1, step 2)

Throwaway prototype that measured graph size and 2-night search time. Results
are in SPEC.md ("Reitityskokeen tulokset"). The production import (step 3)
and search function (step 5) will be rebuilt from this in the same Supabase
project.

The routing graph contains only marked hiking/outdoor routes (Lipas routes +
OSM route=hiking|foot relations) plus connector paths of at most 500 m from
those routes to overnight sites. The full OSM path network is used only while
building, to find the connectors; it is not loaded into the database.

Pipeline (run from repo root, needs `osmium`, `psql` and `.venv` with
pyosmium, shapely, pyproj and networkx):

```bash
# 1. OSM: download, then extract hiking/foot route relations and the path network (+ shelters/parking)
curl -L -o data/osm/finland-latest.osm.pbf https://download.geofabrik.de/europe/finland-latest.osm.pbf
osmium tags-filter data/osm/finland-latest.osm.pbf r/route=hiking,foot -o data/osm/hiking-routes.osm.pbf
osmium tags-filter data/osm/finland-latest.osm.pbf \
  w/highway=path,footway,track,bridleway r/type=route nw/amenity=shelter,parking nw/tourism=wilderness_hut,camp_site \
  -o data/osm/routing-filtered.osm.pbf
.venv/bin/python -I scripts/experiments/routing/extract_edges.py data/osm/routing-filtered.osm.pbf data/osm/out-paths

# 2. Lipas: route lines and overnight sites (WFS, GeoJSON, EPSG:4326)
for L in lipas_4403_kavelyreitti lipas_4404_luontopolku lipas_4405_retkeilyreitti lipas_4406_monikayttoreitti \
         lipas_301_laavu_kota_kammi lipas_302_tupa lipas_202_telttailu_ja_leiriytyminen; do
  curl -sSfL -o data/lipas/$L.geojson \
    "https://lipas.fi/geoserver/lipas/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=lipas:$L&outputFormat=application/json&srsName=EPSG:4326"
done

# 3. Build the graph (CSV + summary.json)
.venv/bin/python -I scripts/experiments/routing/build_marked_graph.py \
  data/osm/hiking-routes.osm.pbf data/lipas data/osm/out-paths data/routing-marked

# 4. Load and create the search function ($DB = DATABASE_URL)
psql "$DB" -f scripts/experiments/routing/schema.sql
psql "$DB" -v edges=data/routing-marked/edges.csv -v points=data/routing-marked/points.csv -f scripts/experiments/routing/load.sql
psql "$DB" -f scripts/experiments/routing/search.sql

# 5. One 2-night loop search near Tampere (timings are printed as NOTICEs)
psql "$DB" -c "select * from routing_experiment.search_routes(23.761, 61.498, 2, 5, 12);"

# 6. Clean up
psql "$DB" -c "drop schema routing_experiment cascade;"
```

Known simplifications: day window on weighted ("effort") distance, loop routes
only, placeholder score, no elevation yet, start points = parkings within
300 m of a route that reach an overnight site through the graph.
