import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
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
  menunggu_override: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  ujian_dibuka: { label: 'Ujian dibuka', badge: 'badge-accent' },
  dijadwalkan: { label: 'Terjadwal', badge: 'badge-success' },
  selesai: { label: 'Selesai', badge: 'badge-muted' },
  dibatalkan: { label: 'Dibatalkan', badge: 'badge-danger' },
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

const rupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value || 0));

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
  const [filter, setFilter] = useState({ q: '', status: '' });
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [releasing, setReleasing] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [overrideModalOpen, setOverrideModalOpen] = useState(false);
  const [overrideSesiId, setOverrideSesiId] = useState('');
  const [overrideAlasan, setOverrideAlasan] = useState('');
  const [submittingOverride, setSubmittingOverride] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await api.get('/toefl/sesi');
      setSesi(res.data.data);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = filter.q.trim().toLowerCase();
    return sesi.filter((item) =>
      (!q || item.nama_sesi.toLowerCase().includes(q)) &&
      (!filter.status || item.status === filter.status)
    );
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

  const hasFilter = filter.q || filter.status;

  return (
    <>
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

      {selected && selectedOverride?.status === 'diajukan' && (
        <div className="notice notice-warning">
          <Icon name="clock" size={18} />
          <div>
            <p style={{ margin: 0 }}>
              <strong>{selected.nama_sesi} — Menunggu Persetujuan Kepala UPT.</strong> Permohonan override kuota ({selected.jumlah_terverifikasi}/{selected.kuota_min} peserta terverifikasi) diajukan pada {tanggalWaktu(selectedOverride.tanggal_ajuan)}.
            </p>
            {selectedOverride.alasan && (
              <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                Alasan pengajuan: {selectedOverride.alasan}
              </p>
            )}
          </div>
        </div>
      )}

      {selected && selectedOverride?.status === 'disetujui' && selected.status !== 'dijadwalkan' && selected.status !== 'selesai' && selected.status !== 'dibatalkan' && (
        <div className="notice">
          <Icon name="checkCircle" size={18} />
          <div>
            <p style={{ margin: 0 }}>
              <strong>{selected.nama_sesi} — Override Disetujui Kepala UPT.</strong> Pengecualian kuota minimum ({selected.jumlah_terverifikasi}/{selected.kuota_min} peserta terverifikasi) telah disetujui pada {tanggalWaktu(selectedOverride.tanggal_putusan)}.
            </p>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
              {selectedRilisEval.canRelease
                ? 'Data jadwal sudah lengkap. Silakan klik tombol Rilis jadwal untuk menjadwalkan sesi.'
                : (
                  <>
                    Jadwal belum lengkap ({selectedRilisEval.reason}).{' '}
                    <Link to={`/dashboard/admin/toefl/sesi/${selected.id_sesi}/edit`} style={{ fontWeight: 600, textDecoration: 'underline' }}>
                      Lengkapi jadwal di Kelola Sesi TOEFL
                    </Link>
                  </>
                )}
            </p>
          </div>
        </div>
      )}

      {selected && selectedOverride?.status === 'ditolak' && selected.status !== 'dijadwalkan' && selected.status !== 'selesai' && selected.status !== 'dibatalkan' && (
        <div className="notice notice-warning">
          <Icon name="alert" size={18} />
          <div>
            <p style={{ margin: 0 }}>
              <strong>{selected.nama_sesi} — Override Ditolak Kepala UPT.</strong> Status sesi telah dikembalikan ke <strong>Dibuka</strong> ({selected.jumlah_terverifikasi}/{selected.kuota_min} peserta terverifikasi).
            </p>
            {selectedOverride.catatan_putusan && (
              <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                Alasan penolakan: <strong>{selectedOverride.catatan_putusan}</strong>
              </p>
            )}
          </div>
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
          <span className="cell-sub">{tanggal(new Date())}</span>
        </div>

        <div className="panel-body">
          <div className="toolbar toefl-filter-toolbar">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                className="input"
                placeholder="Cari nama atau kode sesi"
                value={filter.q}
                onChange={(e) => setFilter((value) => ({ ...value, q: e.target.value }))}
                aria-label="Cari sesi TOEFL"
              />
            </div>
            <select
              className="input input-plain select"
              value={filter.status}
              onChange={(e) => setFilter((value) => ({ ...value, status: e.target.value }))}
              aria-label="Filter status"
            >
              <option value="">Semua status</option>
              {Object.entries(STATUS).map(([value, status]) => (
                <option key={value} value={value}>{status.label}</option>
              ))}
            </select>
            <button type="button" className="btn btn-soft btn-sm" onClick={load} disabled={loading || releasing !== null}>
              <Icon name="refresh" size={15} />
              Muat ulang
            </button>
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
            <div
              className="table-wrap toefl-table-wrap"
              role="region"
              aria-label="Daftar sesi TOEFL, geser secara horizontal untuk melihat kolom lainnya"
              tabIndex={0}
            >
              <table className="table toefl-table">
                <thead>
                  <tr>
                    <th>Sesi / tanggal ujian</th>
                    <th>Waktu / lokasi</th>
                    <th>Kuota peserta</th>
                    <th>Biaya ujian</th>
                    <th>Status pendaftaran</th>
                    <th className="actions"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const status = STATUS[item.status] || STATUS.terbuka;
                    const terverifikasi = item.jumlah_lunas || 0;
                    const persen = Math.min(100, Math.round((terverifikasi / item.kuota_maks) * 100));
                    const itemOverride = getOverrideSesi(item);
                    const overrideMeta = itemOverride ? OVERRIDE_STATUS_META[itemOverride.status] : null;
                    const showOverrideBadge = Boolean(overrideMeta) && item.status !== 'selesai' && item.status !== 'dibatalkan';
                    const replacePrimaryWithOverride = item.status === 'menunggu_override' && showOverrideBadge;
                    const jadwalDirilis = ['dijadwalkan', 'selesai'].includes(item.status);
                    const rilisEval = evaluasiRilisSesi(item, terverifikasi);
                    return (
                      <tr
                        key={item.id_sesi}
                        className={selected?.id_sesi === item.id_sesi ? 'row-selected' : ''}
                        style={{ cursor: 'pointer', background: selected?.id_sesi === item.id_sesi ? 'var(--brand-50)' : undefined }}
                        onClick={() => setSelectedId(item.id_sesi)}
                      >
                        <td>
                          <p className="cell-title">{item.nama_sesi}</p>
                          <p className="cell-sub">{item.batas_pendaftaran ? `Batas: ${tanggal(item.batas_pendaftaran)}` : 'Belum ada batas pendaftaran'}</p>
                        </td>
                        <td>
                          <p className="nowrap">{item.tanggal ? `${tanggal(item.tanggal)}` : 'Belum dijadwalkan'}</p>
                          <p className="cell-sub">{waktu(item.jam_mulai)}-{waktu(item.jam_selesai)} · {item.ruang || 'Ruangan belum ditentukan'}</p>
                        </td>
                        <td>
                          <p className="nowrap"><strong>{terverifikasi}</strong> / {item.kuota_maks} peserta</p>
                          <div className="progress" aria-hidden="true"><span style={{ width: `${persen}%` }} /></div>
                          <p className="cell-sub">Min. {item.kuota_min} untuk rilis</p>
                        </td>
                        <td className="nowrap"><strong>{rupiah(item.tarif)}</strong></td>
                        <td>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}>
                            {!replacePrimaryWithOverride && (
                              <span className={`badge ${status.badge}`}>{status.label}</span>
                            )}
                            {showOverrideBadge && (
                              <span className={`badge ${overrideMeta.badge}`}>{overrideMeta.label}</span>
                            )}
                            {itemOverride?.status === 'ditolak' && itemOverride.catatan_putusan && item.status !== 'dijadwalkan' && (
                              <p className="cell-sub" style={{ color: 'var(--danger)' }} title={itemOverride.catatan_putusan}>
                                Alasan tolak: {itemOverride.catatan_putusan}
                              </p>
                            )}
                            {item.status === 'dijadwalkan' && item.tanggal && (
                              <p className="cell-sub">{hitungMundurUjian(item.tanggal)}</p>
                            )}
                            {rilisEval.showReleaseButton && !rilisEval.canRelease && rilisEval.reason && (
                              <p className="cell-sub">{rilisEval.reason}</p>
                            )}
                          </div>
                        </td>
                        <td className="actions">
                          <div className="toefl-row-actions">
                            {user?.role === 'staf_upt'
                              && OVERRIDE_REQUESTABLE_SESI_STATUS.includes(item.status)
                              && terverifikasi < item.kuota_min
                              && (
                                <button
                                  type="button"
                                  className="btn btn-soft btn-sm"
                                  onClick={() => handleOpenOverride(item.id_sesi)}
                                  title="Ajukan persetujuan untuk merilis sesi di bawah kuota minimum"
                                >
                                  <Icon name="shield" size={16} /> Ajukan override
                                </button>
                              )}
                            {rilisEval.showReleaseButton && (
                              <button
                                type="button"
                                className="btn btn-soft btn-sm"
                                onClick={() => handleRilis(item)}
                                disabled={releasing !== null || !rilisEval.canRelease}
                                title={rilisEval.reason || (rilisEval.viaOverride ? 'Rilis jadwal (Override disetujui)' : 'Rilis jadwal')}
                              >
                                <Icon name="calendar" size={17} />
                                {releasing === item.id_sesi ? 'Merilis...' : rilisEval.viaOverride ? 'Rilis jadwal (Override)' : 'Rilis jadwal'}
                              </button>
                            )}
                            {item.status !== 'dibatalkan' && (jadwalDirilis ? (
                              <Link
                                to={`/dashboard/admin/toefl/sesi/${item.id_sesi}/absensi`}
                                className="icon-action"
                                aria-label={`QR Absensi ${item.nama_sesi}`}
                                title="Kelola QR Absensi TOEFL"
                              >
                                <Icon name="qr" size={17} />
                              </Link>
                            ) : (
                              <button
                                type="button"
                                className="icon-action"
                                disabled
                                aria-label={`QR Absensi ${item.nama_sesi} belum tersedia`}
                                title="QR Absensi aktif setelah jadwal dirilis"
                              >
                                <Icon name="qr" size={17} />
                              </button>
                            ))}
                            <Link
                              to={`/dashboard/admin/toefl/sesi/${item.id_sesi}/edit`}
                              className="icon-action"
                              aria-label={`Ubah ${item.nama_sesi}`}
                              title="Ubah"
                            >
                              <Icon name="pencil" size={17} />
                            </Link>
                            <button
                              type="button"
                              className="icon-action danger"
                              onClick={() => setDeleteTarget(item)}
                              aria-label={`Hapus ${item.nama_sesi}`}
                              title="Hapus"
                            >
                              <Icon name="trash" size={17} />
                            </button>
                          </div>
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

      {selected && selectedOverride && (
        <section className="panel">
          <div className="panel-head">
            <div className="panel-title-wrap">
              <div>
                <h2 className="panel-title">{selected.nama_sesi}</h2>
                <p className="panel-sub">Klik baris sesi pada tabel untuk melihat override sesi lain.</p>
              </div>
            </div>
          </div>
          <div className="panel-body">
              {selectedOverride && (
                <div className="notice" style={{ display: 'block', marginTop: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong>Status Override Kuota Terakhir</strong>
                    <span className={`badge ${(OVERRIDE_STATUS_META[selectedOverride.status] || { badge: 'badge-muted' }).badge}`}>
                      {(OVERRIDE_STATUS_META[selectedOverride.status] || { label: selectedOverride.status }).label}
                    </span>
                  </div>
                  <p style={{ margin: '6px 0 0', fontSize: '0.86rem' }}>
                    Terverifikasi: <strong>{selected.jumlah_terverifikasi}/{selected.kuota_min}</strong> peserta · Diajukan: {tanggalWaktu(selectedOverride.tanggal_ajuan)}
                    {selectedOverride.tanggal_putusan ? ` · Diputus: ${tanggalWaktu(selectedOverride.tanggal_putusan)}` : ''}
                  </p>
                  {selectedOverride.alasan && (
                    <p style={{ margin: '4px 0 0', fontSize: '0.86rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      Alasan pengajuan: {selectedOverride.alasan}
                    </p>
                  )}
                  {selectedOverride.catatan_putusan && (
                    <p
                      style={{
                        margin: '4px 0 0',
                        fontSize: '0.86rem',
                        color: selectedOverride.status === 'ditolak' ? 'var(--danger)' : undefined,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                      }}
                    >
                      {selectedOverride.status === 'ditolak' ? 'Alasan penolakan: ' : 'Catatan putusan: '}
                      <strong>{selectedOverride.catatan_putusan}</strong>
                    </p>
                  )}
                </div>
              )}

            {selectedRilisEval.viaOverride && !selectedRilisEval.canRelease && selectedRilisEval.reason && (
              <p className="field-hint" style={{ marginTop: 8 }}>
                {selectedRilisEval.reason}{' '}
                <Link to={`/dashboard/admin/toefl/sesi/${selected.id_sesi}/edit`} style={{ fontWeight: 600, textDecoration: 'underline' }}>
                  Lengkapi jadwal sekarang
                </Link>
              </p>
            )}
          </div>
        </section>
      )}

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
            Sesi <strong>{deleteTarget.nama_sesi}</strong> akan dihapus permanen. Sesi yang sudah memiliki pendaftar tidak dapat dihapus. Sebelum membatalkan sesi, pindahkan peserta yang pembayarannya terverifikasi ke sesi lain.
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
            <div className="field field-full">
              <span className="field-label">Pilih sesi TOEFL</span>
              {sesiEligibleOverride.length === 0 ? (
                <div className="notice notice-warning">
                  <Icon name="alert" size={16} />
                  <p>Tidak ada sesi berstatus <strong>Dibuka</strong> yang pendaftar terverifikasinya di bawah kuota minimum.</p>
                </div>
              ) : (
                <select
                  className="input input-plain select"
                  value={overrideSesiId}
                  onChange={(e) => setOverrideSesiId(e.target.value)}
                  disabled={submittingOverride}
                >
                  <option value="">-- Pilih sesi TOEFL --</option>
                  {sesiEligibleOverride.map((s) => (
                    <option key={s.id_sesi} value={s.id_sesi}>
                      {s.nama_sesi} (Terverifikasi: {s.jumlah_terverifikasi}/{s.kuota_min} peserta)
                    </option>
                  ))}
                </select>
              )}
            </div>

            {overrideSelectedSesi && (
              <div className="field field-full">
                <div className="notice" style={{ display: 'block' }}>
                  <p style={{ margin: 0, fontWeight: 600 }}>Detail sesi yang dipilih:</p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.875rem' }}>
                    Jadwal: {tanggal(overrideSelectedSesi.tanggal)} · {overrideSelectedSesi.ruang || 'Ruang belum ditentukan'}
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: '0.875rem' }}>
                    Kuota minimum: <strong>{overrideSelectedSesi.kuota_min}</strong> peserta · Terverifikasi: <strong>{overrideSelectedSesi.jumlah_terverifikasi}</strong> peserta
                  </p>
                  <p style={{ margin: '2px 0 0', fontSize: '0.875rem' }}>
                    Batas pendaftaran: {tanggal(overrideSelectedSesi.batas_pendaftaran)}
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
                rows="4"
                placeholder="Contoh: Jumlah peserta lunas sebanyak 6 orang (kurang 2 dari kuota min 8), namun peserta membutuhkan sertifikat untuk yudisium minggu ini sehingga sesi perlu dirilis..."
                value={overrideAlasan}
                onChange={(e) => setOverrideAlasan(e.target.value)}
                disabled={submittingOverride}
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
    </>
  );
}

export default ToeflSesiPage;
