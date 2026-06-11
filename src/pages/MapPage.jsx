import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PanelLeftClose, PanelLeftOpen, X, RotateCcw } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import EntityForm from '../components/EntityForm.jsx';

const USA_CENTER = [39.8283, -98.5795];

const statusLabels = {
  active: 'На месте',
  in_progress: 'В работе',
  moved_out: 'Съехали',
  not_interesting: 'Не интересны'
};

const typeLabels = {
  apartment: 'Апартамент',
  hotel: 'Отель'
};

const competitorTypeLabels = {
  apartment: 'Апартамент',
  hotel: 'Отель',
  salon: 'Салон'
};

const competitorTypeEmoji = {
  apartment: 'A',
  hotel: 'H',
  salon: 'S'
};

const competitorStatusColors = {
  active: '#ef4444',
  in_progress: '#facc15',
  moved_out: '#22c55e',
  not_interesting: '#a855f7'
};

function getCompetitorStatusColor(status) {
  return competitorStatusColors[status] || '#ef4444';
}

function normalizeCoordinatePair(item) {
  const lat = Number(item?.latitude);
  const lng = Number(item?.longitude);

  // v22: координаты больше не переставляются автоматически.
  // Leaflet ожидает [latitude, longitude], а openrouteservice — [longitude, latitude].
  // Авто-перестановка из v21 могла ошибочно переносить точки далеко от адреса,
  // поэтому теперь используем сохраненные координаты строго как есть.
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

function getLatLng(item) {
  const coords = normalizeCoordinatePair(item);
  return coords ? [coords.lat, coords.lng] : null;
}

function getLngLat(item) {
  const coords = normalizeCoordinatePair(item);
  return coords ? [coords.lng, coords.lat] : null;
}

function hasCoords(item) {
  return Boolean(normalizeCoordinatePair(item));
}

function formatDistance(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (meters < 1000) return `${Math.round(meters)} м`;
  return `${(meters / 1000).toFixed(1)} км`;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} мин`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h} ч ${m} мин`;
}


function getItemLabel(item, kind) {
  const prefix = kind === 'competitor' ? 'Конкурент' : 'Наша локация';
  return `${prefix}: ${item?.name || 'Без названия'}`;
}

function getItemCoords(item) {
  return getLngLat(item);
}

