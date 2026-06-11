import { useEffect, useState } from 'react';

export default function SettingsPage({ api, refreshAll, appTheme, setAppTheme, hideHints, setHideHints, panelSide, setPanelSide, showToast, requestConfirm }) {
  const [dbPath, setDbPath] = useState('');
  const [orsKey, setOrsKey] = useState('');
  const [themeDraft, setThemeDraft] = useState(appTheme || 'light');
  const [hideHintsDraft, setHideHintsDraft] = useState(Boolean(hideHints));
  const [panelSideDraft, setPanelSideDraft] = useState(panelSide || 'left');

  useEffect(() => {
    async function load() {
      setDbPath(await api.getDbPath());
      setOrsKey(await api.getSetting('openrouteservice_api_key'));
      const savedTheme = await api.getSetting('app_theme');
      const savedHideHints = await api.getSetting('hide_hints');
      const savedPanelSide = await api.getSetting('map_panel_side');
      const nextTheme = savedTheme || appTheme || 'light';
      const nextHideHints = savedHideHints === '1' || Boolean(hideHints);
      const nextPanelSide = savedPanelSide === 'right' ? 'right' : (panelSide || 'left');
      setThemeDraft(nextTheme);
      setHideHintsDraft(nextHideHints);
      setPanelSideDraft(nextPanelSide);
    }
    load();
  }, [api]);

  async function saveKey() {
    await api.setSetting('openrouteservice_api_key', orsKey.trim());
    showToast?.('Ключ openrouteservice сохранён');
  }

  async function saveInterfaceSettings() {
    await api.setSetting('app_theme', themeDraft);
    await api.setSetting('hide_hints', hideHintsDraft ? '1' : '0');
    await api.setSetting('map_panel_side', panelSideDraft);
    setAppTheme?.(themeDraft);
    setHideHints?.(hideHintsDraft);
    setPanelSide?.(panelSideDraft);
    showToast?.('Настройки интерфейса сохранены');
  }

  async function exportDb() {
    const result = await api.exportDatabase();
    if (result.ok) showToast?.('База экспортирована');
  }

  async function importDb() {
    const ok = requestConfirm ? await requestConfirm('Текущие данные будут заменены выбранной базой. Продолжить?') : true;
    if (!ok) return;
    const result = await api.importDatabase();
    if (result.ok) {
      await refreshAll();
      showToast?.('База импортирована');
    }
  }

  return (
    <section className="page settings-page">
      <header className="page-header">
        <div>
          <h2>Настройки</h2>
          <p className="hint-text">Импорт, экспорт базы, карта, маршрут и внешний вид приложения.</p>
        </div>
      </header>

      <div className="settings-grid">
        <article className="crm-card wide">
          <h3>Локальная база</h3>
          <p className="muted hint-text">Все данные хранятся на этом компьютере в одном SQLite-файле.</p>
          <div className="path-box">{dbPath}</div>
          <div className="card-actions">
            <button onClick={exportDb}>Экспортировать базу</button>
            <button className="secondary" onClick={importDb}>Импортировать базу</button>
          </div>
        </article>

        <article className="crm-card wide">
          <h3>Интерфейс</h3>
          <div className="settings-stack">
            <label>
              Тема приложения
              <select value={themeDraft} onChange={(e) => setThemeDraft(e.target.value)}>
                <option value="light">Светлая</option>
                <option value="dark">Тёмная</option>
              </select>
            </label>


            <label>
              Расположение панели на карте
              <select value={panelSideDraft} onChange={(e) => setPanelSideDraft(e.target.value)}>
                <option value="left">Слева</option>
                <option value="right">Справа</option>
              </select>
            </label>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={hideHintsDraft}
                onChange={(e) => setHideHintsDraft(e.target.checked)}
              />
              <span>Выключить подсказки и мелкий поясняющий текст</span>
            </label>
          </div>
          <div className="card-actions">
            <button onClick={saveInterfaceSettings}>Сохранить внешний вид</button>
          </div>
        </article>

        <article className="crm-card wide">
          <h3>openrouteservice API</h3>
          <p className="muted hint-text">
            Карта работает через OpenStreetMap без ключа. Ключ openrouteservice нужен для маршрута, расстояния, времени дороги и определения адреса точки.
          </p>
          <input value={orsKey} onChange={(e) => setOrsKey(e.target.value)} placeholder="Вставьте openrouteservice API Key" />
          <div className="card-actions">
            <button onClick={saveKey}>Сохранить ключ</button>
          </div>
        </article>
      </div>
    </section>
  );
}
