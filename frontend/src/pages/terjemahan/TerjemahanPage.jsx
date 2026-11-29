/**
 * TerjemahanPage.jsx
 *
 * #23 — AI Estimator Biaya & Waktu (sebelum upload file)
 * #61 — Pendaftaran Penerjemahan (peserta)
 *       Status awal setelah submit: "menunggu_pengecekan" (tagihan BELUM terbit otomatis)
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';

/* ─── TARIF & MULTIPLIER (#23 — AI Estimator) ───────────────────────────── */
const TARIF = {
  Biasa:     { base: 35000, perHal: 25000 },
  Tersumpah: { base: 75000, perHal: 60000 },
  Legalisir: { base: 50000, perHal: 40000 },
};
const MULTIPLIER = {
  'Indonesia → Inggris':  1.0,
  'Inggris → Indonesia':  1.0,
  'Indonesia → Arab':     1.4,
  'Indonesia → Mandarin': 1.5,
  'Indonesia → Jepang':   1.5,
  'Indonesia → Prancis':  1.3,
  'Indonesia → Jerman':   1.3,
};
const DURASI_PER_HAL = { Biasa: 0.6, Tersumpah: 1.0, Legalisir: 0.8 };
const JENIS_OPTIONS = Object.keys(TARIF);
const PASANGAN_OPTIONS = Object.keys(MULTIPLIER);

const rupiah = (n) => (n == null ? '—'
  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n)));

function hitungEstimasi(halaman, jenis, pasangan) {
  if (!halaman || !jenis || !pasangan || !TARIF[jenis]) return null;
  const h = Math.max(1, parseInt(halaman, 10));
  const mult = MULTIPLIER[pasangan] ?? 1;
  const min = Math.ceil((TARIF[jenis].base + TARIF[jenis].perHal * h) * mult);
  return { min, max: Math.ceil(min * 1.15), durasi: Math.max(1, Math.ceil(h * DURASI_PER_HAL[jenis])) };
}

/* ─── SHARED STYLES ──────────────────────────────────────────────────────── */
const inp = {
  width: '100%', padding: '9px 12px', border: '1.5px solid #cbd5e1',
  borderRadius: 8, fontSize: '0.92rem', boxSizing: 'border-box', background: '#fff',
};
const lbl = { display: 'block', marginBottom: 5, fontWeight: 600, fontSize: '0.83rem', color: '#374151' };

