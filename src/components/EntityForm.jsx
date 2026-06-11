import { useEffect, useRef, useState } from 'react';

const recommendedEmojis = ['🏠', '🏨', '📍', '⭐', '💼', '🔑'];

const emptyCompetitor = {
  chat_id: '',
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  status: 'active',
  competitor_type: 'apartment',
  description: '',
  linksText: '',
  photos: []
};

const emptyOurLocation = {
  chat_id: '',
  name: '',
  address: '',
  latitude: '',
  longitude: '',
  type: 'apartment',
  marker_color: '#1f8bd6',
  marker_emoji: '🏠',
  description: '',
  linksText: '',
  photos: []
};

function normalizePhotos(value) {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    if (typeof item === 'string') {
      return { name: `Фото ${index + 1}`, dataUrl: item, legacy: true };
    }
    return item;
  }).filter((item) => item?.dataUrl || item?.url || item?.path);
}

function normalizeEntity(entity, mode) {
  const base = mode === 'competitor' ? emptyCompetitor : emptyOurLocation;
  if (!entity) return base;
  return {
    ...base,
    ...entity,
    chat_id: entity.chat_id || '',
    latitude: entity.latitude ?? '',
    longitude: entity.longitude ?? '',
    linksText: Array.isArray(entity.links) ? entity.links.join('\n') : '',
    photos: normalizePhotos(entity.photos)
  };
}

function splitLines(value) {
  return String(value || '')
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean);
}

function limitName(value) {
  return String(value || '').slice(0, 12);
}

const citySearchAliases = [
  { test: /лос[-\s]?анджелес|los\s*angeles/i, text: 'Los Angeles, CA, USA', focus: { lon: -118.243683, lat: 34.052235 } },
  { test: /нью[-\s]?йорк|new\s*york/i, text: 'New York, NY, USA', focus: { lon: -74.006015, lat: 40.712728 } },
  { test: /майами|miami/i, text: 'Miami, FL, USA', focus: { lon: -80.191790, lat: 25.761680 } },
  { test: /вашингтон|washington/i, text: 'Washington, DC, USA', focus: { lon: -77.036871, lat: 38.907192 } },
  { test: /финикс|phoenix/i, text: 'Phoenix, AZ, USA', focus: { lon: -112.074037, lat: 33.448376 } },
  { test: /чикаго|chicago/i, text: 'Chicago, IL, USA', focus: { lon: -87.629798, lat: 41.878114 } },
  { test: /лас[-\s]?вегас|las\s*vegas/i, text: 'Las Vegas, NV, USA', focus: { lon: -115.139830, lat: 36.169941 } }
];

function prepareAddressForGeocode(address) {
  let text = String(address || '').trim();
  let focus = null;
  for (const alias of citySearchAliases) {
    if (alias.test.test(text)) {
      text = text.replace(alias.test, alias.text.split(',')[0]);
      focus = alias.focus;
      break;
    }
  }

  text = text
    .replace(/Лос-Анджелес/gi, 'Los Angeles')
    .replace(/Нью-Йорк/gi, 'New York')
    .replace(/Вашингтон ДС/gi, 'Washington DC')
    .replace(/Вашингтон/gi, 'Washington')
    .replace(/Финикс/gi, 'Phoenix')
    .replace(/Майами/gi, 'Miami')
    .replace(/Чикаго/gi, 'Chicago')
    .replace(/Лас-Вегас/gi, 'Las Vegas');

  if (!/\bUSA\b|\bUS\b|United States/i.test(text)) {
    text += ', USA';
  }

  return { text, focus };
}

function coordinatesChanged(form, initial) {
  const lat = String(form?.latitude ?? '').trim();
  const lon = String(form?.longitude ?? '').trim();
  const initialLat = String(initial?.latitude ?? '').trim();
  const initialLon = String(initial?.longitude ?? '').trim();
  return lat !== initialLat || lon !== initialLon;
}

