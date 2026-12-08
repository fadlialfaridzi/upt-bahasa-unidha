import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../../components/dashboard/Widgets.jsx';

const STATUS_SESI = {
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
};

const formatTanggal = (value) => {
  if (!value) return 'Belum ditentukan';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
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

const formatAngka = (val) => (val === null || val === undefined ? '—' : String(val).replace('.', ','));

function ToeflNilaiListPage() {
  const { user } = useAuth();
  const isDosen = user?.role === 'pengajar';
  const basePath = isDosen ? '/dashboard/dosen/toefl' : '/dashboard/admin/toefl';

  const [sesiList, setSesiList] = useState([]);
  const [ringkasan, setRingkasan] = useState({
    total_sesi: 0,
    total_peserta: 0,
    total_hadir: 0,
    sudah_dinilai: 0,
    belum_dinilai: 0,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filter, setFilter] = useState({ q: '', status: '', progres: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const res = await api.get('/toefl/nilai/sesi');
      setSesiList(Array.isArray(res.data?.data) ? res.data.data : []);
      if (res.data?.ringkasan) {
        setRingkasan(res.data.ringkasan);
      }
      setErrorMsg('');
    } catch (err) {
      if (!silent) {
        setErrorMsg(err.response?.data?.message || 'Gagal memuat daftar sesi penilaian TOEFL.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return sesiList.filter((item) => {
      if (q && !(item.nama_sesi?.toLowerCase().includes(q) || (item.ruang || '').toLowerCase().includes(q))) {
        return false;
      }
      if (filter.status && item.status !== filter.status) return false;
      if (filter.progres === 'belum' && !(item.total_hadir > 0 && item.belum_dinilai > 0)) return false;
      if (filter.progres === 'selesai' && !(item.total_hadir > 0 && item.belum_dinilai === 0)) return false;
      return true;
    });
  }, [sesiList, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );
  const hasFilter = Boolean(filter.q.trim() || filter.status || filter.progres);

  const resetFilter = () => {
    setFilter({ q: '', status: '', progres: '' });
    setPage(1);
  };

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow={isDosen ? 'Dosen / Pengelolaan Nilai TOEFL' : 'TOEFL / Administrasi Ujian / Nilai'}
        title="Pengelolaan Nilai TOEFL"
        subtitle="Pilih sesi ujian TOEFL untuk menginput Raw Score peserta yang hadir; Converted Score dan Final Score dihitung otomatis."
      />

      <StatGrid items={[
        { label: 'Sesi siap dinilai', value: ringkasan.total_sesi, icon: 'clipboard', hint: 'Sesi terjadwal & selesai' },
        { label: 'Peserta hadir', value: ringkasan.total_hadir, icon: 'users', hint: 'Terdaftar hadir pada ujian' },
        { label: 'Sudah dinilai', value: ringkasan.sudah_dinilai, icon: 'checkCircle', hint: 'Skor sudah tersimpan' },
        { label: 'Belum dinilai', value: ringkasan.belum_dinilai, icon: 'clock', hint: 'Menunggu input nilai' },
      ]} />

      <section className="panel">
        <header className="panel-head">
          <div>
            <h2 className="panel-title">Daftar sesi ujian TOEFL</h2>
            <p className="panel-sub">Menampilkan sesi berstatus Terjadwal dan Selesai beserta progres input nilai peserta hadir.</p>
          </div>
          <span className="badge badge-muted">{filtered.length} sesi</span>
        </header>

        <div className="presensi-filter-bar" style={{ marginBottom: 16 }}>
          <div className="input-wrap" style={{ flex: '1 1 240px', minWidth: 200 }}>
            <Icon name="search" size={16} className="input-icon" />
            <input
              type="search"
              className="input"
              placeholder="Cari nama sesi atau ruangan..."
              value={filter.q}
              onChange={(e) => {
                setFilter((prev) => ({ ...prev, q: e.target.value }));
                setPage(1);
              }}
              aria-label="Cari sesi nilai TOEFL"
            />
          </div>

          <select
            className="input input-plain select"
            value={filter.status}
            onChange={(e) => {
              setFilter((prev) => ({ ...prev, status: e.target.value }));
              setPage(1);
            }}
            aria-label="Filter status sesi"
            style={{ width: 'auto', minWidth: 155 }}
          >
            <option value="">Semua status</option>
            <option value="dijadwalkan">Terjadwal</option>
            <option value="selesai">Selesai</option>
          </select>

          <select
            className="input input-plain select"
            value={filter.progres}
            onChange={(e) => {
              setFilter((prev) => ({ ...prev, progres: e.target.value }));
              setPage(1);
            }}
            aria-label="Filter progres penilaian"
            style={{ width: 'auto', minWidth: 170 }}
          >
            <option value="">Semua progres</option>
            <option value="belum">Belum lengkap</option>
            <option value="selesai">Selesai dinilai</option>
          </select>

          {hasFilter && (
            <button type="button" className="btn btn-soft btn-sm" onClick={resetFilter}>
              Reset
            </button>
          )}
        </div>

        {loading ? (
          <p className="table-message">Memuat daftar sesi penilaian TOEFL...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => load()}>
              <Icon name="refresh" size={15} /> Coba lagi
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={hasFilter ? 'search' : 'clipboard'}
            title={hasFilter ? 'Tidak ada sesi yang cocok' : 'Belum ada sesi TOEFL yang dapat dinilai'}
            text={
              hasFilter
                ? 'Ubah kata kunci pencarian atau reset filter yang aktif.'
                : 'Sesi TOEFL akan muncul di sini setelah jadwal dirilis (status Terjadwal atau Selesai).'
            }
            action={hasFilter ? <button type="button" className="btn btn-soft btn-sm" onClick={resetFilter}>Reset filter</button> : null}
          />
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: '24%' }}>Sesi TOEFL</th>
                    <th style={{ width: '24%' }}>Jadwal &amp; Ruang</th>
                    <th style={{ width: '10%' }}>Status</th>
                    <th style={{ width: '20%' }}>Progres Nilai</th>
                    <th className="nowrap" style={{ width: '10%' }}>Rata-rata</th>
                    <th className="actions nowrap" style={{ width: '12%', textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((item) => {
                    const statusMeta = STATUS_SESI[item.status] || { label: item.status, badge: 'badge-muted' };
                    const persen = item.total_hadir > 0
                      ? Math.min(100, Math.round((item.sudah_dinilai / item.total_hadir) * 100))
                      : 0;

                    return (
                      <tr key={item.id_sesi}>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.nama_sesi}</p>
                          <p className="cell-sub">{item.total_hadir}/{item.total_peserta} peserta hadir</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p>{formatTanggal(item.tanggal)}</p>
                          <p className="cell-sub">
                            {formatJam(item.jam_mulai)}–{formatJam(item.jam_selesai)} WIB · {item.ruang || 'Belum ditentukan'}
                          </p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="nowrap" style={{ marginBottom: 4 }}>
                            <strong>{item.sudah_dinilai}</strong> / {item.total_hadir} dinilai
                          </p>
                          <div className="progress" aria-hidden="true">
                            <span style={{ width: `${persen}%` }} />
                          </div>
                          <p className="cell-sub" style={{ marginTop: 3 }}>
                            {item.total_hadir === 0
                              ? 'Belum ada hadir'
                              : item.belum_dinilai === 0
                                ? 'Lengkap dinilai'
                                : `${item.belum_dinilai} belum dinilai`}
                          </p>
                        </td>
                        <td className="nowrap" style={{ verticalAlign: 'middle' }}>
                          <strong>{formatAngka(item.rerata_total)}</strong>
                        </td>
                        <td className="actions nowrap" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                          <Link
                            to={`${basePath}/sesi/${item.id_sesi}/nilai`}
                            className="btn btn-primary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <Icon name="clipboard" size={14} /> Kelola Nilai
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
      </section>
    </div>
  );
}

export default ToeflNilaiListPage;
