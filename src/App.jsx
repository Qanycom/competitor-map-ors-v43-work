import { useEffect, useMemo, useState } from 'react';
import { Map, Building2, Users, Settings, MessageSquare, PanelLeftClose, PanelLeftOpen, Minus, Square, X, LayoutDashboard, Archive } from 'lucide-react';
import DashboardPage from './pages/DashboardPage.jsx';
import MapPage from './pages/MapPage.jsx';
import CompetitorsPage from './pages/CompetitorsPage.jsx';
import OurLocationsPage from './pages/OurLocationsPage.jsx';
import ChatsPage from './pages/ChatsPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import CompetitorArchivePage from './pages/CompetitorArchivePage.jsx';

const nav = [
  { id: 'dashboard', label: 'Статистика', icon: LayoutDashboard },
  { id: 'map', label: 'Карта', icon: Map },
  { id: 'competitors', label: 'Конкуренты', icon: Users },
  { id: 'archive', label: 'Архив конкурентов', icon: Archive },
  { id: 'our', label: 'Наши локации', icon: Building2 },
  { id: 'chats', label: 'Чаты', icon: MessageSquare },
  { id: 'settings', label: 'Настройки', icon: Settings }
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [chats, setChats] = useState([]);
  const [ourLocations, setOurLocations] = useState([]);
  const [competitors, setCompetitors] = useState([]);
  const [callLogs, setCallLogs] = useState([]);
  const [competitorArchive, setCompetitorArchive] = useState([]);
  const [loading, setLoading] = useState(true);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [appTheme, setAppTheme] = useState('light');
  const [hideHints, setHideHints] = useState(false);
  const [panelSide, setPanelSide] = useState('left');
  const [toast, setToast] = useState(null);
  const [confirmBox, setConfirmBox] = useState(null);
  const [focusMapPoint, setFocusMapPoint] = useState(null);
  const [showSplash, setShowSplash] = useState(true);

  const api = window.crmApi;

  function showToast(message, type = 'success') {
    setToast({ message, type, id: Date.now() });
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => setToast(null), 2600);
  }

  function requestConfirm(message) {
    return new Promise((resolve) => {
      setConfirmBox({
        message,
        id: Date.now(),
        onConfirm: () => {
          setConfirmBox(null);
          resolve(true);
        },
        onCancel: () => {
          setConfirmBox(null);
          resolve(false);
        }
      });
    });
  }

  async function refreshAll() {
    setLoading(true);
    const [chatRows, ourRows, competitorRows, callRows, archiveRows] = await Promise.all([
      api.listChats(),
      api.listOurLocations(),
      api.listCompetitors(),
      api.listCallLogs ? api.listCallLogs() : [],
      api.listCompetitorArchive ? api.listCompetitorArchive() : []
    ]);
    setChats(chatRows);
    setOurLocations(ourRows);
    setCompetitors(competitorRows);
    setCallLogs(callRows);
    setCompetitorArchive(archiveRows);
    setLoading(false);
  }

  useEffect(() => {
    refreshAll();
    const splashTimer = window.setTimeout(() => setShowSplash(false), 950);
    return () => window.clearTimeout(splashTimer);
  }, []);

  useEffect(() => {
    async function loadInterfaceSettings() {
      const savedTheme = await api.getSetting('app_theme');
      const savedHideHints = await api.getSetting('hide_hints');
      const savedPanelSide = await api.getSetting('map_panel_side');
      setAppTheme(savedTheme || 'light');
      setHideHints(savedHideHints === '1');
      setPanelSide(savedPanelSide === 'right' ? 'right' : 'left');
    }
    loadInterfaceSettings();
  }, [api]);

  useEffect(() => {
    document.body.dataset.theme = appTheme || 'light';
    document.body.classList.toggle('hints-hidden', Boolean(hideHints));
  }, [appTheme, hideHints]);

  const context = useMemo(() => ({
    api,
    chats,
    ourLocations,
    competitors,
    callLogs,
    competitorArchive,
    refreshAll,
    appTheme,
    setAppTheme,
    hideHints,
    setHideHints,
    panelSide,
    setPanelSide,
    showToast,
    requestConfirm,
    setPage,
    focusMapPoint,
    setFocusMapPoint
  }), [api, chats, ourLocations, competitors, callLogs, competitorArchive, appTheme, hideHints, panelSide, focusMapPoint]);

  return (
    <div className={sidebarCollapsed ? 'app-root sidebar-collapsed' : 'app-root'}>
      {showSplash && (
        <div className="app-splash">
          <div className="splash-card">
            <div className="splash-logo">КК</div>
            <div>
              <strong>Карта конкурентов CRM</strong>
              <span>Запуск приложения...</span>
            </div>
          </div>
        </div>
      )}

      <div className="custom-titlebar">
        <div className="titlebar-drag">
          <div className="titlebar-logo">КК</div>
          <span>Карта конкурентов CRM</span>
        </div>
        <div className="window-controls">
          <button title="Свернуть" onClick={() => api.windowMinimize()}><Minus size={16} /></button>
          <button title="Развернуть" onClick={() => api.windowMaximize()}><Square size={14} /></button>
          <button title="Закрыть" className="close" onClick={() => api.windowClose()}><X size={17} /></button>
        </div>
      </div>

      <div className="app-shell">
        <aside className="sidebar">
          <div className="brand">
            <div className="brand-logo">КК</div>
            <div className="brand-text">
              <h1>Карта конкурентов</h1>
              <p>Локальная CRM</p>
            </div>
          </div>

          <button className="sidebar-toggle" onClick={() => setSidebarCollapsed((value) => !value)}>
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
            <span>{sidebarCollapsed ? 'Развернуть' : 'Свернуть меню'}</span>
          </button>

          <nav className="nav">
            {nav.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  title={item.label}
                  className={page === item.id ? 'nav-item active' : 'nav-item'}
                  onClick={() => setPage(item.id)}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        <main className={page === 'map' ? 'main main-map' : 'main'}>
          {toast && (
            <div className={`app-toast ${toast.type}`}>
              <span>{toast.message}</span>
            </div>
          )}

          {confirmBox && (
            <div className="app-toast app-confirm success">
              <span>{confirmBox.message}</span>
              <div className="toast-actions">
                <button className="toast-button" onClick={confirmBox.onConfirm}>Да</button>
                <button className="toast-button ghost" onClick={confirmBox.onCancel}>Отмена</button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="loading-card">Загрузка локальной базы...</div>
          ) : (
            <>
              {page === 'dashboard' && <DashboardPage {...context} />}
              {page === 'map' && <MapPage {...context} />}
              {page === 'competitors' && <CompetitorsPage {...context} />}
              {page === 'archive' && <CompetitorArchivePage {...context} />}
              {page === 'our' && <OurLocationsPage {...context} />}
              {page === 'chats' && <ChatsPage {...context} />}
              {page === 'settings' && <SettingsPage {...context} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
