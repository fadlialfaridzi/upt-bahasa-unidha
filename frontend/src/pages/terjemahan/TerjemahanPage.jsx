/**
 * TerjemahanPage.jsx
 *
 * #23 — AI Estimator Biaya & Waktu (sebelum upload file)
 * #61 — Pendaftaran Penerjemahan (peserta)
 *       Status awal setelah submit: "menunggu_pengecekan" (tagihan BELUM terbit otomatis)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import { PageHeader, Panel } from '../../components/dashboard/Widgets.jsx';
import {
  ATURAN_PENERJEMAHAN_WAJIB,
  KATEGORI_TERJEMAHAN,
  PASANGAN_BAHASA_RESMI,
  hitungEstimasiTerjemahan,
  ringkasTierDurasi,
} from '../../utils/terjemahanAturan.js';

/* ─── OPSI RESMI (#23 — AI Estimator) ────────────────────────────────────── */
const KATEGORI_OPTIONS = KATEGORI_TERJEMAHAN.map((k) => k.nama);
const PASANGAN_OPTIONS = PASANGAN_BAHASA_RESMI.map((p) => p.label);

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

/* ─── KOMPONEN: AI ESTIMATOR (#23) ───────────────────────────────────────── */
function AIEstimatorResult({ halaman, jenis, pasangan, onPakaiKeForm }) {
  const est = useMemo(() => {
    if (!halaman || !jenis || !pasangan) return null;
    return hitungEstimasiTerjemahan({ jenisDokumen: jenis, jumlahHalaman: halaman });
  }, [halaman, jenis, pasangan]);

  if (!(halaman && jenis && pasangan)) {
    return (
      <div className="translation-estimator-empty">
        <Icon name="languages" size={18} />
        <p>Isi jumlah lembar, kategori dokumen, dan pasangan bahasa untuk melihat perkiraan biaya &amp; lama pengerjaan (hari kerja).</p>
      </div>
    );
  }

  if (!est) {
    return (
      <div className="translation-estimator-empty">
        <Icon name="alert" size={18} />
        <p>Masukkan jumlah lembar minimal 1 (bilangan bulat positif).</p>
      </div>
    );
  }

  return (
    <div className="translation-estimator-result">
      <div className="translation-estimator-cards">
        <div className="translation-estimator-card is-accent">
          <span>Estimasi biaya</span>
          <strong>{rupiah(est.estimasi_biaya)}</strong>
          <small>Biaya final ditentukan staf UPT</small>
        </div>
        <div className="translation-estimator-card is-brand">
          <span>Estimasi durasi</span>
          <strong>
            {est.perlu_tenggat_manual ? 'Ditentukan manual' : `${est.estimasi_hari} hari kerja`}
          </strong>
          <small>
            {est.perlu_tenggat_manual
              ? `Melebihi batas otomatis (${est.batas_maks_otomatis} lbr)`
              : 'Setelah verifikasi bayar / alokasi dosen'}
          </small>
        </div>
        <div className="translation-estimator-card">
          <span>Tarif / lembar</span>
          <strong>{rupiah(est.tarif_per_halaman)}</strong>
          <small>{est.jumlah_halaman} lembar · {est.kategori}</small>
        </div>
      </div>

      {est.perlu_tenggat_manual ? (
        <div className="notice notice-warning" role="status" style={{ margin: 0 }}>
          <Icon name="alert" size={17} />
          <p style={{ margin: 0, fontSize: '0.8rem' }}>
            Dokumen kategori <strong>{est.kategori}</strong> melebihi batas estimasi otomatis ({est.batas_maks_otomatis} lembar).
            Durasi pengerjaan akan <strong>ditentukan secara manual oleh Admin UPT</strong> setelah dokumen diperiksa.
          </p>
        </div>
      ) : (
        <p className="field-hint">
          Total biaya = jumlah lembar × tarif kategori. Nominal tagihan final ditetapkan staf setelah memeriksa dokumen asli.
        </p>
      )}

      {onPakaiKeForm && (
        <button type="button" className="btn btn-soft btn-sm btn-block" onClick={onPakaiKeForm}>
          <Icon name="check" size={15} /> Terapkan ke form pengajuan
        </button>
      )}
    </div>
  );
}

