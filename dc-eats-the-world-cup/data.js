// Loads the site's data: countries.json, made from the CSV by build-data.py.
// It arrives as JSON through fetch(); views.js waits for it before drawing anything that needs it.
// This is the only file that knows how countries.json is laid out: everything else gets the two
// lists that loadData() returns.

// A team's place count stops here: 7 or more places shows as "7+" (a column of the beeswarm, a card).
export const MOST_PLACES = 7;
export const countLabel = n => (n >= MOST_PLACES ? `${MOST_PLACES}+` : String(n));

// Returns { teams, places }:
//   teams:  one per country: { code, name, flag, dish, conf, type, regional, record, places, n }
//     type:     "fixed", "roaming_truck", "none_found", or "none" (no wins)
//     regional: the wider cuisine, for a team we found no place for ("" otherwise)
//     record:   [draws, losses] for a team with no wins, null otherwise
//     places:   that team's places (below)
//     n:        its number of places, counted up to MOST_PLACES
//   places: every team's places in one list: { name, loc, area, chain, oneOf, ours, team }
//     area:  "DC", "MD", "VA", or several joined by "/" for a chain
//     chain: "" (independent), "local", "dmv_brand" or "brand"
//     oneOf: for a chain, one of its locations (where the map puts it); "" otherwise
//     ours:  true for the place we ate at
//     team:  the team it belongs to
export async function loadData() {
  const response = await fetch("countries.json");
  if (!response.ok) {
    throw new Error(`countries.json answered ${response.status} ${response.statusText}`);
  }
  const countries = await response.json();   // code -> the team, with each place as a list (build-data.py)
  const teams = Object.entries(countries).map(([code, country]) => {
    const team = { code, ...country, n: Math.min(country.places.length, MOST_PLACES) };
    team.places = country.places.map(([name, loc, area, chain, oneOf, ours]) =>
      ({ name, loc, area, chain, oneOf, ours, team }));
    return team;
  });
  return { teams, places: teams.flatMap(team => team.places) };
}
