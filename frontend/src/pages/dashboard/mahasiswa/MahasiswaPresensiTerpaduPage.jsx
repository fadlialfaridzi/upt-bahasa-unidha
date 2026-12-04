import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import QRCameraScanner from '../../../components/ui/QRCameraScanner.jsx';
import { PageHeader } from '../../../components/dashboard/Widgets.jsx';
import MahasiswaPresensiEwsPage from './MahasiswaPresensiEwsPage.jsx';
import MahasiswaAbsensiToeflPage from './MahasiswaAbsensiToeflPage.jsx';

function ekstrakTokenQr(rawText) {
  let token = String(rawText || '').trim();
  if (!token) return '';
  try {
    if (token.includes('://') || token.includes('token=')) {
      const url = new URL(token.startsWith('http') ? token : `https://dummy.local/${token.replace(/^\/+/, '')}`);
      const q = url.searchParams.get('token');
      if (q) token = q.trim();
    }
  } catch {
    if (token.includes('token=')) {
      token = token.split('token=')[1].split('&')[0].trim();
    }
  }
  return token.toUpperCase();
}

export default function MahasiswaPresensiTerpaduPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') === 'toefl' ? 'toefl' : 'pelatihan';
  const [tab, setTab] = useState(initialTab);
  const [tokenInput, setTokenInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const autoScannedRef = useRef('');

  const kirimToken = useCallback(async (rawToken) => {
    const token = ekstrakTokenQr(rawToken);
    if (!token) {
      toast.warning('Silakan masukkan kode token atau pindai QR presensi');
      return;
    }

    setSubmitting(true);
    setScanFeedback(null);
    try {
      const res = await api.post('/presensi/scan', { token_qr: token });
      const jenis = res.data?.jenis === 'toefl' ? 'toefl' : 'pelatihan';
      const msg = res.data?.message || 'Presensi berhasil dicatat!';
      toast.success(msg);
      setScanFeedback({ ok: true, jenis, message: msg });
      setTokenInput('');
      setTab(jenis);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      const msg = err.response?.data?.message || 'Kode QR / token tidak valid atau sesi presensi sudah ditutup.';
      toast.error(msg);
      setScanFeedback({ ok: false, message: msg });
    } finally {
      setSubmitting(false);
    }
  }, []);

  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (!tokenParam || autoScannedRef.current === tokenParam) return;
    autoScannedRef.current = tokenParam;
    const next = new URLSearchParams(searchParams);
    next.delete('token');
    setSearchParams(next, { replace: true });
    kirimToken(tokenParam);
  }, [searchParams, setSearchParams, kirimToken]);

  const handleSubmitManual = (e) => {
    e.preventDefault();
    if (!submitting) kirimToken(tokenInput);
  };

  const handleScanCamera = (decodedText) => {
    setShowCamera(false);
    kirimToken(decodedText);
  };

  const pilihTab = (nextTab) => {
    setTab(nextTab);
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'pelatihan') next.delete('tab');
    else next.set('tab', nextTab);
    setSearchParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        eyebrow="Portal Peserta / Presensi & Absensi"
        title="Presensi & Absensi QR"
        subtitle="Pindai satu QR Code untuk presensi kelas Pelatihan Bahasa maupun absensi ujian TOEFL — sistem mendeteksi jenis jadwal secara otomatis."
        action={
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => setRefreshKey((k) => k + 1)}
            disabled={submitting}
          >
            <Icon name="refresh" size={15} /> Muat ulang
          </button>
        }
      />

      {/* Panel Scan Terpadu */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        <section
          style={{
            background: '#fff',
            borderRadius: '12px',
            border: '1px solid var(--line)',
            padding: '22px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                background: 'var(--brand-50, #f0fdf4)',
                color: 'var(--brand-800)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="qr" size={22} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.08rem', color: 'var(--brand-900)' }}>Scan QR / Input Token</h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--muted)' }}>
                Berlaku untuk QR Kelas Pelatihan maupun QR Ujian TOEFL
              </span>
            </div>
          </div>

          {scanFeedback && (
            <div
              role="status"
              style={{
                marginBottom: 14,
                padding: '10px 12px',
                borderRadius: 8,
                fontSize: '0.84rem',
                background: scanFeedback.ok ? '#f0fdf4' : '#fef2f2',
                border: `1px solid ${scanFeedback.ok ? '#bbf7d0' : '#fecaca'}`,
                color: scanFeedback.ok ? '#166534' : '#b91c1c',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <span>{scanFeedback.message}</span>
              {scanFeedback.ok && (
                <span className="badge badge-success">
                  {scanFeedback.jenis === 'toefl' ? 'Absensi TOEFL' : 'Presensi Pelatihan'}
                </span>
              )}
            </div>
          )}

          {showCamera ? (
            <QRCameraScanner
              onScan={handleScanCamera}
              onClose={() => setShowCamera(false)}
            />
          ) : (
            <div style={{ display: 'grid', gap: '14px' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => { setScanFeedback(null); setShowCamera(true); }}
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '12px 16px',
                  fontSize: '0.95rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <Icon name="camera" size={18} />
                {submitting ? 'Memproses QR...' : 'Buka Kamera & Scan QR'}
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--muted)', fontSize: '0.78rem' }}>
                <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
                <span>atau masukkan token manual</span>
                <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />
              </div>

              <form onSubmit={handleSubmitManual} style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  className="input"
                  placeholder="Contoh: ABCD1234"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value.toUpperCase())}
                  disabled={submitting}
                  style={{ flex: 1, textTransform: 'uppercase', fontFamily: 'monospace', letterSpacing: '0.06em' }}
                />
                <button type="submit" className="btn btn-outline" disabled={submitting || !tokenInput.trim()}>
                  {submitting ? 'Mengirim...' : 'Kirim'}
                </button>
              </form>
            </div>
          )}
        </section>

        <section
          style={{
            background: '#fff',
            borderRadius: '12px',
            border: '1px solid var(--line)',
            padding: '22px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.02rem', color: 'var(--brand-900)' }}>
              Cara Kerja Presensi Terpadu
            </h3>
            <div style={{ display: 'grid', gap: '10px', fontSize: '0.84rem', color: 'var(--ink-2)' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <span className="badge badge-accent">1</span>
                <span>Pindai QR atau masukkan token yang ditampilkan dosen (Pelatihan) atau pengawas (TOEFL).</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <span className="badge badge-accent">2</span>
                <span>Sistem mendeteksi otomatis apakah QR milik <strong>Kelas Pelatihan</strong> atau <strong>Jadwal TOEFL</strong>.</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <span className="badge badge-success">3</span>
                <span>Kehadiran langsung tercatat ke kelas pelatihan atau sesi ujian TOEFL Anda.</span>
              </div>
            </div>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '10px', marginTop: '14px', fontSize: '0.76rem', color: 'var(--muted)' }}>
            Ketentuan Pelatihan: minimal kehadiran <strong>75%</strong> (EWS) untuk kelayakan sertifikat.
          </div>
        </section>
      </div>

      {/* Tab Riwayat & Status Kehadiran */}
      <nav className="tabs" aria-label="Kategori presensi" style={{ marginBottom: 18 }}>
        <button
          type="button"
          className={`tab${tab === 'pelatihan' ? ' active' : ''}`}
          onClick={() => pilihTab('pelatihan')}
          aria-current={tab === 'pelatihan' ? 'page' : undefined}
        >
          <Icon name="book" size={16} /> Pelatihan &amp; EWS
        </button>
        <button
          type="button"
          className={`tab${tab === 'toefl' ? ' active' : ''}`}
          onClick={() => pilihTab('toefl')}
          aria-current={tab === 'toefl' ? 'page' : undefined}
        >
          <Icon name="graduation" size={16} /> Absensi TOEFL
        </button>
      </nav>

      {tab === 'pelatihan' ? (
        <MahasiswaPresensiEwsPage embedded refreshKey={refreshKey} />
      ) : (
        <MahasiswaAbsensiToeflPage embedded refreshKey={refreshKey} />
      )}
    </>
  );
}
