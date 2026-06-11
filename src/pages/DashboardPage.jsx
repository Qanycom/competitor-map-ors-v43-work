import { useMemo, useState } from 'react';
import { AlertCircle, BarChart3, Building2, Camera, MapPin, Phone, Users } from 'lucide-react';

const statusLabels = {
  active: 'На месте',
  in_progress: 'В работе',
  moved_out: 'Съехали',
  not_interesting: 'Не интересны'
};

const ourTypeLabels = {
  apartment: 'Апартаменты',
  hotel: 'Отели'
};

const competitorTypeLabels = {
  apartment: 'Апартаменты',
  hotel: 'Отели',
  salon: 'Салоны'
};

const callStatusLabels = {
  waiting: 'В ожидании',
  called: 'Позвонили'
};

function hasCoords(item) {
  const lat = Number(item?.latitude);
  const lng = Number(item?.longitude);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function photosCount(items) {
  return items.reduce((sum, item) => sum + (Array.isArray(item.photos) ? item.photos.length : 0), 0);
}

function countBy(items, key, fallback = 'Не указано') {
  return items.reduce((acc, item) => {
    const value = item?.[key] || fallback;
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
}

function percent(value, total) {
  if (!total) return 0;
  return Math.round((value / total) * 100);
}

function StatCard({ icon: Icon, title, value, hint }) {
  return (
    <article className="dashboard-stat-card">
      <div className="dashboard-stat-icon"><Icon size={22} /></div>
      <div>
        <span>{title}</span>
        <strong>{value}</strong>
        {hint ? <p>{hint}</p> : null}
      </div>
    </article>
  );
}

function Bars({ title, data, labels = {} }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...entries.map(([, value]) => value));

  return (
    <article className="dashboard-panel">
      <h3>{title}</h3>
      {entries.length ? (
        <div className="dashboard-bars">
          {entries.map(([key, value]) => (
            <div className="dashboard-bar-row" key={key}>
              <div className="dashboard-bar-label">
                <span>{labels[key] || key}</span>
                <strong>{value}</strong>
              </div>
              <div className="dashboard-bar-track">
                <i style={{ width: `${Math.max(8, Math.round((value / max) * 100))}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="dashboard-empty">Пока нет данных</p>
      )}
    </article>
  );
}

function CallsBox({ api, competitors, callLogs = [], refreshAll, showToast, requestConfirm, setPage, setFocusMapPoint }) {
  const [competitorId, setCompetitorId] = useState('');
  const [status, setStatus] = useState('waiting');
  const [result, setResult] = useState('');

  async function addCall(event) {
    event.preventDefault();
    await api.createCallLog({ competitor_id: competitorId || null, status, result });
    setCompetitorId('');
    setStatus('waiting');
    setResult('');
    showToast?.('Прозвон добавлен');
    await refreshAll?.();
  }

  async function updateCall(id, patch) {
    const current = callLogs.find((item) => Number(item.id) === Number(id));
    if (!current) return;
    await api.updateCallLog(id, { ...current, ...patch });
    await refreshAll?.();
  }

  async function deleteCall(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить прозвон?') : true;
    if (!ok) return;
    await api.deleteCallLog(id);
    showToast?.('Прозвон удалён');
    await refreshAll?.();
  }

  return (
    <article className="dashboard-panel calls-panel">
      <div className="calls-panel-head">
        <div>
          <h3>Прозвоны</h3>
          <p>Локация конкурента, статус и результат звонка.</p>
        </div>
        <Phone size={22} />
      </div>

      <form className="calls-form" onSubmit={addCall}>
        <select value={competitorId} onChange={(e) => setCompetitorId(e.target.value)}>
          <option value="">Локация конкурента</option>
          {competitors.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="waiting">В ожидании</option>
          <option value="called">Позвонили</option>
        </select>
        <input value={result} onChange={(e) => setResult(e.target.value)} placeholder="Результат" />
        <button type="submit">Добавить прозвон</button>
      </form>

      <div className="calls-list">
        {callLogs.length ? callLogs.slice(0, 10).map((call) => {
          const competitor = competitors.find((item) => Number(item.id) === Number(call.competitor_id));
          return (
            <div className="call-row" key={call.id}>
              <div className="call-row-main">
                <strong>{call.competitor_name || competitor?.name || 'Конкурент не выбран'}</strong>
                <span>{call.result || 'Результат не заполнен'}</span>
                <small>{call.competitor_address || competitor?.address || 'Адрес не указан'}</small>
              </div>
              <div className="call-row-actions">
                <select value={call.status || 'waiting'} onChange={(e) => updateCall(call.id, { status: e.target.value })}>
                  <option value="waiting">В ожидании</option>
                  <option value="called">Позвонили</option>
                </select>
                {competitor && hasCoords(competitor) && (
                  <button className="secondary compact-button" onClick={() => { setFocusMapPoint?.({ kind: 'competitor', id: competitor.id }); setPage?.('map'); }}>На карте</button>
                )}
                <button className="danger compact-button" onClick={() => deleteCall(call.id)}>Удалить</button>
              </div>
            </div>
          );
        }) : <p className="dashboard-empty">Прозвонов пока нет</p>}
      </div>
    </article>
  );
}

export default function DashboardPage({ api, chats, ourLocations, competitors, callLogs, refreshAll, showToast, requestConfirm, setPage, setFocusMapPoint }) {
  const ourWithCoords = ourLocations.filter(hasCoords).length;
  const competitorsWithCoords = competitors.filter(hasCoords).length;
  const totalPoints = ourLocations.length + competitors.length;
  const pointsWithCoords = ourWithCoords + competitorsWithCoords;

  const competitorsByStatus = countBy(competitors, 'status');
  const competitorsByType = countBy(competitors, 'competitor_type');
  const ourByType = countBy(ourLocations, 'type');
  const callByStatus = countBy(callLogs || [], 'status');

  const chatRows = chats.map((chat) => {
    const ourCount = ourLocations.filter((item) => Number(item.chat_id) === Number(chat.id)).length;
    const competitorCount = competitors.filter((item) => Number(item.chat_id) === Number(chat.id)).length;
    return { ...chat, ourCount, competitorCount, total: ourCount + competitorCount };
  });

  const locationsWithoutCoords = [...ourLocations, ...competitors].filter((item) => !hasCoords(item));

  return (
    <section className="page dashboard-page">
      <header className="page-header">
        <div>
          <h2>Статистика</h2>
          <p className="hint-text">Сводка по нашим локациям, конкурентам, прозвонам, чатам и заполненности базы.</p>
        </div>
      </header>

      <div className="dashboard-grid-stats">
        <StatCard icon={Building2} title="Наши локации" value={ourLocations.length} hint={`${ourWithCoords} с координатами`} />
        <StatCard icon={Users} title="Конкуренты" value={competitors.length} hint={`${competitorsWithCoords} с координатами`} />
        <StatCard icon={MapPin} title="Точек на карте" value={pointsWithCoords} hint={`${percent(pointsWithCoords, totalPoints)}% базы`} />
        <StatCard icon={Camera} title="Фото в базе" value={photosCount([...ourLocations, ...competitors])} hint="хранятся локально" />
      </div>

      <div className="dashboard-main-grid">
        <Bars title="Конкуренты по статусам" data={competitorsByStatus} labels={statusLabels} />
        <Bars title="Типы конкурентов" data={competitorsByType} labels={competitorTypeLabels} />
        <Bars title="Типы наших локаций" data={ourByType} labels={ourTypeLabels} />
        <Bars title="Статусы прозвонов" data={callByStatus} labels={callStatusLabels} />

        <article className="dashboard-panel">
          <h3>Чаты</h3>
          {chatRows.length ? (
            <div className="dashboard-chat-list">
              {chatRows.map((chat) => (
                <div className="dashboard-chat-row" key={chat.id}>
                  <div>
                    <strong>{chat.name}</strong>
                    <span>{chat.ourCount} наших · {chat.competitorCount} конкурентов</span>
                  </div>
                  <b>{chat.total}</b>
                </div>
              ))}
            </div>
          ) : <p className="dashboard-empty">Чаты не созданы</p>}
        </article>

        <CallsBox
          api={api}
          competitors={competitors}
          callLogs={callLogs}
          refreshAll={refreshAll}
          showToast={showToast}
          requestConfirm={requestConfirm}
          setPage={setPage}
          setFocusMapPoint={setFocusMapPoint}
        />
      </div>

      {locationsWithoutCoords.length > 0 && (
        <article className="dashboard-warning-panel">
          <AlertCircle size={20} />
          <div>
            <strong>Есть точки без координат: {locationsWithoutCoords.length}</strong>
            <p>Они не будут отображаться на карте и не смогут участвовать в маршрутах, пока не добавить координаты.</p>
          </div>
        </article>
      )}
    </section>
  );
}
