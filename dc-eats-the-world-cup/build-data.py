# Makes countries.json from the CSV: one entry per country with its dish and places.
# index.html loads it with fetch() (see data.js).
# Run from this folder after the CSV changes:  python3 build-data.py
# It checks the CSV first and lists anything that looks wrong, row by row.
import csv, datetime, json, os, re

CSV = "data.csv"   # kept in this folder, so the whole folder moves as one
# For a chain: the one location it shows up at on the map. "main_location" is the column's old name, still read.
ONE_OF = "one_of_the_locations"


def one_of(r):
    return r.get(ONE_OF, r.get("main_location", ""))

# how a location is written
DC_SPOT = re.compile(r"^Washington, DC \((.+)\)$")                        # Washington, DC (Downtown)
TOWN = re.compile(r"^(?:Roaming · based in )?([^,]+), (MD|VA)$")         # Rockville, MD / Roaming · based in Columbia, MD
MULTI = re.compile(r"^Multiple (?:locations|farmers markets) · ((?:DC|MD|VA)(?:/(?:DC|MD|VA))*)$")


def spot_of(loc):
    """(state, name) for a single place, or None."""
    m = DC_SPOT.match(loc)
    if m:
        return "DC", m.group(1)
    m = TOWN.match(loc)
    return (m.group(2), m.group(1)) if m else None


def area_of(r):
    """DC / MD / VA, or several joined by "/". Read from the location when the area column is empty."""
    if r["area"]:
        return r["area"]
    found = [s for s in ("DC", "MD", "VA") if re.search(rf"\b{s}\b", r["location"])]
    return "/".join(found)


def check(rows):
    """Everything that looks wrong, as (row number in the spreadsheet, message)."""
    problems = []
    tiles = set(re.findall(r'"((?:DC|MD|VA)\|[^"]+)":', open("map.js", encoding="utf-8").read()))
    first = {}   # each country's first row, to compare its other rows with
    seen = set()

    for n, r in enumerate(rows, start=2):   # row 1 is the header
        say = lambda msg: problems.append((n, f'{r["code"]} {r["place_name"] or r["name"]}: {msg}'))

        # the same country should say the same thing on every row
        f = first.setdefault(r["code"], r)
        for col in ("name", "flag", "confederation", "dateQualification", "sortOrder", "type", "dish", "photo"):
            if r[col] != f[col]:
                say(f'{col} is "{r[col]}" here but "{f[col]}" on its first row')

        try:
            datetime.date.fromisoformat(r["dateQualification"])
        except ValueError:
            say(f'dateQualification "{r["dateQualification"]}" should look like 2023-02-14')
        if not r["sortOrder"].isdigit():
            say(f'sortOrder "{r["sortOrder"]}" should be a whole number')
        if r["type"] not in ("fixed", "roaming_truck", "none_found", ""):
            say(f'type "{r["type"]}" should be fixed, roaming_truck, none_found, or empty')
        # none_found: won a game, we looked, found nothing. Such a team lists no place;
        # every other team that won lists one place per row.
        if r["type"] == "none_found" and r["place_name"]:
            say("a none_found team should list no places")
        if r["type"] in ("fixed", "roaming_truck") and not r["place_name"]:
            say(f'a {r["type"]} team needs a place_name on every row')
        # draws and losses: only for a team that won no game (the chart shows "No wins · 3 draws, 0 losses")
        if r["wonMatch"] == "FALSE":
            if not (r["draws"].isdigit() and r["losses"].isdigit()):
                say(f'a team with no wins needs draws and losses as whole numbers (got "{r["draws"]}", "{r["losses"]}")')
            elif int(r["draws"]) + int(r["losses"]) < 3:
                say(f'draws + losses is {int(r["draws"]) + int(r["losses"])}, but every team played at least 3 games')
        elif r["draws"] or r["losses"]:
            say("draws and losses are only filled in for a team with no wins")
        if (r["wonMatch"] == "FALSE") != (r["type"] == ""):
            say("a team that didn't win should have an empty type, and every other team a type")

        # photo paths are relative to this folder, so they keep working wherever the folder goes
        if r["photo"] and not os.path.exists(r["photo"]):
            say(f'photo "{r["photo"]}" isn\'t in this folder')
        if f is r and not r["photo"] and os.path.exists(f'images/web/{r["code"].lower()}.jpg'):
            say(f'there is a photo at images/web/{r["code"].lower()}.jpg but the photo column is empty')

        if r.get("our_plate", "") not in ("", "yes"):
            say(f'our_plate "{r["our_plate"]}" should be yes or empty')
        if r.get("our_plate") == "yes" and not r["place_name"]:
            say("our_plate is yes on a row with no place")

        for col, v in r.items():
            if v != v.strip() or "  " in v:
                say(f"extra spaces in {col}")

        if not r["place_name"]:
            continue
        if (r["code"], r["place_name"]) in seen:
            say("listed twice for the same team")
        seen.add((r["code"], r["place_name"]))

        loc, area, chain, main = r["location"], r["area"], r["chain"], one_of(r)
        spot, multi = spot_of(loc), MULTI.match(loc)
        if not spot and not multi:
            say(f'location "{loc}" should be "Washington, DC (Neighborhood)", "Town, MD", or "Multiple locations · DC/VA"')
        elif spot:
            if area != spot[0]:
                say(f'area should be {spot[0]} for "{loc}" (it is "{area}")')
            # one address in the DMV: independent (empty), or a brand with just this one spot here
            if chain not in ("", "brand", "dmv_brand"):
                say(f'chain "{chain}" with one address should be empty, brand or dmv_brand (local means several DMV spots)')
            if main:
                say(f"a place with one address should leave {ONE_OF} empty")
            if f"{spot[0]}|{spot[1]}" not in tiles:
                say(f'"{spot[1]}" has no hexagon on the map yet; add it to TILES in map.js')
        else:
            states = multi.group(1)
            if area != states:
                say(f'area should be {states} for "{loc}" (it is "{area}")')
            if chain not in ("local", "dmv_brand", "brand"):
                say(f'chain "{chain}" should be local, dmv_brand or brand')
            mspot = spot_of(main)
            if not mspot:
                say(f'{ONE_OF} "{main}" should be one place, like "Arlington, VA"')
            elif mspot[0] not in states.split("/"):
                say(f'{ONE_OF} "{main}" is outside {states}')
            elif f"{mspot[0]}|{mspot[1]}" not in tiles:
                say(f'"{mspot[1]}" has no hexagon on the map yet; add it to TILES in map.js')
    marks = {}
    for r in rows:
        marks.setdefault(r["code"], [r["photo"], 0])[1] += r.get("our_plate") == "yes"
    for code, (photo, n) in marks.items():
        if photo and n != 1:
            problems.append((0, f"{code}: has a photo, so our_plate should be yes on exactly one of its places (it is on {n})"))
        if not photo and n:
            problems.append((0, f"{code}: no photo yet, so no place should have our_plate"))
    return problems


