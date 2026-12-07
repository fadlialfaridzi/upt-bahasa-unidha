import { useEffect, useRef, useState } from 'react';
import api from '../../services/api.js';
import Icon from '../ui/Icon.jsx';

export const CHATBOT_OPEN_EVENT = 'upt-bahasa:open-chatbot';

const SARAN_PER_ROLE = {
  peserta: [
    'Berapa tarif penerjemahan per lembar?',
    'Bagaimana cara bayar angsuran/cicilan?',
    'Apa syarat lulus kelas pelatihan?',
    'Bagaimana cara daftar dan absen TOEFL?',
  ],
  pengajar: [
    'Bagaimana cara input nilai evaluasi peserta?',
    'Bagaimana cara membuka presensi QR?',
    'Di mana melihat hasil kuesioner dosen?',
  ],
  staf_upt: [
    'Bagaimana alur verifikasi pembayaran & cicilan?',
    'Bagaimana cara merilis jadwal sesi TOEFL?',
  ],
  super_admin: [
    'Apa saja yang bisa dipantau di Monitoring?',
    'Bagaimana alur persetujuan override kuota TOEFL?',
  ],
};

function pesanAwal(user) {
  const nama = (user?.nama_lengkap || '').split(/\s+/)[0] || 'Pengguna';
  return {
    id: 'welcome',
    role: 'assistant',
    content: `Halo ${nama}! Saya Asisten AI UPT Bahasa UNIDHA. Ada yang bisa saya bantu hari ini?`,
  };
}

export default function ChatbotWidget({ user }) {
  const storageKey = `upt_bahasa_chat_${user?.id_pengguna || user?.id || user?.role || 'guest'}`;
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // abaikan error localStorage
    }
    return [pesanAwal(user)];
  });
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // abaikan error localStorage
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [open, messages, loading]);

  useEffect(() => {
    const handleOpen = (event) => {
      setOpen(true);
      if (typeof event.detail?.prompt === 'string') setInput(event.detail.prompt);
    };

    window.addEventListener(CHATBOT_OPEN_EVENT, handleOpen);
    return () => window.removeEventListener(CHATBOT_OPEN_EVENT, handleOpen);
  }, []);

  const kirimPesan = async (teks) => {
    const isi = (teks ?? input).trim();
    if (!isi || loading) return;

    const userMsg = { id: `u_${Date.now()}`, role: 'user', content: isi };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (teks === undefined) setInput('');
    setError('');
    setLoading(true);

    try {
      const payloadMessages = nextMessages
        .filter((m) => m.id !== 'welcome')
        .slice(-12)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await api.post('/chatbot/chat', { messages: payloadMessages });
      const reply = res.data?.reply || 'Maaf, saya belum menerima jawaban.';
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', content: reply },
      ]);
    } catch (err) {
      const msg = err.response?.data?.message || 'Gagal menghubungi Asisten AI. Coba lagi.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const resetChat = () => {
    setMessages([pesanAwal(user)]);
    setError('');
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      kirimPesan();
    }
  };

  const saran = SARAN_PER_ROLE[user?.role] || SARAN_PER_ROLE.peserta;
  const baruMulai = messages.length <= 1;

  return (
    <div
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 60,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 12,
      }}
    >
      {open && (
        <section
          aria-label="Asisten AI UPT Bahasa"
          style={{
            width: 'min(380px, calc(100vw - 32px))',
            height: 'min(520px, calc(100vh - 104px))',
            background: '#ffffff',
            borderRadius: 16,
            border: '1px solid var(--line, #e2e8f0)',
            boxShadow: '0 20px 45px rgba(15, 23, 42, 0.18)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <header
            style={{
              padding: '12px 14px',
              background: 'var(--brand-900, #0f2d28)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 10,
                  background: 'rgba(255,255,255,0.14)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Icon name="chat" size={17} />
              </span>
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: 'block', fontSize: '0.9rem', lineHeight: 1.2 }}>
                  Asisten AI UPT Bahasa
                </strong>
                <small style={{ fontSize: '0.72rem', opacity: 0.8 }}>
                  Tanya seputar layanan &amp; panduan
                </small>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={resetChat}
                title="Mulai percakapan baru"
                aria-label="Reset percakapan"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'rgba(255,255,255,0.85)',
                  cursor: 'pointer',
                  padding: 6,
                  borderRadius: 8,
                  display: 'inline-flex',
                }}
              >
                <Icon name="refresh" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                title="Tutup chat"
                aria-label="Tutup chat"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#ffffff',
                  cursor: 'pointer',
                  padding: 6,
                  borderRadius: 8,
                  display: 'inline-flex',
                }}
              >
                <Icon name="x" size={17} />
              </button>
            </div>
          </header>

          <div
            ref={listRef}
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              background: '#f8fafc',
            }}
          >
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: isUser ? 'flex-end' : 'flex-start',
                    maxWidth: '85%',
                    padding: '9px 12px',
                    borderRadius: isUser ? '14px 14px 4px 14px' : '14px 14px 14px 4px',
                    background: isUser ? 'var(--brand-800, #134e4a)' : '#ffffff',
                    color: isUser ? '#ffffff' : 'var(--ink, #0f172a)',
                    border: isUser ? 'none' : '1px solid var(--line, #e2e8f0)',
                    fontSize: '0.84rem',
                    lineHeight: 1.48,
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-word',
                  }}
                >
                  {m.content}
                </div>
              );
            })}

            {baruMulai && !loading && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                {saran.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => kirimPesan(s)}
                    style={{
                      fontSize: '0.75rem',
                      padding: '6px 10px',
                      borderRadius: 999,
                      border: '1px solid var(--line, #cbd5e1)',
                      background: '#ffffff',
                      color: 'var(--brand-800, #134e4a)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {loading && (
              <div
                style={{
                  alignSelf: 'flex-start',
                  padding: '8px 12px',
                  borderRadius: '14px 14px 14px 4px',
                  background: '#ffffff',
                  border: '1px solid var(--line, #e2e8f0)',
                  fontSize: '0.8rem',
                  color: 'var(--muted, #64748b)',
                }}
              >
                Sedang mengetik...
              </div>
            )}

            {error && (
              <div
                role="alert"
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: '0.78rem',
                }}
              >
                {error}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              kirimPesan();
            }}
            style={{
              padding: 10,
              borderTop: '1px solid var(--line, #e2e8f0)',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'flex-end',
              gap: 8,
            }}
          >
            <textarea
              rows={1}
              className="input"
              placeholder="Tulis pertanyaan Anda..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              style={{
                flex: 1,
                resize: 'none',
                minHeight: 38,
                maxHeight: 96,
                padding: '8px 10px',
                fontSize: '0.84rem',
              }}
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!input.trim() || loading}
              aria-label="Kirim pesan"
              style={{ height: 38, padding: '0 12px', flexShrink: 0 }}
            >
              <Icon name="arrowRight" size={16} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Tutup Asisten AI' : 'Buka Asisten AI'}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 8,
          padding: open ? '12px' : '12px 16px',
          borderRadius: 999,
          border: 'none',
          background: 'var(--brand-900, #0f2d28)',
          color: '#ffffff',
          fontWeight: 600,
          fontSize: '0.86rem',
          cursor: 'pointer',
          boxShadow: '0 10px 25px rgba(15, 45, 40, 0.28)',
        }}
      >
        <Icon name={open ? 'x' : 'chat'} size={18} />
        {!open && <span>Tanya AI</span>}
      </button>
    </div>
  );
}
