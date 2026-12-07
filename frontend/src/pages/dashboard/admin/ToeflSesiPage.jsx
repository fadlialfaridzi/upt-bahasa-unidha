import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { useAuth } from '../../../context/AuthContext.jsx';
import {
  OVERRIDE_REQUESTABLE_SESI_STATUS,
  OVERRIDE_STATUS_META,
  evaluasiRilisSesi,
  getOverrideSesi,
} from '../../../utils/toeflOverride.js';

const STATUS = {
  terbuka: { label: 'Pendaftaran dibuka', badge: 'badge-success' },
  pendaftaran_ditutup: { label: 'Pendaftaran ditutup', badge: 'badge-muted' },
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
};

const isPendaftaranDitutup = (item) => {
  if (item.status !== 'terbuka') return false;
  if (isTanggalUjianLewat(item.tanggal)) return false;
  const totalTerdaftar = item.jumlah_peserta ?? (item.jumlah_lunas || 0);
  const batasLewat = Boolean(item.batas_pendaftaran && new Date(item.batas_pendaftaran) < new Date());
  const kuotaPenuh = totalTerdaftar >= item.kuota_maks;
  return batasLewat || kuotaPenuh;
};

const isTanggalUjianLewat = (value) => {
  if (!value) return false;
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return false;
  const hariUjian = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const byType = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
  const hariIni = Date.UTC(byType.year, byType.month - 1, byType.day);
  return hariUjian < hariIni;
};

const hitungMundurUjian = (value) => {
  if (!value) return null;
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  if (![year, month, day].every(Number.isInteger)) return null;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const today = Object.fromEntries(parts.map(({ type, value: part }) => [type, part]));
  const hariIni = Date.UTC(Number(today.year), Number(today.month) - 1, Number(today.day));
  const hariUjian = Date.UTC(year, month - 1, day);
  const sisaHari = Math.round((hariUjian - hariIni) / 86400000);
  if (sisaHari < 0) return 'Hari ujian telah berlalu; status selesai diperbarui otomatis.';
  if (sisaHari === 0) return 'Ujian TOEFL berlangsung hari ini.';
  if (sisaHari === 1) return 'Ujian TOEFL berlangsung besok.';
  return `Ujian TOEFL berlangsung dalam ${sisaHari} hari.`;
};

const tanggal = (value) => {
  if (!value) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  }).format(new Date(value));
};

const tanggalWaktu = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
};

const waktu = (value) => {
  if (!value) return '-';
  const raw = new Date(value);
  if (Number.isNaN(raw.getTime())) return String(value).slice(0, 5);
  // Kolom @db.Time disimpan sebagai jam apa adanya dalam UTC, jadi tidak dikonversi ke zona browser.
  return raw.toISOString().slice(11, 16).replace(':', '.');
};

