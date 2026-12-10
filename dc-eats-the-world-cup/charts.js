// The two charts on Charts, drawn with D3 from the data that views.js passes in (see data.js):
// 1. Beeswarm: one mark per team, placed by how many places we found.
// 2. Sort them out: one mark per place, flying between piles when you pick a way to sort them.

import * as d3 from "d3";
import { MOST_PLACES, countLabel } from "./data.js";
import {
  CONFS, ANY_CONF, TYPE_RING, STATE_NAMES, PHONE_WIDTH, reduceMotion, plural, writeLines,
  drawMarks, colorByConf, fadeIn, drawLegend, keyMark, CONF_KEYS, withTip, placeTip, hideTip,
} from "./shared.js";

// ---------- legends ----------


export function drawChartLegends() {
  // beeswarm: the four ring styles
  drawLegend("#swarm-legend", Object.entries(TYPE_RING).map(([type, ring]) =>
    ({ label: ring.label, draw: keyMark({ dash: ring.dash, noWins: type === "none" }) })));
  // sort them out: the ring color is the team's confederation; a small black dot means a chain
  drawLegend("#regroup-legend", [
    ...CONF_KEYS,
    { label: "Part of a chain", draw: keyMark({ chain: true, stroke: ANY_CONF }) },
  ]);
}

// ---------- 1. beeswarm ----------

// the columns, left to right: teams that didn't win, teams with no place found, then 1 to 7+ places
const COLUMNS = ["none", "none_found", ...d3.range(1, MOST_PLACES + 1)];
const columnOf = team => (team.type === "none" || team.type === "none_found" ? team.type : team.n);

// a column's heading, as lines; shorter on a phone
function columnHeading(column, phone) {
  if (column === "none") return [phone ? "–" : "No wins"];
  if (column === "none_found") return phone ? ["0"] : ["None", "found"];
  if (column === 1 && !phone) return ["1 place"];
  return [countLabel(column)];
}

// the tooltip of a team: its places, or why there are none
function swarmTip(team) {
  const head = `<b>${team.flag} ${team.name}</b>${team.dish}`;
  if (team.places.length) {
    return `${head}<ul>${team.places.map(p => `<li>${p.name}<span>${p.loc}</span></li>`).join("")}</ul>`;
  }
  const record = team.record
    ? ` · ${plural(team.record[0], "draw")}, ${plural(team.record[1], "loss", "losses")}` : "";
  const regional = team.regional ? `<br>Regional cuisine: ${team.regional}` : "";
  return `${head}${team.dish ? "<br>" : ""}<span>${TYPE_RING[team.type].label}${record}${regional}</span>`;
}

// the entrance: the rows appear one after another, and the marks of a row one after another
const ROW_DELAY = 120;    // ms before the next row starts
const MARK_DELAY = 25;    // ms before the next mark in a row
const SWARM_FADE = 400;   // ms each mark takes to fade in

export function drawSwarm(teams) {
  const fig = d3.select("#swarm");
  fig.selectAll("*").remove();
  const width = fig.node().clientWidth;
  const phone = width < PHONE_WIDTH;
  const r = phone ? 10 : 15;          // a team's ring
  const left = phone ? 128 : 190;     // room for the row names: "CONMEBOL (6)" on a phone, "N. & Central America" on desktop
  const rowGap = phone ? 18 : 26;     // between two rows
  const headingY = 12;                // where the first line of a column heading sits (its baseline)
  const top = 54;                     // where the first row starts: below a two-line heading

  // x: one column per value in COLUMNS, spread over the width; the first and last columns are
  // kept r from the edges, plus 0.3 of the space between two columns
  const x = d3.scalePoint(COLUMNS, [left + r, width - r]).padding(0.3);
  const xOf = team => x(columnOf(team));

  // Lay out each confederation row on its own, then stack the rows. In a row, a force simulation
  // holds each mark on its column (strength 1, the strongest), pulls it gently toward the row's
  // middle (0.08) and keeps marks 1.5px further apart than touching; so the marks of a full column
  // spread up and down around the middle. 240 steps let it settle, all at once and out of sight.
  let rowTop = top;
  const rows = CONFS.map(([conf, label], ri) => {
    const nodes = teams.filter(t => t.conf === conf).map(t => ({ ...t, x: xOf(t), y: 0, ri }));
    d3.forceSimulation(nodes)
      .force("x", d3.forceX(xOf).strength(1))
      .force("y", d3.forceY(0).strength(0.08))
      .force("collide", d3.forceCollide(r + 1.5))
      .stop()
      .tick(240);
    // the simulation centered the row on y = 0; move it down so its top ring touches rowTop
    const [highest, lowest] = d3.extent(nodes, d => d.y);
    const row = { conf, label, nodes, mid: rowTop + r - highest };
    rowTop += lowest - highest + 2 * r + rowGap;
    return row;
  });
  const height = rowTop;

  // role="img": a screen reader reads the label below as the whole chart, instead of every mark.
  // Written to be heard, not read: short sentences, no abbreviations, no brackets.
  const found = teams.filter(t => t.places.length).length;
  const svg = fig.append("svg")
    .attr("width", width).attr("height", height)
    .attr("viewBox", [0, 0, width, height])
    .attr("role", "img")
    .attr("aria-label", `A chart of all ${teams.length} teams, one flag each. Think of it as a table. `
      + "Each row is a confederation, like Europe or Asia. The first column is teams that didn't win a game. "
      + "The second is teams that won, but where we found no place. Then come one, two, up to seven or more places. "
      + `We found at least one place for ${found} teams. `
      + "Europe has the most teams, and the most teams with seven or more places. "
      + "Most Asian teams didn't win a game, six out of nine. "
      + "Oceania had only one team, New Zealand, and it didn't win.");

  // column headings, and a faint guide line from 8px above the first row to 10px from the bottom
  const column = svg.append("g").selectAll("g").data(COLUMNS).join("g")
    .attr("transform", c => `translate(${x(c)},0)`);
  column.append("line").attr("class", "grid").attr("y1", top - 8).attr("y2", height - 10);
  writeLines(column.append("text").attr("class", "axis-label").attr("text-anchor", "middle").attr("y", headingY),
    c => columnHeading(c, phone));

  const row = svg.append("g").selectAll("g").data(rows).join("g")
    .attr("transform", d => `translate(0,${d.mid})`);
  // the confederation and how many of its teams played, as "UEFA (16)", and on desktop what it covers
  // below it in grey. The first line's baseline sits 4px above the row's middle, so the two lines are
  // centered on it; on a phone the one line's baseline sits 5px below it, so the letters (about 10px
  // tall) are centered
  const rowName = d => `${d.conf} (${d.nodes.length})`;
  writeLines(row.append("text").attr("class", "row-label").attr("y", phone ? 5 : -4),
    d => (phone ? [rowName(d)] : [rowName(d), d.label]));

  const marks = row.append("g").selectAll("g").data(d => d.nodes).join("g")
    .attr("transform", d => `translate(${d.x},${d.y})`);
  drawMarks(marks, r);
  withTip(marks, swarmTip);
  fadeIn(marks, (d, i) => d.ri * ROW_DELAY + i * MARK_DELAY, SWARM_FADE);
}