/* ─── KOMPONEN: AI ESTIMATOR (#23) ───────────────────────────────────────── */
function AIEstimator({ halaman, jenis, pasangan, onLanjut }) {
  const est = useMemo(() => hitungEstimasi(halaman, jenis, pasangan), [halaman, jenis, pasangan]);

  return (
    <div style={{ background: 'linear-gradient(135deg,#eff6ff,#f0fdf4)', border: '1.5px solid #bfdbfe', borderRadius: 12, padding: '18px 20px', marginBottom: 24 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <span style={{ background: '#1d4ed8', color: '#fff', borderRadius: 8, width: 32, height: 32, display: 'grid', placeItems: 'center', fontSize: '0.9rem', flexShrink: 0 }}>✦</span>
        <div>
          <strong style={{ fontSize: '0.9rem', color: '#1e3a5f' }}>AI Estimator Biaya &amp; Waktu</strong>
          <p style={{ margin: 0, fontSize: '0.75rem', color: '#6b7280' }}>Perkiraan sebelum mengunggah file — tidak mengikat</p>
        </div>
      </div>

      {!(halaman && jenis && pasangan) ? (
        <p style={{ fontSize: '0.82rem', color: '#6b7280', margin: 0 }}>
          Isi jumlah halaman, jenis layanan, dan pasangan bahasa untuk melihat estimasi.
        </p>
      ) : !est ? (
        <p style={{ fontSize: '0.82rem', color: '#6b7280', margin: 0 }}>Kombinasi bahasa belum tersedia.</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 10, marginBottom: 14 }}>
            {[
              { label: 'Estimasi Biaya', value: `${rupiah(est.min)} – ${rupiah(est.max)}`, sub: 'Biaya final ditentukan staf UPT', color: '#1d4ed8', bg: '#dbeafe' },
              { label: 'Estimasi Durasi', value: `${est.durasi} hari kerja`, sub: 'Sejak diterima & diverifikasi', color: '#059669', bg: '#d1fae5' },
              { label: 'Per Halaman (min)', value: rupiah(Math.ceil(est.min / Math.max(1, parseInt(halaman, 10)))), sub: `${halaman} hal. × ${jenis}`, color: '#7c3aed', bg: '#ede9fe' },
            ].map((c) => (
              <div key={c.label} style={{ background: c.bg, borderRadius: 10, padding: '12px 14px' }}>
                <p style={{ margin: '0 0 2px', fontSize: '0.72rem', color: '#6b7280', fontWeight: 600 }}>{c.label}</p>
                <p style={{ margin: '0 0 2px', fontSize: '0.88rem', fontWeight: 700, color: c.color }}>{c.value}</p>
                <p style={{ margin: 0, fontSize: '0.68rem', color: '#9ca3af' }}>{c.sub}</p>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <p style={{ margin: 0, fontSize: '0.75rem', color: '#6b7280' }}>
              ⚠ Estimasi indikatif. Biaya final ditetapkan staf setelah dokumen diperiksa.
            </p>
            {onLanjut && (
              <button type="button" onClick={onLanjut}
                style={{ background: '#1d4ed8', color: '#fff', border: 'none', borderRadius: 8, padding: '7px 14px', fontSize: '0.78rem', fontWeight: 600, cursor: 'pointer' }}>
                Lanjut ke Form →
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/* ─── KOMPONEN: STATUS TRACKER ───────────────────────────────────────────── */
const STEPS = [
  { key: 'menunggu_pengecekan', label: 'Dikirim' },
  { key: 'menunggu_pembayaran', label: 'Tagihan Terbit' },
  { key: 'menunggu_verifikasi', label: 'Bayar' },
  { key: 'terverifikasi',       label: 'Diverifikasi' },
  { key: 'dialokasikan',        label: 'Dialokasikan' },
  { key: 'dikerjakan',          label: 'Diterjemahkan' },
  { key: 'selesai',             label: 'Selesai' },
];

function StatusTracker({ status }) {
  const normalized = status === 'revisi' ? 'dikerjakan' : status;
  const idx = STEPS.findIndex((s) => s.key === normalized);
  return (
    <div style={{ display: 'flex', alignItems: 'center', overflowX: 'auto', paddingBottom: 4 }}>
      {STEPS.map((s, i) => (
        <div key={s.key} style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 60 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', flex: 1 }}>
            <div style={{
              width: 26, height: 26, borderRadius: '50%', display: 'grid', placeItems: 'center',
              background: i < idx ? '#16a34a' : i === idx ? '#1d4ed8' : '#e5e7eb',
              color: i <= idx ? '#fff' : '#9ca3af', fontSize: '0.72rem', fontWeight: 700,
            }}>{i < idx ? '✓' : i + 1}</div>
            <p style={{ margin: '4px 0 0', fontSize: '0.6rem', textAlign: 'center',
              color: i === idx ? '#1d4ed8' : i < idx ? '#16a34a' : '#9ca3af',
              fontWeight: i === idx ? 700 : 400 }}>{s.label}</p>
          </div>
          {i < STEPS.length - 1 && (
            <div style={{ height: 2, flex: 0.5, background: i < idx ? '#16a34a' : '#e5e7eb', marginBottom: 18 }} />
          )}
        </div>
      ))}
    </div>
  );
}

const STATUS_LABEL = {
  menunggu_pengecekan: { label: 'Menunggu Pengecekan Staf', cls: 'badge-warning' },
  menunggu_pembayaran: { label: 'Tagihan Terbit', cls: 'badge-accent' },
  menunggu_verifikasi: { label: 'Menunggu Verifikasi Bayar', cls: 'badge-warning' },
  terverifikasi:       { label: 'Pembayaran Terverifikasi', cls: 'badge-success' },
  dialokasikan:        { label: 'Penerjemah Ditugaskan', cls: 'badge-accent' },
  dikerjakan:          { label: 'Sedang Diterjemahkan', cls: 'badge-accent' },
  revisi:              { label: 'Revisi Diajukan', cls: 'badge-warning' },
  selesai:             { label: 'Selesai', cls: 'badge-success' },
  dibatalkan:          { label: 'Dibatalkan', cls: 'badge-danger' },
};

const tglFmt = (iso) => (iso
  ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
  : '—');

/* ─── MAIN PAGE ──────────────────────────────────────────────────────────── */
function TerjemahanPage() {
  const navigate = useNavigate();

  /* Estimator state (#23) */
  const [halaman, setHalaman] = useState('');
  const [jenis, setJenis] = useState('');
  const [pasangan, setPasangan] = useState('');

  /* Data tarif & riwayat dari API real */
  const [tarifList, setTarifList] = useState([]);
  const [loadingTarif, setLoadingTarif] = useState(true);
  const [riwayat, setRiwayat] = useState([]);
  const [loadingRiwayat, setLoadingRiwayat] = useState(true);

  /* Form state */
  const [form, setForm] = useState({
    judulDokumen: '', idTarif: '', halaman: '', catatan: '',
  });
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState('estimator');

  const loadData = useCallback(async () => {
    setLoadingTarif(true);
    setLoadingRiwayat(true);
    const [tarifRes, orderRes] = await Promise.allSettled([
      api.get('/terjemahan/tarif'),
      api.get('/terjemahan/my-orders'),
    ]);
    if (tarifRes.status === 'fulfilled') {
      setTarifList(Array.isArray(tarifRes.value.data?.data) ? tarifRes.value.data.data : []);
    } else {
      toast.error(tarifRes.reason?.response?.data?.message || 'Gagal memuat daftar tarif penerjemahan.');
    }
    if (orderRes.status === 'fulfilled') {
      setRiwayat(Array.isArray(orderRes.value.data?.data) ? orderRes.value.data.data : []);
    }
    setLoadingTarif(false);
    setLoadingRiwayat(false);
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleChange = (e) => setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const lanjutKeForm = () => {
    setForm((p) => ({ ...p, halaman: halaman || p.halaman }));
    setTab('daftar');
  };

  const selectedTarif = useMemo(
    () => tarifList.find((t) => String(t.id_tarif) === String(form.idTarif)) || null,
    [tarifList, form.idTarif],
  );

  const estimasiForm = useMemo(() => {
    const h = parseInt(form.halaman, 10);
    if (!selectedTarif || !Number.isInteger(h) || h < 1) return null;
    const biaya = Number(selectedTarif.tarif_per_halaman) * h;
    const durasi = Math.max(1, Math.ceil(Number(selectedTarif.estimasi_hari_per_halaman) * h));
    return { biaya, durasi };
  }, [selectedTarif, form.halaman]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.idTarif) {
      toast.error('Pilih jenis dokumen dan pasangan bahasa terlebih dahulu.');
      return;
    }
    if (!file) {
      toast.error('Unggah dokumen yang akan diterjemahkan terlebih dahulu.');
      return;
    }

    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('id_tarif', form.idTarif);
      fd.append('jumlah_halaman', form.halaman);
      if (form.judulDokumen.trim()) fd.append('judul_dokumen', form.judulDokumen.trim());
      if (form.catatan.trim()) fd.append('catatan', form.catatan.trim());
      fd.append('dokumen', file);

      const res = await api.post('/terjemahan/ajukan', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      toast.success(res.data?.message || 'Pengajuan berhasil dikirim! Staf UPT akan memeriksa dokumen Anda.');
      setForm({ judulDokumen: '', idTarif: '', halaman: '', catatan: '' });
      setFile(null);
      navigate('/dashboard/mahasiswa/terjemahan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengirim pengajuan penerjemahan.');
    } finally {
      setLoading(false);
    }
  };

  const TABS = [
    { id: 'estimator', label: '✦ Estimasi Biaya' },
    { id: 'daftar',    label: 'Form Pendaftaran' },
    { id: 'riwayat',   label: `Riwayat (${riwayat.length})` },
  ];

  return (
    <div style={{ maxWidth: 760, margin: '2.5rem auto', padding: '0 1.5rem' }}>
      <div style={{ marginBottom: 24 }}>
        <p style={{ margin: 0, fontSize: '0.78rem', color: '#6b7280', textTransform: 'uppercase', letterSpacing: '0.08em', fontWeight: 600 }}>
          Layanan UPT Bahasa
        </p>
        <h1 style={{ margin: '4px 0', color: '#1e3a5f', fontSize: '1.6rem', fontWeight: 800 }}>
          Jasa Penerjemahan Dokumen
        </h1>
        <p style={{ margin: 0, color: '#6b7280', fontSize: '0.88rem' }}>
          Ajukan dokumen Anda untuk diterjemahkan oleh penerjemah tersertifikasi UPT Bahasa UNIDHA.
        </p>
      </div>

      <div style={{ display: 'flex', gap: 4, borderBottom: '2px solid #e5e7eb', marginBottom: 24 }}>
        {TABS.map((t) => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} style={{
            padding: '9px 18px', border: 'none', background: 'none', cursor: 'pointer',
            fontWeight: tab === t.id ? 700 : 400,
            color: tab === t.id ? '#1e3a5f' : '#6b7280',
            borderBottom: tab === t.id ? '2px solid #1e3a5f' : '2px solid transparent',
            marginBottom: -2, fontSize: '0.85rem',
          }}>{t.label}</button>
        ))}
      </div>

      {/* ══ TAB: ESTIMATOR (#23) ══ */}
      {tab === 'estimator' && (
        <div style={{ background: '#fff', borderRadius: 14, padding: '24px 28px', boxShadow: '0 2px 20px rgba(0,0,0,0.07)' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#1e3a5f' }}>✦ Estimasi Biaya &amp; Durasi</h2>
          <p style={{ margin: '0 0 20px', color: '#6b7280', fontSize: '0.82rem' }}>
            Dapatkan perkiraan biaya sebelum mengisi form. Tidak perlu upload file dulu.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 20 }}>
            <div>
              <label style={lbl}>Jumlah Halaman</label>
              <input type="number" min="1" value={halaman} onChange={(e) => setHalaman(e.target.value)} placeholder="mis: 5" style={inp} />
            </div>
            <div>
              <label style={lbl}>Jenis Layanan</label>
              <select value={jenis} onChange={(e) => setJenis(e.target.value)} style={inp}>
                <option value="">Pilih jenis</option>
                {JENIS_OPTIONS.map((j) => <option key={j} value={j}>{j}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl}>Pasangan Bahasa</label>
              <select value={pasangan} onChange={(e) => setPasangan(e.target.value)} style={inp}>
                <option value="">Pilih pasangan</option>
                {PASANGAN_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
          </div>
          <AIEstimator halaman={halaman} jenis={jenis} pasangan={pasangan} onLanjut={lanjutKeForm} />

          <details>
            <summary style={{ cursor: 'pointer', fontSize: '0.8rem', color: '#6b7280', fontWeight: 600 }}>Lihat tabel tarif aktif sistem</summary>
            <div style={{ marginTop: 12, overflowX: 'auto' }}>
              {loadingTarif ? (
                <p style={{ fontSize: '0.8rem', color: '#6b7280' }}>Memuat tarif...</p>
              ) : tarifList.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: '#6b7280' }}>Belum ada tarif aktif terdaftar.</p>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ background: '#f8fafc' }}>
                      {['Jenis Dokumen', 'Pasangan Bahasa', 'Tarif / Halaman', 'Estimasi / Halaman'].map((h) => (
                        <th key={h} style={{ padding: '8px 12px', textAlign: 'left', borderBottom: '1px solid #e5e7eb' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {tarifList.map((t) => (
                      <tr key={t.id_tarif}>
                        <td style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9', fontWeight: 600 }}>{t.jenis_dokumen}</td>
                        <td style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9' }}>{t.bahasa_asal} → {t.bahasa_tujuan}</td>
                        <td style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9' }}>{rupiah(t.tarif_per_halaman)}</td>
                        <td style={{ padding: '8px 12px', borderBottom: '1px solid #f1f5f9' }}>{t.estimasi_hari_per_halaman} hari</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </details>
        </div>
      )}

      {/* ══ TAB: FORM PENDAFTARAN ══ */}
      {tab === 'daftar' && (
        <div style={{ background: '#fff', borderRadius: 14, padding: '24px 28px', boxShadow: '0 2px 20px rgba(0,0,0,0.07)' }}>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.05rem', color: '#1e3a5f' }}>Form Pendaftaran Penerjemahan</h2>
          <p style={{ margin: '0 0 16px', color: '#6b7280', fontSize: '0.82rem' }}>
            Setelah dikirim, status akan menjadi{' '}
            <strong style={{ color: '#d97706' }}>Menunggu Pengecekan Staf</strong>.
            Tagihan diterbitkan setelah staf memeriksa dokumen Anda.
          </p>

          {estimasiForm && (
            <div style={{ background: 'linear-gradient(135deg,#eff6ff,#f0fdf4)', border: '1.5px solid #bfdbfe', borderRadius: 10, padding: '12px 16px', marginBottom: 18, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <p style={{ margin: 0, fontSize: '0.75rem', color: '#6b7280' }}>Estimasi Biaya ({selectedTarif.jenis_dokumen})</p>
                <strong style={{ color: '#1d4ed8', fontSize: '0.96rem' }}>{rupiah(estimasiForm.biaya)}</strong>
              </div>
              <div>
                <p style={{ margin: 0, fontSize: '0.75rem', color: '#6b7280' }}>Estimasi Durasi</p>
                <strong style={{ color: '#059669', fontSize: '0.96rem' }}>{estimasiForm.durasi} hari kerja</strong>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={lbl}>Judul / Nama Dokumen *</label>
              <input
                type="text"
                name="judulDokumen"
                value={form.judulDokumen}
                onChange={handleChange}
                required
                placeholder="contoh: Ijazah S1, Transkrip Nilai, Artikel Jurnal"
                style={inp}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
              <div>
                <label style={lbl}>Jenis Dokumen &amp; Pasangan Bahasa *</label>
                <select
                  name="idTarif"
                  value={form.idTarif}
                  onChange={handleChange}
                  required
                  disabled={loadingTarif}
                  style={inp}
                >
                  <option value="">{loadingTarif ? 'Memuat tarif...' : 'Pilih tarif layanan'}</option>
                  {tarifList.map((t) => (
                    <option key={t.id_tarif} value={t.id_tarif}>
                      {t.jenis_dokumen} ({t.bahasa_asal} → {t.bahasa_tujuan}) · {rupiah(t.tarif_per_halaman)}/hal.
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label style={lbl}>Jumlah Halaman *</label>
                <input
                  type="number"
                  name="halaman"
                  min="1"
                  max="500"
                  value={form.halaman}
                  onChange={(e) => { handleChange(e); setHalaman(e.target.value); }}
                  placeholder="mis: 5"
                  required
                  style={inp}
                />
              </div>
            </div>

            <div>
              <label style={lbl}>Upload Dokumen (PDF/Word, maks 10 MB) *</label>
              <div onClick={() => document.getElementById('tjFileInput').click()} style={{
                border: '2px dashed #cbd5e1', borderRadius: 10, padding: 20, textAlign: 'center',
                cursor: 'pointer', background: file ? '#f0fdf4' : '#fafafa',
              }}>
                {file ? (
                  <div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#16a34a', fontWeight: 600 }}>{file.name}</p>
                    <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#6b7280' }}>{(file.size / 1024 / 1024).toFixed(2)} MB</p>
                  </div>
                ) : (
                  <div>
                    <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#6b7280' }}>Klik untuk memilih dokumen</p>
                    <p style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#9ca3af' }}>PDF, DOC, DOCX (maks. 10 MB)</p>
                  </div>
                )}
              </div>
              <input
                id="tjFileInput"
                type="file"
                accept=".pdf,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>

            <div>
              <label style={lbl}>Catatan Tambahan (opsional)</label>
              <textarea
                name="catatan"
                value={form.catatan}
                onChange={handleChange}
                rows={3}
                placeholder="Urgensi, format khusus, atau instruksi untuk staf/penerjemah..."
                style={{ ...inp, resize: 'vertical' }}
              />
            </div>

            <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: 10, padding: '12px 16px', fontSize: '0.8rem', color: '#78350f' }}>
              <strong>Alur:</strong> Dokumen dikirim → Staf UPT periksa → Tagihan diterbitkan → Anda unggah bukti bayar → Verifikasi → Penerjemah mengerjakan → Hasil selesai.
            </div>

            <button type="submit" disabled={loading || loadingTarif} style={{
              background: loading ? '#9ca3af' : '#1e3a5f', color: '#fff',
              padding: 12, borderRadius: 10, border: 'none', fontWeight: 700,
              fontSize: '0.95rem', cursor: loading ? 'not-allowed' : 'pointer',
            }}>
              {loading ? 'Mengirim...' : 'Kirim Pengajuan Terjemahan'}
            </button>
          </form>
        </div>
      )}

      {/* ══ TAB: RIWAYAT (LIVE API) ══ */}
      {tab === 'riwayat' && (
        <div>
          {loadingRiwayat ? (
            <div style={{ background: '#fff', borderRadius: 14, padding: '28px', textAlign: 'center', color: '#6b7280' }}>
              Memuat riwayat pesanan...
            </div>
          ) : riwayat.length === 0 ? (
            <div style={{ background: '#fff', borderRadius: 14, padding: '40px 28px', textAlign: 'center', boxShadow: '0 2px 20px rgba(0,0,0,0.07)' }}>
              <p style={{ color: '#374151', fontWeight: 600 }}>Belum ada pesanan</p>
              <p style={{ color: '#6b7280', fontSize: '0.82rem' }}>Riwayat pesanan penerjemahan Anda akan muncul di sini.</p>
              <button type="button" onClick={() => setTab('daftar')} style={{ marginTop: 12, background: '#1e3a5f', color: '#fff', border: 'none', borderRadius: 8, padding: '9px 20px', fontWeight: 600, cursor: 'pointer', fontSize: '0.85rem' }}>
                Ajukan Sekarang
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              {riwayat.map((r) => {
                const sc = STATUS_LABEL[r.status] || { label: r.status, cls: 'badge-muted' };
                return (
                  <div key={r.id_pesanan} style={{ background: '#fff', borderRadius: 14, padding: '20px 24px', boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid #f1f5f9' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ color: '#1e3a5f' }}>Pesanan #{r.id_pesanan} · {r.tarif_penerjemahan?.jenis_dokumen}</strong>
                        </div>
                        <p style={{ margin: '3px 0 0', fontSize: '0.78rem', color: '#6b7280' }}>
                          {r.tarif_penerjemahan?.bahasa_asal} → {r.tarif_penerjemahan?.bahasa_tujuan} · {r.jumlah_halaman ?? '—'} hal. · {tglFmt(r.tanggal_ajuan)}
                        </p>
                      </div>
                      <span className={`badge ${sc.cls}`} style={{ fontSize: '0.72rem' }}>{sc.label}</span>
                    </div>
                    <StatusTracker status={r.status} />
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 14, flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ fontSize: '0.78rem', color: '#6b7280' }}>
                        Estimasi: <strong style={{ color: '#1e3a5f' }}>{rupiah(r.estimasi_biaya)}</strong>
                        {r.tagihan?.total_tagihan != null && (
                          <> · Tagihan Final: <strong style={{ color: '#d97706' }}>{rupiah(r.tagihan.total_tagihan)}</strong></>
                        )}
                      </div>
                      <Link
                        to="/dashboard/mahasiswa/terjemahan"
                        style={{ background: '#1e3a5f', color: '#fff', textDecoration: 'none', borderRadius: 8, padding: '6px 14px', fontSize: '0.78rem', fontWeight: 600 }}
                      >
                        Lacak Detail Pesanan →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <style>{`
        .badge { display:inline-block; padding:2px 10px; border-radius:999px; font-weight:600; }
        .badge-warning { background:#fef3c7; color:#d97706; }
        .badge-success { background:#d1fae5; color:#065f46; }
        .badge-accent  { background:#dbeafe; color:#1d4ed8; }
        .badge-muted   { background:#f1f5f9; color:#475569; }
        .badge-danger  { background:#fee2e2; color:#991b1b; }
      `}</style>
    </div>
  );
}

export default TerjemahanPage;
