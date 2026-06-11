import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import EntityForm from '../components/EntityForm.jsx';

function getPhotoSrc(photo) {
  if (typeof photo === 'string') return photo;
  return photo?.dataUrl || photo?.url || photo?.path || '';
}

function openExternalLink(event, link) {
  event.preventDefault();
  window.crmApi?.openExternalLink?.(link);
}


function PhotoPreview({ item, onView }) {
  const photos = Array.isArray(item.photos) ? item.photos : [];
  if (!photos.length) return null;
  const first = getPhotoSrc(photos[0]);
  return (
    <div className="card-photo-box">
      <img className="card-photo" src={first} alt={item.name} />
      {photos.length >= 1 && (
        <button className="photo-view-button" onClick={() => onView(item)}>
          Просмотреть фото ({photos.length})
        </button>
      )}
    </div>
  );
}

function PhotoViewer({ item, onClose }) {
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
            <figure className="photo-viewer-item-v35" key={`${getPhotoSrc(photo)}-${index}`}>
              <button type="button" className="photo-open-button-v35" onClick={() => setOpenedPhoto(getPhotoSrc(photo))} title="Открыть фото">
                <img src={getPhotoSrc(photo)} alt={`Фото ${index + 1}`} />
              </button>
            </figure>
          ))}
        </div>
      </section>
    </div>,
    document.body
  );
}

const typeLabels = {
  apartment: 'Апартамент',
  hotel: 'Отель'
};

export default function OurLocationsPage({ api, chats, ourLocations, refreshAll, requestConfirm, showToast, setPage, setFocusMapPoint }) {
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState('');
  const [chatId, setChatId] = useState('all');
  const [photoViewer, setPhotoViewer] = useState(null);

  const filtered = useMemo(() => ourLocations.filter((item) => {
    const matchesQuery = [item.name, item.address, item.description, item.chat_name].join(' ').toLowerCase().includes(query.toLowerCase());
    const matchesChat = chatId === 'all' || Number(item.chat_id) === Number(chatId);
    return matchesQuery && matchesChat;
  }), [ourLocations, query, chatId]);

  async function save(payload) {
    if (editing) await api.updateOurLocation(editing.id, payload);
    else await api.createOurLocation(payload);
    setEditing(null);
    setShowForm(false);
    await refreshAll();
  }

  async function remove(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить нашу локацию?') : true;
    if (!ok) return;
    await api.deleteOurLocation(id);
    showToast?.('Локация удалена');
    await refreshAll();
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Наши локации</h2>
          <p>Локации распределяются по чатам и имеют тип: апартамент или отель.</p>
        </div>
        <button onClick={() => { setEditing(null); setShowForm(true); }}>Добавить локацию</button>
      </header>

      <div className="toolbar">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию, адресу или описанию" />
        <select value={chatId} onChange={(e) => setChatId(e.target.value)}>
          <option value="all">Все чаты</option>
          {chats.map((chat) => <option key={chat.id} value={chat.id}>{chat.name}</option>)}
        </select>
      </div>

      {showForm && (
        <div className="modal-card">
          <h3>{editing ? 'Редактировать нашу локацию' : 'Новая наша локация'}</h3>
          <EntityForm mode="our" chats={chats} initial={editing} onCancel={() => { setEditing(null); setShowForm(false); }} onSubmit={save} showToast={showToast} />
        </div>
      )}

      <div className="cards-grid">
        {filtered.map((item) => (
          <article className="crm-card" key={item.id}>
            <div className="card-top">
              <h3>{item.name}</h3>
              <span className="badge own" style={{ background: item.marker_color || undefined }}>{item.marker_emoji || '🏠'} {typeLabels[item.type] || item.type}</span>
            </div>
            <p className="muted">{item.chat_name || 'Без чата'} • {item.address || 'Адрес не указан'}</p>
            <PhotoPreview item={item} onView={setPhotoViewer} />
            <p>{item.description || 'Описание не заполнено'}</p>
            <div className="meta-line">Координаты: {item.latitude || '—'}, {item.longitude || '—'}</div>
            {item.links?.length > 0 && <div className="links-list">{item.links.map((link) => <a key={link} href={link} onClick={(event) => openExternalLink(event, link)}>{link}</a>)}</div>}
            <div className="card-actions">
              <button className="secondary" onClick={() => { setEditing(item); setShowForm(true); }}>Редактировать</button>
              <button className="secondary" disabled={!item.latitude || !item.longitude} onClick={() => { setFocusMapPoint?.({ kind: 'our', id: item.id }); setPage?.('map'); }}>Показать на карте</button>
              <button className="danger" onClick={() => remove(item.id)}>Удалить</button>
            </div>
          </article>
        ))}
      </div>
      <PhotoViewer item={photoViewer} onClose={() => setPhotoViewer(null)} />
    </section>
  );
}
