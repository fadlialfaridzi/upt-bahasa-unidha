// Kuesioner Evaluasi Pengajar (Dosen): rekapitulasi skor instrumen, distribusi penilaian 1-5,
// perbandingan antar kelas, dan daftar masukan/komentar anonim dari peserta pelatihan.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { formatTanggal } from '../../../config/pelatihan.js';

const LABEL_SKALA = [
  { skor: 5, label: 'Sangat Baik (5)', warna: 'var(--success)' },
  { skor: 4, label: 'Baik (4)', warna: '#2d8a6e' },
  { skor: 3, label: 'Cukup (3)', warna: '#d9b400' },
  { skor: 2, label: 'Kurang (2)', warna: 'var(--accent-500)' },
  { skor: 1, label: 'Sangat Kurang (1)', warna: 'var(--danger)' },
];

const BADGE_PREDIKAT = {
  sangat_baik: 'badge-success',
  baik: 'badge-accent',
  cukup: 'badge-warning',
  kurang: 'badge-danger',
  belum: 'badge-muted',
};

const fmtSkor = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2).replace('.', ','));

function PilihKelasDropdown({ kelas, aktifId, onPilih }) {
  const [buka, setBuka] = useState(false);
  const [cari, setCari] = useState('');
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!buka) return undefined;
    const onOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setBuka(false);
    };
    const onKey = (e) => e.key === 'Escape' && setBuka(false);
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [buka]);

  const aktif = kelas.find((k) => k.id_kelas === aktifId) || null;
  const q = cari.trim().toLowerCase();
  const cocok = useMemo(
    () => (q ? kelas.filter((k) => k.nama_kelas.toLowerCase().includes(q)) : kelas),
    [kelas, q],
  );
  const kelasAktifList = cocok.filter((k) => k.status !== 'selesai');
  const kelasSelesaiList = cocok.filter((k) => k.status === 'selesai');

  const pilih = (id) => {
    onPilih(id);
    setBuka(false);
    setCari('');
  };

  return (
    <div className="kelas-picker" ref={wrapRef}>
      <button
        type="button"
        className="input input-plain kelas-picker-btn"
        aria-haspopup="listbox"
        aria-expanded={buka}
        onClick={() => setBuka((v) => !v)}
      >
        <span className="kelas-picker-label">
          {aktif ? aktif.nama_kelas : `Semua kelas (${kelas.length})`}
        </span>
        <span className="kelas-picker-caret" aria-hidden="true">▾</span>
      </button>

      {buka && (
        <div className="kelas-picker-menu" role="listbox" aria-label="Pilih kelas">
          <div className="kelas-picker-search">
            <div className="input-wrap">
              <Icon name="search" size={15} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari nama kelas..."
                value={cari}
                onChange={(e) => setCari(e.target.value)}
                autoFocus
              />
            </div>
          </div>

          <div className="kelas-picker-list">
            {!q && (
              <button
                type="button"
                role="option"
                aria-selected={aktifId === null}
                className={`kelas-picker-item${aktifId === null ? ' is-active' : ''}`}
                onClick={() => pilih(null)}
              >
                <span>Semua kelas</span>
                <small>{kelas.length} kelas</small>
              </button>
            )}

            {kelasAktifList.length > 0 && (
              <div className="kelas-picker-group">
                <p className="kelas-picker-group-title">Kelas aktif</p>
                {kelasAktifList.map((k) => (
                  <button
                    key={k.id_kelas}
                    type="button"
                    role="option"
                    aria-selected={k.id_kelas === aktifId}
                    className={`kelas-picker-item${k.id_kelas === aktifId ? ' is-active' : ''}`}
                    onClick={() => pilih(k.id_kelas)}
                  >
                    <span>{k.nama_kelas}</span>
                    <small>{k.rerata_skor !== null ? `★ ${fmtSkor(k.rerata_skor)}` : `${k.responden}/${k.peserta}`}</small>
                  </button>
                ))}
              </div>
            )}

            {kelasSelesaiList.length > 0 && (
              <div className="kelas-picker-group">
                <p className="kelas-picker-group-title">Kelas selesai</p>
                {kelasSelesaiList.map((k) => (
                  <button
                    key={k.id_kelas}
                    type="button"
                    role="option"
                    aria-selected={k.id_kelas === aktifId}
                    className={`kelas-picker-item${k.id_kelas === aktifId ? ' is-active' : ''}`}
                    onClick={() => pilih(k.id_kelas)}
                  >
                    <span>{k.nama_kelas}</span>
                    <small>{k.rerata_skor !== null ? `★ ${fmtSkor(k.rerata_skor)}` : `${k.responden}/${k.peserta}`}</small>
                  </button>
                ))}
              </div>
            )}

            {cocok.length === 0 && (
              <p className="kelas-picker-empty">Kelas tidak ditemukan</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function KuesionerDosenPage() {
  const { idKelas } = useParams();
  const navigate = useNavigate();
  const aktifId = idKelas ? Number(idKelas) : null;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [cariKomentar, setCariKomentar] = useState('');
  const [filterRating, setFilterRating] = useState('semua');
  const [pageKomentar, setPageKomentar] = useState(1);
  const [pageSizeKomentar, setPageSizeKomentar] = useState(10);
  const [unduhBusy, setUnduhBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setGagal(false);
    try {
      const params = aktifId ? { idKelas: aktifId } : {};
      const res = await api.get('/dosen/kuesioner', { params });
      setData(res.data.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat hasil kuesioner evaluasi');
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, [aktifId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    setPageKomentar(1);
  }, [cariKomentar, filterRating, aktifId]);

  const komentarTampil = useMemo(() => {
    if (!data) return [];
    const q = cariKomentar.trim().toLowerCase();
    return data.komentar.filter((k) => {
      if (filterRating === 'positif' && (k.rerata_skor === null || k.rerata_skor < 4)) return false;
      if (filterRating === 'perhatian' && (k.rerata_skor === null || k.rerata_skor >= 3)) return false;
      if (!q) return true;
      return (
        k.komentar.toLowerCase().includes(q)
        || (k.nama_kelas && k.nama_kelas.toLowerCase().includes(q))
      );
    });
  }, [data, cariKomentar, filterRating]);

  const komentarHalaman = useMemo(() => {
    const start = (pageKomentar - 1) * pageSizeKomentar;
    return komentarTampil.slice(start, start + pageSizeKomentar);
  }, [komentarTampil, pageKomentar, pageSizeKomentar]);

  const pilihKelas = (id) => {
    if (id === null) navigate('/dashboard/dosen/kuesioner');
    else navigate(`/dashboard/dosen/kuesioner/${id}`);
  };

  const unduhPdf = async () => {
    if (!data) return;
    setUnduhBusy(true);
    try {
      const params = aktifId ? { idKelas: aktifId } : {};
      const res = await api.get('/dosen/kuesioner/pdf', { params, responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const slug = (data.kelas_aktif ? data.kelas_aktif.nama_kelas : 'semua-kelas')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'kuesioner';
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-kuesioner-${slug}.pdf`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast.error('Gagal mengunduh laporan kuesioner');
    } finally {
      setUnduhBusy(false);
    }
  };

  if (loading && !data) {
    return <p className="table-message">Memuat hasil kuesioner evaluasi...</p>;
  }

  if (gagal && !data) {
    return (
      <div className="table-message">
        <p>Gagal memuat halaman kuesioner evaluasi dosen.</p>
        <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
      </div>
    );
  }

  const { ringkasan, kelas, kelas_aktif: kelasAktif, instrumen, distribusi } = data;
  const totalDistribusi = Object.values(distribusi).reduce((a, b) => a + b, 0);

  return (
    <>
      <PageHeader
        eyebrow="Dosen / Kuesioner evaluasi"
        title="Kuesioner evaluasi pengajar"
        subtitle="Ringkasan penilaian dan masukan anonim dari peserta pelatihan."
        action={
          <div className="action-group">
            {kelas.length > 0 && (
              <PilihKelasDropdown kelas={kelas} aktifId={aktifId} onPilih={pilihKelas} />
            )}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={unduhPdf}
              disabled={ringkasan.total_responden === 0 || unduhBusy}
            >
              <Icon name="download" size={15} /> {unduhBusy ? 'Menyiapkan PDF...' : 'Unduh Laporan (PDF)'}
            </button>
            {kelasAktif && (
              <Link to={`/dashboard/dosen/kelas/${kelasAktif.id_kelas}`} className="btn btn-soft btn-sm">
                <Icon name="graduation" size={15} /> Ruang kelas
              </Link>
            )}
          </div>
        }
      />

      {kelas.length === 0 ? (
        <section className="panel">
          <EmptyState
            icon="award"
            title="Belum ada kelas yang diampu"
            text="Hasil kuesioner evaluasi akan muncul setelah Anda dijadwalkan mengajar dan peserta mengisi kuesioner."
          />
        </section>
      ) : (
        <>
          {/* 3 Kartu Ringkasan seragam dengan NilaiKelas */}
          <div className="nilai-stat-strip" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
            <div className="nilai-stat-box is-success">
              <span>Rerata Skor</span>
              <strong>{ringkasan.rerata_skor !== null ? `${fmtSkor(ringkasan.rerata_skor)} / 5,00` : '—'}</strong>
              <small>
                {ringkasan.rerata_skor !== null
                  ? `${ringkasan.predikat?.label || ''}${ringkasan.persen_kepuasan !== null ? ` · Kepuasan ${ringkasan.persen_kepuasan}%` : ''}`
                  : 'Belum ada penilaian'}
              </small>
            </div>

            <div className="nilai-stat-box is-brand">
              <span>Partisipasi Responden</span>
              <strong>{ringkasan.total_responden} / {ringkasan.total_peserta}</strong>
              <small>
                {ringkasan.partisipasi_persen !== null ? `${ringkasan.partisipasi_persen}% peserta telah mengisi` : 'Belum ada peserta'}
              </small>
            </div>

            <div className="nilai-stat-box is-delta">
              <span>Masukan Tertulis</span>
              <strong>{ringkasan.jumlah_komentar}</strong>
              <small>Komentar anonim peserta</small>
            </div>
          </div>

          {ringkasan.total_responden === 0 ? (
            <section className="panel">
              <EmptyState
                icon="clipboard"
                title={kelasAktif ? `Belum ada responden di ${kelasAktif.nama_kelas}` : 'Belum ada peserta yang mengisi kuesioner'}
                text="Peserta terverifikasi dapat mengisi kuesioner evaluasi pengajar melalui tab Kuesioner di Ruang Kelas."
              />
            </section>
          ) : (
            <div className="dash-grid cols-2-1" style={{ alignItems: 'start' }}>
              {/* Panel Kiri: Skor per Instrumen Pertanyaan */}
              <section className="panel">
                <header className="panel-head">
                  <div>
                    <h2 className="panel-title">Skor per aspek penilaian</h2>
                    <p className="panel-sub">
                      {kelasAktif ? kelasAktif.nama_kelas : `Gabungan ${ringkasan.jumlah_kelas} kelas`} · {ringkasan.total_responden} responden
                    </p>
                  </div>
                </header>

                <ul className="kuesioner-instrumen-list">
                  {instrumen.map((q, idx) => (
                    <li key={q.id_pertanyaan} className="kuesioner-instrumen-item">
                      <div className="kuesioner-instrumen-head">
                        <div className="kuesioner-instrumen-judul">
                          <span className="ke-badge">{idx + 1}</span>
                          <strong>{q.teks_pertanyaan}</strong>
                        </div>
                        <div className="kuesioner-instrumen-angka">
                          <strong>{fmtSkor(q.rata_rata)}</strong>
                          <span className="cell-sub">/ 5,00</span>
                        </div>
                      </div>

                      <Meter
                        value={q.persen_kepuasan ?? 0}
                        max={100}
                        tone={q.rata_rata !== null && q.rata_rata < 3 ? 'danger' : 'brand'}
                        label={q.teks_pertanyaan}
                      />
                    </li>
                  ))}
                </ul>
              </section>

              {/* Panel Kanan: Distribusi Skor 1..5 */}
              <section className="panel">
                <header className="panel-head">
                  <div>
                    <h2 className="panel-title">Distribusi penilaian</h2>
                    <p className="panel-sub">{totalDistribusi} total jawaban skala 1–5</p>
                  </div>
                </header>

                <ul className="kuesioner-distribusi-list">
                  {LABEL_SKALA.map((s) => {
                    const jml = distribusi[s.skor] || 0;
                    const pct = totalDistribusi > 0 ? Math.round((jml / totalDistribusi) * 100) : 0;
                    return (
                      <li key={s.skor} className="kuesioner-distribusi-row">
                        <div className="kuesioner-distribusi-head">
                          <span>{s.label}</span>
                          <strong>{jml} ({pct}%)</strong>
                        </div>
                        <div className="viz-meter">
                          <span style={{ width: `${pct}%`, background: s.warna }} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          )}

          {/* Panel Bawah: Daftar Komentar & Masukan Peserta (Anonim) */}
          {ringkasan.total_responden > 0 && (
            <section className="panel" style={{ marginTop: 20 }}>
              <header className="panel-head">
                <div className="panel-title-wrap">
                  <span className="icon-tile"><Icon name="megaphone" /></span>
                  <div>
                    <h2 className="panel-title">Masukan &amp; komentar peserta (anonim)</h2>
                    <p className="panel-sub">
                      Identitas responden dirahasiakan untuk menjaga objektivitas evaluasi pengajaran.
                    </p>
                  </div>
                </div>
              </header>

              {data.komentar.length > 0 && (
                <div className="presensi-filter-bar">
                  <div className="input-wrap">
                    <Icon name="search" size={16} className="input-icon" />
                    <input
                      type="search"
                      className="input"
                      placeholder="Cari isi masukan atau kelas..."
                      value={cariKomentar}
                      onChange={(e) => setCariKomentar(e.target.value)}
                      aria-label="Cari komentar"
                    />
                  </div>
                  <select
                    className="input input-plain select"
                    value={filterRating}
                    onChange={(e) => setFilterRating(e.target.value)}
                    aria-label="Filter rating komentar"
                  >
                    <option value="semua">Semua rating ({data.komentar.length})</option>
                    <option value="positif">Positif (★ ≥ 4)</option>
                    <option value="perhatian">Perlu perhatian (★ &lt; 3)</option>
                  </select>
                </div>
              )}

              {data.komentar.length === 0 ? (
                <EmptyState
                  icon="megaphone"
                  title="Belum ada komentar tertulis"
                  text="Komentar atau saran yang ditulis peserta saat mengisi kuesioner akan tampil di sini."
                />
              ) : komentarTampil.length === 0 ? (
                <EmptyState
                  icon="search"
                  title="Tidak ada komentar yang cocok"
                  text="Coba ubah kata kunci pencarian atau filter rating."
                />
              ) : (
                <>
                  <div className="kuesioner-komentar-grid">
                    {komentarHalaman.map((item) => (
                      <article key={item.id_kuesioner} className="kuesioner-komentar-card">
                        <header className="kuesioner-komentar-head">
                          <span className="avatar">P</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <strong>Peserta Pelatihan (Anonim)</strong>
                            <span>
                              {item.nama_kelas} · {formatTanggal(item.tanggal_isi)}
                            </span>
                          </div>
                          {item.rerata_skor !== null && (
                            <span className="badge badge-success">★ {fmtSkor(item.rerata_skor)}</span>
                          )}
                        </header>
                        <p className="kuesioner-komentar-isi">“{item.komentar}”</p>
                      </article>
                    ))}
                  </div>
                  <div className="presensi-pagination-wrap materi-pagination-wrap">
                    <Pagination
                      total={komentarTampil.length}
                      page={pageKomentar}
                      pageSize={pageSizeKomentar}
                      onPageChange={setPageKomentar}
                      onPageSizeChange={setPageSizeKomentar}
                    />
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}
    </>
  );
}

export default KuesionerDosenPage;
