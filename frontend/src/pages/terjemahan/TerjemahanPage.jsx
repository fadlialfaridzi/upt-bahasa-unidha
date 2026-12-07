/**
 * TerjemahanPage.jsx
 *
 * #61 — Pendaftaran Penerjemahan (peserta)
 *       Status awal setelah submit: "menunggu_pengecekan" (tagihan BELUM terbit otomatis)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Icon from '../../components/ui/Icon.jsx';
import { PageHeader, Panel } from '../../components/dashboard/Widgets.jsx';
import { CHATBOT_OPEN_EVENT } from '../../components/dashboard/ChatbotWidget.jsx';
import ProfilBelumLengkapGate from '../../components/dashboard/ProfilBelumLengkapGate.jsx';
import { cekProfilPeserta } from '../../utils/profil.js';
import {
  ATURAN_PENERJEMAHAN_WAJIB,
  KATEGORI_TERJEMAHAN,
  ringkasTierDurasi,
} from '../../utils/terjemahanAturan.js';

const rupiah = (n) => (n == null ? '—'
  : new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n)));

/* ─── KOMPONEN: KETENTUAN WAJIB LAYANAN ──────────────────────────────────── */
function DaftarKetentuanWajib() {
  return (
    <div className="translation-flow-note" role="note" style={{ alignItems: 'flex-start' }}>
      <Icon name="clock" size={17} />
      <div style={{ display: 'grid', gap: 4 }}>
        <strong style={{ fontSize: '0.82rem' }}>Ketentuan pengerjaan &amp; perhitungan lembar:</strong>
        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 3, fontSize: '0.8rem' }}>
          {ATURAN_PENERJEMAHAN_WAJIB.map((aturan) => (
            <li key={aturan}>{aturan}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/* ─── MAIN PAGE ──────────────────────────────────────────────────────────── */
function TerjemahanPage() {
  const { user } = useAuth();
  const profilLengkap = cekProfilPeserta(user).lengkap;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDashboard = pathname.startsWith('/dashboard/');
  const fileInputRef = useRef(null);
  const judulInputRef = useRef(null);

  /* Data tarif & jumlah pesanan dari API real */
  const [tarifList, setTarifList] = useState([]);
  const [loadingTarif, setLoadingTarif] = useState(true);
  const [riwayat, setRiwayat] = useState([]);
  const [loadingRiwayat, setLoadingRiwayat] = useState(true);

  /* Form state */
  const [form, setForm] = useState({
    judulDokumen: '', idTarif: '', halaman: '', catatan: '',
  });
  const [file, setFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [loading, setLoading] = useState(false);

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

  const bukaChatbotHarga = () => {
    window.dispatchEvent(new CustomEvent(CHATBOT_OPEN_EVENT, {
      detail: { prompt: 'Berapa tarif penerjemahan per lembar untuk setiap kategori dokumen dan pasangan bahasa?' },
    }));
  };
  const handleFilePick = (picked) => {
    if (!picked) return;
    setFile(picked);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) handleFilePick(dropped);
  };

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

  const content = (
    <>
      <PageHeader
        className="translation-page-header"
        eyebrow="Portal Peserta / Penerjemahan"
        title="Ajukan penerjemahan dokumen"
        subtitle="Lengkapi detail dokumen untuk diterjemahkan oleh tim UPT Bahasa UNIDHA. Tagihan diterbitkan setelah staf memeriksa berkas Anda."
        action={(
          <Link to="/dashboard/mahasiswa/terjemahan" className="btn btn-outline">
            <Icon name="languages" size={16} />
            <span>Pesanan saya</span>
            {!loadingRiwayat && riwayat.length > 0 && (
              <span className="translation-count-pill">{riwayat.length}</span>
            )}
          </Link>
        )}
      />

      {!profilLengkap ? (
        <ProfilBelumLengkapGate user={user} namaLayanan="Jasa Penerjemahan" />
      ) : (
      <div className="translation-apply-grid">
        {/* ══ KOLOM KIRI: FORM PENGAJUAN DOKUMEN ══ */}
        <Panel
          title="Form pengajuan dokumen"
          subtitle="Status awal setelah dikirim adalah Menunggu pengecekan staf."
          icon="file"
        >
          <form onSubmit={handleSubmit} className="translation-form">
            <div className="field">
              <label htmlFor="judul-dokumen" className="field-label">
                Judul / nama dokumen *
              </label>
              <input
                ref={judulInputRef}
                id="judul-dokumen"
                type="text"
                name="judulDokumen"
                className="input input-plain"
                value={form.judulDokumen}
                onChange={handleChange}
                required
                placeholder="Contoh: Ijazah S1, Transkrip Nilai, atau Abstrak Skripsi"
              />
            </div>

            <div className="translation-form-row">
              <div className="field">
                <label htmlFor="tarif-dokumen" className="field-label">
                  Jenis dokumen &amp; pasangan bahasa *
                </label>
                <select
                  id="tarif-dokumen"
                  name="idTarif"
                  className="input input-plain select"
                  value={form.idTarif}
                  onChange={handleChange}
                  required
                  disabled={loadingTarif}
                >
                  <option value="">{loadingTarif ? 'Memuat daftar tarif...' : 'Pilih tarif layanan'}</option>
                  {tarifList.map((t) => (
                    <option key={t.id_tarif} value={t.id_tarif}>
                      {t.jenis_dokumen} ({t.bahasa_asal} → {t.bahasa_tujuan}) · {rupiah(t.tarif_per_halaman)}/lbr
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="jumlah-halaman" className="field-label">
                  Jumlah halaman / lembar *
                </label>
                <input
                  id="jumlah-halaman"
                  type="number"
                  name="halaman"
                  className="input input-plain"
                  min="1"
                  max="500"
                  value={form.halaman}
                  onChange={handleChange}
                  placeholder="mis. 5"
                  required
                />
              </div>
            </div>

            <div className="field">
              <span className="field-label">Unggah dokumen sumber (PDF / Word, maks. 10 MB) *</span>
              <div
                role="button"
                tabIndex={0}
                className={`translation-dropzone${dragActive ? ' is-drag' : ''}${file ? ' has-file' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
              >
                <span className="translation-dropzone-icon">
                  <Icon name={file ? 'file' : 'upload'} size={20} />
                </span>
                {file ? (
                  <div className="translation-dropzone-meta">
                    <strong>{file.name}</strong>
                    <span>{(file.size / 1024 / 1024).toFixed(2)} MB · Klik untuk mengganti file</span>
                  </div>
                ) : (
                  <div className="translation-dropzone-meta">
                    <strong>Klik untuk memilih atau tarik file ke area ini</strong>
                    <span>Format yang didukung: PDF, DOC, DOCX (maksimal 10 MB)</span>
                  </div>
                )}
                {file && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                  >
                    Hapus
                  </button>
                )}
              </div>
              <input
                ref={fileInputRef}
                id="tjFileInput"
                type="file"
                accept=".pdf,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => handleFilePick(e.target.files?.[0] || null)}
              />
            </div>

            <div className="field">
              <label htmlFor="catatan-pengajuan" className="field-label">
                Catatan tambahan (opsional)
              </label>
              <textarea
                id="catatan-pengajuan"
                name="catatan"
                className="input input-plain translation-textarea"
                value={form.catatan}
                onChange={handleChange}
                rows={3}
                placeholder="Sampaikan urgensi, format khusus, atau instruksi tambahan bagi staf/penerjemah..."
              />
            </div>

            <DaftarKetentuanWajib />

            <div className="translation-form-actions">
              <Link to="/dashboard/mahasiswa/terjemahan" className="btn btn-outline">
                Lihat pesanan saya
              </Link>
              <button type="submit" className="btn btn-primary" disabled={loading || loadingTarif}>
                <Icon name="upload" size={16} />
                {loading ? 'Mengirim pengajuan...' : 'Kirim pengajuan terjemahan'}
              </button>
            </div>
          </form>
        </Panel>

        {/* ══ KOLOM KANAN: CHATBOT HARGA + ACCORDION TARIF AKTIF ══ */}
        <aside className="translation-apply-side">
          <Panel
            title="Chatbot langsung: tanya harga"
            subtitle="Tanyakan tarif penerjemahan resmi kepada Asisten AI UPT Bahasa."
            icon="chat"
          >
            <div className="translation-chat-invite">
              <p>
                Tanyakan tarif per lembar untuk Dokumen Legal, Abstract &amp; Questionnaire,
                atau Artikel dan halaman buku—termasuk kedua arah penerjemahan.
              </p>
              <button type="button" className="btn btn-primary" onClick={bukaChatbotHarga}>
                <Icon name="chat" size={16} />
                Tanya harga dengan chatbot
              </button>
              <small>
                Harga akhir ditetapkan staf UPT setelah dokumen diperiksa. Lihat acuan tarif resmi di bawah.
              </small>
            </div>
          </Panel>

          {/* <details className="student-translation-timeline translation-tarif-accordion">
            <summary>
              <span>
                <strong>Tabel tarif &amp; durasi aktif UPT Bahasa</strong>
                <small>Acuan tarif resmi per lembar &amp; lama pengerjaan bertingkat (hari kerja)</small>
              </span>
              <span className="student-translation-timeline-count">
                {KATEGORI_TERJEMAHAN.length} kategori
              </span>
            </summary>
            <div className="translation-tarif-body">
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Kategori Dokumen</th>
                      <th>Tarif / lbr</th>
                      <th>Lama Pengerjaan (Hari Kerja)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {KATEGORI_TERJEMAHAN.map((k) => (
                      <tr key={k.key}>
                        <td className="cell-title">
                          {k.nama}
                          <div style={{ fontSize: '0.73rem', fontWeight: 400, color: 'var(--muted)' }}>
                            Indonesia ↔ Inggris · &gt;{k.batas_maks_otomatis} lbr: manual Admin
                          </div>
                        </td>
                        <td className="nowrap">{rupiah(k.tarif_per_halaman)}</td>
                        <td style={{ fontSize: '0.78rem' }}>{ringkasTierDurasi(k.tier_durasi)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </details> */}

          <div className="translation-shortcut-card">
            <div>
              <strong>Sudah pernah mengajukan?</strong>
              <p>
                {loadingRiwayat
                  ? 'Memuat jumlah pesanan Anda...'
                  : riwayat.length > 0
                    ? `Anda memiliki ${riwayat.length} pesanan penerjemahan yang dapat dipantau progresnya.`
                    : 'Pantau status, unggah bukti bayar, dan unduh hasil di halaman Pesanan saya.'}
              </p>
            </div>
            <Link to="/dashboard/mahasiswa/terjemahan" className="btn btn-soft btn-sm">
              Buka pesanan saya
            </Link>
          </div>
        </aside>
      </div>
      )}
    </>
  );

  if (isDashboard) return content;

  return <div className="container translation-public-wrap">{content}</div>;
}

export default TerjemahanPage;
