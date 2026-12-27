/* Mapa (Leaflet + OpenStreetMap), busca de endereço e link para o Google Maps. */
import { TILE_URL, GEOCODER_URL } from '../config.js';
import { esc } from './util.js';
import { icon } from './icons.js';

const CREDIT = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

function base(node, options) {
  const map = L.map(node, { ...options, zoomControl: false });
  L.control.zoom({ position: 'topright', zoomInTitle: 'Aproximar', zoomOutTitle: 'Afastar' }).addTo(map);
  // Crédito do mapa à esquerda, onde nenhum botão cobre. Ele é obrigatório.
  map.attributionControl.setPosition('bottomleft');
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: CREDIT }).addTo(map);
  return map;
}
const pin = (category, label = '') => L.divIcon({ className: '', iconSize: [34, 34], iconAnchor: [17, 34], popupAnchor: [0, -32], html: `<span class="pin" title="${esc(label)}">${icon(category)}</span>` });

/* Mapa da viagem, com um pino por item que tem lugar. */
let current = null, frame = null;
export function tripMap(node, items, onEdit) {
  current?.remove(); current = null; frame = null;
  const places = items.filter(item => item.lat !== null);
  if (!window.L || !places.length) return;
  current = base(node, { scrollWheelZoom: false });
  for (const item of places) {
    const popup = document.createElement('div');
    popup.className = 'popup';
    popup.innerHTML = `<strong>${esc(item.title)}</strong><span>${esc([item.address, item.city].filter(Boolean).join(', '))}</span><a href="${mapsLink(item)}" target="_blank" rel="noopener">Abrir no Google Maps</a>`;
    if (onEdit) {
      const edit = document.createElement('button');
      edit.type = 'button'; edit.className = 'link'; edit.textContent = 'Editar';
      edit.onclick = () => onEdit(item.id);
      popup.append(edit);
    }
    L.marker([item.lat, item.lng], { icon: pin(item.category, item.title), alt: item.title }).addTo(current).bindPopup(popup);
  }
  frame = places.map(item => [item.lat, item.lng]);
  current.setView(frame[0], 12);
  refreshMap();
}
/* No celular o mapa nasce numa aba escondida, sem tamanho: só dá para enquadrar os pinos quando ele aparece. */
export function refreshMap() {
  if (!current?.getContainer().offsetWidth) return;
  current.invalidateSize();
  if (frame) { current.fitBounds(frame, { padding: [40, 40], maxZoom: 14 }); frame = null; }
}

/* Mapa pequeno do formulário: tocar põe o pino no lugar exato. */
export function pickerMap(node, point, onPick) {
  const map = base(node, { scrollWheelZoom: false }).setView(point || [-15.8, -47.9], point ? 15 : 3);
  let marker = null;
  const put = ([lat, lng], zoom) => {
    marker ? marker.setLatLng([lat, lng]) : marker = L.marker([lat, lng], { icon: pin('lugar', 'Lugar escolhido'), draggable: true }).addTo(map).on('dragend', () => { const at = marker.getLatLng().wrap(); onPick([at.lat, at.lng]); });
    if (zoom) map.setView([lat, lng], zoom);
  };
  if (point) put(point);
  map.on('click', event => { const at = event.latlng.wrap(); put([at.lat, at.lng]); onPick([at.lat, at.lng]); });
  return { put, remove: () => map.remove() };
}

/* Busca de endereço no Nominatim (OpenStreetMap). Regras de uso: no máximo 1 busca por segundo
   somando todas as pessoas do app, só quando alguém toca no botão (nunca a cada letra) e guardando
   o resultado, que aqui fica salvo no item. https://operations.osmfoundation.org/policies/nominatim/ */
const found = new Map();
let last = 0;
export async function findPlace(text) {
  const query = text.trim(), key = query.toLowerCase();
  if (found.has(key)) return found.get(key);
  const wait = last + 1100 - Date.now();
  last = Math.max(Date.now(), last + 1100);
  if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
  const response = await fetch(`${GEOCODER_URL}?${new URLSearchParams({ q: query, format: 'jsonv2', limit: '5', 'accept-language': 'pt-BR' })}`);
  if (!response.ok) throw new Error('geocoder');
  const places = (await response.json()).map(place => ({ label: place.display_name, point: [Number(place.lat), Number(place.lon)] }));
  found.set(key, places);
  return places;
}

/* Link comum do Google Maps: abre o app no celular, sem chave e sem cota.
   O endereço escrito vem primeiro, porque mostra o nome do lugar; sem ele, vai o ponto do mapa. */
export function mapsLink(item) {
  const text = [item.address, item.city].filter(Boolean).join(', ');
  const query = item.address ? text : item.lat !== null ? `${item.lat},${item.lng}` : [item.title, item.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
