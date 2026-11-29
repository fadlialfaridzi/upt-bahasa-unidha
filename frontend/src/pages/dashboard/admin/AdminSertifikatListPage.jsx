import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';

const STATUS_SESI = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-muted' },
  menunggu_override: { label: 'Menunggu override', badge: 'badge-warning' },
  ujian_dibuka: { label: 'Ujian dibuka', badge: 'badge-accent' },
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
  const [filter, setFilter] = useState({ q: '', status: '' });

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.get('/sertifikat/admin/toefl/sesi');
      setSesiList(Array.isArray(res.data?.data) ? res.data.data : []);
      if (res.data?.ringkasan) {
        setRingkasan(res.data.ringkasan);
      }
    } catch (err) {
      const status = err.response?.status;
      const msg = err.response?.data?.message || 'Gagal memuat daftar sesi penerbitan sertifikat TOEFL.';
      setErrorMsg(status ? `Gagal memuat data (${status}): ${msg}` : msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return sesiList.filter((item) => (
      (!q || item.nama_sesi?.toLowerCase().includes(q) || (item.ruang || '').toLowerCase().includes(q))
      && (!filter.status || item.status === filter.status)
    ));
  }, [sesiList, filter]);

  const hasFilter = Boolean(filter.q.trim() || filter.status);

  return (
    <>
      <PageHeader
        eyebrow="TOEFL / Sertifikasi"
        title="Penerbitan Sertifikat TOEFL"
        subtitle="Kelola penerbitan sertifikat TOEFL untuk peserta pada sesi yang telah selesai, hadir ujian, dan memiliki nilai TOEFL lengkap."
        action={
          <button type="button" className="btn btn-soft btn-sm" onClick={load} disabled={loading}>
            <Icon name="refresh" size={15} /> Muat ulang
          </button>
        }
      />

      {!errorMsg && (
        <div
          className="summary-row"
          style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 12, marginBottom: 18 }}
        >
          <div className="summary-item"><strong>{ringkasan.sesi_selesai}</strong><span>Sesi selesai (dari {ringkasan.total_sesi})</span></div>
          <div className="summary-item"><strong>{ringkasan.total_peserta}</strong><span>Total peserta</span></div>
          <div className="summary-item"><strong>{ringkasan.peserta_eligible}</strong><span>Siap diterbitkan (eligible)</span></div>
          <div className="summary-item"><strong>{ringkasan.sudah_terbit}</strong><span>Sertifikat terbit</span></div>
          <div className="summary-item"><strong>{ringkasan.belum_eligible}</strong><span>Belum eligible</span></div>
        </div>
      )}

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <div>
              <h2 className="panel-title">Daftar sesi ujian TOEFL</h2>
              <p className="panel-sub">Sertifikat hanya dapat diterbitkan untuk sesi berstatus Selesai. Klik Kelola Sertifikat untuk melihat kelayakan peserta.</p>
            </div>
          </div>
          {!errorMsg && <span className="badge badge-muted">{filtered.length} sesi</span>}
        </div>

        <div className="panel-body">
          <div className="toolbar">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama sesi atau ruangan..."
                value={filter.q}
                onChange={(e) => setFilter((prev) => ({ ...prev, q: e.target.value }))}
                aria-label="Cari sesi sertifikat TOEFL"
              />
            </div>

            <select
              className="input input-plain select"
              value={filter.status}
              onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}
              aria-label="Filter status sesi TOEFL"
            >
              <option value="">Semua status</option>
              <option value="selesai">Selesai</option>
              <option value="dijadwalkan">Terjadwal</option>
              <option value="terbuka">Pendaftaran dibuka</option>
              <option value="menunggu_override">Menunggu override</option>
            </select>

            {hasFilter && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setFilter({ q: '', status: '' })}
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
              <button type="button" className="btn btn-soft btn-sm" onClick={load}>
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
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Sesi TOEFL</th>
                    <th>Tanggal Sesi</th>
                    <th>Status Sesi</th>
                    <th className="nowrap">Jumlah Peserta</th>
                    <th className="nowrap">Eligible</th>
                    <th className="nowrap">Sudah Terbit</th>
                    <th className="nowrap">Belum Eligible</th>
                    <th className="nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const statusMeta = STATUS_SESI[item.status] || { label: item.status, badge: 'badge-muted' };
                    const targetTerbit = item.peserta_eligible + item.sudah_terbit;
                    const persen = targetTerbit > 0
                      ? Math.min(100, Math.round((item.sudah_terbit / targetTerbit) * 100))
                      : 0;

                    return (
                      <tr key={item.id_sesi}>
                        <td>
                          <p className="cell-title">{item.nama_sesi}</p>
                          <p className="cell-sub">{item.ruang || 'Ruang belum ditentukan'}</p>
                        </td>
                        <td className="nowrap">
                          <p>{formatTanggal(item.tanggal)}</p>
                          <p className="cell-sub">{formatJam(item.jam_mulai)}–{formatJam(item.jam_selesai)} WIB</p>
                        </td>
                        <td className="nowrap">
                          <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                        </td>
                        <td className="nowrap">
                          <strong>{item.total_peserta}</strong>
                          <p className="cell-sub">{item.peserta_hadir} hadir</p>
                        </td>
                        <td className="nowrap">
                          <span className={`badge ${item.peserta_eligible > 0 ? 'badge-success' : 'badge-muted'}`}>
                            {item.peserta_eligible} siap terbit
                          </span>
                        </td>
                        <td style={{ minWidth: 145 }}>
                          <p className="nowrap" style={{ marginBottom: 4 }}>
                            <strong>{item.sudah_terbit}</strong> terbit
                          </p>
                          <div className="progress" aria-hidden="true">
                            <span style={{ width: `${persen}%` }} />
                          </div>
                        </td>
                        <td className="nowrap">
                          <span className="cell-sub">{item.belum_eligible} peserta</span>
                        </td>
                        <td className="nowrap">
                          <Link
                            to={`/dashboard/admin/sertifikat/toefl/${item.id_sesi}`}
                            className="btn btn-primary btn-sm"
                            style={{ textDecoration: 'none' }}
                          >
                            <Icon name="award" size={14} /> Kelola Sertifikat
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

export default AdminSertifikatListPage;
