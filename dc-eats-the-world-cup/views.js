// The page's starting point (index.html loads only this file; it imports the rest).
// One long page: Home, Plates, Charts, Map and Digestif are sections you scroll through.
// This file loads the data, hands it to the photo wall, draws the charts and the map, plays each
// one's entrance the first time it scrolls into view, redraws them when the window changes width,
// and keeps the nav marking the section you are reading.

import { loadData } from "./data.js";
import { setPlatesData } from "./plates.js";
import { drawChartLegends, drawSwarm, drawRegroup } from "./charts.js";
import { drawMapLegend, drawMap } from "./map.js";

const SECTIONS = ["home", "plates", "charts", "map", "digestif"];

// the nav link of the section that crosses the middle of the screen is the current one
// (rootMargin -50% top and bottom: the screen shrunk to its middle line)
function watchNav() {
  const links = new Map([...document.querySelectorAll("nav a")].map(a => [a.getAttribute("href").slice(1), a]));
  const mark = id => {
    links.forEach((a, key) => {
      if (key === id) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
  };
  const seen = new IntersectionObserver(entries => {
    entries.forEach(e => { if (e.isIntersecting) mark(e.target.id); });
  }, { rootMargin: "-50% 0px -50% 0px" });
  SECTIONS.forEach(id => seen.observe(document.getElementById(id)));
}

// everything is drawn once the data is in, so the page has its full height from the start;
// the first time a chart is 15% on screen it is drawn again, which replays its entrance
function replayOnArrival(draw) {
  const arrive = new IntersectionObserver(entries => {
    entries.forEach(e => {
      if (!e.isIntersecting) return;
      arrive.unobserve(e.target);
      draw[e.target.id]();
    });
  }, { threshold: 0.15 });
  Object.keys(draw).forEach(id => arrive.observe(document.getElementById(id)));
}

// a new window width: draw the charts and the map again to fit, 150ms after the resizing stops
function redrawOnResize(draw) {
  let lastWidth = innerWidth, timer;
  addEventListener("resize", () => {
    if (innerWidth === lastWidth) return;   // phones fire resize on scroll; only redraw on real width changes
    lastWidth = innerWidth;
    clearTimeout(timer);
    timer = setTimeout(() => Object.values(draw).forEach(f => f()), 150);
  });
}

// load the data first; only then draw
async function start() {
  let data;
  try {
    data = await loadData();
  } catch (error) {
    console.error(error);
    document.querySelector(".load-error").hidden = false;
    return;
  }
  const { teams, places } = data;
  setPlatesData(teams);

  // each chart's figure id, and how to draw it
  const draw = {
    swarm: () => drawSwarm(teams),
    regroup: () => drawRegroup(places),
    hexmap: () => drawMap(places),
  };
  drawChartLegends();
  drawMapLegend();
  Object.values(draw).forEach(f => f());
  watchNav();
  replayOnArrival(draw);
  redrawOnResize(draw);

  // a link like index.html#charts: the charts only got their height just now, so go there again
  const target = SECTIONS.includes(location.hash.slice(1)) && document.getElementById(location.hash.slice(1));
  if (target) target.scrollIntoView();
}

start();
