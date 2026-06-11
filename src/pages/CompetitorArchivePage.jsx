import { useMemo, useState } from 'react';

const archiveTypeLabels = {
  archive: 'Архив',
  movement: 'Перемещение'
};

const statusLabels = {
  active: 'На месте',
  in_progress: 'В работе',
  moved_out: 'Съехали',
  not_interesting: 'Не интересны'
};

function formatDate(value) {
  if (!value) return '—';
  try {
    return new Date(value.replace(' ', 'T')).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return value;
  }
}

function hasCoords(row) {
  return Number.isFinite(Number(row?.new_latitude)) && Number.isFinite(Number(row?.new_longitude));
}

export default function CompetitorArchivePage({ api, competitors, competitorArchive = [], refreshAll, showToast, requestConfirm, setPage, setFocusMapPoint }) {
  const [competitorId, setCompetitorId] = useState('');
  const [note, setNote] = useState('');
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const seenArchiveCompetitors = new Set();
    return competitorArchive.filter((row) => {
      if (row.archive_type === 'archive' && row.competitor_id) {
        const key = String(row.competitor_id);
        if (seenArchiveCompetitors.has(key)) return false;
        seenArchiveCompetitors.add(key);
      }
      const matchesType = type === 'all' || row.archive_type === type;
      const text = [row.competitor_name, row.title, row.old_address, row.new_address, row.note].join(' ').toLowerCase();
      return matchesType && (!q || text.includes(q));
    });
  }, [competitorArchive, query, type]);

  async function addArchiveRecord(event) {
    event.preventDefault();
    if (!competitorId) {
      showToast?.('Выберите конкурента', 'error');
      return;
    }
    await api.archiveCompetitor(Number(competitorId), { note });
    setCompetitorId('');
    setNote('');
    await refreshAll();
    showToast?.('Запись добавлена в архив');
  }

  async function deleteRecord(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить запись из архива?') : true;
    if (!ok) return;
    await api.deleteCompetitorArchive(id);
    await refreshAll();
    showToast?.('Запись архива удалена');
  }

  async function restoreCompetitor(row) {
    if (!row?.competitor_id) return;
    await api.restoreCompetitor(row.competitor_id);
    await refreshAll();
    showToast?.('Конкурент восстановлен на карте');
  }

  function showOnMap(row) {
    if (!row.competitor_id) return;
    setFocusMapPoint?.({ kind: 'competitor', id: row.competitor_id });
    setPage?.('map');
  }

  return (
    <section className="page archive-page">
      <header className="page-header">
        <div>
          <h2>Архив конкурентов</h2>
          <p>История архивирования конкурентов и автоматические записи перемещений после изменения адреса.</p>
        </div>
      </header>

      <div className="modal-card archive-add-card">
        <h3>Добавить конкурента в архив</h3>
        <form className="archive-add-form" onSubmit={addArchiveRecord}>
          <label>
            Конкурент
            <select value={competitorId} onChange={(e) => setCompetitorId(e.target.value)}>
              <option value="">Выберите конкурента</option>
              {competitors.map((item) => (
                <option key={item.id} value={item.id}>{item.name} — {item.address || 'адрес не указан'}</option>
              ))}
            </select>
          </label>
          <label>
            Комментарий
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Причина / заметка" />
          </label>
          <button type="submit">Добавить в архив</button>
        </form>
      </div>

      <div className="toolbar">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск по архиву" />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">Все записи</option>
          <option value="archive">Архивирование</option>
          <option value="movement">Перемещения</option>
        </select>
      </div>

      <div className="archive-list">
        {filtered.map((row) => (
          <article className="crm-card archive-record" key={row.id}>
            <div className="card-top">
              <h3>{row.competitor_name || 'Удалённый конкурент'}</h3>
              <span className={`badge archive-${row.archive_type}`}>{archiveTypeLabels[row.archive_type] || row.archive_type}</span>
            </div>
            <p className="muted">{formatDate(row.created_at)}</p>
            {row.competitor_status && <div className="meta-line">Текущий статус: {statusLabels[row.competitor_status] || row.competitor_status}</div>}

            {row.archive_type === 'movement' ? (
              <div className="archive-move-box">
                <div>
                  <span>Было</span>
                  <strong>{row.old_address || 'Адрес не указан'}</strong>
                  <small>{row.old_latitude || '—'}, {row.old_longitude || '—'}</small>
                </div>
                <div>
                  <span>Стало</span>
                  <strong>{row.new_address || 'Адрес не указан'}</strong>
                  <small>{row.new_latitude || '—'}, {row.new_longitude || '—'}</small>
                </div>
              </div>
            ) : (
              <p><strong>{row.title || 'Конкурент добавлен в архив'}</strong></p>
            )}

            {row.note && <p>{row.note}</p>}
            {row.current_address && row.archive_type !== 'movement' && <div className="meta-line">Текущий адрес: {row.current_address}</div>}

            <div className="card-actions archive-actions">
              {row.archive_type === 'archive' && row.competitor_id && row.competitor_archived_at ? (
                <button onClick={() => restoreCompetitor(row)}>Восстановить</button>
              ) : null}
              <button className="secondary" disabled={!row.competitor_id || row.competitor_archived_at} onClick={() => showOnMap(row)}>На карте</button>
              <button className="danger" onClick={() => deleteRecord(row.id)}>Удалить запись</button>
            </div>
          </article>
        ))}
        {!filtered.length && <div className="empty-state">Записей архива пока нет</div>}
      </div>
    </section>
  );
}