with open(CSV, encoding="utf-8") as f:
    rows = list(csv.DictReader(f))

data = {}
for r in rows:
    c = data.setdefault(r["code"], {
        "name": r["name"], "flag": r["flag"], "dish": r["dish"],
        "conf": r["confederation"],
        "type": r["type"] or "none",          # "none": didn't win a game, so we didn't look
        "regional": r["regional"],            # the wider cuisine it belongs to, e.g. "Ottoman Balkan"
        # a team with no wins: [draws, losses] over all its games; null for the others
        "record": [int(r["draws"]), int(r["losses"])] if r["draws"].isdigit() and r["losses"].isdigit() else None,
        "places": [],
    })
    if r["place_name"]:
        # name, location, area, chain ("local" / "brand" / ""), one of the locations (where a chain sits on the map),
        # our plate (true for the place the photo was taken at)
        c["places"].append([r["place_name"], r["location"], area_of(r), r["chain"], one_of(r), r.get("our_plate") == "yes"])

# the place our photo is from goes last in each list, so every card and tooltip shows the same order
for c in data.values():
    c["places"].sort(key=lambda p: p[5])   # a stable sort: the others keep their spreadsheet order

with open("countries.json", "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=1)
print(len(data), "countries,", sum(len(c["places"]) for c in data.values()), "places")

problems = check(rows)
if problems:
    print(f"\n{len(problems)} thing(s) to fix in the CSV (row numbers as in the spreadsheet):")
    for n, msg in problems:
        print(f"  row {n}: {msg}" if n else f"  {msg}")
    print("countries.json was still written; fix these and run again.")
else:
    print("CSV checks passed.")
