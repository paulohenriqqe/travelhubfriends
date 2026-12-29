/* Shared pieces of every screen: dates, places, suggestions, messages, the change of page and the big map. */
const state = {
  activeView: "dashboard",
  lists: { tags: [], artists: [], companions: [] },
  formPlanTags: [], formPlanArtists: [], formPlanCompanions: [], formPlanCities: [], currentPlanDraftItinerary: null,
  countries: [], ibgeUFs: [],
  map: null, mapLayer: null, mapDetail: "states", mapPlace: "", mapBrazil: false, mapProblem: false, geoData: null
};

/* ---- Words and dates. Every date here is "2026-08-30" ---- */
const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, letter => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[letter]);
const plural = (count, one, many) => `${count} ${count === 1 ? one : many}`;
const daysText = count => plural(count, "dia", "dias");
const andList = names => new Intl.ListFormat("pt-BR").format(names);
const byName = (a, b) => a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base", numeric: true });
/* What has no date yet comes first, then the most recent. */
const newestFirst = (a, b) => (b.startDate || "9").localeCompare(a.startDate || "9");
const dayMonth = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const formatDateShort = iso => iso ? `${dayMonth(iso)}/${iso.slice(0, 4)}` : "Sem data";
function formatDateRange(start, end) {
  if (!start) return "Datas a definir";
  if (!end || end === start) return formatDateShort(start);
  return `${start.slice(0, 4) === end.slice(0, 4) ? dayMonth(start) : formatDateShort(start)} a ${formatDateShort(end)}`;
}
function longDay(iso) {
  const text = iso ? new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long" }).format(new Date(`${iso}T00:00Z`)) : "Sem data";
  return text[0].toUpperCase() + text.slice(1);
}

/* ---- Places ---- */
const isBrazilCountry = country => countryIso(country) === "BR";
/* "Madrid, Madrid, Espanha" says the same thing twice. */
const placeLabel = stop => [stop.city, cityKey(stop.region) === cityKey(stop.city) && !isBrazilCountry(stop.country) ? "" : stop.region, isBrazilCountry(stop.country) ? "" : stop.country].filter(Boolean).join(", ");
/* The shared files come with the version in the address, so a new version of the app never uses an old copy. */
async function sharedFile(path) {
  const response = await fetch(`${SHARED}${path}?v=${APP_VERSION}`);
  if (!response.ok) throw Object.assign(new Error(`Falha ao carregar ${path}`), { status: response.status });
  return response.json();
}
async function loadCountries() {
  try {
    const { countries } = await sharedFile("data/places/index.json");
    countries.forEach(country => [country.name, country.displayName].forEach(name => learnCountry(name, country.iso2)));
    state.countries = countries.map(country => ({ iso2: country.iso2, name: country.name, displayName: countryName(country.iso2) }));
    state.ibgeUFs = countries.find(country => country.iso2 === "BR").states.map(uf => ({ sigla: uf.code, nome: uf.name }));
    RouteEditor.render();
    // What was already on the screen gets the full names of the UFs.
    Retro.redraw(); Social.redraw(); renderMapLayer(true);
    if (state.activeView === "trip") Journeys.renderTrip();
  } catch (error) { console.warn(error.message); }
}
const countryCities = new Map();
async function loadCountryCities(iso) {
  if (!countryCities.has(iso)) countryCities.set(iso, sharedFile(`data/places/${iso}.json`));
  try { return await countryCities.get(iso); } catch { countryCities.delete(iso); return null; }
}

/* ---- Suggestions of tags, artists and people, kept on this device ---- */
function setList(key, names) {
  state.lists[key] = TravelHubModel.list(names).sort((a, b) => a.localeCompare(b, "pt-BR"));
  Cache.write("lists", state.lists);
}
const addToList = (key, ...names) => setList(key, [...state.lists[key], ...names]);
const removeFromList = (key, name) => setList(key, state.lists[key].filter(item => cityKey(item) !== cityKey(name)));