function ToeflSesiPage() {
  const { user } = useAuth();
  const [sesi, setSesi] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [filter, setFilter] = useState({ q: '', status: '', tanggal: '' });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [releasing, setReleasing] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideSesiId, setOverrideSesiId] = useState('');
  const [overrideAlasan, setOverrideAlasan] = useState('');
  const [submittingOverride, setSubmittingOverride] = useState(false);

  const load = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setLoadError(false);
    }
    try {
      const res = await api.get('/toefl/sesi');
      setSesi(res.data.data);
      setLoadError(false);
    } catch {
      if (!silent) setLoadError(true);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') load({ silent: true });
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') load({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return sesi.filter((item) => {
      if (q && !item.nama_sesi.toLowerCase().includes(q)) return false;
      if (filter.tanggal) {
        const itemDate = item.tanggal ? String(item.tanggal).slice(0, 10) : '';
        if (itemDate !== filter.tanggal) return false;
      }
      if (!filter.status) return true;
      if (filter.status === 'pendaftaran_ditutup') return isPendaftaranDitutup(item);
      if (filter.status === 'terbuka') {
        return item.status === 'terbuka' && !isPendaftaranDitutup(item) && !isTanggalUjianLewat(item.tanggal);
      }
      return item.status === filter.status;
    });
  }, [sesi, filter]);

  const summary = useMemo(() => ({
    total: sesi.length,
    dibuka: sesi.filter((item) => ['terbuka', 'ujian_dibuka', 'menunggu_override'].includes(item.status)).length,
    menunggu: sesi.filter((item) => item.status === 'menunggu_override').length,
    terjadwal: sesi.filter((item) => item.status === 'dijadwalkan').length,
  }), [sesi]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      const res = await api.delete(`/toefl/sesi/${deleteTarget.id_sesi}`);
      toast.success(res.data.message);
      setSesi((list) => list.filter((item) => item.id_sesi !== deleteTarget.id_sesi));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menghapus sesi');
    } finally {
      setDeleting(false);
    }
  };

  const handleRilis = async (item) => {
    if (releasing !== null) return;
    const evalRilis = evaluasiRilisSesi(item, item.jumlah_lunas || 0);
    if (!evalRilis.canRelease) {
      toast.error(evalRilis.reason || 'Sesi belum memenuhi syarat untuk dirilis');
      return;
    }
    setReleasing(item.id_sesi);
    try {
      const res = await api.post(`/toefl/sesi/${item.id_sesi}/rilis`);
      toast.success(res.data.message);
      setSesi((list) => list.map((row) => row.id_sesi === item.id_sesi ? res.data.data : row));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal merilis jadwal');
    } finally {
      setReleasing(null);
    }
  };

  // Nama field disamakan dengan data yang dipakai alur override (Issue #80).
  const list = useMemo(
    () => sesi.map((item) => ({ ...item, jumlah_terverifikasi: item.jumlah_lunas || 0 })),
    [sesi],
  );
  const selected = useMemo(() => list.find((item) => item.id_sesi === selectedId) || list[0] || null, [list, selectedId]);
  const selectedOverride = useMemo(() => getOverrideSesi(selected), [selected]);
  const selectedRilisEval = useMemo(
    () => evaluasiRilisSesi(selected, selected?.jumlah_terverifikasi),
    [selected],
  );

  const sesiEligibleOverride = useMemo(() => {
    return list.filter((item) => OVERRIDE_REQUESTABLE_SESI_STATUS.includes(item.status) && item.jumlah_terverifikasi < item.kuota_min);
  }, [list]);

  const overrideSelectedSesi = useMemo(() => {
    return list.find((s) => String(s.id_sesi) === String(overrideSesiId)) || null;
  }, [list, overrideSesiId]);

  const handleOpenOverride = (sesiId) => {
    const target = sesiId
      ? String(sesiId)
      : (selected && OVERRIDE_REQUESTABLE_SESI_STATUS.includes(selected.status) && selected.jumlah_terverifikasi < selected.kuota_min)
        ? String(selected.id_sesi)
        : (sesiEligibleOverride[0] ? String(sesiEligibleOverride[0].id_sesi) : '');
    setOverrideSesiId(target);
    setOverrideAlasan('');
    setOverrideModalOpen(true);
  };

  const handleCloseOverride = () => {
    if (submittingOverride) return;
    setOverrideModalOpen(false);
    setOverrideAlasan('');
  };

  const handleSubmitOverride = async (e) => {
    e?.preventDefault();
    const idNum = Number(overrideSesiId);
    if (!idNum) {
      toast.error('Pilih sesi TOEFL yang akan diajukan override');
      return;
    }
    const cleanAlasan = overrideAlasan.trim();
    if (cleanAlasan.length < 5) {
      toast.error('Alasan override minimal 5 karakter');
      return;
    }
    if (cleanAlasan.length > 500) {
      toast.error('Alasan override maksimal 500 karakter');
      return;
    }

    setSubmittingOverride(true);
    try {
      const res = await api.post('/toefl/override', {
        id_sesi: idNum,
        alasan: cleanAlasan,
      });
      toast.success(res.data.message || 'Pengajuan override kuota berhasil dikirim');
      setOverrideModalOpen(false);
      setOverrideAlasan('');
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengajukan override kuota');
    } finally {
      setSubmittingOverride(false);
    }
  };

  const hasFilter = filter.q || filter.status || filter.tanggal;
  const pendingOverrideList = useMemo(
    () => sesi.filter((item) => getOverrideSesi(item)?.status === 'diajukan'),
    [sesi],
  );
  const approvedUnreleasedList = useMemo(
    () => sesi.filter((item) => (
      getOverrideSesi(item)?.status === 'disetujui'
      && !['dijadwalkan', 'selesai', 'dibatalkan'].includes(item.status)
    )),
    [sesi],
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedSesi = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize],
  );

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="TOEFL / Administrasi ujian"
        title="Kelola Sesi TOEFL"
        subtitle="Rilis jadwal untuk mengubah sesi menjadi Terjadwal dan memberi tahu peserta mengenai tanggal ujian."
        action={
          <div className="toolbar toefl-header-actions">
            {user?.role === 'super_admin' && (
              <Link to="/dashboard/super-admin/override-toefl" className="btn btn-soft">
                <Icon name="shield" size={17} /> Persetujuan override
              </Link>
            )}
            <Link to="/dashboard/admin/toefl/sesi/tambah" className="btn btn-primary">
              <Icon name="plus" size={18} /> Tambah sesi
            </Link>
          </div>
        }
      />

      {(pendingOverrideList.length > 0 || approvedUnreleasedList.length > 0) && (
        <div
          role="status"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 14px',
            marginBottom: 16,
            borderRadius: 10,
            background: '#fff',
            border: '1px solid var(--line)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            {pendingOverrideList.length > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <span className="badge badge-warning">
                  {pendingOverrideList.length} menunggu persetujuan override
                </span>
                <span className="cell-sub">
                  ({pendingOverrideList.map((s) => s.nama_sesi).join(', ')})
                </span>
              </span>
            )}
            {approvedUnreleasedList.length > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.85rem' }}>
                <span className="badge badge-success">
                  {approvedUnreleasedList.length} override disetujui · siap dirilis
                </span>
                <span className="cell-sub">
                  ({approvedUnreleasedList.map((s) => s.nama_sesi).join(', ')})
                </span>
              </span>
            )}
          </div>
          {pendingOverrideList.length > 0 && (
            <button
              type="button"
              className="btn btn-soft btn-sm"
              onClick={() => {
                setFilter((prev) => ({
                  ...prev,
                  status: prev.status === 'menunggu_override' ? '' : 'menunggu_override',
                }));
                setPage(1);
              }}
            >
              {filter.status === 'menunggu_override' ? 'Tampilkan semua' : 'Filter menunggu'}
            </button>
          )}
        </div>
      )}

      <div className="nilai-stat-strip">
        <div className="nilai-stat-box">
          <span>Total sesi</span>
          <strong>{summary.total}</strong>
          <small>Sesi TOEFL yang dikelola</small>
        </div>
        <div className="nilai-stat-box">
          <span>Pendaftaran dibuka</span>
          <strong>{summary.dibuka}</strong>
          <small>Pendaftaran aktif atau menunggu persetujuan</small>
        </div>
        <div className="nilai-stat-box">
          <span>Menunggu persetujuan</span>
          <strong>{summary.menunggu}</strong>
          <small>Menunggu persetujuan override</small>
        </div>
        <div className="nilai-stat-box">
          <span>Sudah terjadwal</span>
          <strong>{summary.terjadwal}</strong>
          <small>Jadwal ujian telah dirilis</small>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div className="panel-title-wrap">
            <div>
              <h2 className="panel-title">Daftar sesi ujian</h2>
              <p className="panel-sub">Pantau pendaftaran dan jadwal sesi TOEFL UPT Bahasa.</p>
            </div>
          </div>
          <span className="cell-sub">{filtered.length} sesi</span>
        </div>

        <div className="panel-body">
          <div className="toolbar toefl-filter-toolbar">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama atau kode sesi"
                value={filter.q}
                onChange={(e) => { setFilter((value) => ({ ...value, q: e.target.value })); setPage(1); }}
                aria-label="Cari sesi TOEFL"
              />
            </div>
            <input
              type="date"
              className="input input-plain"
              style={{ width: 'auto', minWidth: 165 }}
              value={filter.tanggal}
              onChange={(e) => { setFilter((value) => ({ ...value, tanggal: e.target.value })); setPage(1); }}
              aria-label="Filter tanggal ujian"
              title="Filter berdasarkan tanggal ujian"
            />
            <select
              className="input input-plain select"
              value={filter.status}
              onChange={(e) => { setFilter((value) => ({ ...value, status: e.target.value })); setPage(1); }}
              aria-label="Filter status"
            >
              <option value="">Semua status</option>
              {Object.entries(STATUS).map(([value, status]) => (
                <option key={value} value={value}>{status.label}</option>
              ))}
            </select>
            {hasFilter && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => { setFilter({ q: '', status: '', tanggal: '' }); setPage(1); }}
              >
                <Icon name="x" size={14} /> Reset
              </button>
            )}
          </div>

          {loading ? (
            <p className="table-message">Memuat data sesi TOEFL...</p>
          ) : loadError ? (
            <div className="table-message">
              <p>Gagal memuat data sesi TOEFL.</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              icon={hasFilter ? 'search' : 'graduation'}
              title={hasFilter ? 'Tidak ada sesi yang cocok' : 'Belum ada sesi ujian'}
              text={hasFilter ? 'Ubah kata kunci atau filter pencarian.' : 'Tambahkan sesi TOEFL pertama untuk membuka pendaftaran.'}
            />
          ) : (
            <>
              <div
                className="table-wrap table-wrap-flush-x toefl-table-wrap"
                role="region"
                aria-label="Daftar sesi TOEFL, geser secara horizontal untuk melihat kolom lainnya"
                tabIndex={0}
              >
                <table className="table toefl-table">
                  <thead>
                    <tr>
                      <th style={{ width: '21%' }}>Sesi TOEFL</th>
                      <th style={{ width: '23%' }}>Jadwal &amp; Pengawas</th>
                      <th style={{ width: '16%' }}>Peserta</th>
                      <th style={{ width: '20%' }}>Status</th>
                      <th className="actions" style={{ width: '20%', textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedSesi.map((item) => {
                    const status = STATUS[item.status] || STATUS.terbuka;
                    const terverifikasi = item.jumlah_lunas || 0;
                    const totalTerdaftar = item.jumlah_peserta ?? terverifikasi;
                    const persen = Math.min(100, Math.round((terverifikasi / item.kuota_maks) * 100));
                    const itemOverride = getOverrideSesi(item);
                    const overrideMeta = itemOverride ? OVERRIDE_STATUS_META[itemOverride.status] : null;
                    const belumDirilis = ['terbuka', 'menunggu_override', 'ujian_dibuka'].includes(item.status);
                    const showOverrideBadge = Boolean(overrideMeta) && belumDirilis;
                    const replacePrimaryWithOverride = item.status === 'menunggu_override' && showOverrideBadge;
                    const jadwalDirilis = ['dijadwalkan', 'selesai'].includes(item.status);
                    const rilisEval = evaluasiRilisSesi(item, terverifikasi);
                    const ujianTerlewatBelumRilis = belumDirilis && isTanggalUjianLewat(item.tanggal);
                    const batasLewat = Boolean(item.batas_pendaftaran && new Date(item.batas_pendaftaran) < new Date());
                    const kuotaPenuh = totalTerdaftar >= item.kuota_maks;
                    const pendaftaranDitutup = item.status === 'terbuka' && !ujianTerlewatBelumRilis && (batasLewat || kuotaPenuh);
                    const kuotaMinTerpenuhi = terverifikasi >= item.kuota_min;
                    const bisaEdit = !['selesai', 'dibatalkan'].includes(item.status);
                    const bisaAjukanOverride = user?.role === 'staf_upt'
                      && OVERRIDE_REQUESTABLE_SESI_STATUS.includes(item.status)
                      && terverifikasi < item.kuota_min
                      && !rilisEval.canRelease;

                    return (
                      <tr
                        key={item.id_sesi}
                        className={selected?.id_sesi === item.id_sesi ? 'row-selected' : ''}
                        style={{ cursor: 'pointer', background: selected?.id_sesi === item.id_sesi ? 'var(--brand-50)' : undefined }}
                        onClick={() => setSelectedId(item.id_sesi)}
                      >
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="cell-title">{item.nama_sesi}</p>
                          <p className="cell-sub">{item.batas_pendaftaran ? `Batas: ${tanggal(item.batas_pendaftaran)}` : 'Tanpa batas daftar'}</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="nowrap" style={{ fontWeight: 500 }}>{item.tanggal ? tanggal(item.tanggal) : 'Belum dijadwalkan'}</p>
                          <p className="cell-sub">{waktu(item.jam_mulai)}–{waktu(item.jam_selesai)} · {item.ruang || 'Ruang belum diatur'}</p>
                          <p className="cell-sub">Pengawas: {item.pengawas?.nama_lengkap || 'Admin UPT'}</p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <p className="nowrap"><strong>{terverifikasi}</strong> / {item.kuota_maks} peserta</p>
                          <div className="progress" style={{ width: '100%', maxWidth: 132, margin: '5px 0' }} aria-hidden="true">
                            <span style={{ width: `${persen}%` }} />
                          </div>
                          <p className="cell-sub">
                            {item.status === 'selesai'
                              ? 'Sesi selesai'
                              : item.status === 'dibatalkan'
                                ? 'Sesi dibatalkan'
                                : item.status === 'dijadwalkan'
                                  ? 'Jadwal dirilis'
                                  : `Min. ${item.kuota_min} terverifikasi`}
                          </p>
                        </td>
                        <td style={{ verticalAlign: 'middle' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                            {ujianTerlewatBelumRilis ? (
                              <span className="badge badge-danger">Tanggal terlewat</span>
                            ) : pendaftaranDitutup ? (
                              <span className="badge badge-warning">Pendaftaran ditutup</span>
                            ) : !replacePrimaryWithOverride && (
                              <span className={`badge ${status.badge}`}>{status.label}</span>
                            )}
                            {showOverrideBadge && (
                              <span className={`badge ${overrideMeta.badge}`}>{overrideMeta.label}</span>
                            )}
                            {ujianTerlewatBelumRilis && (
                              <p className="cell-sub" style={{ color: 'var(--danger)' }}>
                                Jadwalkan ulang atau batalkan sesi.
                              </p>
                            )}
                            {!ujianTerlewatBelumRilis && item.status === 'terbuka' && (
                              <p className="cell-sub" style={kuotaMinTerpenuhi ? { color: 'var(--brand-700)', fontWeight: 600 } : undefined}>
                                {kuotaMinTerpenuhi
                                  ? 'Kuota terpenuhi · Siap dirilis'
                                  : `Kuota belum terpenuhi (${terverifikasi}/${item.kuota_min})`}
                              </p>
                            )}
                            {itemOverride?.status === 'ditolak' && itemOverride.catatan_putusan && belumDirilis && (
                              <p className="cell-sub" style={{ color: 'var(--danger)' }} title={itemOverride.catatan_putusan}>
                                Ditolak: {itemOverride.catatan_putusan}
                              </p>
                            )}
                            {item.status === 'dijadwalkan' && item.tanggal && (
                              <p className="cell-sub">{hitungMundurUjian(item.tanggal)}</p>
                            )}
                            {!ujianTerlewatBelumRilis && item.status === 'menunggu_override' && (
                              <p className="cell-sub">Menunggu keputusan Kepala UPT</p>
                            )}
                          </div>
                        </td>
                        <td className="actions" style={{ verticalAlign: 'middle' }} onClick={(e) => e.stopPropagation()}>
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexWrap: 'nowrap' }}>
                            {rilisEval.canRelease && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                style={{ whiteSpace: 'nowrap' }}
                                onClick={() => handleRilis(item)}
                                disabled={releasing !== null}
                                title={rilisEval.viaOverride ? 'Rilis jadwal (Override disetujui)' : 'Rilis jadwal ujian'}
                              >
                                <Icon name="calendar" size={14} />
                                {releasing === item.id_sesi ? 'Merilis...' : 'Rilis jadwal'}
                              </button>
                            )}
                            {bisaAjukanOverride && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                style={{ whiteSpace: 'nowrap' }}
                                onClick={() => handleOpenOverride(item.id_sesi)}
                                title="Ajukan persetujuan untuk merilis sesi di bawah kuota minimum"
                              >
                                <Icon name="shield" size={14} /> Override
                              </button>
                            )}
                            {jadwalDirilis && (
                              <Link
                                to={`/dashboard/admin/toefl/sesi/${item.id_sesi}/absensi`}
                                className={`btn btn-sm ${item.status === 'dijadwalkan' ? 'btn-soft' : 'btn-outline'}`}
                                style={{ whiteSpace: 'nowrap' }}
                                title={item.status === 'dijadwalkan' ? 'Kelola Absensi QR TOEFL' : 'Lihat Rekap Absensi TOEFL'}
                              >
                                <Icon name="qr" size={14} /> {item.status === 'dijadwalkan' ? 'Absensi' : 'Rekap'}
                              </Link>
                            )}
                            {bisaEdit && (
                              <Link
                                to={`/dashboard/admin/toefl/sesi/${item.id_sesi}/edit`}
                                className="icon-action"
                                aria-label={`Ubah ${item.nama_sesi}`}
                                title="Ubah sesi"
                              >
                                <Icon name="pencil" size={16} />
                              </Link>
                            )}
                            <button
                              type="button"
                              className="icon-action danger"
                              onClick={() => setDeleteTarget(item)}
                              aria-label={`Hapus ${item.nama_sesi}`}
                              title="Hapus"
                            >
                              <Icon name="trash" size={16} />
                            </button>
                          </div>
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

      {deleteTarget && (
        <Modal
          title="Hapus sesi TOEFL?"
          onClose={() => setDeleteTarget(null)}
          busy={deleting}
          size="sm"
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setDeleteTarget(null)} disabled={deleting}>Batal</button>
              <button type="button" className="btn btn-danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Menghapus...' : 'Hapus sesi'}
              </button>
            </>
          }
        >
          <p>
            Sesi <strong>{deleteTarget.nama_sesi}</strong> akan dihapus permanen. Sesi dengan riwayat pendaftaran (termasuk yang menunggu atau dibatalkan), catatan override kuota, atau permohonan pindah jadwal tidak dapat dihapus. Batalkan sesi untuk mempertahankan riwayat; relokasikan peserta aktif yang belum presensi terlebih dahulu.
          </p>
        </Modal>
      )}

      {overrideModalOpen && (
        <Modal
          title="Ajukan Override Kuota TOEFL"
          subtitle="Ajukan permohonan pengecualian kuota minimum agar sesi dapat dijadwalkan."
          onClose={handleCloseOverride}
          busy={submittingOverride}
          size="md"
          footer={
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={handleCloseOverride}
                disabled={submittingOverride}
              >
                Batal
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSubmitOverride}
                disabled={submittingOverride || !overrideSesiId || overrideAlasan.trim().length < 5 || overrideAlasan.length > 500}
              >
                {submittingOverride ? 'Mengajukan...' : 'Kirim pengajuan'}
              </button>
            </>
          }
        >
          <div className="form-grid">
            {overrideSelectedSesi && (
              <div className="field field-full">
                <div style={{
                  padding: '14px 16px',
                  borderRadius: 10,
                  background: '#f5f8f7',
                  border: '1px solid #dfeae7',
                  display: 'grid',
                  gap: 6,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '0.96rem', color: 'var(--brand-900, #1f3c37)' }}>
                      {overrideSelectedSesi.nama_sesi}
                    </strong>
                    <span className="badge badge-warning">
                      Terverifikasi {overrideSelectedSesi.jumlah_terverifikasi}/{overrideSelectedSesi.kuota_min} peserta
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                    Jadwal: <strong style={{ color: 'var(--ink)' }}>{tanggal(overrideSelectedSesi.tanggal)}</strong> · {overrideSelectedSesi.ruang || 'Ruang belum ditentukan'}
                  </p>
                  <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                    Batas pendaftaran: <strong style={{ color: 'var(--ink)' }}>{tanggal(overrideSelectedSesi.batas_pendaftaran)}</strong>
                  </p>
                </div>
              </div>
            )}

            <div className="field field-full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="field-label">Alasan pengajuan override</span>
                <span style={{ fontSize: '0.75rem', color: overrideAlasan.length > 500 ? 'var(--danger, #ef4444)' : 'var(--text-muted, #64748b)' }}>
                  {overrideAlasan.length} / 500 karakter
                </span>
              </div>
              <textarea
                className="input input-plain"
                style={{ fontFamily: 'inherit', minHeight: 112, resize: 'vertical', lineHeight: 1.5 }}
                rows={4}
                placeholder="Contoh: Jumlah peserta terverifikasi baru 6 orang (kurang 2 dari kuota min 8), namun peserta membutuhkan sertifikat untuk yudisium minggu ini sehingga sesi perlu dirilis."
                value={overrideAlasan}
                onChange={(e) => setOverrideAlasan(e.target.value)}
                disabled={submittingOverride}
                autoFocus
              />
              {overrideAlasan.length > 0 && overrideAlasan.trim().length < 5 && (
                <p style={{ fontSize: '0.75rem', color: 'var(--danger, #ef4444)', marginTop: 4 }}>
                  Alasan override minimal 5 karakter (saat ini {overrideAlasan.trim().length} karakter).
                </p>
              )}
              {overrideAlasan.length > 500 && (
                <p style={{ fontSize: '0.75rem', color: 'var(--danger, #ef4444)', marginTop: 4 }}>
                  Alasan override maksimal 500 karakter.
                </p>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default ToeflSesiPage;
