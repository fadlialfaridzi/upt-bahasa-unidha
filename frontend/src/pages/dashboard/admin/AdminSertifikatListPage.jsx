import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-muted' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-accent' },
  selesai: { label: 'Selesai', badge: 'badge-success' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const formatTanggal = (value) => {
  if (!value) return 'Belum ditentukan';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
};

const formatJam = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 5);
  return d.toISOString().slice(11, 16);
};

function AdminSertifikatListPage() {
  const [sesiList, setSesiList] = useState([]);
  const [ringkasan, setRingkasan] = useState({
    total_sesi: 0,
    sesi_selesai: 0,
    total_peserta: 0,
    peserta_eligible: 0,
    sudah_terbit: 0,
    belum_eligible: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filter, setFilter] = useState({ q: '', tanggal: '', progres: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const res = await api.get('/sertifikat/admin/toefl/sesi');
      setSesiList(Array.isArray(res.data?.data) ? res.data.data : []);
      if (res.data?.ringkasan) {
        setRingkasan(res.data.ringkasan);
      }
      setErrorMsg('');
    } catch (err) {
      if (!silent) {
        const status = err.response?.status;
        const msg = err.response?.data?.message || 'Gagal memuat daftar sesi penerbitan sertifikat TOEFL.';
        setErrorMsg(status ? `Gagal memuat data (${status}): ${msg}` : msg);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    const list = sesiList.filter((item) => {
      if (item.status !== 'selesai') return false;
      if (q && !item.nama_sesi?.toLowerCase().includes(q) && !(item.ruang || '').toLowerCase().includes(q)) return false;
      if (filter.tanggal) {
        const ymd = item.tanggal ? new Date(item.tanggal).toISOString().slice(0, 10) : '';
        if (ymd !== filter.tanggal) return false;
      }
      if (filter.progres === 'siap_terbit') return item.peserta_eligible > 0;
      if (filter.progres === 'sudah_terbit') return item.peserta_eligible === 0 && item.sudah_terbit > 0;
      if (filter.progres === 'belum_eligible') return item.peserta_eligible === 0 && item.sudah_terbit === 0;
      return true;
    });
    // Prioritaskan sesi yang siap diterbitkan (eligible > 0), lalu tanggal terbaru
    return [...list].sort((a, b) => {
      const aEligible = a.peserta_eligible > 0 ? 1 : 0;
      const bEligible = b.peserta_eligible > 0 ? 1 : 0;
      if (bEligible !== aEligible) return bEligible - aEligible;
      return (Date.parse(b.tanggal) || 0) - (Date.parse(a.tanggal) || 0);
    });
  }, [sesiList, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  const hasFilter = Boolean(filter.q.trim() || filter.tanggal || filter.progres);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="TOEFL / Sertifikasi"
        title="Penerbitan Sertifikat TOEFL"
        subtitle="Kelola penerbitan sertifikat TOEFL untuk peserta pada sesi yang telah selesai, hadir ujian, dan memiliki nilai TOEFL lengkap."
      />

      {!errorMsg && (
        <div className="nilai-stat-strip" style={{ marginBottom: 18 }}>
          <div className="nilai-stat-box is-brand">
            <span>Sesi selesai</span>
            <strong>{ringkasan.sesi_selesai}</strong>
            <small>siap untuk penerbitan</small>
          </div>
          <div className="nilai-stat-box is-success">
            <span>Siap diterbitkan</span>
            <strong>{ringkasan.peserta_eligible}</strong>
            <small>peserta memenuhi syarat</small>
          </div>
          <div className="nilai-stat-box">
            <span>Sertifikat terbit</span>
            <strong>{ringkasan.sudah_terbit}</strong>
            <small>dokumen aktif</small>
          </div>
          <div className="nilai-stat-box">
            <span>Belum eligible</span>
            <strong>{ringkasan.belum_eligible}</strong>
            <small>dari {ringkasan.total_peserta} total peserta</small>
          </div>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <div>
              <h2 className="panel-title">Daftar sesi ujian TOEFL</h2>
              <p className="panel-sub">Sesi dengan peserta siap terbit ditampilkan paling atas. Data diperbarui otomatis.</p>
            </div>
          </div>
          {!errorMsg && <span className="badge badge-muted">{filtered.length} sesi</span>}
        </div>

        <div className="panel-body">
          <div className="toolbar" style={{ marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
            <div className="input-wrap toolbar-search" style={{ flex: '1 1 240px' }}>
              <Icon name="search" size={16} className="input-icon" />
              <input
                type="search"
                className="input"
                placeholder="Cari nama sesi atau ruangan..."
                value={filter.q}
                onChange={(e) => { setFilter((prev) => ({ ...prev, q: e.target.value })); setPage(1); }}
                aria-label="Cari sesi sertifikat TOEFL"
              />
            </div>

            <input
              type="date"
              className="input input-plain"
              value={filter.tanggal}
              onChange={(e) => { setFilter((prev) => ({ ...prev, tanggal: e.target.value })); setPage(1); }}
              aria-label="Filter tanggal ujian"
              title="Filter berdasarkan tanggal ujian"
              style={{ width: 'auto', minWidth: 165 }}
            />

            <select
              className="input input-plain select"
              value={filter.progres}
              onChange={(e) => { setFilter((prev) => ({ ...prev, progres: e.target.value })); setPage(1); }}
              aria-label="Filter progres sertifikat"
              style={{ minWidth: 185 }}
            >
              <option value="">Semua progres</option>
              <option value="siap_terbit">Siap terbit</option>
              <option value="sudah_terbit">Sudah terbit</option>
              <option value="belum_eligible">Belum eligible</option>
            </select>

            {hasFilter && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setFilter({ q: '', tanggal: '', progres: '' }); setPage(1); }}
              >
                <Icon name="x" size={14} /> Reset
              </button>
            )}
          </div>

          {loading ? (
            <p className="table-message">Memuat daftar sesi sertifikat TOEFL...</p>
          ) : errorMsg ? (
            <div className="alert alert-danger" role="alert" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Icon name="alert" size={18} />
                <span>{errorMsg}</span>
              </span>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => load()}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilter ? 'search' : 'award'}
              title={hasFilter ? 'Tidak ada sesi yang cocok' : 'Belum ada sesi TOEFL'}
              text={
                hasFilter
                  ? 'Ubah kata kunci pencarian atau filter status sesi.'
                  : 'Sesi ujian TOEFL yang tersedia untuk penerbitan sertifikat akan muncul di sini.'
              }
            />
          ) : (
            <>
              <div className="table-wrap table-wrap-flush-x">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: '30%' }}>Sesi TOEFL</th>
                      <th style={{ width: '24%' }}>Jadwal</th>
                      <th style={{ width: '28%' }}>Progres Sertifikat</th>
                      <th className="actions" style={{ width: '18%', textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paged.map((item) => {
                      const targetTerbit = item.peserta_eligible + item.sudah_terbit;
                      const persen = targetTerbit > 0
                        ? Math.min(100, Math.round((item.sudah_terbit / targetTerbit) * 100))
                        : 0;
                      const siapTerbit = item.peserta_eligible > 0;

                      return (
                        <tr key={item.id_sesi}>
                          <td style={{ verticalAlign: 'middle' }}>
                            <p className="cell-title">{item.nama_sesi}</p>
                            <p className="cell-sub">{item.ruang || 'Ruang belum ditentukan'}</p>
                          </td>
                          <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                            <p style={{ fontWeight: 500 }}>{formatTanggal(item.tanggal)}</p>
                            <p className="cell-sub">{formatJam(item.jam_mulai)}–{formatJam(item.jam_selesai)} WIB</p>
                          </td>
                          <td style={{ verticalAlign: 'middle' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 5 }}>
                              {item.peserta_eligible > 0 ? (
                                <>
                                  <span className="badge badge-warning">Siap terbit ({item.peserta_eligible})</span>
                                  {item.sudah_terbit > 0 && <span className="cell-sub">· {item.sudah_terbit} terbit</span>}
                                </>
                              ) : item.sudah_terbit > 0 ? (
                                <span className="badge badge-success">Sudah terbit ({item.sudah_terbit})</span>
                              ) : (
                                <span className="badge badge-muted">Belum eligible</span>
                              )}
                            </div>
                            <div className="progress" style={{ width: '100%', maxWidth: 160, margin: '4px 0' }} aria-hidden="true">
                              <span style={{ width: `${persen}%` }} />
                            </div>
                            <p className="cell-sub">
                              {item.peserta_hadir} hadir dari {item.total_peserta} peserta
                            </p>
                          </td>
                          <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                            <Link
                              to={`/dashboard/admin/sertifikat/toefl/${item.id_sesi}`}
                              className={`btn btn-sm ${siapTerbit ? 'btn-primary' : 'btn-outline'}`}
                              style={{ textDecoration: 'none' }}
                            >
                              <Icon name="award" size={14} />
                              {siapTerbit ? 'Terbitkan' : 'Kelola'}
                            </Link>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ margin: '0 -22px -22px' }}>
                <Pagination
                  total={filtered.length}
                  page={safePage}
                  pageSize={pageSize}
                  onPageChange={setPage}
                  onPageSizeChange={setPageSize}
                />
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

export default AdminSertifikatListPage;