// ---------- 2. sort them out ----------

// how each way of sorting is read out by a screen reader, after "sorted" (see the chart's label in sortBy)
const SORTED = {
  conf: "by confederation", state: "by location", chain: "by whether they are part of a chain", kind: "by kind of place",
};

// Each way of sorting: which pile a place belongs to, the order of the piles, and their names
// (a list of lines, so long names stack instead of running into the next pile).
const CHAIN_NAMES = { none: "Independent", local: "Local chain", dmv_brand: "DMV-born brand", brand: "Big brand" };
const GROUPINGS = {
  conf: {
    of: d => d.team.conf,
    order: CONFS.map(([c]) => c),
    label: k => [k, CONFS.find(([c]) => c === k)[1]],
  },
  state: {
    of: d => (d.area.includes("/") ? "multi" : d.area),
    order: ["DC", "MD", "VA", "multi"],
    label: k => [STATE_NAMES[k]],
  },
  chain: {
    of: d => d.chain || "none",
    order: ["none", "local", "dmv_brand", "brand"],
    label: k => [CHAIN_NAMES[k]],
  },
  kind: {
    of: d => d.team.type,
    order: ["fixed", "roaming_truck"],
    label: k => [TYPE_RING[k].label],
  },
};
let regroupBy = "conf";   // the button that is pressed
let regroup = null;       // the drawn chart: its force simulation, and sortBy() to move the piles

