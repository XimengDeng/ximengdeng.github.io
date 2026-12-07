// What charts.js and map.js (and plates.js, for plural) have in common: the names and looks of the
// data's categories, the mark every chart draws for a team or a place, legends, the tooltip,
// the entrance animation, and plural().
// Fixed looks (the ring's white fill, its black line, the grey of a team with no wins) are in
// style.css; only colors that depend on the data (a confederation's color) are set here.

import * as d3 from "d3";

// ---------- categories ----------

export const CONFS = [
  ["AFC", "Asia"], ["CAF", "Africa"], ["CONCACAF", "N. & Central America"],
  ["CONMEBOL", "South America"], ["OFC", "Oceania"], ["UEFA", "Europe"],
];
export const CONF_COLOR = {
  AFC: "#d9a441", CAF: "#c0415e", CONCACAF: "#5b7fa6",
  CONMEBOL: "#6f9a6a", OFC: "#9a8fc0", UEFA: "#4a4845",
};
export const ANY_CONF = "#8d8c88";   // grey: a ring that stands for any confederation (the chain key)
// ring style by kind of place: solid = a fixed spot, dashed = a truck on the move,
// dotted = nothing found (barely there); grey and faded = no wins (style.css, .no-wins).
// dash is an SVG stroke-dasharray: "4 3" = 4px of line, 3px of gap; null = a solid line
export const TYPE_RING = {
  fixed:         { label: "Restaurant or fixed spot", dash: null },
  roaming_truck: { label: "Roaming food truck", dash: "4 3" },
  none_found:    { label: "Won a game, but we found no place", dash: "1 3" },
  none:          { label: "No wins", dash: null },
};
export const STATE_NAMES = { DC: "DC", MD: "Maryland", VA: "Virginia", multi: "More than one state" };

// ---------- small helpers ----------

// below this width (px) a chart uses its phone layout; the same breakpoint as style.css
export const PHONE_WIDTH = 600;

export const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

// "1 draw", "3 draws", "0 losses"; shown replaces the number, as in "7+ places"
export const plural = (n, one, many = one + "s", shown = n) => `${shown} ${n === 1 ? one : many}`;

// SVG text doesn't wrap, so each line of a <text> is a <tspan> that goes back to x = 0 and down a line.
// linesOf: the lines (a list, or a function of the text's data). Returns the tspans, to style them.
export const writeLines = (texts, linesOf, lineHeight = "1.2em") => texts
  .selectAll("tspan").data(linesOf).join("tspan")
  .attr("x", 0)
  .attr("dy", (d, i) => (i ? lineHeight : 0))
  .text(d => d);

// ---------- the mark: a ring with a flag ----------

const FLAG_SCALE = 1.15;   // the flag's font size, as a share of the ring's radius: it fills the ring
const CHAIN_DOT_R = 2.5;   // the small black dot on the ring of a place that is part of a chain
const ON_RING = 0.72;      // about cos 45°: the chain dot sits on the ring, up and to the right

// Draws a mark in each <g> of marks: a ring of radius r with the team's flag in it, and the chain dot
// for a place that is part of a chain. teamOf(d) gives the team (a team is its own team).
export function drawMarks(marks, r, teamOf = d => d) {
  marks.classed("mark", true).classed("no-wins", d => teamOf(d).type === "none");
  marks.append("circle")
    .attr("class", "ring")
    .attr("r", r)
    .attr("stroke-dasharray", d => TYPE_RING[teamOf(d).type].dash);
  marks.append("text")
    .attr("class", "flag")
    .attr("text-anchor", "middle")
    .attr("dy", "0.35em")   // from the text's baseline down to about its middle, so it is centered
    .attr("font-size", r * FLAG_SCALE)
    .text(d => teamOf(d).flag);
  chainDot(marks.filter(d => d.chain), r);
}

// A place's ring in its team's confederation color: Sort them out and the map both do this,
// so a color means the same thing in both. (The beeswarm keeps black rings.)
export const colorByConf = marks => marks.select(".ring").style("stroke", d => CONF_COLOR[d.team.conf]);

const chainDot = (marks, r) => marks.append("circle")
  .attr("class", "chain-dot")
  .attr("cx", r * ON_RING).attr("cy", -r * ON_RING).attr("r", CHAIN_DOT_R);