async function geocodeAddress(address, fallbackCoordinates = {}) {
  const cleanAddress = String(address || '').trim();
  if (cleanAddress.length < 5) throw new Error('address_too_short');

  const key = await window.crmApi.getSetting('openrouteservice_api_key');
  if (!key) throw new Error('missing_key');

  const { text, focus } = prepareAddressForGeocode(cleanAddress);
  const url = new URL('https://api.openrouteservice.org/geocode/search');
  url.searchParams.set('api_key', key);
  url.searchParams.set('text', text);
  url.searchParams.set('size', '1');
  url.searchParams.set('boundary.country', 'USA');

  const fallbackLat = Number(fallbackCoordinates.latitude);
  const fallbackLon = Number(fallbackCoordinates.longitude);
  if (focus) {
    url.searchParams.set('focus.point.lon', String(focus.lon));
    url.searchParams.set('focus.point.lat', String(focus.lat));
  } else if (Number.isFinite(fallbackLat) && Number.isFinite(fallbackLon)) {
    url.searchParams.set('focus.point.lon', String(fallbackLon));
    url.searchParams.set('focus.point.lat', String(fallbackLat));
  }

  const response = await fetch(url.toString());
  if (!response.ok) throw new Error('geocode_failed');
  const data = await response.json();
  const feature = data.features?.[0];
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) throw new Error('not_found');

  const [longitude, latitude] = coordinates;
  if (!Number.isFinite(Number(latitude)) || !Number.isFinite(Number(longitude))) throw new Error('bad_coordinates');

  return {
    latitude: Number(latitude).toFixed(6),
    longitude: Number(longitude).toFixed(6)
  };
}

