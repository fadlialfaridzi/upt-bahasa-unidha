import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, Panel } from '../../../components/dashboard/Widgets.jsx';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-brand' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
};

const formatTanggal = (value) => {
  if (!value) return 'Belum ditentukan';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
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

function DosenAbsensiToeflListPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('semua');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get('/toefl/absensi/sesi');
      setRows(res.data?.data || []);
      setError('');
    } catch (err) {
      if (!silent) setError(err.response?.data?.message || 'Gagal memuat daftar sesi pengawasan TOEFL');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true });
    }, 30000);
    const onVis = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return rows.filter((item) => {
      if (statusFilter !== 'semua' && item.status !== statusFilter) return false;
      if (!query) return true;
      return (
        (item.nama_sesi || '').toLowerCase().includes(query)
        || (item.ruang || '').toLowerCase().includes(query)
      );
    });
  }, [rows, q, statusFilter]);

  const paged = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const summary = useMemo(() => ({
    total: rows.length,
    terjadwal: rows.filter((r) => r.status === 'dijadwalkan').length,
    qrAktif: rows.filter((r) => r.status_presensi === 'dibuka').length,
    selesai: rows.filter((r) => r.status === 'selesai').length,
  }), [rows]);

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dosen / TOEFL / Absensi"
        title="Absensi Sesi TOEFL"
        subtitle="Daftar sesi ujian TOEFL yang ditugaskan kepada Anda sebagai pengawas. Buka QR atau catat kehadiran manual pada sesi yang berstatus Terjadwal."
      />

      <div className="nilai-stat-strip" style={{ marginBottom: 18 }}>
        <div className="nilai-stat-box">
          <span>Total ditugaskan</span>
          <strong>{summary.total}</strong>
          <small>Sesi TOEFL di bawah pengawasan Anda</small>
        </div>
        <div className="nilai-stat-box is-success">
          <span>Siap absensi</span>
          <strong>{summary.terjadwal}</strong>
          <small>Sesi berstatus Terjadwal</small>
        </div>
        <div className="nilai-stat-box is-brand">
          <span>QR sedang dibuka</span>
          <strong>{summary.qrAktif}</strong>
          <small>Sesi dengan QR aktif saat ini</small>
        </div>
        <div className="nilai-stat-box">
          <span>Selesai</span>
          <strong>{summary.selesai}</strong>
          <small>Rekap kehadiran tersedia (read-only)</small>
        </div>
      </div>

      <Panel
        title="Daftar sesi pengawasan TOEFL"
        subtitle={`${filtered.length} sesi ditemukan`}
      >
        <div className="toolbar" style={{ marginBottom: 14 }}>
          <div className="input-wrap toolbar-search">
            <Icon name="search" size={16} className="input-icon" />
            <input
              type="search"
              className="input"
              placeholder="Cari nama sesi atau ruang ujian..."
              value={q}
              onChange={(e) => { setQ(e.target.value); setPage(1); }}
            />
          </div>
          <select
            className="input input-plain select"
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            aria-label="Filter status sesi"
            style={{ minWidth: 180 }}
          >
            <option value="semua">Semua status</option>
            <option value="dijadwalkan">Terjadwal</option>
            <option value="selesai">Selesai</option>
            <option value="terbuka">Pendaftaran dibuka</option>
            <option value="menunggu_override">Menunggu persetujuan</option>
          </select>
        </div>

        {loading ? (
          <p className="table-message">Memuat daftar sesi pengawasan TOEFL...</p>
        ) : error ? (
          <div className="table-message" role="alert">
            <p>{error}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={() => load()}>Coba lagi</button>
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon="qr"
            title={rows.length === 0 ? 'Belum ada penugasan pengawas TOEFL' : 'Sesi tidak ditemukan'}
            text={
              rows.length === 0
                ? 'Anda belum ditugaskan sebagai pengawas pada sesi TOEFL mana pun. Penugasan dilakukan oleh Admin UPT pada menu Kelola Sesi TOEFL.'
                : 'Coba ubah kata kunci pencarian atau filter status.'
            }
          />
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Sesi TOEFL</th>
                    <th>Jadwal &amp; Ruang</th>
                    <th>Status Sesi</th>
                    <th>Kehadiran</th>
                    <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {paged.map((item) => {
                    const meta = STATUS_SESI[item.status] || { label: item.status, badge: 'badge-muted' };
                    const bisaKelola = item.status === 'dijadwalkan';
                    const bisaRekap = item.status === 'selesai';

                    return (
                      <tr key={item.id_sesi}>
                        <td>
                          <p className="cell-title">{item.nama_sesi}</p>
                          {item.status_presensi === 'dibuka' && (
                            <span className="badge badge-success" style={{ marginTop: 4 }}>
                              <span className="live-dot" aria-hidden="true" /> QR sedang aktif
                            </span>
                          )}
                        </td>
                        <td>
                          <p className="nowrap">{formatTanggal(item.tanggal)}</p>
                          <p className="cell-sub">
                            {formatJam(item.jam_mulai)}–{formatJam(item.jam_selesai)} WIB · {item.ruang || 'Ruang belum ditentukan'}
                          </p>
                        </td>
                        <td className="nowrap">
                          <span className={`badge ${meta.badge}`}>{meta.label}</span>
                        </td>
                        <td className="nowrap">
                          <p><strong>{item.jumlah_hadir}</strong> / {item.jumlah_peserta} hadir</p>
                          <p className="cell-sub">
                            {Math.max(0, (item.jumlah_peserta || 0) - (item.jumlah_hadir || 0))} alpha
                          </p>
                        </td>
                        <td className="actions" style={{ textAlign: 'right' }}>
                          {bisaKelola ? (
                            <Link
                              to={`/dashboard/dosen/toefl/sesi/${item.id_sesi}/absensi`}
                              className="btn btn-primary btn-sm"
                            >
                              <Icon name="qr" size={15} /> Absensi QR
                            </Link>
                          ) : bisaRekap ? (
                            <Link
                              to={`/dashboard/dosen/toefl/sesi/${item.id_sesi}/absensi`}
                              className="btn btn-outline btn-sm"
                            >
                              <Icon name="eye" size={15} /> Lihat Rekap
                            </Link>
                          ) : (
                            <span className="cell-sub">Menunggu rilis jadwal</span>
                          )}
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
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          </>
        )}
      </Panel>
    </div>
  );
}

export default DosenAbsensiToeflListPage;