function initializeTravelHub() {
  Object.assign(state.lists, Cache.read("lists"));
  document.querySelectorAll("[data-view]").forEach(button => button.addEventListener("click", () => button.dataset.view === "retro" ? Retro.open() : switchView(button.dataset.view)));
  document.querySelectorAll("[data-mode]").forEach(button => button.addEventListener("click", () => { setMapLevel(button.dataset.mode); renderMapLayer(); }));
  document.addEventListener("click", event => {
    const tab = event.target.closest("[data-tab]")?.dataset.tab;
    if (tab) Journeys.tab(tab);
    const go = event.target.closest("[data-go]")?.dataset.go, place = event.target.closest("#map-rank [data-place]")?.dataset.place;
    if (go === "back") Pages.back(); else if (go === "places") clearPlace(); else if (go) switchView(go);
    if (place) choosePlace(place);
  });
  Social.drawAvatar();
  Install.draw();
  Journeys.install();
  loadCountries();
  Journeys.load();
  Social.watch();
  Pages.start();
}

let toastTimer = null;
function showToast(message, tone = "info", title, action) {
  const toast = document.getElementById("app-toast");
  if (!toast) return;
  const meta = {
    success: { icon: "circle-check", title: title || "Salvo" },
    error: { icon: "info", title: title || "Atenção" },
    info: { icon: "info", title: title || "Atualização" }
  }[tone] || { icon: "info", title: title || "Atualização" };

  toast.className = `app-toast ${tone}`;
  toast.innerHTML = `
    <i data-lucide="${meta.icon}"></i>
    <div>
      <strong>${escapeHtml(meta.title)}</strong>
      <span>${escapeHtml(message)}</span>
    </div>
    ${action ? `<button type="button" class="toast-action">${escapeHtml(action.label)}</button>` : tone === "error" ? '<button type="button" class="toast-action" aria-label="Fechar aviso"><i data-lucide="x"></i></button>' : ""}
  `;
  toast.querySelector(".toast-action")?.addEventListener("click", () => { toast.classList.remove("show"); action?.run(); });
  refreshIcons();
  if (toastTimer) window.clearTimeout(toastTimer);
  requestAnimationFrame(() => toast.classList.add("show"));
  // An error stays until it is read.
  if (tone !== "error") toastTimer = window.setTimeout(() => toast.classList.remove("show"), action ? 8000 : 4000);
}

function switchView(view) {
  if (view === "editor") { Journeys.open(); return; }
  if (Journeys.isEditing() && view !== "journey-editor" && !Journeys.closeEditor()) return;
  if (state.activeView !== "journey-editor") Pages.leave();
  state.activeView = view;
  document.querySelectorAll(".view").forEach(element => element.classList.toggle("active", element.id === `view-${view}`));
  document.querySelectorAll(".nav-item").forEach(button => {
    const active = button.dataset.view === view;
    button.classList.toggle("active", active);
    if (active) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
  });
  document.querySelector(".content").scrollTop = 0;
  document.body.classList.toggle("journey-editor-open", view === "journey-editor");
  document.body.classList.toggle("trip-open", view === "trip");
  Pages.arrive(view, view === "trip" ? Journeys.current() : ["profile", "person", "notices"].includes(view) ? Social.viewId(view) : view === "retro" ? Retro.current() : "");
  document.getElementById("account-button").classList.toggle("active", view === "profile" || view === "person");
  document.getElementById("notices-button").classList.toggle("active", view === "notices");
  Account.refresh(20000);
  if (view === "calendar") Calendar.open();
  if (view === "map") {
    MapLook.open();
    setTimeout(() => { if (state.activeView === "map") openMap(); }, 240);
  }
}