export default function EntityForm({ mode, chats = [], initial, onCancel, onSubmit, showToast }) {
  const [form, setForm] = useState(() => normalizeEntity(initial, mode));
  const [photoLoading, setPhotoLoading] = useState(false);
  const [addressTouched, setAddressTouched] = useState(false);
  const [geoStatus, setGeoStatus] = useState('');
  const geocodeTimerRef = useRef(null);

  useEffect(() => {
    setForm(normalizeEntity(initial, mode));
    setAddressTouched(false);
    setGeoStatus('');
  }, [initial, mode]);

  function update(field, value) {
    const nextValue = field === 'name' ? limitName(value) : value;
    if (field === 'address') {
      setAddressTouched(true);
      setGeoStatus('');
    }
    setForm((prev) => ({ ...prev, [field]: nextValue }));
  }

  useEffect(() => {
    if (!addressTouched) return undefined;
    const address = String(form.address || '').trim();
    if (address.length < 5) {
      setGeoStatus('');
      return undefined;
    }

    clearTimeout(geocodeTimerRef.current);
    geocodeTimerRef.current = setTimeout(async () => {
      try {
        setGeoStatus('Определяю координаты...');
        const coords = await geocodeAddress(address, initial || form);
        setForm((prev) => {
          if (String(prev.address || '').trim() !== address) return prev;
          return { ...prev, ...coords };
        });
        setGeoStatus('Координаты подтянуты автоматически');
      } catch (error) {
        if (error?.message === 'missing_key') {
          setGeoStatus('Для автокоординат нужен openrouteservice API Key');
        } else {
          setGeoStatus('Не удалось подтянуть координаты');
        }
      }
    }, 650);

    return () => clearTimeout(geocodeTimerRef.current);
  }, [form.address, addressTouched, initial]);

  async function addPhotos() {
    try {
      setPhotoLoading(true);
      const files = await window.crmApi.selectPhotoFiles();
      if (!files?.length) return;
      setForm((prev) => ({
        ...prev,
        photos: [...normalizePhotos(prev.photos), ...files]
      }));
    } finally {
      setPhotoLoading(false);
    }
  }

  function removePhoto(index) {
    setForm((prev) => ({
      ...prev,
      photos: normalizePhotos(prev.photos).filter((_, photoIndex) => photoIndex !== index)
    }));
  }

  async function submit(event) {
    event.preventDefault();
    const cleanName = limitName(form.name).trim();
    if (!cleanName) { showToast?.('Название обязательно', 'error'); return; }

    let finalForm = { ...form };
    const addressWasChanged = addressTouched && String(form.address || '').trim() !== String(initial?.address || '').trim();
    const coordsWereChanged = coordinatesChanged(form, initial);

    if (addressWasChanged && !coordsWereChanged) {
      try {
        setGeoStatus('Подтягиваю координаты перед сохранением...');
        const coords = await geocodeAddress(form.address, initial || form);
        finalForm = { ...finalForm, ...coords };
        setForm((prev) => ({ ...prev, ...coords }));
        setGeoStatus('Координаты подтянуты автоматически');
      } catch (error) {
        const message = error?.message === 'missing_key'
          ? 'Не сохранено: для нового адреса нужен openrouteservice API Key'
          : 'Не сохранено: не удалось определить координаты нового адреса';
        showToast?.(message, 'error');
        setGeoStatus(message);
        return;
      }
    }

    onSubmit({
      ...finalForm,
      name: cleanName,
      chat_id: finalForm.chat_id ? Number(finalForm.chat_id) : null,
      latitude: finalForm.latitude === '' ? '' : Number(finalForm.latitude),
      longitude: finalForm.longitude === '' ? '' : Number(finalForm.longitude),
      links: splitLines(finalForm.linksText),
      photos: normalizePhotos(finalForm.photos)
    });
  }

  const photos = normalizePhotos(form.photos);

  return (
    <form className="entity-form" onSubmit={submit}>
      <div className="form-grid">
        <label>
          Название
          <input value={form.name} maxLength={12} onChange={(e) => update('name', e.target.value)} placeholder="До 12 символов" />
          <span className="field-counter">{String(form.name || '').length}/12</span>
        </label>

        <label>
          Адрес
          <input value={form.address} onChange={(e) => update('address', e.target.value)} placeholder="Город, улица, дом" />
          {geoStatus && <span className="field-counter geo-status">{geoStatus}</span>}
        </label>

        <label>
          Широта (необязательно)
          <input value={form.latitude} onChange={(e) => update('latitude', e.target.value)} placeholder="Можно оставить пустым" />
        </label>

        <label>
          Долгота (необязательно)
          <input value={form.longitude} onChange={(e) => update('longitude', e.target.value)} placeholder="Можно оставить пустым" />
        </label>

        {mode === 'competitor' ? (
          <>
            <label>
              Чат (необязательно)
              <select value={form.chat_id} onChange={(e) => update('chat_id', e.target.value)}>
                <option value="">Без чата</option>
                {chats.map((chat) => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
              </select>
            </label>
            <label>
              Статус
              <select value={form.status} onChange={(e) => update('status', e.target.value)}>
                <option value="active">На месте</option>
                <option value="in_progress">В работе</option>
                <option value="moved_out">Съехали</option>
                <option value="not_interesting">Не интересны</option>
              </select>
            </label>
            <label>
              Тип конкурента
              <select value={form.competitor_type} onChange={(e) => update('competitor_type', e.target.value)}>
                <option value="apartment">Апартамент</option>
                <option value="hotel">Отель</option>
                <option value="salon">Салон</option>
              </select>
            </label>
          </>
        ) : (
          <>
            <label>
              Чат
              <select value={form.chat_id} onChange={(e) => update('chat_id', e.target.value)}>
                <option value="">Без чата</option>
                {chats.map((chat) => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
              </select>
            </label>
            <label>
              Тип
              <select value={form.type} onChange={(e) => update('type', e.target.value)}>
                <option value="apartment">Апартамент</option>
                <option value="hotel">Отель</option>
              </select>
            </label>
            <label>
              Цвет точки
              <input type="color" value={form.marker_color || '#1f8bd6'} onChange={(e) => update('marker_color', e.target.value)} />
            </label>
            <label className="emoji-picker-field">
              Эмодзи точки
              <input value={form.marker_emoji || ''} maxLength={4} onChange={(e) => update('marker_emoji', e.target.value)} placeholder="🏠" />
              <div className="emoji-suggestions" aria-label="Рекомендованные эмодзи">
                {recommendedEmojis.map((emoji) => (
                  <button key={emoji} type="button" className={form.marker_emoji === emoji ? 'emoji-choice active' : 'emoji-choice'} onClick={() => update('marker_emoji', emoji)}>{emoji}</button>
                ))}
              </div>
            </label>
          </>
        )}
      </div>

      <label>
        Описание
        <textarea value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Заметки, особенности, что важно помнить" />
      </label>

      <label>
        Ссылки, каждая с новой строки
        <textarea value={form.linksText} onChange={(e) => update('linksText', e.target.value)} placeholder="https://..." />
      </label>

      <div className="photo-field">
        <div className="photo-field-top">
          <strong>Фото</strong>
          <button type="button" className="secondary" onClick={addPhotos} disabled={photoLoading}>
            {photoLoading ? 'Загружаю...' : 'Добавить фото файлом'}
          </button>
        </div>
        <p className="muted small-text">Фото сохраняются прямо в локальную базу, поэтому экспорт остается одним файлом.</p>
        {photos.length > 0 ? (
          <div className="photo-grid">
            {photos.map((photo, index) => {
              const src = photo.dataUrl || photo.url || photo.path;
              return (
                <div className="photo-thumb" key={`${photo.name || 'photo'}-${index}`}>
                  <img src={src} alt={photo.name || 'Фото'} />
                  <span>{photo.name || `Фото ${index + 1}`}</span>
                  <button type="button" className="danger" onClick={() => removePhoto(index)}>Удалить</button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="empty-photo">Фото пока не добавлены</div>
        )}
      </div>

      <div className="form-actions">
        <button type="button" className="secondary" onClick={onCancel}>Отмена</button>
        <button type="submit">Сохранить</button>
      </div>
    </form>
  );
}