/* ─── MAIN PAGE ──────────────────────────────────────────────────────────── */
function TerjemahanPage() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isDashboard = pathname.startsWith('/dashboard/');
  const fileInputRef = useRef(null);
  const judulInputRef = useRef(null);

  /* Estimator state (#23) */
  const [halaman, setHalaman] = useState('');
  const [jenis, setJenis] = useState('');
  const [pasangan, setPasangan] = useState('');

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

  const lanjutKeForm = () => {
    const pasanganObj = PASANGAN_BAHASA_RESMI.find((p) => p.label === pasangan);
    const matchingTarif = pasanganObj && jenis
      ? tarifList.find(
          (t) => t.jenis_dokumen.toLowerCase() === jenis.toLowerCase()
            && t.bahasa_asal.toLowerCase() === pasanganObj.bahasa_asal.toLowerCase()
            && t.bahasa_tujuan.toLowerCase() === pasanganObj.bahasa_tujuan.toLowerCase(),
        )
      : null;
    setForm((p) => ({
      ...p,
      halaman: halaman || p.halaman,
      idTarif: matchingTarif ? String(matchingTarif.id_tarif) : p.idTarif,
    }));
    judulInputRef.current?.focus();
    judulInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const selectedTarif = useMemo(
    () => tarifList.find((t) => String(t.id_tarif) === String(form.idTarif)) || null,
    [tarifList, form.idTarif],
  );

  const estimasiForm = useMemo(() => {
    if (!selectedTarif || !form.halaman) return null;
    return hitungEstimasiTerjemahan({
      jenisDokumen: selectedTarif.jenis_dokumen,
      jumlahHalaman: form.halaman,
      tarifPerHalaman: selectedTarif.tarif_per_halaman,
    });
  }, [selectedTarif, form.halaman]);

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

      <div className="translation-apply-grid">
        {/* ══ KOLOM KIRI: FORM PENGAJUAN DOKUMEN ══ */}
        <Panel
          title="Form pengajuan dokumen"
          subtitle="Status awal setelah dikirim adalah Menunggu pengecekan staf."
          icon="file"
        >
          {estimasiForm && (
            <div style={{ display: 'grid', gap: 10, marginBottom: 14 }}>
              <div className="translation-live-summary" role="status" style={{ marginBottom: 0 }}>
                <div>
                  <span>Estimasi biaya ({selectedTarif.jenis_dokumen})</span>
                  <strong>{rupiah(estimasiForm.estimasi_biaya)}</strong>
                </div>
                <div>
                  <span>Estimasi durasi</span>
                  <strong>
                    {estimasiForm.perlu_tenggat_manual
                      ? 'Ditentukan manual oleh Admin'
                      : `${estimasiForm.estimasi_hari} hari kerja`}
                  </strong>
                </div>
              </div>
              {estimasiForm.perlu_tenggat_manual && (
                <div className="notice notice-warning" role="status" style={{ margin: 0 }}>
                  <Icon name="alert" size={17} />
                  <p style={{ margin: 0, fontSize: '0.8rem' }}>
                    Jumlah lembar ({estimasiForm.jumlah_halaman} lembar) melebihi batas estimasi otomatis ({estimasiForm.batas_maks_otomatis} lembar).
                    Durasi dan tanggal tenggat akan ditentukan secara manual oleh Admin UPT.
                  </p>
                </div>
              )}
            </div>
          )}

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
                  onChange={(e) => { handleChange(e); setHalaman(e.target.value); }}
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

        {/* ══ KOLOM KANAN: AI ESTIMATOR + ACCORDION TARIF AKTIF ══ */}
        <aside className="translation-apply-side">
          <Panel
            title="AI Estimator biaya & durasi"
            subtitle="Simulasi tarif resmi & lama pengerjaan (hari kerja) sebelum mengunggah dokumen."
            icon="languages"
          >
            <div className="translation-estimator-form">
              <div className="field">
                <label htmlFor="est-halaman" className="field-label">Jumlah lembar</label>
                <input
                  id="est-halaman"
                  type="number"
                  min="1"
                  max="500"
                  className="input input-plain"
                  value={halaman}
                  onChange={(e) => setHalaman(e.target.value)}
                  placeholder="mis. 10"
                />
              </div>
              <div className="field">
                <label htmlFor="est-jenis" className="field-label">Kategori dokumen</label>
                <select
                  id="est-jenis"
                  className="input input-plain select"
                  value={jenis}
                  onChange={(e) => setJenis(e.target.value)}
                >
                  <option value="">Pilih kategori dokumen</option>
                  {KATEGORI_OPTIONS.map((j) => <option key={j} value={j}>{j}</option>)}
                </select>
              </div>
              <div className="field">
                <label htmlFor="est-pasangan" className="field-label">Pasangan bahasa</label>
                <select
                  id="est-pasangan"
                  className="input input-plain select"
                  value={pasangan}
                  onChange={(e) => setPasangan(e.target.value)}
                >
                  <option value="">Pilih pasangan bahasa</option>
                  {PASANGAN_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
            </div>

            <AIEstimatorResult
              halaman={halaman}
              jenis={jenis}
              pasangan={pasangan}
              onPakaiKeForm={lanjutKeForm}
            />

            <div style={{ marginTop: 12 }}>
              <DaftarKetentuanWajib />
            </div>
          </Panel>

          <details className="student-translation-timeline translation-tarif-accordion">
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
          </details>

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
    </>
  );

  if (isDashboard) return content;

  return <div className="container translation-public-wrap">{content}</div>;
}

export default TerjemahanPage;