// The entrance: each mark fades in after delayOf(d, i) ms, taking duration ms.
// Skipped for a reader who asked their system for less motion.
export function fadeIn(marks, delayOf, duration) {
  if (reduceMotion) return;
  marks.attr("opacity", 0)
    .transition().delay(delayOf).duration(duration)
    .attr("opacity", 1);
}

// ---------- legends ----------

export const KEY_SIZE = 16;   // each key's drawing is a 16 x 16 px square
export const KEY_R = 6.5;     // a ring (or hexagon) in a key: room for its line and the chain dot in the square

// One <span> per key in the legend: a small drawing, then its label. draw(svg) makes the drawing.
export function drawLegend(selector, keys) {
  const key = d3.select(selector).selectAll("span.key").data(keys).join("span").attr("class", "key");
  key.append("svg")
    .attr("width", KEY_SIZE).attr("height", KEY_SIZE)
    .each(function (k) { k.draw(d3.select(this)); });
  key.append("span").text(k => k.label);
}

// The drawing for a key that looks like a chart's mark: a ring (no flag) and maybe the chain dot.
// stroke: a ring color set by the data, as in the chart it explains.
export const keyMark = ({ dash = null, noWins = false, chain = false, stroke = null } = {}) => svg => {
  const mark = svg.append("g")
    .attr("transform", `translate(${KEY_SIZE / 2},${KEY_SIZE / 2})`)
    .classed("no-wins", noWins);
  mark.append("circle")
    .attr("class", "ring")
    .attr("r", KEY_R)
    .attr("stroke-dasharray", dash)
    .style("stroke", stroke);
  if (chain) chainDot(mark, KEY_R);
};

// the keys for the confederation colors, used by the Sort them out legend and the map legend
export const CONF_KEYS = CONFS.map(([conf, label]) =>
  ({ label: `${conf} · ${label}`, draw: keyMark({ stroke: CONF_COLOR[conf] }) }));

// ---------- tooltip ----------

// one box for every chart and the map, placed next to the pointer and kept on screen.
// Hover a mark to preview its box; click to keep it open where it is, so its text can be
// selected (on a phone a tap keeps it open). The same mark, a click outside the box, Esc,
// or scrolling closes a kept box. The same as the photo wall's card (plates.js).
const tip = d3.select(".tip");
const TIP_GAP = 14;      // from the pointer to the box
const TIP_MARGIN = 8;    // the least room left between the box and the window's right edge
let shown = null;        // the mark whose box is showing
let pinned = null;       // the mark whose box was clicked open

function showTip(event, html) {
  shown = event.currentTarget;
  tip.html(html).attr("hidden", null);
  const box = tip.node().getBoundingClientRect();
  const x = Math.min(event.clientX + TIP_GAP, innerWidth - box.width - TIP_MARGIN);
  const below = event.clientY + TIP_GAP + box.height <= innerHeight;   // else it goes above the pointer
  const y = below ? event.clientY + TIP_GAP : event.clientY - box.height - TIP_GAP;
  tip.style("left", `${x}px`).style("top", `${y}px`);
}
export function hideTip() {
  shown = pinned = null;
  tip.attr("hidden", true).classed("pinned", false);
}

// the tooltip of each mark: htmlOf(d)
export const withTip = (marks, htmlOf) => marks
  .on("mouseenter", (event, d) => { if (!pinned) showTip(event, htmlOf(d)); })
  .on("mouseleave", () => { if (!pinned) hideTip(); })
  .on("click", (event, d) => {
    const mark = event.currentTarget;
    if (pinned === mark) return hideTip();
    if (shown !== mark) showTip(event, htmlOf(d));   // another mark while one is kept: it moves there
    pinned = mark;
    tip.classed("pinned", true);
  });

// a place's tooltip: its name, its team, and where it is (its address, unless where says more)
export const placeTip = (place, where = place.loc) =>
  `<b>${place.name}</b>${place.team.flag} ${place.team.name}<br><span>${where}</span>`;

// a click outside the box closes it, unless it finishes a text selection past the box's edge;
// Esc closes it, and it doesn't follow you down the page
document.addEventListener("click", event => {
  if (event.target.closest(".mark, .tip") || !getSelection().isCollapsed) return;
  hideTip();
});
document.addEventListener("keydown", event => { if (event.key === "Escape") hideTip(); });
addEventListener("scroll", hideTip, { passive: true });
