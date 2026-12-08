// Hex map: every DC neighborhood or MD/VA town is one equal hexagon, placed roughly where it is.
// A place with one address goes to its own tile; a chain goes to one of its locations
// (one_of_the_locations in the CSV) and gets a small dot.

import * as d3 from "d3";
import {
  CONFS, STATE_NAMES, ANY_CONF, drawMarks, colorByConf, fadeIn, withTip, placeTip, writeLines,
  drawLegend, keyMark, KEY_SIZE, KEY_R,
} from "./shared.js";

// [x, y] on the grid: x grows east, y grows south. "far" tiles are much further out than the grid shows.
const TILES = {
  // Maryland
  "MD|Hagerstown":   [1, -3, "far"],
  "MD|Gaithersburg": [3, -3],
  "MD|Olney":        [5, -3],
  "MD|Columbia":     [8, -3],
  "MD|Laurel":       [10, -3],
  "MD|Rockville":    [3, -2],
  "MD|Beltsville":   [10, -2],
  "MD|Bethesda":     [4, -1],
  "MD|Silver Spring": [7, -1],
  "MD|College Park": [9, -1],
  "MD|Riverdale":    [10, -1],
  "MD|Chevy Chase":  [5, 0],
  "MD|Hyattsville":  [9, 0],
  "MD|Annapolis":    [11, 2, "far"],
  // DC
  "DC|Petworth":     [7, 0],
  "DC|Glover Park":  [4, 1],
  "DC|Adams Morgan": [6, 1],
  "DC|U Street Corridor": [7, 1],
  "DC|The Palisades": [3, 2],
  "DC|Georgetown":   [4, 2],
  "DC|West End":     [5, 2],
  "DC|Dupont Circle": [6, 2],
  "DC|Logan Circle": [7, 2],
  "DC|NoMa":         [8, 2],
  "DC|Foggy Bottom": [5, 3],
  "DC|Downtown":     [6, 3],
  "DC|Mount Vernon Square": [7, 3],
  "DC|H Street Corridor": [9, 3],
  "DC|Penn Quarter": [7, 4],
  "DC|Judiciary Square": [8, 4],
  "DC|Capitol Hill": [9, 4],
  "DC|Southwest":    [7, 5],
  // Virginia
  "VA|Lovettsville": [0, 0, "far"],
  "VA|Leesburg":     [0, 1],
  "VA|Sterling":     [1, 1],
  "VA|McLean":       [2, 1],
  "VA|Vienna":       [1, 2],
  "VA|Tysons":       [2, 2],
  "VA|Centreville":  [0, 3],
  "VA|Fairfax":      [1, 3],
  "VA|Falls Church": [3, 3],
  "VA|Arlington":    [4, 3],
  "VA|Annandale":    [3, 4],
  "VA|Springfield":  [3, 5],
  "VA|Alexandria":   [5, 5],
  "VA|Woodbridge":   [3, 6],
  "VA|Front Royal":  [0, 6, "far"],
};
// state abbreviations written into empty cells inside each state's cluster:
// MD left of Silver Spring, DC left of Adams Morgan, VA between Fairfax and Falls Church
const REGIONS = [["MD", 6, -1], ["DC", 5, 1], ["VA", 2, 3]];
const STATE_FILL = { DC: "#ffffff", MD: "#f4f2ed", VA: "#eef1f1" };
const CONF_ORDER = CONFS.map(([conf]) => conf);   // AFC, CAF, CONCACAF, CONMEBOL, OFC, UEFA
const FAR_DASH = "3 3";   // the dashed outline of a "far" tile: 3px of line, 3px of gap

// which tile a location belongs to:
// "Washington, DC (Downtown)" -> DC / Downtown;  "Rockville, MD" -> MD / Rockville;
// "Roaming · based in Columbia, MD" -> MD / Columbia (a food truck, placed at its base).
// Anything else ("Multiple locations · …", farmers markets) has no single spot: null.
function spotOf(loc) {
  let m = loc.match(/^Washington, DC \((.+)\)$/);
  if (m) return { state: "DC", name: m[1] };
  m = loc.match(/^(?:Roaming · based in )?(.+), (MD|VA)$/);
  if (m) return { state: m[2], name: m[1] };
  return null;
}