/* ---- The big map ---- */
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const rgb = color => color[0] === "#" ? [1, 3, 5].map(at => parseInt(color.slice(at, at + 2), 16)) : color.match(/\d+/g).map(Number);
const mixColors = (from, to, part) => `rgb(${rgb(from).map((value, at) => Math.round(value + (rgb(to)[at] - value) * part)).join(", ")})`;
/* Green is where you have been, orange is where you are going. The colours are the ones of app.css, read again when the day turns into night. */
const MAP_COLORS = {};
function readMapColors() {
  const css = getComputedStyle(document.documentElement), names = { land: "ground", around: "around", border: "border", shore: "shore", shoreNear: "shore-near", few: "few", many: "been", planned: "going", line: "edge", selected: "ink", hover: "lit", hoverPlanned: "lit-going", touch: "touch", outline: "faint" };
  Object.entries(names).forEach(([name, value]) => { MAP_COLORS[name] = css.getPropertyValue(`--${value}`).trim(); });
}
if (typeof document !== "undefined") {
  readMapColors();
  document.addEventListener("thf:theme", () => { readMapColors(); MapLook.repaint(); renderMapLayer(true); if (Journeys.ready()) renderHome(); });
}
/* What was not chosen steps back into the ground. */
const quietColor = color => mixColors(color, MAP_COLORS.land, .65);
const getIntensityColor = (value, max) => mixColors(MAP_COLORS.few, MAP_COLORS.many, clamp(value / max, 0, 1) ** .6);

/* One level at a time: the buttons, the map and the list beside it always agree. */
function setMapLevel(level) {
  state.mapDetail = level;
  state.mapBrazil = false;
  state.mapPlace = "";
  document.querySelectorAll("[data-mode]").forEach(item => {
    const active = item.dataset.mode === level;
    item.classList.toggle("active", active);
    item.setAttribute("aria-pressed", String(active));
  });
}
function choosePlace(key) {
  state.mapPlace = key;
  // A city is a small dot: the map goes to it.
  renderMapLayer(state.mapDetail !== "cities");
  MapLook.chosen();
}
function clearPlace() {
  if (!state.mapPlace) return;
  state.mapPlace = "";
  renderMapLayer(state.mapDetail !== "cities");
}

let mapFiles = null;
function loadMapFiles() {
  mapFiles ??= Promise.all([sharedFile("geo/world-countries.geojson"), sharedFile("geo/brazil-states.geojson")])
    .then(([world, brazil]) => { state.geoData = { countries: world, states: brazil }; state.mapProblem = false; })
    .catch(() => { mapFiles = null; state.mapProblem = true; })
    .then(() => renderMapLayer());
}
/* The same place has the same key in the moments and in the drawing. */
const countryKey = country => countryIso(country) || cityKey(country);
const shapeKey = ({ properties: { sigla, iso2, name } }) => sigla || (/^[A-Z]{2}$/.test(iso2) ? iso2 : iso2 === "CN-TW" ? "TW" : cityKey(name));

/* Everywhere a moment has been or will be, in the three levels of the map. Passing through counts as having been there,
   but never adds to the moments of a place. */
function buildPlaces() {
  const places = { countries: new Map(), states: new Map(), cities: new Map() };
  Journeys.records().filter(journey => journey.status !== "cancelada").sort(newestFirst).forEach(journey => journey.locations.forEach(stop => {
    const add = (level, key, label) => {
      if (!places[level].has(key)) places[level].set(key, { key, label, lat: null, lng: null, stays: new Set(), passes: new Set(), plans: new Set(), days: 0 });
      const item = places[level].get(key);
      if (item.lat === null) Object.assign(item, { lat: stop.lat, lng: stop.lng });
      if (journey.status === "planejada") { item.plans.add(journey); return; }
      (stop.connection ? item.passes : item.stays).add(journey);
      item.days += TravelHubModel.destinationDays(journey, stop) || 0;
    };
    add("countries", countryKey(stop.country), stop.country);
    if (isBrazilCountry(stop.country)) add("states", stop.region, stop.region);
    add("cities", `${countryKey(stop.country)}|${cityKey(stop.region)}|${cityKey(stop.city)}`, placeLabel(stop));
  }));
  // A whole trip in one country has all its days there, even when nobody said the days of each city.
  places.countries.forEach(item => { item.days = [...new Set([...item.stays, ...item.passes])].reduce((sum, journey) => sum + (journey.locations.every(stop => countryKey(stop.country) === item.key) ? TravelHubModel.travelDays(journey) : journey.locations.filter(stop => countryKey(stop.country) === item.key).reduce((days, stop) => days + (TravelHubModel.destinationDays(journey, stop) || 0), 0)), 0); });
  Object.values(places).forEach(level => level.forEach(item => {
    item.connection = !item.stays.size && item.passes.size > 0;
    item.trips = [...(item.stays.size ? item.stays : item.passes)]; item.plans = [...item.plans];
  }));
  return places;
}