function straightDistanceMeters(a, b) {
  const aCoords = normalizeCoordinatePair(a);
  const bCoords = normalizeCoordinatePair(b);
  if (!aCoords || !bCoords) return Number.POSITIVE_INFINITY;
  const radius = 6371000;
  const lat1 = aCoords.lat * Math.PI / 180;
  const lat2 = bCoords.lat * Math.PI / 180;
  const dLat = (bCoords.lat - aCoords.lat) * Math.PI / 180;
  const dLng = (bCoords.lng - aCoords.lng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * radius * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function findNearestPoint(source, candidates) {
  const valid = candidates.filter(hasCoords);
  if (!valid.length) return null;
  return valid.reduce((best, item) => {
    const distance = straightDistanceMeters(source, item);
    if (!best || distance < best.distance) return { item, distance };
    return best;
  }, null)?.item || null;
}

function markerSizeByZoom(zoom = 12) {
  // v35: безопасная динамика только через iconSize/iconAnchor Leaflet.
  // Никаких CSS margin/transform для контейнера маркера — так точка не плавает после zoom/route.
  const z = Number(zoom) || 12;
  if (z <= 4) return { size: 10, font: 0, border: 2, hideText: true };
  if (z <= 5) return { size: 12, font: 0, border: 2, hideText: true };
  if (z <= 6) return { size: 14, font: 0, border: 2, hideText: true };
  if (z <= 7) return { size: 16, font: 0, border: 2, hideText: true };
  if (z <= 8) return { size: 18, font: 0, border: 2, hideText: true };
  if (z <= 10) return { size: 22, font: 10, border: 3, hideText: false };
  if (z <= 12) return { size: 26, font: 12, border: 3, hideText: false };
  if (z <= 14) return { size: 30, font: 14, border: 4, hideText: false };
  return { size: 32, font: 15, border: 4, hideText: false };
}

function makeIcon(label, className, color = '', isRouteStart = false, zoom = 12) {
  const cfg = markerSizeByZoom(zoom);
  const safeLabel = cfg.hideText ? '' : escapeHtml(label);
  const bg = color || (className === 'competitor' ? '#ef4444' : '#1f8bd6');
  const badge = isRouteStart ? '<em class="route-start-badge-v35">↗</em>' : '';
  return L.divIcon({
    className: `crm-stable-marker-wrap ${className}${isRouteStart ? ' route-selected' : ''}`,
    html: `<div class="crm-stable-marker ${className}" style="width:${cfg.size}px;height:${cfg.size}px;border-width:${cfg.border}px;background:${escapeHtml(bg)};font-size:${cfg.font}px"><b>${safeLabel}</b></div>${badge}`,
    iconSize: [cfg.size, cfg.size],
    iconAnchor: [cfg.size / 2, cfg.size / 2],
    popupAnchor: [0, -(cfg.size / 2 + 8)]
  });
}

function makeSearchIcon(zoom = 12) {
  const cfg = markerSizeByZoom(zoom);
  const safeLabel = cfg.hideText ? '' : '?';
  const size = Math.max(cfg.size, 18);
  return L.divIcon({
    className: 'crm-stable-marker-wrap search-result',
    html: `<div class="crm-stable-marker search-result" style="width:${size}px;height:${size}px;border-width:${cfg.border}px;font-size:${cfg.font || 13}px"><b>${safeLabel}</b></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2 + 8)]
  });
}

function addressFromFeature(feature) {
  return feature?.properties?.label || feature?.properties?.name || '';
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function photoSrc(photo) {
  if (typeof photo === 'string') return photo;
  return photo?.dataUrl || photo?.url || photo?.path || '';
}

function getLinks(value) {
  return Array.isArray(value) ? value.map((link) => String(link || '').trim()).filter(Boolean) : [];
}

function shortLinkLabel(link) {
  try {
    const normalized = /^https?:\/\//i.test(link) ? link : `https://${link}`;
    const url = new URL(normalized);
    return url.hostname.replace(/^www\./, '');
  } catch {
    return link.length > 28 ? `${link.slice(0, 25)}...` : link;
  }
}

function popupHtml(item, kind) {
  const title = escapeHtml(item.name || 'Без названия');
  const status = kind === 'competitor'
    ? `${statusLabels[item.status] || item.status || '—'} • ${competitorTypeLabels[item.competitor_type] || item.competitor_type || 'Апартамент'}${item.chat_name ? ` • ${item.chat_name}` : ''}`
    : `${item.chat_name || 'Без чата'} • ${typeLabels[item.type] || item.type || '—'}`;
  const photos = Array.isArray(item.photos) ? item.photos : [];
  const firstPhoto = photos.map(photoSrc).find(Boolean);
  const links = getLinks(item.links);
  const linksHtml = links.length
    ? `<div class="map-popup-links"><span>Ссылки:</span>${links.map((link) => `<button type="button" class="map-popup-link" data-link="${escapeHtml(link)}">${escapeHtml(shortLinkLabel(link))}</button>`).join('')}</div>`
    : '';

  return `
    <div class="map-popup-card">
      ${firstPhoto ? `<img src="${firstPhoto}" class="map-popup-photo" />` : ''}
      ${photos.length >= 1 ? `<button class="map-popup-photos" data-kind="${kind}" data-id="${escapeHtml(item.id)}">Просмотреть фото (${photos.length})</button>` : ''}
      <strong>${title}</strong>
      <div class="map-popup-status">${escapeHtml(status)}</div>
      ${item.address ? `<div>${escapeHtml(item.address)}</div>` : ''}
      ${item.description ? `<p>${escapeHtml(item.description)}</p>` : '<p class="muted-popup">Описание не заполнено</p>'}
      ${linksHtml}
      <div class="map-popup-actions ${kind === 'competitor' ? 'with-archive' : ''}">
        <button class="map-popup-zoom" data-kind="${kind}" data-id="${escapeHtml(item.id)}" title="Приблизить к точке">🔍</button>
        <button class="map-popup-edit" data-kind="${kind}" data-id="${escapeHtml(item.id)}" title="Редактировать">✎ Ред.</button>
        <button class="map-popup-route" data-kind="${kind}" data-id="${escapeHtml(item.id)}" title="Построить маршрут">↗ Марш.</button>
        ${kind === 'competitor' ? `<button class="map-popup-archive" data-kind="${kind}" data-id="${escapeHtml(item.id)}" title="Добавить в архив">📦</button>` : ''}
      </div>
    </div>
  `;
}


function PhotoViewer({ viewer, onClose, onDeletePhoto }) {
  const item = viewer?.item;
  const photos = Array.isArray(item?.photos) ? item.photos : [];
  const [openedPhoto, setOpenedPhoto] = useState(null);
  if (!item || !photos.length) return null;

  if (openedPhoto) {
    return createPortal(
      <div className="photo-fullscreen-v35" onClick={() => setOpenedPhoto(null)}>
        <button className="photo-fullscreen-close-v35" onClick={(event) => { event.stopPropagation(); setOpenedPhoto(null); }}>Закрыть</button>
        <img src={openedPhoto} alt="Увеличенное фото" onClick={(event) => event.stopPropagation()} />
      </div>,
      document.body
    );
  }

  return createPortal(
    <div className="photo-viewer-backdrop-v35" onClick={onClose}>
      <section className="photo-viewer-v35" onClick={(event) => event.stopPropagation()}>
        <header className="photo-viewer-top-v35">
          <div>
            <h3>{item.name || 'Фото'}</h3>
            <p>{photos.length} фото • нажмите на фото, чтобы открыть крупно</p>
          </div>
          <button className="secondary" onClick={onClose}>Закрыть</button>
        </header>
        <div className="photo-viewer-grid-v35">
          {photos.map((photo, index) => (
            <figure className="photo-viewer-item-v35" key={`${photoSrc(photo)}-${index}`}>
              <button type="button" className="photo-open-button-v35" onClick={() => setOpenedPhoto(photoSrc(photo))} title="Открыть фото">
                <img src={photoSrc(photo)} alt={`Фото ${index + 1}`} />
              </button>
              <button type="button" className="danger photo-viewer-delete-v35" onClick={() => onDeletePhoto(viewer.kind, item.id, index)}>Удалить</button>
            </figure>
          ))}
        </div>
      </section>
    </div>,
    document.body
  );
}

export default function MapPage({ api, chats, ourLocations, competitors, refreshAll, showToast, focusMapPoint, setFocusMapPoint, panelSide = 'left' }) {
  const mapRef = useRef(null);
  const mapInstance = useRef(null);
  const markersLayerRef = useRef(null);
  const routeLayerRef = useRef(null);
  const multiRouteLayerRef = useRef(null);
  const tempLayerRef = useRef(null);
  const lastContextTimeRef = useRef(0);
  const routeModeRef = useRef(null);
  const orsKeyRef = useRef('');

  const [orsKey, setOrsKey] = useState('');
  const [selectedOur, setSelectedOur] = useState('');
  const [selectedCompetitor, setSelectedCompetitor] = useState('');
  const [selectedRouteFrom, setSelectedRouteFrom] = useState('');
  const [selectedRouteTo, setSelectedRouteTo] = useState('');
  const [routeInfo, setRouteInfo] = useState(null);
  const [multiRoutes, setMultiRoutes] = useState(null);
  const [routeMode, setRouteMode] = useState(null);
  const [mapError, setMapError] = useState('');
  const [isRouting, setIsRouting] = useState(false);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [mapZoom, setMapZoom] = useState(4);
  const lastAutoFitKeyRef = useRef('');

  const [contextPoint, setContextPoint] = useState(null);
  const [draftType, setDraftType] = useState(null);
  const [draftInitial, setDraftInitial] = useState(null);
  const [editType, setEditType] = useState(null);
  const [editInitial, setEditInitial] = useState(null);
  const [photoViewer, setPhotoViewer] = useState(null);

  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedSearchPoint, setSelectedSearchPoint] = useState(null);
  const [mapTabs, setMapTabs] = useState([]);
  const [newMapTabName, setNewMapTabName] = useState('');
  const [isReverseSearching, setIsReverseSearching] = useState(false);

  const ourWithCoords = useMemo(() => ourLocations.filter(hasCoords), [ourLocations]);
  const competitorsWithCoords = useMemo(() => competitors.filter(hasCoords), [competitors]);

  const allMapPoints = useMemo(() => ([
    ...ourWithCoords.map((item) => ({ item, kind: 'our', key: `our:${item.id}`, label: `Наша: ${item.name}${item.chat_name ? ` — ${item.chat_name}` : ''}` })),
    ...competitorsWithCoords.map((item) => ({ item, kind: 'competitor', key: `competitor:${item.id}`, label: `Конкурент: ${item.name}${item.chat_name ? ` — ${item.chat_name}` : ''}` }))
  ]), [ourWithCoords, competitorsWithCoords]);

  const mapDataKey = useMemo(() => allMapPoints
    .map((point) => {
      const coords = normalizeCoordinatePair(point.item);
      return `${point.key}:${coords?.lat?.toFixed(6)},${coords?.lng?.toFixed(6)}`;
    })
    .sort()
    .join('|'), [allMapPoints]);

  function getPointByKey(key) {
    const [kind, id] = String(key || '').split(':');
    if (!kind || !id) return null;
    const source = kind === 'competitor' ? competitorsWithCoords : ourWithCoords;
    const item = source.find((row) => Number(row.id) === Number(id));
    return item ? { item, kind } : null;
  }

  function cancelAllActions() {
    setContextPoint(null);
    setSelectedSearchPoint(null);
    setDraftType(null);
    setDraftInitial(null);
    setEditType(null);
    setEditInitial(null);
    setPhotoViewer(null);
    setRouteMode(null);
    setMapError('');
    tempLayerRef.current?.clearLayers();
  }

  useEffect(() => {
    const onKeyDown = (event) => {
      const tagName = event.target?.tagName?.toLowerCase();
      const isTyping = tagName === 'input' || tagName === 'textarea' || tagName === 'select' || event.target?.isContentEditable;

      if (event.key === 'Escape') {
        event.preventDefault();
        cancelAllActions();
        return;
      }

      if (event.key === 'Delete' && !isTyping) {
        event.preventDefault();
        clearRoute();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    api.getSetting('openrouteservice_api_key').then((value) => {
      setOrsKey(value || '');
      orsKeyRef.current = value || '';
    });
  }, [api]);

  useEffect(() => {
    api.listMapTabs?.().then(setMapTabs).catch(() => setMapTabs([]));
  }, [api]);

  useEffect(() => {
    routeModeRef.current = routeMode;
  }, [routeMode]);

  useEffect(() => {
    orsKeyRef.current = orsKey || '';
  }, [orsKey]);

  function clearTempPoint() {
    setContextPoint(null);
    setSelectedSearchPoint(null);
    setDraftType(null);
    setDraftInitial(null);
    setRouteMode(null);
    tempLayerRef.current?.clearLayers();
  }

  function clearRoute() {
    routeLayerRef.current?.clearLayers();
    multiRouteLayerRef.current?.clearLayers();
    setRouteInfo(null);
    setMultiRoutes(null);
    setRouteMode(null);
    routeModeRef.current = null;
    setMapError('');
  }

  async function reverseGeocodePoint(point, marker) {
    const key = orsKeyRef.current;
    if (!key) return point;

    setIsReverseSearching(true);
    try {
      const url = new URL('https://api.openrouteservice.org/geocode/reverse');
      url.searchParams.set('api_key', key);
      url.searchParams.set('point.lat', String(point.latitude));
      url.searchParams.set('point.lon', String(point.longitude));
      url.searchParams.set('size', '1');
      url.searchParams.set('boundary.country', 'USA');

      const response = await fetch(url.toString());
      if (!response.ok) return point;

      const data = await response.json();
      const address = addressFromFeature(data.features?.[0]);
      if (!address) return point;

      const updatedPoint = { ...point, address };
      setContextPoint((current) => {
        if (!current || current.latitude !== point.latitude || current.longitude !== point.longitude) return current;
        return updatedPoint;
      });
      if (marker) marker.setTooltipContent(`Выбранная точка: ${escapeHtml(address)}`);
      return updatedPoint;
    } catch {
      return point;
    } finally {
      setIsReverseSearching(false);
    }
  }

  useEffect(() => {
    if (!mapRef.current || mapInstance.current) return;

    const map = L.map(mapRef.current, {
      center: USA_CENTER,
      zoom: 4,
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    if (!map.getPane('crm-temp-marker-pane')) {
      const tempPane = map.createPane('crm-temp-marker-pane');
      tempPane.style.zIndex = '690';
      tempPane.style.pointerEvents = 'auto';
    }

    markersLayerRef.current = L.layerGroup().addTo(map);
    routeLayerRef.current = L.layerGroup().addTo(map);
    multiRouteLayerRef.current = L.layerGroup().addTo(map);
    tempLayerRef.current = L.layerGroup().addTo(map);
    mapInstance.current = map;

    map.on('zoomend', () => setMapZoom(map.getZoom()));

    map.on('contextmenu', (event) => {
      L.DomEvent.preventDefault(event.originalEvent);
      const now = Date.now();
      if (now - lastContextTimeRef.current < 500 && (contextPoint || selectedSearchPoint || tempLayerRef.current?.getLayers().length)) {
        lastContextTimeRef.current = 0;
        clearTempPoint();
        return;
      }
      lastContextTimeRef.current = now;

      // Используем координаты, которые Leaflet уже посчитал для карты.
      // mouseEventToLatLng в Electron иногда давал смещение из-за layout/scale окна.
      const exactLatLng = event.latlng;
      const point = {
        latitude: Number(exactLatLng.lat.toFixed(6)),
        longitude: Number(exactLatLng.lng.toFixed(6)),
        source: 'map'
      };
      setContextPoint(point);
      setSelectedSearchPoint(null);
      tempLayerRef.current.clearLayers();
      const marker = L.marker([point.latitude, point.longitude], {
        icon: makeSearchIcon(map.getZoom()),
        pane: 'crm-temp-marker-pane',
        zIndexOffset: 20000,
        interactive: true
      })
        .bindTooltip('Выбранная точка', {
          permanent: false,
          direction: 'top',
          offset: [0, -30],
          className: 'selected-point-tooltip'
        })
        .addTo(tempLayerRef.current);
      marker.openTooltip();
      reverseGeocodePoint(point, marker);
    });

    setTimeout(() => map.invalidateSize(), 200);
  }, [contextPoint, selectedSearchPoint]);

  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    const handler = (event) => {
      const editButton = event.target?.closest?.('.map-popup-edit');
      if (editButton) {
        openEditForm(editButton.dataset.kind, editButton.dataset.id);
        return;
      }

      const photoButton = event.target?.closest?.('.map-popup-photos');
      if (photoButton) {
        openPhotoViewer(photoButton.dataset.kind, photoButton.dataset.id);
        return;
      }

      const zoomButton = event.target?.closest?.('.map-popup-zoom');
      if (zoomButton) {
        zoomToPopupPoint(zoomButton.dataset.kind, zoomButton.dataset.id);
        return;
      }

      const linkButton = event.target?.closest?.('.map-popup-link');
      if (linkButton) {
        api.openExternalLink?.(linkButton.dataset.link);
        return;
      }

      const routeButton = event.target?.closest?.('.map-popup-route');
      if (routeButton) {
        handlePopupRoute(routeButton.dataset.kind, routeButton.dataset.id);
        return;
      }

      const archiveButton = event.target?.closest?.('.map-popup-archive');
      if (archiveButton) {
        archiveCompetitorFromMap(archiveButton.dataset.id);
      }
    };

    map.getContainer().addEventListener('click', handler);
    return () => map.getContainer().removeEventListener('click', handler);
  }, [ourLocations, competitors, routeMode]);

  useEffect(() => {
    const map = mapInstance.current;
    const markersLayer = markersLayerRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    const bounds = [];

    ourWithCoords.forEach((item) => {
      const coords = normalizeCoordinatePair(item);
      if (!coords) return;
      const lat = coords.lat;
      const lng = coords.lng;
      bounds.push([lat, lng]);
      L.marker([lat, lng], { icon: makeIcon(item.marker_emoji || '🏠', 'own', item.marker_color || '#1f8bd6', isRouteStart('our', item), mapZoom), zIndexOffset: 500 })
        .bindPopup(popupHtml(item, 'our'), { maxWidth: 260 })
        .addTo(markersLayer);
    });

    competitorsWithCoords.forEach((item) => {
      const coords = normalizeCoordinatePair(item);
      if (!coords) return;
      const lat = coords.lat;
      const lng = coords.lng;
      bounds.push([lat, lng]);
      L.marker([lat, lng], { icon: makeIcon(competitorTypeEmoji[item.competitor_type] || 'K', 'competitor', getCompetitorStatusColor(item.status), isRouteStart('competitor', item), mapZoom), zIndexOffset: 520 })
        .bindPopup(popupHtml(item, 'competitor'), { maxWidth: 260 })
        .addTo(markersLayer);
    });

    // Автоцентрирование делаем только когда реально изменился набор точек.
    // Раньше оно срабатывало на каждый zoom и карта не давала нормально отдаляться.
    if (lastAutoFitKeyRef.current !== mapDataKey) {
      lastAutoFitKeyRef.current = mapDataKey;
      if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [52, 52], maxZoom: 13 });
      } else if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else {
        map.setView(USA_CENTER, 4);
      }
    }
  }, [ourWithCoords, competitorsWithCoords, routeMode, mapZoom, mapDataKey]);

  useEffect(() => {
    [80, 220, 520].forEach((delay) => setTimeout(() => mapInstance.current?.invalidateSize(), delay));
  }, [panelCollapsed, panelSide]);

  function openEditForm(type, id) {
    const source = type === 'competitor' ? competitors : ourLocations;
    const item = source.find((row) => Number(row.id) === Number(id));
    if (!item) return;
    setDraftType(null);
    setDraftInitial(null);
    setRouteMode(null);
    setEditType(type);
    setEditInitial(item);
  }

  function openPhotoViewer(type, id) {
    const source = type === 'competitor' ? competitors : ourLocations;
    const item = source.find((row) => Number(row.id) === Number(id));
    if (!item) return;
    setPhotoViewer({ kind: type, item });
  }

  function zoomToPopupPoint(type, id) {
    const source = type === 'competitor' ? competitorsWithCoords : ourWithCoords;
    const item = source.find((row) => Number(row.id) === Number(id));
    const coords = normalizeCoordinatePair(item);
    if (!coords || !mapInstance.current) return;
    mapInstance.current.setView([coords.lat, coords.lng], 17, { animate: true });
    mapInstance.current.closePopup();
  }

  function zoomToTemporaryPoint(point) {
    if (!point || !mapInstance.current) return;
    mapInstance.current.setView([point.latitude, point.longitude], 17, { animate: true });
  }

  async function archiveCompetitorFromMap(id) {
    const item = competitors.find((row) => Number(row.id) === Number(id));
    if (!item) return;
    await api.archiveCompetitor(id, {});
    mapInstance.current?.closePopup();
    await refreshAll();
    showToast?.('Конкурент добавлен в архив');
  }


  function openCreateForm(type, point) {
    const base = {
      name: '',
      address: point.address || '',
      latitude: point.latitude,
      longitude: point.longitude,
      description: '',
      links: [],
      photos: []
    };

    setDraftType(type);
    setDraftInitial(type === 'competitor'
      ? { ...base, chat_id: '', status: 'active', competitor_type: 'apartment' }
      : { ...base, chat_id: chats[0]?.id || '', type: 'apartment' });
  }

  async function saveEdit(payload) {
    if (!editInitial) return;
    if (editType === 'competitor') {
      await api.updateCompetitor(editInitial.id, payload);
    } else {
      await api.updateOurLocation(editInitial.id, payload);
    }
    setEditType(null);
    setEditInitial(null);
    await refreshAll();
  }

  async function saveDraft(payload) {
    if (draftType === 'competitor') {
      await api.createCompetitor(payload);
    } else {
      await api.createOurLocation(payload);
    }
    setDraftType(null);
    setDraftInitial(null);
    setContextPoint(null);
    setSelectedSearchPoint(null);
    tempLayerRef.current?.clearLayers();
    await refreshAll();
  }

  async function searchAddress(event) {
    event.preventDefault();
    const query = searchText.trim();
    if (!query) return;
    if (!orsKey) {
      showToast?.('Для поиска адресов добавьте openrouteservice API Key в настройках', 'error');
      return;
    }

    setIsSearching(true);
    setMapError('');
    setSearchResults([]);

    try {
      const url = new URL('https://api.openrouteservice.org/geocode/search');
      url.searchParams.set('api_key', orsKey);
      url.searchParams.set('text', query);
      url.searchParams.set('size', '6');
      url.searchParams.set('boundary.country', 'USA');

      const response = await fetch(url.toString());
      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Ошибка поиска: ${response.status}`);
      }

      const data = await response.json();
      const results = (data.features || []).map((feature, index) => {
        const [longitude, latitude] = feature.geometry.coordinates;
        return {
          id: `${index}-${longitude}-${latitude}`,
          label: addressFromFeature(feature),
          latitude: Number(latitude.toFixed(6)),
          longitude: Number(longitude.toFixed(6))
        };
      });

      setSearchResults(results);
      if (results[0]) selectSearchResult(results[0]);
    } catch (error) {
      setMapError(error.message || 'Не удалось найти адрес');
    } finally {
      setIsSearching(false);
    }
  }

  function selectSearchResult(result) {
    const point = {
      latitude: result.latitude,
      longitude: result.longitude,
      address: result.label,
      source: 'search'
    };
    setSelectedSearchPoint(point);
    setContextPoint(null);
    tempLayerRef.current?.clearLayers();
    const marker = L.marker([point.latitude, point.longitude], {
      icon: makeSearchIcon(mapInstance.current?.getZoom?.() || 12),
      pane: 'crm-temp-marker-pane',
      zIndexOffset: 20000,
      interactive: true
    })
      .bindTooltip(result.label || 'Найденная точка', {
        permanent: false,
        direction: 'top',
        offset: [0, -30],
        className: 'selected-point-tooltip'
      })
      .addTo(tempLayerRef.current);
    marker.openTooltip();
    mapInstance.current?.setView([point.latitude, point.longitude], 15);
  }

  function getPointByKind(kind, id) {
    const source = kind === 'competitor' ? competitorsWithCoords : ourWithCoords;
    return source.find((row) => Number(row.id) === Number(id));
  }

  function isRouteStart(kind, item) {
    return routeMode?.kind === kind && Number(routeMode.item?.id) === Number(item.id);
  }

  function handlePopupRoute(kind, id) {
    const item = getPointByKind(kind, id);
    if (!item) return;

    const activeRouteMode = routeModeRef.current;
    if (activeRouteMode && !(activeRouteMode.kind === kind && Number(activeRouteMode.item.id) === Number(item.id))) {
      mapInstance.current?.closePopup();
      buildRouteBetween(activeRouteMode.item, activeRouteMode.kind, item, kind);
      setRouteMode(null);
      routeModeRef.current = null;
      return;
    }

    setRouteMode({ item, kind });
    routeModeRef.current = { item, kind };
    setRouteInfo(null);
    setMapError('Выбрана стартовая точка. Нажмите «Маршрут» на второй точке или выберите ближайшую локацию в панели слева. Esc — отмена.');
  }

  async function deletePhotoFromViewer(kind, id, index) {
    const source = kind === 'competitor' ? competitors : ourLocations;
    const item = source.find((row) => Number(row.id) === Number(id));
    if (!item) return;
    const nextPhotos = (Array.isArray(item.photos) ? item.photos : []).filter((_, photoIndex) => photoIndex !== index);
    const payload = { ...item, photos: nextPhotos };
    if (kind === 'competitor') {
      await api.updateCompetitor(id, payload);
    } else {
      await api.updateOurLocation(id, payload);
    }
    const updatedItem = { ...item, photos: nextPhotos };
    setPhotoViewer(nextPhotos.length ? { kind, item: updatedItem } : null);
    await refreshAll();
    showToast?.('Фото удалено');
  }


  function goToPoint(kind, id) {
    const item = getPointByKind(kind, id);
    const coords = normalizeCoordinatePair(item);
    if (!item || !coords || !mapInstance.current) return;
    mapInstance.current.setView([coords.lat, coords.lng], 15, { animate: true });
    setFocusMapPoint?.(null);
    showToast?.(`Показано на карте: ${item.name}`);
  }

  useEffect(() => {
    if (!focusMapPoint) return;
    setTimeout(() => goToPoint(focusMapPoint.kind, focusMapPoint.id), 250);
  }, [focusMapPoint, ourLocations, competitors]);

  async function addMapTab() {
    const map = mapInstance.current;
    if (!map) return;
    const center = map.getCenter();
    const fallbackName = `Область ${mapTabs.length + 1}`;
    const created = await api.createMapTab?.({
      name: newMapTabName.trim() || fallbackName,
      latitude: center.lat,
      longitude: center.lng,
      zoom: map.getZoom()
    });
    setNewMapTabName('');
    const rows = await api.listMapTabs?.();
    setMapTabs(rows || (created ? [created, ...mapTabs] : mapTabs));
    showToast?.('Вкладка карты сохранена');
  }

  async function removeMapTab(id) {
    await api.deleteMapTab?.(id);
    setMapTabs((prev) => prev.filter((tab) => Number(tab.id) !== Number(id)));
    showToast?.('Вкладка карты удалена');
  }

  function openMapTab(tab) {
    mapInstance.current?.setView([Number(tab.latitude), Number(tab.longitude)], Number(tab.zoom) || 12, { animate: true });
  }

  function buildNearestRoute() {
    if (!routeMode?.item) return;
    const targetKind = routeMode.kind === 'competitor' ? 'our' : 'competitor';
    const candidates = targetKind === 'our' ? ourWithCoords : competitorsWithCoords;
    const nearest = findNearestPoint(routeMode.item, candidates);
    if (!nearest) {
      showToast?.(targetKind === 'our' ? 'Нет наших локаций с координатами' : 'Нет конкурентов с координатами', 'error');
      return;
    }
    buildRouteBetween(routeMode.item, routeMode.kind, nearest, targetKind);
    setRouteMode(null);
  }

  async function buildRoute() {
    const fromPoint = getPointByKey(selectedRouteFrom);
    const toPoint = getPointByKey(selectedRouteTo);

    if (!fromPoint || !toPoint) {
      showToast?.('Выберите любые две точки с координатами', 'error');
      return;
    }

    await buildRouteBetween(fromPoint.item, fromPoint.kind, toPoint.item, toPoint.kind);
  }


  async function buildMultipleRoutes() {
    const sourcePoint = routeMode?.item
      ? { item: routeMode.item, kind: routeMode.kind }
      : getPointByKey(selectedRouteFrom);

    if (!sourcePoint?.item || !hasCoords(sourcePoint.item)) {
      showToast?.('Выберите стартовую точку для нескольких маршрутов', 'error');
      return;
    }

    if (!orsKey) {
      showToast?.('Добавьте openrouteservice API Key в настройках', 'error');
      return;
    }

    const targetKind = sourcePoint.kind === 'competitor' ? 'our' : 'competitor';
    const maxRouteDurationSeconds = 40 * 60;
    const candidates = (targetKind === 'our' ? ourWithCoords : competitorsWithCoords)
      .filter((item) => !(targetKind === sourcePoint.kind && Number(item.id) === Number(sourcePoint.item.id)))
      .sort((a, b) => straightDistanceMeters(sourcePoint.item, a) - straightDistanceMeters(sourcePoint.item, b))
      .slice(0, 24);

    if (!candidates.length) {
      showToast?.(targetKind === 'our' ? 'Нет наших локаций с координатами' : 'Нет конкурентов с координатами', 'error');
      return;
    }

    setIsRouting(true);
    setMapError('');
    setRouteInfo(null);
    routeLayerRef.current?.clearLayers();
    multiRouteLayerRef.current?.clearLayers();

    const results = [];
    const bounds = L.latLngBounds([]);

    try {
      for (const target of candidates) {
        const response = await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
          method: 'POST',
          headers: {
            Authorization: orsKey,
            'Content-Type': 'application/json; charset=utf-8'
          },
          body: JSON.stringify({
            coordinates: [
              getItemCoords(sourcePoint.item),
              getItemCoords(target)
            ]
          })
        });

        if (!response.ok) continue;
        const data = await response.json();
        const feature = data.features?.[0];
        if (!feature) continue;

        const coordinates = feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
        const summary = feature.properties.summary || {};
        const distanceMeters = Number(summary.distance);
        const durationSeconds = Number(summary.duration);
        if (!Number.isFinite(durationSeconds) || durationSeconds > maxRouteDurationSeconds) continue;

        const distanceText = formatDistance(distanceMeters);
        const durationText = formatDuration(durationSeconds);

        const polyline = L.polyline(coordinates, { weight: 4, opacity: 0.72 }).addTo(multiRouteLayerRef.current);
        polyline.bindTooltip(`${target.name}: ${distanceText} • ${durationText}`, { sticky: true });
        bounds.extend(polyline.getBounds());

        results.push({
          id: target.id,
          kind: targetKind,
          name: target.name,
          distance_text: distanceText,
          duration_text: durationText,
          distance_meters: Math.round(distanceMeters),
          duration_seconds: Math.round(durationSeconds)
        });
      }

      if (!results.length) throw new Error('Нет маршрутов до 40 минут езды');

      if (bounds.isValid()) mapInstance.current?.fitBounds(bounds, { padding: [44, 44] });
      setMultiRoutes({
        from: sourcePoint.item,
        fromKind: sourcePoint.kind,
        from_label: getItemLabel(sourcePoint.item, sourcePoint.kind),
        max_duration_text: 'до 40 мин',
        targets: results
      });
      setRouteMode(null);
      routeModeRef.current = null;
      showToast?.(`Построено маршрутов: ${results.length}`);
    } catch (error) {
      setMapError(error.message || 'Не удалось построить несколько маршрутов');
    } finally {
      setIsRouting(false);
    }
  }

  async function buildRouteBetween(from, fromKind, to, toKind) {
    if (!from || !to || !hasCoords(from) || !hasCoords(to)) {
      showToast?.('Обе точки должны иметь координаты', 'error');
      return;
    }

    if (fromKind === toKind && Number(from.id) === Number(to.id)) {
      showToast?.('Выберите другую точку для маршрута', 'error');
      return;
    }

    if (!orsKey) {
      showToast?.('Добавьте openrouteservice API Key в настройках', 'error');
      return;
    }

    setSelectedRouteFrom(`${fromKind}:${from.id}`);
    setSelectedRouteTo(`${toKind}:${to.id}`);
    if (fromKind === 'our') setSelectedOur(String(from.id));
    if (toKind === 'our') setSelectedOur(String(to.id));
    if (fromKind === 'competitor') setSelectedCompetitor(String(from.id));
    if (toKind === 'competitor') setSelectedCompetitor(String(to.id));

    setIsRouting(true);
    setMapError('');
    setMultiRoutes(null);
    multiRouteLayerRef.current?.clearLayers();

    try {
      const response = await fetch('https://api.openrouteservice.org/v2/directions/driving-car/geojson', {
        method: 'POST',
        headers: {
          Authorization: orsKey,
          'Content-Type': 'application/json; charset=utf-8'
        },
        body: JSON.stringify({
          coordinates: [
            getItemCoords(from),
            getItemCoords(to)
          ]
        })
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(text || `Ошибка маршрута: ${response.status}`);
      }

      const data = await response.json();
      const feature = data.features?.[0];
      if (!feature) throw new Error('Маршрут не найден');

      const coordinates = feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]);
      const summary = feature.properties.summary || {};
      const distanceMeters = Number(summary.distance);
      const durationSeconds = Number(summary.duration);

      routeLayerRef.current.clearLayers();
      const polyline = L.polyline(coordinates, { weight: 5, opacity: 0.85 }).addTo(routeLayerRef.current);
      mapInstance.current.fitBounds(polyline.getBounds(), { padding: [40, 40] });

      const info = {
        distance_text: formatDistance(distanceMeters),
        distance_meters: Math.round(distanceMeters),
        duration_text: formatDuration(durationSeconds),
        duration_seconds: Math.round(durationSeconds)
      };

      setRouteInfo({
        from,
        to,
        fromKind,
        toKind,
        from_label: getItemLabel(from, fromKind),
        to_label: getItemLabel(to, toKind),
        ...info
      });
      setRouteMode(null);
      routeModeRef.current = null;
      showToast?.('Маршрут построен');

      if (fromKind !== toKind) {
        const own = fromKind === 'our' ? from : to;
        const competitor = fromKind === 'competitor' ? from : to;
        await api.saveRouteCheck({
          our_location_id: own.id,
          competitor_id: competitor.id,
          ...info
        });
      }
    } catch (error) {
      setMapError(error.message || 'Не удалось построить маршрут');
    } finally {
      setIsRouting(false);
    }
  }

  const activePoint = selectedSearchPoint || contextPoint;

  return (
    <section className="page map-page">
      <header className="page-header compact-header map-title-header">
        <div>
          <h2>Карта</h2>
          <p className="hint-text">Карта по США. ПКМ — добавить точку. Кнопка «Маршрут» на маркере — выбрать старт, второй маркер — финиш. Esc — отмена действий. Delete — сброс маршрута.</p>
        </div>
        {mapTabs.length > 0 && (
          <div className="map-tabs-header" aria-label="Быстрые области">
            {mapTabs.map((tab) => (
              <span className="map-tab-pill" key={tab.id}>
                <button type="button" onClick={() => openMapTab(tab)}>{tab.name}</button>
                <button type="button" className="map-tab-remove" onClick={() => removeMapTab(tab.id)}>×</button>
              </span>
            ))}
          </div>
        )}
      </header>

      <div className={`${panelCollapsed ? 'map-layout map-panel-collapsed' : 'map-layout'} map-panel-${panelSide === 'right' ? 'right' : 'left'}`}>
        <aside className="map-panel">
          <button className="panel-collapse-button" onClick={() => setPanelCollapsed(true)}>
            <PanelLeftClose size={18} /> Свернуть панель
          </button>

          {!orsKey && (
            <div className="error-box">
              Для маршрутов и поиска адресов добавьте openrouteservice API Key в настройках. Сама карта работает без ключа.
            </div>
          )}


          <form className="map-search" onSubmit={searchAddress}>
            <label>
              Поиск адреса в США
              <input value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Например: New York, 5th Avenue" />
            </label>
            <button type="submit" disabled={isSearching}>{isSearching ? 'Ищу...' : 'Найти'}</button>
          </form>

          {searchResults.length > 0 && (
            <div className="search-results">
              {searchResults.map((result) => (
                <button key={result.id} className="search-result-button" onClick={() => selectSearchResult(result)}>
                  {result.label}
                </button>
              ))}
            </div>
          )}

          {activePoint && (
            <div className="route-card">
              <div className="route-card-top">
                <h3>{activePoint.source === 'search' ? 'Найденная точка' : 'Точка с карты'}</h3>
                <div className="mini-actions">
                  <button className="icon-button secondary" title="Приблизить" onClick={() => zoomToTemporaryPoint(activePoint)}>🔍</button>
                  <button className="icon-button secondary" onClick={clearTempPoint}><X size={16} /></button>
                </div>
              </div>
              {activePoint.address ? <p>{activePoint.address}</p> : (isReverseSearching && activePoint.source === 'map' ? <p className="muted small-text hint-text">Определяю адрес...</p> : null)}
              <p><strong>Координаты:</strong> {activePoint.latitude}, {activePoint.longitude}</p>
              <div className="card-actions">
                <button onClick={() => openCreateForm('competitor', activePoint)}>Создать конкурента</button>
                <button className="secondary" onClick={() => openCreateForm('our', activePoint)}>Создать нашу локацию</button>
              </div>
            </div>
          )}

          {routeMode && (
            <div className="route-card route-mode-card">
              <div className="route-card-top">
                <h3>Старт маршрута</h3>
                <button className="icon-button secondary" onClick={() => { setRouteMode(null); setMapError(''); }}><X size={16} /></button>
              </div>
              <p><strong>{getItemLabel(routeMode.item, routeMode.kind)}</strong></p>
              <p className="muted small-text hint-text">Теперь нажмите «Маршрут» на любой второй точке: можно выбрать нашу локацию, конкурента или построить расстояние между конкурентами.</p>
              <button onClick={buildNearestRoute} disabled={isRouting}>
                {routeMode.kind === 'competitor' ? 'До ближайшей нашей локации' : 'До ближайшего конкурента'}
              </button>
            </div>
          )}

          <label>
            Точка 1
            <select value={selectedRouteFrom} onChange={(e) => setSelectedRouteFrom(e.target.value)}>
              <option value="">Выберите первую точку</option>
              {allMapPoints.map((point) => (
                <option key={point.key} value={point.key}>{point.label}</option>
              ))}
            </select>
          </label>

          <label>
            Точка 2
            <select value={selectedRouteTo} onChange={(e) => setSelectedRouteTo(e.target.value)}>
              <option value="">Выберите вторую точку</option>
              {allMapPoints.map((point) => (
                <option key={point.key} value={point.key}>{point.label}</option>
              ))}
            </select>
          </label>

          <button onClick={() => buildRoute()} disabled={isRouting}>{isRouting ? 'Строю маршрут...' : 'Построить маршрут'}</button>
          <button className="secondary multi-route-button" onClick={buildMultipleRoutes} disabled={isRouting || (!routeMode && !selectedRouteFrom)}>
            Показать несколько маршрутов
          </button>

          {(routeInfo || multiRoutes || routeLayerRef.current?.getLayers?.().length > 0 || multiRouteLayerRef.current?.getLayers?.().length > 0 || routeMode) && (
            <button className="secondary reset-route-button" onClick={clearRoute}>
              <RotateCcw size={16} /> Сбросить маршрут
            </button>
          )}

          {routeInfo && (
            <div className="route-card">
              <h3>Маршрут</h3>
              <p><strong>От:</strong> {routeInfo.from_label}</p>
              <p><strong>До:</strong> {routeInfo.to_label}</p>
              <p><strong>Расстояние:</strong> {routeInfo.distance_text}</p>
              <p><strong>Время дороги:</strong> {routeInfo.duration_text}</p>
            </div>
          )}

          {multiRoutes && (
            <div className="route-card multi-routes-card">
              <h3>Несколько маршрутов</h3>
              <p><strong>От:</strong> {multiRoutes.from_label}</p>
              <p><strong>Фильтр:</strong> только до 40 минут езды</p>
              <div className="multi-routes-list">
                {multiRoutes.targets.map((route) => (
                  <div className="multi-route-row" key={`${route.kind}:${route.id}`}>
                    <span>{route.name}</span>
                    <strong>{route.distance_text}</strong>
                    <em>{route.duration_text}</em>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="map-tabs-card map-tabs-create-only">
            <div className="map-tabs-top">
              <strong>Создать быструю область</strong>
            </div>
            <p className="muted small-text hint-text">Сохранит текущий центр и масштаб карты.</p>
            <div className="map-tabs-create">
              <input value={newMapTabName} onChange={(e) => setNewMapTabName(e.target.value)} placeholder="Например: Los Angeles" />
              <button type="button" className="secondary" onClick={addMapTab}>Закрепить область</button>
            </div>
          </div>

          {mapError && <div className="error-box">{mapError}</div>}
        </aside>

        {panelCollapsed && (
          <button className="floating-panel-open" onClick={() => setPanelCollapsed(false)}>
            <PanelLeftOpen size={18} /> Панель
          </button>
        )}

        {panelCollapsed && routeInfo && (
          <div className="floating-route-summary">
            <strong>Маршрут</strong>
            <span>{routeInfo.distance_text}</span>
            <span>{routeInfo.duration_text}</span>
          </div>
        )}

        {panelCollapsed && multiRoutes && (
          <div className="floating-route-summary multi">
            <strong>Маршруты</strong>
            <span>{multiRoutes.targets.length} шт.</span>
          </div>
        )}

        {panelCollapsed && routeMode && (
          <button className="floating-nearest-route" onClick={buildNearestRoute} disabled={isRouting}>
            {routeMode.kind === 'competitor' ? 'До ближайшей нашей локации' : 'Ближайший конкурент'}
          </button>
        )}

        {panelCollapsed && routeMode && (
          <button className="floating-multi-route" onClick={buildMultipleRoutes} disabled={isRouting}>
            Несколько маршрутов
          </button>
        )}

        {panelCollapsed && activePoint && (
          <div className="floating-create-point">
            <div className="floating-create-top">
              <strong>{activePoint.source === 'search' ? 'Найденная точка' : 'Точка с карты'}</strong>
              <div className="mini-actions">
                <button className="icon-button secondary" title="Приблизить" onClick={() => zoomToTemporaryPoint(activePoint)}>🔍</button>
                <button className="icon-button secondary" onClick={clearTempPoint}><X size={15} /></button>
              </div>
            </div>
            {activePoint.address ? <p>{activePoint.address}</p> : <p className="muted small-text">Адрес определяется...</p>}
            <div className="floating-create-actions">
              <button onClick={() => openCreateForm('competitor', activePoint)}>Конкурент</button>
              <button className="secondary" onClick={() => openCreateForm('our', activePoint)}>Наша локация</button>
            </div>
          </div>
        )}

        {panelCollapsed && (routeInfo || multiRoutes || routeLayerRef.current?.getLayers?.().length > 0 || multiRouteLayerRef.current?.getLayers?.().length > 0 || routeMode) && (
          <button className="floating-reset-route" onClick={clearRoute}>
            <RotateCcw size={16} /> Сбросить маршрут
          </button>
        )}

        <div ref={mapRef} className="map-canvas" />
      </div>

      {(draftType || editType) && (
        <div className="modal-card floating-modal">
          <h3>
            {editType
              ? (editType === 'competitor' ? 'Редактирование конкурента' : 'Редактирование нашей локации')
              : (draftType === 'competitor' ? 'Новый конкурент с карты' : 'Новая наша локация с карты')}
          </h3>
          <EntityForm
            mode={(editType || draftType) === 'competitor' ? 'competitor' : 'our'}
            chats={chats}
            initial={editType ? editInitial : draftInitial}
            onCancel={cancelAllActions}
            onSubmit={editType ? saveEdit : saveDraft}
            showToast={showToast}
          />
        </div>
      )}

      <PhotoViewer viewer={photoViewer} onClose={() => setPhotoViewer(null)} onDeletePhoto={deletePhotoFromViewer} />
    </section>
  );
}
