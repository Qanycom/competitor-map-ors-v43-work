import { useMemo, useState } from 'react';

export default function ChatsPage({ api, chats, ourLocations, refreshAll, requestConfirm, showToast }) {
  const [name, setName] = useState('');
  const [selectedChatId, setSelectedChatId] = useState(null);

  const selectedChat = useMemo(() => {
    return chats.find((chat) => Number(chat.id) === Number(selectedChatId)) || null;
  }, [chats, selectedChatId]);

  const selectedLocations = useMemo(() => {
    if (!selectedChat) return [];
    return ourLocations.filter((item) => Number(item.chat_id) === Number(selectedChat.id));
  }, [ourLocations, selectedChat]);

  async function create() {
    const clean = name.trim();
    if (!clean) { showToast?.('Введите название чата', 'error'); return; }
    await api.createChat({ name: clean });
    showToast?.('Чат создан');
    setName('');
    await refreshAll();
  }

  async function saveSelected() {
    if (!selectedChat) return;
    const clean = name.trim();
    if (!clean) { showToast?.('Введите название чата', 'error'); return; }
    await api.updateChat(selectedChat.id, { name: clean });
    showToast?.('Чат обновлён');
    await refreshAll();
  }

  async function remove(id) {
    const ok = requestConfirm ? await requestConfirm('Удалить чат? Локации останутся без чата.') : true;
    if (!ok) return;
    await api.deleteChat(id);
    showToast?.('Чат удалён');
    if (Number(selectedChatId) === Number(id)) {
      setSelectedChatId(null);
      setName('');
    }
    await refreshAll();
  }

  function openDetails(chat) {
    setSelectedChatId(chat.id);
    setName(chat.name);
  }

  function countLocations(chatId) {
    return ourLocations.filter((item) => Number(item.chat_id) === Number(chatId)).length;
  }

  return (
    <section className="page">
      <header className="page-header">
        <div>
          <h2>Чаты</h2>
          <p>Настройка групп, по которым распределяются наши локации. При редактировании открываются свойства чата и список локаций.</p>
        </div>
      </header>

      <div className="inline-form">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={selectedChat ? 'Название выбранного чата' : 'Название нового чата'} />
        {selectedChat ? (
          <>
            <button onClick={saveSelected}>Сохранить</button>
            <button className="secondary" onClick={() => { setSelectedChatId(null); setName(''); }}>Новый чат</button>
          </>
        ) : (
          <button onClick={create}>Добавить чат</button>
        )}
      </div>

      {selectedChat && (
        <div className="modal-card chat-details-card">
          <div className="card-top">
            <div>
              <h3>Свойства чата: {selectedChat.name}</h3>
              <p className="muted">ID: {selectedChat.id}</p>
            </div>
            <span className="badge own">Локаций: {selectedLocations.length}</span>
          </div>

          <div className="details-grid">
            <div className="meta-line"><strong>Создан:</strong> {selectedChat.created_at || '—'}</div>
            <div className="meta-line"><strong>Обновлен:</strong> {selectedChat.updated_at || '—'}</div>
            <div className="meta-line"><strong>Кол-во локаций:</strong> {selectedLocations.length}</div>
          </div>

          <h4>Локации в этом чате</h4>
          {selectedLocations.length === 0 ? (
            <p className="muted">В этом чате пока нет локаций.</p>
          ) : (
            <div className="table-card nested-table">
              <table>
                <thead>
                  <tr>
                    <th>Название</th>
                    <th>Тип</th>
                    <th>Адрес</th>
                    <th>Координаты</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedLocations.map((location) => (
                    <tr key={location.id}>
                      <td>{location.name}</td>
                      <td>{location.type === 'hotel' ? 'Отель' : 'Апартамент'}</td>
                      <td>{location.address || '—'}</td>
                      <td>{location.latitude || '—'}, {location.longitude || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <div className="table-card">
        <table>
          <thead>
            <tr>
              <th>Название</th>
              <th>Локаций</th>
              <th>Дата создания</th>
              <th>Действия</th>
            </tr>
          </thead>
          <tbody>
            {chats.map((chat) => (
              <tr key={chat.id}>
                <td>{chat.name}</td>
                <td>{countLocations(chat.id)}</td>
                <td>{chat.created_at || '—'}</td>
                <td className="table-actions">
                  <button className="secondary" onClick={() => openDetails(chat)}>Открыть / редактировать</button>
                  <button className="danger" onClick={() => remove(chat.id)}>Удалить</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