export function drawRegroup(places) {
  if (regroup) regroup.sim.stop();
  const fig = d3.select("#regroup");
  fig.selectAll("*").remove();
  const width = fig.node().clientWidth;
  const phone = width < PHONE_WIDTH;
  const r = phone ? 7 : 9;   // a place's ring
  const gap = 1.2;           // between two touching rings
  const pileGap = 10;        // phone: between a pile and the next pile's name; desktop: below the piles
  const nameGap = 8;         // between a pile and its name and count above it
  const lineHeight = 14;     // about one line of a pile's name

  // one node per place; they all start in a 60px clump around the middle, 200px down,
  // and fly out to their first piles
  const nodes = places.map(p => ({
    ...p,
    x: width / 2 + (Math.random() - 0.5) * 60,
    y: 200 + (Math.random() - 0.5) * 60,
  }));
  // about how big a pile of n rings gets: n rings, each taking a circle of radius r + 1, fill a circle
  // sqrt(n) times as wide; 1.15 times that for the space packing leaves, plus a ring's radius at the edge
  const radiusOf = n => Math.sqrt(n) * (r + 1) * 1.15 + r;

  // where each pile sits for one way of sorting: side by side on desktop, stacked on a phone
  function layoutFor(key) {
    const grouping = GROUPINGS[key];
    const counts = d3.rollup(nodes, v => v.length, grouping.of);
    const piles = grouping.order.filter(k => counts.get(k))
      .map(k => ({ key: k, n: counts.get(k), R: radiusOf(counts.get(k)) }));
    if (phone) {
      const nameRoom = 54;   // above each pile: up to two lines of its name and its count
      let y = 0;
      piles.forEach(p => { p.cx = width / 2; p.cy = y + nameRoom + p.R; y = p.cy + p.R + pileGap; });
      return { piles, height: y };
    }
    const between = (width - d3.sum(piles, p => 2 * p.R)) / (piles.length + 1);   // equal space around the piles
    let x = between;
    piles.forEach(p => { p.cx = x + p.R; x += 2 * p.R + between; });
    return { piles, height: 0 };
  }
  // on desktop every sorting shares one height, so the page doesn't jump when the piles move:
  // the tallest pile, the name and count above it (64px, with the gap below the piles)
  const tallest = d3.max(Object.keys(GROUPINGS), k => d3.max(layoutFor(k).piles, p => p.R));
  const deskHeight = 2 * tallest + 64;
  const startHeight = phone ? layoutFor(regroupBy).height : deskHeight;

  const svg = fig.append("svg")
    .attr("width", width).attr("height", startHeight)
    .attr("viewBox", [0, 0, width, startHeight])
    .attr("role", "img");   // its label is written by sortBy, as the piles change
  const labels = svg.append("g");

  // the ring is the team's confederation color, so every way of sorting still shows the mix of continents
  const marks = svg.append("g").selectAll("g").data(nodes).join("g");
  drawMarks(marks, r, d => d.team);
  colorByConf(marks);
  withTip(marks, placeTip);

  const place = () => marks.attr("transform", d => `translate(${d.x},${d.y})`);
  const sim = d3.forceSimulation(nodes)
    .force("collide", d3.forceCollide(r + gap))
    .on("tick", place)
    .stop();

  // send every node to its spot in its pile; the collide force keeps the circles from overlapping
  function sortBy(key) {
    const { piles, height } = layoutFor(key);
    const h = phone ? height : deskHeight;
    if (phone) svg.attr("height", h).attr("viewBox", [0, 0, width, h]);
    else piles.forEach(p => { p.cy = h - pileGap - tallest; });   // desktop: all piles sit on one baseline
    const { of, label } = GROUPINGS[key];
    // e.g. "121 places to eat, one flag each, sorted by confederation. UEFA 51, CONMEBOL 20, …"
    svg.attr("aria-label", `${nodes.length} places to eat, one flag each, sorted ${SORTED[key]}. `
      + piles.map(p => `${label(p.key)[0]} ${p.n}`).join(", ") + ".");

    // inside each pile, grouped twice: first by confederation (a clump of one ring color), then by
    // country within it (a little clump of the same flag). Circle packing places the clumps,
    // sized by their number of places; the confederation clumps get more room between them
    // (1.4 rings' radius, against 0.6 between two countries).
    const spot = new Map();   // "pile|country" -> {x, y}
    piles.forEach(p => {
      const inPile = nodes.filter(d => of(d) === p.key);
      const tree = d3.rollups(inPile, v => v.length, d => d.team.conf, d => d.team.code)
        .map(([conf, perTeam]) => ({ conf, children: perTeam.map(([code, n]) => ({ code, n })) }));
      const root = d3.pack()
        .size([2 * p.R, 2 * p.R])
        .padding(d => (d.height === 2 ? r * 1.4 : r * 0.6))(
          d3.hierarchy({ children: tree }).sum(d => d.n || 0).sort((a, b) => b.value - a.value));
      root.leaves().forEach(c => spot.set(`${p.key}|${c.data.code}`, { x: p.cx - p.R + c.x, y: p.cy - p.R + c.y }));
    });
    const target = d => spot.get(`${of(d)}|${d.team.code}`);
    // a soft pull (0.15) toward the spot, so the circles flow around each other on the way
    sim.force("x", d3.forceX(d => target(d).x).strength(0.15))
       .force("y", d3.forceY(d => target(d).y).strength(0.15));

    // a name and a count over each pile: the text is raised one line for each line of the name,
    // so the count, the last line, ends just above the pile
    labels.selectAll("*").remove();
    const text = labels.selectAll("text").data(piles).join("text")
      .attr("text-anchor", "middle")
      .attr("transform", p => `translate(${p.cx},${p.cy - p.R - nameGap - label(p.key).length * lineHeight})`);
    writeLines(text, p => [...label(p.key), plural(p.n, "place")])
      .attr("class", (d, i) => (i ? "group-count" : "group-label"));

    if (reduceMotion) {   // jump straight to the new piles: 300 steps run a simulation to its end
      sim.alpha(1);
      for (let i = 0; i < 300; i++) sim.tick();
      place();
    } else {
      sim.alpha(0.9).restart();   // 0.9: nearly a full start, for a lively move
    }
  }

  regroup = { sim, sortBy };
  sortBy(regroupBy);
}

// the sort buttons: wired once, they move the piles without redrawing anything else
d3.selectAll(".regroup-buttons button").on("click", function () {
  regroupBy = this.dataset.by;
  d3.selectAll(".regroup-buttons button").attr("aria-pressed", function () { return this.dataset.by === regroupBy; });
  hideTip();
  if (regroup) regroup.sortBy(regroupBy);
});
