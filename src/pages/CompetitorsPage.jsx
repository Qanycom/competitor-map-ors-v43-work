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

const competitorTypeLabels = {
  apartment: 'Апартамент',
  hotel: 'Отель',
  salon: 'Салон'
};

const statusLabels = {
  active: 'На месте',
  in_progress: 'В работе',
  moved_out: 'Съехали',
  not_interesting: 'Не интересны'
};

export default function CompetitorsPage({ api, chats, competitors, competitorArchive = [], refreshAll, requestConfirm, showToast, setPage, setFocusMapPoint }) {
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [photoViewer, setPhotoViewer] = useState(null);

  const filtered = useMemo(() => competitors.filter((item) => {
    const matchesQuery = [item.name, item.address, item.description].join(' ').toLowerCase().includes(query.toLowerCase());
    const matchesStatus = status === 'all' || item.status === status;
    return matchesQuery && matchesStatus;
  }), [competitors, query, status]);

  async function save(payload) {
    if (editing) await api.updateCompetitor(editing.id, payload);
    else await api.createCompetitor(payload);
    setEditing(null);
    setShowForm(false);
    await refreshAll();
  }

  async function remove(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить конкурента?') : true;
    if (!ok) return;
    await api.deleteCompetitor(id);
    showToast?.('Конкурент удалён');
    await refreshAll();
  }

  async function archiveCompetitor(id) {
    await api.archiveCompetitor(id, {});
    showToast?.('Конкурент добавлен в архив');
    await refreshAll();
  }

  async function deleteArchiveRecord(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить запись архива?') : true;
    if (!ok) return;
    await api.deleteCompetitorArchive(id);
    showToast?.('Запись архива удалена');
    await refreshAll();
  }

  function itemArchiveRows(item) {
    return competitorArchive.filter((row) => Number(row.competitor_id) === Number(item.id)).slice(0, 5);
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Конкуренты</h2>
          <p>База конкурентов с адресами, статусами, описаниями и ссылками.</p>
        </div>
        <button onClick={() => { setEditing(null); setShowForm(true); }}>Добавить конкурента</button>
      </header>

      <div className="toolbar">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по названию, адресу или описанию" />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="all">Все статусы</option>
          <option value="active">На месте</option>
          <option value="in_progress">В работе</option>
          <option value="moved_out">Съехали</option>
          <option value="not_interesting">Не интересны</option>
        </select>
      </div>

      {showForm && (
        <div className="modal-card">
          <h3>{editing ? 'Редактировать конкурента' : 'Новый конкурент'}</h3>
          <EntityForm mode="competitor" chats={chats} initial={editing} onCancel={() => { setEditing(null); setShowForm(false); }} onSubmit={save} showToast={showToast} />
        </div>
      )}

      <div className="cards-grid">
        {filtered.map((item) => (
          <article className="crm-card" key={item.id}>
            <div className="card-top">
              <h3>{item.name}</h3>
              <span className={`badge ${item.status}`}>{statusLabels[item.status] || item.status}</span>
            </div>
            <p className="muted">{item.address || 'Адрес не указан'}</p>
            <div className="meta-line">Тип: {competitorTypeLabels[item.competitor_type] || item.competitor_type || 'Апартамент'}{item.chat_name ? ` • ${item.chat_name}` : ' • Без чата'}</div>
            <PhotoPreview item={item} onView={setPhotoViewer} />
            <p>{item.description || 'Описание не заполнено'}</p>
            <div className="meta-line">Координаты: {item.latitude || '—'}, {item.longitude || '—'}</div>
            {item.links?.length > 0 && <div className="links-list">{item.links.map((link) => <a key={link} href={link} onClick={(event) => openExternalLink(event, link)}>{link}</a>)}</div>}
            {itemArchiveRows(item).length > 0 && (
              <div className="card-archive-history">
                <strong>Архив / перемещения</strong>
                {itemArchiveRows(item).map((row) => (
                  <div className="archive-mini-row" key={row.id}>
                    <span>{row.archive_type === 'movement' ? 'Перемещение' : 'Архив'}</span>
                    <p>{row.archive_type === 'movement' ? `${row.old_address || '—'} → ${row.new_address || '—'}` : (row.note || row.title || 'Добавлен в архив')}</p>
                    <button className="mini-danger" onClick={() => deleteArchiveRecord(row.id)}>×</button>
                  </div>
                ))}
              </div>
            )}
            <div className="card-actions">
              <button className="secondary" onClick={() => { setEditing(item); setShowForm(true); }}>Редактировать</button>
              <button className="secondary" disabled={!item.latitude || !item.longitude} onClick={() => { setFocusMapPoint?.({ kind: 'competitor', id: item.id }); setPage?.('map'); }}>Показать на карте</button>
              <button className="secondary" onClick={() => archiveCompetitor(item.id)}>В архив</button>
              <button className="danger" onClick={() => remove(item.id)}>Удалить</button>
            </div>
          </article>
        ))}
      </div>
      <PhotoViewer item={photoViewer} onClose={() => setPhotoViewer(null)} />
    </section>
  );
}