/* The world has no end sideways; above and below there is only sea. In UFs the map stays around Brazil. */
function limitMap() {
  const map = state.map, brazil = L.latLngBounds([-34, -74], [5.5, -34.5]), states = state.mapDetail === "states";
  // Straight on the options: the setters start an animation that would swallow the framing that comes next.
  map.options.minZoom = 0;
  const room = MapLook.framing(), free = map.getSize().y - room.top - room.bottom;
  // Dragging past the poles or away from Brazil slides back.
  state.mapReach = states ? [[-34, 6], [-75, -34]] : [[-62, 76], [-Infinity, Infinity]];
  map.options.minZoom = states ? map.getBoundsZoom(brazil, false, L.point(room.left + room.right, room.top + room.bottom)) : Math.max(0.75, Math.floor(Math.log2(Math.max(free, 200) / 190) * 4) / 4);
  map.fire("zoomlevelschange");
}
function updateMapViewport(points) {
  if (!state.map || !points.length) return;
  const fit = () => {
    // The page may have changed before the second framing.
    if (!state.map.getContainer().offsetWidth) return;
    const bounds = L.latLngBounds(points.map(point => [point.lat, point.lng]));
    if (bounds.isValid()) {
      state.map.invalidateSize();
      limitMap();
      const room = MapLook.framing();
      const pins = state.mapDetail === "cities" ? 26 : 0;
      state.mapFitted = { points, size: state.map.getSize() };
      // The whole of what was visited always fits, and one world is enough to fill the width.
      if (state.mapDetail !== "states") {
        state.map.options.minZoom = 0;
        const whole = state.map.getBoundsZoom(bounds, false, L.point(room.left + room.right + pins * 2, room.top + room.bottom + pins));
        state.map.options.minZoom = Math.max(0.5, Math.min(whole, Math.floor(Math.log2(state.map.getSize().x / 256) * 4) / 4));
        state.map.fire("zoomlevelschange");
      }
      state.map.fitBounds(bounds, { animate: false, maxZoom: 6, paddingTopLeft: [room.left + pins, room.top + pins], paddingBottomRight: [room.right + pins, room.bottom] });
    }
  };
  fit();
  clearTimeout(state.mapFitTimer);
  state.mapFitTimer = setTimeout(fit, 120);
}

