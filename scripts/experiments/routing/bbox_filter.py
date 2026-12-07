"""Keep CSV rows (edges.csv / points.csv) whose first coordinate is inside a bbox.

Usage: bbox_filter.py <in.csv> <out.csv> <min_lon> <min_lat> <max_lon> <max_lat> <edges|points>
"""
import csv
import sys

csv.field_size_limit(sys.maxsize)
src, dst, kind = sys.argv[1], sys.argv[2], sys.argv[7]
x0, y0, x1, y1 = map(float, sys.argv[3:7])
n = 0
with open(src, newline="") as f, open(dst, "w", newline="") as g:
    w = csv.writer(g)
    for row in csv.reader(f):
        if kind == "edges":
            lon, lat = map(float, row[7][len("LINESTRING("):].split(",", 1)[0].split())
        else:
            lon, lat = float(row[3]), float(row[4])
        if x0 <= lon <= x1 and y0 <= lat <= y1:
            w.writerow(row)
            n += 1
print(n)
