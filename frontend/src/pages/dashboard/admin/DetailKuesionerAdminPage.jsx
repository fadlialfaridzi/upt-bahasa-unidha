// Halaman Detail Evaluasi Kuesioner per Dosen / per Kelas (Admin UPT)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { Meter } from '../../../components/dashboard/Pelatihan.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS } from '../../../config/pelatihan.js';

const BADGE_PREDIKAT = {
  sangat_baik: 'badge-success',
  baik: 'badge-accent',
  cukup: 'badge-warning',
  kurang: 'badge-danger',
  belum: 'badge-muted',
};

const fmtSkor = (n) => (n === null || n === undefined ? '—' : Number(n).toFixed(2).replace('.', ','));

const fmtTanggalSingkat = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
};

function DetailKuesionerAdminPage({ mode = 'pengajar' }) {
  const { idPengajar, idKelas } = useParams();
  const isKelas = mode === 'kelas';
  const targetId = isKelas ? idKelas : idPengajar;

  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);

  // Filter lintas kelas (mode pengajar) atau lintas pengajar (mode kelas)
  const [filterSub, setFilterSub] = useState('');
  const [tab, setTab] = useState('skor');

  // Search, filter & pagination komentar
  const [cariKomentar, setCariKomentar] = useState('');
  const [filterRating, setFilterRating] = useState('semua');
  const [pageKomentar, setPageKomentar] = useState(1);
  const [pageSizeKomentar, setPageSizeKomentar] = useState(10);

  // Search, filter & pagination status pengisian peserta (mode kelas)
  const [cariPeserta, setCariPeserta] = useState('');
  const [filterPartisipasi, setFilterPartisipasi] = useState('semua');
  const [pagePeserta, setPagePeserta] = useState(1);
  const [pageSizePeserta, setPageSizePeserta] = useState(10);

  const load = useCallback(async (subVal) => {
    setLoading(true);
    setGagal(false);
    try {
      const endpoint = isKelas
        ? `/admin-pelatihan/kuesioner/kelas/${targetId}`
        : `/admin-pelatihan/kuesioner/pengajar/${targetId}`;
      const params = subVal ? (isKelas ? { id_pengajar: subVal } : { id_kelas: subVal }) : {};
      const res = await api.get(endpoint, { params });
      setDetail(res.data.data);
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, [isKelas, targetId]);

  useEffect(() => {
    load(filterSub);
  }, [load, filterSub]);

  useEffect(() => {
    setPageKomentar(1);
  }, [cariKomentar, filterRating, filterSub]);

  useEffect(() => {
    setPagePeserta(1);
  }, [cariPeserta, filterPartisipasi]);

  const komentarTampil = useMemo(() => {
    const list = detail?.komentar || [];
    const q = cariKomentar.trim().toLowerCase();
    return list.filter((k) => {
      if (filterRating === 'tinggi' && (k.rerata_skor === null || k.rerata_skor < 4)) return false;
      if (filterRating === 'sedang' && (k.rerata_skor === null || k.rerata_skor < 2.5 || k.rerata_skor >= 4)) return false;
      if (filterRating === 'rendah' && (k.rerata_skor === null || k.rerata_skor >= 2.5)) return false;
      if (!q) return true;
      return (
        String(k.komentar || '').toLowerCase().includes(q)
        || String(k.nama_kelas || '').toLowerCase().includes(q)
        || String(k.nama_pengajar || '').toLowerCase().includes(q)
      );
    });
  }, [detail, cariKomentar, filterRating]);

  const komentarHalaman = useMemo(() => {
    const start = (pageKomentar - 1) * pageSizeKomentar;
    return komentarTampil.slice(start, start + pageSizeKomentar);
  }, [komentarTampil, pageKomentar, pageSizeKomentar]);

  const pesertaTampil = useMemo(() => {
    const list = detail?.partisipasi_peserta || [];
    const q = cariPeserta.trim().toLowerCase();
    return list.filter((p) => {
      if (filterPartisipasi === 'sudah' && !p.lengkap) return false;
      if (filterPartisipasi === 'sebagian' && (p.lengkap || p.jumlah_isi === 0)) return false;
      if (filterPartisipasi === 'belum' && p.jumlah_isi > 0) return false;
      if (!q) return true;
      return (
        String(p.nama_lengkap || '').toLowerCase().includes(q)
        || String(p.nim || '').toLowerCase().includes(q)
      );
    });
  }, [detail, cariPeserta, filterPartisipasi]);

  const pesertaHalaman = useMemo(() => {
    const start = (pagePeserta - 1) * pageSizePeserta;
    return pesertaTampil.slice(start, start + pageSizePeserta);
  }, [pesertaTampil, pagePeserta, pageSizePeserta]);

  if (loading && !detail) {
    return <p className="table-message">Memuat detail evaluasi kuesioner...</p>;
  }

  if (gagal && !detail) {
    return (
      <div className="table-message">
        <p>Gagal memuat detail evaluasi kuesioner.</p>
        <div className="action-group" style={{ justifyContent: 'center', marginTop: 12 }}>
          <Link to="/dashboard/admin/kuesioner?tab=monitoring" className="btn btn-outline btn-sm">
            Kembali ke Kuesioner
          </Link>
          <button type="button" className="btn btn-soft btn-sm" onClick={() => load(filterSub)}>
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  const judul = isKelas ? detail.kelas.nama_kelas : detail.pengajar.nama_lengkap;
  const subjudul = isKelas
    ? `${JENIS_PELATIHAN[detail.kelas.jenis_pelatihan] || detail.kelas.jenis_pelatihan} · ${TIPE_KELAS[detail.kelas.tipe_kelas] || detail.kelas.tipe_kelas} — Identitas pengisi kuesioner dirahasiakan.`
    : 'Rincian skor evaluasi per butir pertanyaan dan masukan tertulis peserta (anonim).';
  const stKelas = isKelas ? STATUS_KELAS[detail.kelas.status] : null;
  const daftarOpsiSub = isKelas ? detail.daftar_pengajar || [] : detail.daftar_kelas || [];
  const sudahLengkap = isKelas ? (detail.partisipasi_peserta || []).filter((p) => p.lengkap).length : 0;
  const persenLengkap = isKelas && detail.total_peserta > 0
    ? Math.round((sudahLengkap / detail.total_peserta) * 100)
    : 0;

  return (
    <>
      <PageHeader
        eyebrow={
          <Link to="/dashboard/admin/kuesioner?tab=monitoring" style={{ color: 'inherit', textDecoration: 'none' }}>
            ← Kuesioner evaluasi / {isKelas ? 'Detail kelas' : 'Detail dosen'}
          </Link>
        }
        title={
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {judul}
            {stKelas && <span className={`badge ${stKelas.badge}`}>{stKelas.label}</span>}
          </span>
        }
        subtitle={subjudul}
        action={
          <div className="action-group">
            {daftarOpsiSub.length > 1 && (
              <select
                className="input input-plain select"
                style={{ width: 'auto', minWidth: 220, height: 40, fontSize: '0.88rem' }}
                value={filterSub}
                onChange={(e) => setFilterSub(e.target.value)}
                aria-label={isKelas ? 'Filter pengajar kelas' : 'Filter kelas dosen'}
              >
                <option value="">
                  {isKelas ? `Semua pengajar (${daftarOpsiSub.length})` : `Semua kelas (${daftarOpsiSub.length})`}
                </option>
                {daftarOpsiSub.map((item) => (
                  <option
                    key={isKelas ? item.id_pengajar : item.id_kelas}
                    value={String(isKelas ? item.id_pengajar : item.id_kelas)}
                  >
                    {isKelas ? item.nama_lengkap : item.nama_kelas} ({item.responden})
                  </option>
                ))}
              </select>
            )}
            <Link to="/dashboard/admin/kuesioner?tab=monitoring" className="btn btn-outline">
              <Icon name="arrowLeft" size={16} /> Kembali
            </Link>
          </div>
        }
      />

      <div className="nilai-stat-strip">
        <div className="nilai-stat-box">
          <span>Rata-rata Skor</span>
          <strong>{fmtSkor(detail.rerata_skor)}</strong>
          <small>{detail.predikat?.label || 'Belum ada penilaian'} · skala 5,00</small>
        </div>
        {isKelas ? (
          <div className="nilai-stat-box">
            <span>Partisipasi Peserta</span>
            <strong>{sudahLengkap} / {detail.total_peserta}</strong>
            <small>{persenLengkap}% peserta telah mengisi lengkap</small>
          </div>
        ) : (
          <div className="nilai-stat-box">
            <span>Tingkat Kepuasan</span>
            <strong>{detail.persen_kepuasan !== null ? `${detail.persen_kepuasan}%` : '—'}</strong>
            <small>Rata-rata kepuasan peserta</small>
          </div>
        )}
        <div className="nilai-stat-box">
          <span>Total Evaluasi</span>
          <strong>{detail.total_responden}</strong>
          <small>{isKelas ? 'Isian kuesioner masuk' : `Dari ${daftarOpsiSub.length} kelas diampu`}</small>
        </div>
        <div className="nilai-stat-box">
          <span>Masukan Tertulis</span>
          <strong>{detail.komentar.length}</strong>
          <small>Komentar anonim peserta</small>
        </div>
      </div>

      <div className="tabs" role="tablist" aria-label="Detail evaluasi kuesioner">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'skor'}
          className={`tab${tab === 'skor' ? ' active' : ''}`}
          onClick={() => setTab('skor')}
        >
          <Icon name="chart" size={16} /> Skor per pertanyaan
          <span className="tab-count">{detail.instrumen.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'komentar'}
          className={`tab${tab === 'komentar' ? ' active' : ''}`}
          onClick={() => setTab('komentar')}
        >
          <Icon name="chat" size={16} /> Masukan peserta (anonim)
          <span className="tab-count">{detail.komentar.length}</span>
        </button>
        {isKelas && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'partisipasi'}
            className={`tab${tab === 'partisipasi' ? ' active' : ''}`}
            onClick={() => setTab('partisipasi')}
          >
            <Icon name="users" size={16} /> Status pengisian peserta
            <span className="tab-count">{sudahLengkap}/{detail.total_peserta}</span>
          </button>
        )}
      </div>

      {tab === 'skor' ? (
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">Rincian skor per butir pertanyaan</h2>
              <p className="panel-sub">Rata-rata penilaian peserta pada skala Likert 1–5</p>
            </div>
            {detail.predikat && (
              <span className={`badge ${BADGE_PREDIKAT[detail.predikat.kode] || 'badge-muted'}`}>
                {detail.predikat.label}
              </span>
            )}
          </header>

          {detail.instrumen.length === 0 ? (
            <EmptyState icon="clipboard" title="Belum ada data skor pertanyaan" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>No</th>
                    <th>Butir Pertanyaan</th>
                    <th style={{ width: 220 }}>Kepuasan</th>
                    <th className="num nowrap">Jawaban</th>
                    <th className="num nowrap">Rerata Skor</th>
                  </tr>
                </thead>
                <tbody>
                  {detail.instrumen.map((q) => (
                    <tr key={q.id_pertanyaan}>
                      <td><span className="cell-sub">{q.urutan}</span></td>
                      <td><p className="cell-title" style={{ fontWeight: 500 }}>{q.teks_pertanyaan}</p></td>
                      <td>
                        <Meter value={q.persen_kepuasan ?? 0} max={100} label={q.teks_pertanyaan} />
                        <span className="cell-sub">{q.persen_kepuasan ?? 0}%</span>
                      </td>
                      <td className="num nowrap">{q.jumlah_jawaban}</td>
                      <td className="num nowrap">
                        <strong>★ {fmtSkor(q.rata_rata)}</strong> <span className="cell-sub">/ 5</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : tab === 'komentar' ? (
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">Masukan &amp; komentar peserta (anonim)</h2>
              <p className="panel-sub">Identitas responden dirahasiakan untuk menjaga objektivitas evaluasi pengajaran.</p>
            </div>
          </header>

          {detail.komentar.length > 0 && (
            <div className="presensi-filter-bar">
              <div className="input-wrap">
                <Icon name="search" size={16} className="input-icon" />
                <input
                  type="search"
                  className="input"
                  placeholder={isKelas ? 'Cari isi masukan atau nama dosen...' : 'Cari isi masukan atau nama kelas...'}
                  value={cariKomentar}
                  onChange={(e) => setCariKomentar(e.target.value)}
                  aria-label="Cari masukan peserta"
                />
              </div>
              <select
                className="input input-plain select"
                value={filterRating}
                onChange={(e) => setFilterRating(e.target.value)}
                aria-label="Filter rating masukan"
              >
                <option value="semua">Semua rating ({detail.komentar.length})</option>
                <option value="tinggi">Baik / Sangat Baik (≥ 4,0)</option>
                <option value="sedang">Cukup (2,5 – 3,9)</option>
                <option value="rendah">Perlu Peningkatan (&lt; 2,5)</option>
              </select>
            </div>
          )}

          {detail.komentar.length === 0 ? (
            <EmptyState
              icon="chat"
              title="Belum ada masukan tertulis"
              text="Peserta belum menuliskan komentar atau saran pada evaluasi ini."
            />
          ) : komentarTampil.length === 0 ? (
            <EmptyState icon="search" title="Masukan tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter rating." />
          ) : (
            <>
              <div className="kuesioner-komentar-grid" style={{ gridTemplateColumns: '1fr' }}>
                {komentarHalaman.map((k) => (
                  <div key={k.id_kuesioner} className="kuesioner-komentar-card">
                    <div className="kuesioner-komentar-head">
                      <div className="kuesioner-komentar-meta">
                        <strong>Peserta Pelatihan (Anonim)</strong>
                        <span className="cell-sub">
                          {isKelas
                            ? (k.nama_pengajar ? `Untuk ${k.nama_pengajar}` : detail.kelas.nama_kelas)
                            : k.nama_kelas}
                          {k.tanggal_isi ? ` · ${fmtTanggalSingkat(k.tanggal_isi)}` : ''}
                        </span>
                      </div>
                      {k.rerata_skor !== null && (
                        <span className="kuesioner-skor-chip">★ {fmtSkor(k.rerata_skor)}</span>
                      )}
                    </div>
                    <p className="kuesioner-komentar-teks">“{k.komentar}”</p>
                  </div>
                ))}
              </div>
              <div className="presensi-pagination-wrap">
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
      ) : (
        <section className="panel">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">Status pengisian peserta</h2>
              <p className="panel-sub">
                Hanya menampilkan status pengisian untuk keperluan administrasi (tanpa memperlihatkan skor atau komentar masing-masing peserta).
              </p>
            </div>
          </header>

          {detail.partisipasi_peserta.length > 0 && (
            <div className="presensi-filter-bar">
              <div className="input-wrap">
                <Icon name="search" size={16} className="input-icon" />
                <input
                  type="search"
                  className="input"
                  placeholder="Cari nama atau NIM peserta..."
                  value={cariPeserta}
                  onChange={(e) => setCariPeserta(e.target.value)}
                  aria-label="Cari peserta"
                />
              </div>
              <select
                className="input input-plain select"
                value={filterPartisipasi}
                onChange={(e) => setFilterPartisipasi(e.target.value)}
                aria-label="Filter status pengisian"
              >
                <option value="semua">Semua status ({detail.partisipasi_peserta.length})</option>
                <option value="sudah">Sudah mengisi ({sudahLengkap})</option>
                <option value="sebagian">Sebagian</option>
                <option value="belum">Belum mengisi ({detail.partisipasi_peserta.filter((p) => p.jumlah_isi === 0).length})</option>
              </select>
            </div>
          )}

          {detail.partisipasi_peserta.length === 0 ? (
            <EmptyState icon="users" title="Belum ada peserta terverifikasi di kelas ini" />
          ) : pesertaTampil.length === 0 ? (
            <EmptyState icon="search" title="Peserta tidak ditemukan" text="Coba ubah kata kunci pencarian atau filter status." />
          ) : (
            <>
              <div className="table-wrap presensi-table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>No</th>
                      <th>Peserta</th>
                      <th className="num nowrap">Status Pengisian</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pesertaHalaman.map((p, idx) => (
                      <tr key={p.id_pendaftaran}>
                        <td><span className="cell-sub">{(pagePeserta - 1) * pageSizePeserta + idx + 1}</span></td>
                        <td>
                          <p className="cell-title">{p.nama_lengkap}</p>
                          {p.nim && <p className="cell-sub">{p.nim}</p>}
                        </td>
                        <td className="num nowrap">
                          {p.lengkap ? (
                            <span className="badge badge-success">Sudah mengisi</span>
                          ) : p.jumlah_isi > 0 ? (
                            <span className="badge badge-warning">Sebagian ({p.jumlah_isi}/{p.target_isi})</span>
                          ) : (
                            <span className="badge badge-muted">Belum mengisi</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="presensi-pagination-wrap">
                <Pagination
                  total={pesertaTampil.length}
                  page={pagePeserta}
                  pageSize={pageSizePeserta}
                  onPageChange={setPagePeserta}
                  onPageSizeChange={setPageSizePeserta}
                />
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}

export default DetailKuesionerAdminPage;
