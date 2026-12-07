// The photo wall (Plates): hover a photo to preview its country's card; click to keep it open.
// The card sits just across the middle line, and the other half of the wall fades (see style.css).
// Click the same photo, anywhere outside the card, or press Esc to close a kept card.
// "Our plate" on a card opens the large photo. Each photo has its date on the right and its
// team's name on the left; the names are added here once the data is in.

import { countLabel } from "./data.js";
import { plural } from "./shared.js";

const cluster = document.querySelector(".cluster");
const card = document.querySelector(".card");
const veil = document.querySelector(".veil");
const viewer = document.querySelector(".viewer");   // the large photo
const CLOSE_DELAY = 250;   // ms before a card closes, so the mouse can move from the photo onto the card
let pinned = null;    // the photo whose card was clicked open
let current = null;   // the photo the card is showing
let timer;            // waits CLOSE_DELAY before closing
let teamOf = new Map();   // code -> team; empty until views.js hands over the data

// views.js calls this once the data is in; until then hovering a photo shows nothing
export function setPlatesData(teams) {
  teamOf = new Map(teams.map(team => [team.code, team]));
  addTeamNames();
}

// each dated photo gets its team's name in the column left of it (its date is in the column right
// of it), taken from the data so it reads the same as the card. The photo's place is set in
// style.css; the name takes the same row and the column before it.
function addTeamNames() {
  document.querySelectorAll(".cluster > [data-code] + time").forEach(time => {
    const photo = time.previousElementSibling;
    const team = teamOf.get(photo.dataset.code);
    if (!team) return;   // a code the CSV doesn't have
    const at = getComputedStyle(photo);
    const name = document.createElement("span");
    name.className = "team";
    name.textContent = team.name;
    name.style.setProperty("--c", Number(at.getPropertyValue("--c")) - 1);
    name.style.setProperty("--y", at.getPropertyValue("--y"));
    photo.before(name);
  });
}

// a team's card: its places (see data.js), with ours already last; the place we ate at gets
// an "Our plate" button if there is a photo
function cardHTML(team, hasPhoto) {
  const n = team.places.length;
  const count = n ? plural(n, "place", "places", countLabel(n)) : "No places found";
  const item = p => p.ours && hasPhoto
    ? `<li class="ours">${p.name}<span>${p.loc}</span><button class="view-photo" type="button">Our plate</button></li>`
    : `<li${p.ours ? ' class="ours"' : ""}>${p.name}<span>${p.loc}</span></li>`;
  return `
    <h2>${team.flag} ${team.name}</h2>
    <p class="dish">${team.dish}</p>
    ${team.regional ? `<p class="cuisine">Regional cuisine: ${team.regional}</p>` : ""}
    <ul>${team.places.map(item).join("")}</ul>
    <p class="count"><span>${count}</span></p>`;
}

function show(item) {
  const team = teamOf.get(item.dataset.code);
  if (!team) return;   // the data is still loading
  clearTimeout(timer);
  if (current) current.classList.remove("is-active");
  current = item;
  item.classList.add("is-active");
  card.innerHTML = cardHTML(team, item.tagName === "IMG");
  card.classList.toggle("pinned", pinned === item);
  cluster.dataset.active = item.classList.contains("left") ? "left" : "right";
  card.hidden = veil.hidden = false;
}

function hide() {
  if (pinned) return;
  if (current) current.classList.remove("is-active");
  current = null;
  delete cluster.dataset.active;
  card.hidden = veil.hidden = true;
}

const hideSoon = () => { timer = setTimeout(hide, CLOSE_DELAY); };

function unpin() {
  pinned = null;
  hide();
}

function openViewer(item) {
  const img = viewer.querySelector("img");
  img.src = item.getAttribute("src").replace("/thumbs/", "/web/");   // the 1400px copy
  img.alt = item.alt;
  viewer.showModal();
}

// ---------- events ----------

document.querySelectorAll(".cluster [data-code]").forEach(item => {
  item.addEventListener("mouseenter", () => { if (!pinned) show(item); });
  item.addEventListener("mouseleave", hideSoon);
  item.addEventListener("click", event => {
    event.stopPropagation();
    if (pinned === item) return unpin();
    pinned = item;
    show(item);
  });
});

card.addEventListener("mouseenter", () => clearTimeout(timer));
card.addEventListener("mouseleave", hideSoon);
card.addEventListener("click", event => {
  event.stopPropagation();   // selecting text keeps it open
  if (event.target.closest(".view-photo")) openViewer(current);
});

document.addEventListener("click", () => {
  if (!getSelection().isCollapsed) return;   // finishing a text selection past the card's edge
  unpin();
});
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && !viewer.open) unpin();   // with the photo open, Esc only closes the photo
});

// scrolling on to Charts or back up to Home closes the card: once the photo wall no longer
// reaches the middle band of the screen: the screen less 40% at the top and 40% at the bottom
// (works for the tall phone grid too)
new IntersectionObserver(([entry]) => {
  if (!entry.isIntersecting) unpin();
}, { rootMargin: "-40% 0px -40% 0px" }).observe(cluster);

// the large photo: click anywhere (or press Esc, which <dialog> handles) to close
viewer.addEventListener("click", event => {
  event.stopPropagation();
  viewer.close();
});