// the six corners of a pointy-top hexagon of a given size (center to corner), around (cx, cy):
// one every 60°, starting from the top (-90°)
const hexPoints = (size, cx = 0, cy = 0) => d3.range(6).map(k => {
  const a = Math.PI / 180 * (60 * k - 90);
  return [cx + size * Math.cos(a), cy + size * Math.sin(a)];
});

// the entrance: the flags fade in tile by tile, and one after another within a tile
const TILE_DELAY = 12;   // ms before the next tile starts
const FLAG_DELAY = 30;   // ms before the next flag in a tile
const MAP_FADE = 300;    // ms each flag takes to fade in

// what a flag's tooltip says about where it is; a chain lists one location and the states it is in
const whereOf = d => (d.oneOf ? `One of the locations: ${d.oneOf}<br>All locations: ${d.area}` : d.loc);

export function drawMap(places) {
  const fig = d3.select("#hexmap");
  fig.selectAll("*").remove();

  // one dot per place, at its own spot or, for a chain, at one of its locations (one_of_the_locations in the CSV)
  const dots = places.map(p => {
    const spot = spotOf(p.loc) || (p.oneOf && spotOf(p.oneOf));
    return spot && { ...p, key: `${spot.state}|${spot.name}` };
  }).filter(Boolean);
  const missing = [...new Set(dots.map(d => d.key))].filter(k => !TILES[k]);
  if (missing.length) console.warn("map.js: no tile position for", missing);   // add them to TILES

  const xs = Object.values(TILES).map(t => t[0]), ys = Object.values(TILES).map(t => t[1]);
  const x0 = d3.min(xs), y0 = d3.min(ys);
  const cols = d3.max(xs) - x0 + 1, rows = d3.max(ys) - y0 + 1;
  const busiest = d3.max(d3.rollup(dots, v => v.length, d => d.key).values());

  // Pointy-top hexagons, like the panels of a ball. Every other row sits half a hexagon to the right.
  // size = center to corner. Hexagons fill the width (up to 1240px); on a phone they keep a usable
  // size (at least 50) and the map scrolls sideways.
  const avail = Math.min(fig.node().clientWidth, 1240);
  const r = 7;               // a flag's ring
  const step = 2 * r + 2;    // from one flag to the next: a ring and a 2px gap
  const lineH = 12;          // a line of a tile's name (the names are 12px)
  const nameGap = 4;         // between the name and the flags
  const tileGap = 2;         // each hexagon is drawn this much smaller than its cell, so tiles don't touch
  let size = Math.max(50, avail / (Math.sqrt(3) * (cols + 0.5)));
  // the box inside a hexagon that holds the name and the flags: 82% of the hexagon's width, and as
  // tall as a box that wide can be while its corners stay inside the hexagon's slanted sides
  const inner = sz => {
    const w = 0.82 * Math.sqrt(3) * sz;
    return { w, h: 2 * (sz - w / 2 / Math.sqrt(3)) };
  };
  // grow until the busiest hexagon fits a two-line name and all its flags
  while (true) {
    const box = inner(size), perRow = Math.floor(box.w / step);
    if (2 * lineH + nameGap + Math.ceil(busiest / perRow) * step <= box.h) break;
    size += 1;
  }
  // a hexagon is sqrt(3) * size wide; rows are 1.5 * size apart, and the last row adds its full height
  const hexW = Math.sqrt(3) * size, box = inner(size), perRow = Math.floor(box.w / step);
  const width = (cols + 0.5) * hexW, height = (rows - 1) * 1.5 * size + 2 * size;
  const odd = y => ((y % 2) + 2) % 2 === 1;   // also for a negative row (in JS, -3 % 2 is -1)
  const center = ([x, y]) => [(x - x0) * hexW + (odd(y) ? hexW : hexW / 2), (y - y0) * 1.5 * size + size];

  // role="img": a screen reader reads this label as the whole map, instead of every tile and flag
  const svg = fig.append("svg")
    .attr("width", width).attr("height", height)
    .attr("viewBox", [0, 0, width, height])
    .attr("role", "img")
    .attr("aria-label", "Hex map of the DC area. Each hexagon is a DC neighborhood or a town in Maryland or Virginia, "
      + "placed roughly where it is, with one flag for each place.");

  svg.append("g").selectAll("text").data(REGIONS).join("text")
    .attr("class", "map-region")
    .attr("transform", ([, x, y]) => `translate(${center([x, y])})`)
    .attr("text-anchor", "middle").attr("dy", "0.35em")   // centered on the cell, like a flag in its ring
    .text(([label]) => label);

  const byKey = d3.group(dots, d => d.key);
  const tiles = svg.append("g").selectAll("g").data(Object.entries(TILES)).join("g")
    .attr("transform", ([, [x, y]]) => `translate(${center([x, y])})`);
  tiles.append("polygon")
    .attr("class", "map-tile")
    .attr("points", hexPoints(size - tileGap).join(" "))
    .attr("fill", ([key]) => STATE_FILL[key.split("|")[0]])
    .attr("stroke-dasharray", ([, [, , far]]) => (far ? FAR_DASH : null));

  // each tile's name and flags, measured and placed one tile at a time
  tiles.each(function ([key], ti) {
    const tile = d3.select(this);
    const name = key.split("|")[1];

    // the name, on two lines when one line doesn't fit the hexagon
    const label = tile.append("text").attr("class", "map-name").attr("text-anchor", "middle").text(name);
    const widthOf = s => (label.text(s), label.node().getComputedTextLength());   // measured in pixels
    const words = name.split(" ");
    let lines = [name];
    if (words.length > 1 && widthOf(name) > box.w) {
      // break where the wider of the two lines is narrowest
      const half = d3.minIndex(d3.range(1, words.length),
        k => Math.max(widthOf(words.slice(0, k).join(" ")), widthOf(words.slice(k).join(" ")))) + 1;
      lines = [words.slice(0, half).join(" "), words.slice(half).join(" ")];
    }
    // still too wide (a long single word, or a narrow phone hexagon): shrink just this name to fit
    const widest = d3.max(lines, widthOf);
    if (widest > box.w) {
      const fs = parseFloat(getComputedStyle(label.node()).fontSize);
      label.style("font-size", `${fs * box.w / widest}px`);
    }

    // flags, in centered rows under the name: grouped by confederation in the order of Sort them out,
    // so each color sits together; within one, the team with more places here first, then by code
    const ds = (byKey.get(key) || []).slice();
    const perTeam = d3.rollup(ds, v => v.length, d => d.team.code);
    ds.sort((a, b) => CONF_ORDER.indexOf(a.team.conf) - CONF_ORDER.indexOf(b.team.conf)
      || perTeam.get(b.team.code) - perTeam.get(a.team.code)
      || d3.ascending(a.team.code, b.team.code));
    const flagRows = Math.ceil(ds.length / perRow);
    const top = -(lines.length * lineH + (ds.length ? nameGap + flagRows * step : 0)) / 2;   // name + flags, centered

    // the first line's baseline: one line below the top, 2px up to leave room for letters like g and y
    writeLines(label.text(null).attr("y", top + lineH - 2), lines, lineH);

    const flagX = i => {
      const row = Math.floor(i / perRow), inRow = Math.min(perRow, ds.length - row * perRow);
      return (i % perRow - (inRow - 1) / 2) * step;
    };
    const flagY = i => top + lines.length * lineH + nameGap + r + Math.floor(i / perRow) * step;

    const marks = tile.selectAll("g").data(ds).join("g")
      .attr("transform", (d, i) => `translate(${flagX(i)},${flagY(i)})`);
    drawMarks(marks, r, d => d.team);
    colorByConf(marks);   // the same colors as Sort them out
    withTip(marks, d => placeTip(d, whereOf(d)));
    fadeIn(marks, (d, i) => ti * TILE_DELAY + i * FLAG_DELAY, MAP_FADE);
  });
}

// a small hexagon for the legend, the size of the rings in the other keys
const keyHex = (fill, dash = null) => svg => svg.append("polygon")
  .attr("class", "map-tile")
  .attr("points", hexPoints(KEY_R, KEY_SIZE / 2, KEY_SIZE / 2).join(" "))
  .attr("fill", fill)
  .attr("stroke-dasharray", dash);

export function drawMapLegend() {
  drawLegend("#map-legend", [
    ...["DC", "MD", "VA"].map(state => ({ label: STATE_NAMES[state], draw: keyHex(STATE_FILL[state]) })),
    { label: "Much farther out than it looks", draw: keyHex("#fff", FAR_DASH) },   // white: not one state's fill
    // the ring colors are the confederations, as in Sort them out: that legend already explains them
    { label: "Part of a chain", draw: keyMark({ chain: true, stroke: ANY_CONF }) },
  ]);
}
