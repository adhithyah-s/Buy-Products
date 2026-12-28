"""Generate the city list from GeoNames cities500.zip and admin1CodesASCII.txt.
Download both inputs from https://download.geonames.org/export/dump/ to outputs/
under the filenames listed below. GeoNames data is licensed under CC BY 4.0.
"""
import json
from pathlib import Path
from zipfile import ZipFile

states = {}
for line in Path("outputs/geonames-admin1.txt").read_text(encoding="utf-8").splitlines():
    code, name, *_ = line.split("\t")
    if code.startswith("IN."):
        states[code[3:]] = name

cities = []
with ZipFile("outputs/geonames-cities500.zip") as archive:
    for line in archive.open("cities500.txt"):
        fields = line.decode("utf-8").split("\t")
        if fields[8] != "IN":
            continue
        city, region = fields[2], states[fields[10]]
        cities.append((int(fields[14]), [city, region, float(fields[5]), float(fields[4])]))

data = {
    "attribution": "Indian places from GeoNames (https://www.geonames.org/), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Filtered, sorted and simplified.",
    "places": [row for _, row in sorted(cities, reverse=True)]
}
Path("public/route-cities.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(len(cities), "Indian places")