function openMap() {
  if (!window.L) return;
  if (!state.geoData) loadMapFiles();
  if (state.map) state.map.invalidateSize(); else createMap();
  renderMapLayer();
}
function createMap() {
  state.map = L.map("map", {
    zoomControl: false, minZoom: 1, zoomSnap: 0.25, worldCopyJump: true, inertia: false, scrollWheelZoom: true, wheelPxPerZoomLevel: 120,
    renderer: L.canvas({ padding: 0.5 }), attributionControl: true }).setView([-15.5, -52], 3);
  state.map.attributionControl.setPrefix("Leaflet");
  state.map.createPane("coveragePane");
  state.map.createPane("cityPane");
  state.map.createPane("labelPane").style.zIndex = 620;
  state.map.getPane("coveragePane").style.zIndex = 420;
  state.map.getPane("cityPane").style.zIndex = 600;
  // Names always read above the pins.
  state.map.getPane("tooltipPane").style.zIndex = 700;
  // Draws one more screen around the visible one, so dragging never shows an empty side.
  state.mapRenderer = L.svg({ pane: "coveragePane", padding: 1 });
  L.control.zoom({ position: "bottomright", zoomInTitle: "Aproximar", zoomOutTitle: "Afastar" }).addTo(state.map);
  const scale = L.control({ position: "bottomleft" });
  scale.onAdd = () => Object.assign(document.createElement("div"), { id: "map-scale", className: "map-scale" });
  scale.addTo(state.map);
  state.map.on("click", () => {
    clearPlace();
  });
  // One label at a time, and none after the pointer leaves the map.
  let shownLabel = null;
  const hideLabel = () => { if (shownLabel) state.map.closeTooltip(shownLabel); shownLabel = null; };
  state.map.on("tooltipopen", event => { if (shownLabel !== event.tooltip) hideLabel(); shownLabel = event.tooltip; });
  state.map.on("movestart", hideLabel);
  state.map.getContainer().addEventListener("mouseleave", hideLabel);
  // Only the city markers change with the zoom; the countries stay as they are.
  let compact = state.map.getZoom() <= 3;
  state.map.on("zoomend", () => {
    const next = state.map.getZoom() <= 3;
    if (next !== compact && state.mapDetail === "cities") renderMapLayer(true);
    compact = next;
  });
  state.map.on("dragend", () => {
    const room = MapLook.framing(), seen = L.point(state.map.getSize().x / 2, (room.top + state.map.getSize().y - room.bottom) / 2), at = state.map.containerPointToLatLng(seen);
    const [[south, north], [west, east]] = state.mapReach, home = [clamp(at.lat, south, north), clamp(at.lng, west, east)];
    if (home[0] !== at.lat || home[1] !== at.lng) state.map.panBy(state.map.latLngToContainerPoint(home).subtract(seen));
  });
  state.map.on("moveend", () => MapLook.arrange(state.map));
  // Another size is another screen: frame again.
  state.map.on("resize", () => {
    const { points, size } = state.mapFitted || {}, now = state.map.getSize();
    // The bar of the phone's browser comes and goes: only a real change counts.
    if (points && now.x && (Math.abs(now.x - size.x) > 24 || Math.abs(now.y - size.y) > 130)) { state.mapFitted.size = now; MapLook.open(); updateMapViewport(points); }
  });
  MapLook.ground(state.map);
}

/* Where you are going is a star of four points. Over a city already visited it stands on the corner, so the number is still read. */
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1Q13.9 10.1 23 12 13.9 13.9 12 23 10.1 13.9 1 12 10.1 10.1 12 1Z"/></svg>';
function createStarIcon(corner) {
  const size = (state.map?.getZoom?.() || 4) <= 3 ? 22 : 30, shift = corner ? size * .45 : 0;
  return L.divIcon({ className: "atlas-marker-icon plan", html: STAR, iconSize: [size, size], iconAnchor: [size / 2 - shift, size / 2 + shift] });
}
/* The largest piece of a place: its middle, where the name sits, and its corners. */
function middleOf(feature) {
  const { type, coordinates } = feature.geometry; let best = 0, middle = null;
  (type === "Polygon" ? [coordinates] : coordinates).forEach(([ring]) => {
    let area = 0, x = 0, y = 0;
    ring.forEach(([a, b], index) => { const [c, d] = ring[(index + 1) % ring.length], cross = a * d - c * b; area += cross; x += (a + c) * cross; y += (b + d) * cross; });
    if (Math.abs(area) > best) { best = Math.abs(area); middle = { lat: y / (3 * area), lng: x / (3 * area), ring }; }
  });
  const lngs = middle.ring.map(point => point[0]), lats = middle.ring.map(point => point[1]);
  return { lat: middle.lat, lng: middle.lng, corners: [{ lat: Math.min(...lats), lng: Math.min(...lngs) }, { lat: Math.max(...lats), lng: Math.max(...lngs) }] };
}
/* The shades of green, with how many moments each one means. */
function mapScaleMarkup(max) {
  const middle = Math.round((1 + max) / 2), steps = [0, .1, .25, .5, .75, 1].map(step => `${getIntensityColor(1 + (max - 1) * step, max)} ${step * 100}%`);
  const ticks = max > 1 ? [...new Set([max, middle, 1])] : [];
  const scale = ticks.length ? `<b>Momentos</b><div class="scale"><i style="background:linear-gradient(to top, ${steps.join(", ")})"></i><ol>${ticks.map(tick => `<li style="bottom:${(tick - 1) / (max - 1) * 100}%">${tick}</li>`).join("")}</ol></div>` : '<span><i class="many"></i>Já fui</span>';
  return `${scale}<span><i class="planned"></i>Vou</span>`;
}
function createDotIcon(label, connection, weight, max) {
  const compact = state.map.getZoom() <= 3, part = weight / max;
  const size = weight < 2 ? compact ? 12 : 16 : Math.round(compact ? 14 + part * 10 : 24 + part * 14);
  return L.divIcon({ className: `atlas-marker-icon city${connection ? " via" : ""}${compact ? " compact" : ""}`, html: `<span class="atlas-marker-dot">${label}</span>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] });
}
const placeCount = item => !item ? "" : [item.connection ? "só conexão" : item.trips.length ? plural(item.trips.length, "momento", "momentos") : "", item.plans.length ? plural(item.plans.length, "planejado", "planejados") : ""].filter(Boolean).map(text => `<br>${text}`).join("");
const mostTrips = items => Math.max(...[...items.values()].map(item => item.trips.length), 1);

function renderMapLayer(keepView = false) {
  const { map, mapDetail: level, mapPlace: chosen } = state;
  // Hidden, the map has no size, and framing it would break it. Opening the page draws it again.
  if (!map || state.activeView !== "map") return;
  state.mapLayer?.remove();
  MapLook.level(map);
  const shown = state.mapLayer = L.layerGroup(), ground = L.layerGroup(), dots = L.layerGroup(), stars = L.layerGroup();
  const places = buildPlaces(), max = mostTrips(places[level]), cityMode = level === "cities", names = [], frame = [];
  const byTurn = turn => ({ smoothFactor: .5, coordsToLatLng: ([lng, lat]) => L.latLng(lat, lng + turn), renderer: state.mapRenderer, pane: "coveragePane" });

  /* Countries or UFs. They have colours only in their own level; under the cities they are plain ground. */
  function drawShapes(kind, turn) {
    const own = kind === level, layer = L.geoJSON(state.geoData[kind], { ...byTurn(turn),
      style(feature) {
        const key = shapeKey(feature), item = own && places[kind].get(key), selected = own && key === chosen;
        const fill = !item ? MAP_COLORS.land : item.trips.length ? getIntensityColor(item.trips.length, max) : MAP_COLORS.planned;
        return { color: selected ? MAP_COLORS.selected : item ? MAP_COLORS.line : MAP_COLORS.border, weight: selected ? 2 : 1, fillColor: item && chosen && !selected ? quietColor(fill) : fill, fillOpacity: 1, opacity: 1 };
      },
      onEachFeature(feature, shape) {
        const key = shapeKey(feature), item = places[kind].get(key), label = kind === "states" ? stateName(key) : countryName(key) || TERRITORIES[feature.properties.name] || feature.properties.name;
        const paint = on => on ? shape.setStyle({ fillColor: !own || !item ? MAP_COLORS.touch : item.trips.length ? MAP_COLORS.hover : MAP_COLORS.hoverPlanned }) : layer.resetStyle(shape);
        shape.bindTooltip(`<b>${escapeHtml(label)}</b>${placeCount(item)}`, { sticky: true });
        shape.on("mouseover", () => { paint(true); if (own) MapLook.light(key); });
        shape.on("mouseout", () => { paint(false); if (own) MapLook.light(); });
        if (!own) return;
        if (kind === "states") frame.push(shape.getBounds().getSouthWest(), shape.getBounds().getNorthEast());
        if (!item) return;
        shape.on("click", event => { L.DomEvent.stopPropagation(event); choosePlace(key); });
        if (turn) return;
        const middle = middleOf(feature), weight = item.trips.length;
        names.push({ key, name: kind === "states" ? key : label, count: item.connection ? "" : weight, soon: !weight, paint, weight, ...middle });
        // The main land of a country fits; far islands and Alaska do not pull the map.
        if (kind === "countries") frame.push(...middle.corners);
      }
    }).addTo(ground);
  }
  function drawCities(turn) {
    places.cities.forEach((item, key) => {
      if (item.lat === null) return;
      const been = item.trips.length, name = item.label.split(",")[0], options = { pane: "cityPane", title: item.label, opacity: chosen && chosen !== key ? 0.35 : 1 };
      const put = (icon, more, choose, group) => L.marker([item.lat, item.lng + turn], { ...options, ...more, icon }).bindTooltip(`<b>${escapeHtml(item.label)}</b>${more.text}`)
        .on("click", choose).on("mouseover", () => MapLook.light(key)).on("mouseout", () => MapLook.light()).addTo(group);
      const choose = () => !been && item.plans.length === 1 ? Journeys.detail(item.plans[0].id) : choosePlace(key);
      let dot, r = 11;
      if (been) {
        const icon = createDotIcon(been > 1 && !item.connection ? been : "", item.connection, been, max);
        r = icon.options.iconSize[0] / 2;
        dot = put(icon, { zIndexOffset: -20 * r, text: `<br>${item.connection ? "só conexão" : plural(been, "momento", "momentos")}` }, choose, dots);
      }
      if (item.plans.length) put(createStarIcon(been), { text: `<br>${escapeHtml(item.plans.map(plan => plan.name).join(", "))}` }, choose, stars);
      if (turn) return;
      frame.push(item);
      names.push({ key, name, count: "", going: !been, weight: been || 1, r, dot, choose, lat: item.lat, lng: item.lng });
    });
  }
  function draw(turn) {
    if (state.geoData && level !== "states") drawShapes("countries", turn);
    if (state.geoData && cityMode) L.geoJSON(state.geoData.countries.features.filter(feature => shapeKey(feature) === "BR"), { ...byTurn(turn), style: { color: MAP_COLORS.outline, weight: 1.6, fillOpacity: 0, opacity: 1 } }).addTo(ground);
    if (state.geoData && level !== "countries") drawShapes("states", turn);
    if (cityMode) drawCities(turn);
  }
  draw(0);
  [ground, dots, stars].forEach(layer => layer.addTo(shown));
  shown.addTo(map);
  // The same world once more on each side, so it never ends. It comes after the first paint, to open fast.
  if (level !== "states") setTimeout(() => { if (state.mapLayer === shown) { draw(-360); draw(360); } }, 120);

  renderCoverageSidebar(places);
  // UFs and countries have a scale over the map; cities have their symbols under it.
  const legend = document.getElementById("map-legend"), scale = document.getElementById("map-scale"), problem = document.getElementById("map-side-copy");
  legend.hidden = !cityMode;
  scale.hidden = cityMode;
  if (cityMode) legend.innerHTML = `<span><i class="many round"></i>Já fui</span>${[...places.cities.values()].some(city => city.connection) ? '<span><i class="via"></i>Só conexão</span>' : ""}<span class="star">${STAR}Vou</span>`;
  else scale.innerHTML = mapScaleMarkup(max);
  problem.hidden = !state.mapProblem;
  problem.textContent = state.mapProblem ? "Parte do mapa não carregou." : "";

  MapLook.names(map, names.sort((a, b) => (b.key === chosen) - (a.key === chosen) || b.weight - a.weight).map(item => ({ r: 0, open: () => choosePlace(item.key), ...item, chosen: item.key === chosen })));
  MapLook.light();
  const city = cityMode && places.cities.get(chosen);
  if (!keepView) updateMapViewport(city?.lat != null ? [city] : state.mapBrazil ? [{ lat: 5.3, lng: -74 }, { lat: -33.8, lng: -34.8 }] : frame);
}
