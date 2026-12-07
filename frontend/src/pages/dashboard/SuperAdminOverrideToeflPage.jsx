import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState, PageHeader, StatGrid } from '../../components/dashboard/Widgets.jsx';
import Icon from '../../components/ui/Icon.jsx';
import Modal from '../../components/ui/Modal.jsx';
import Pagination from '../../components/ui/Pagination.jsx';

const OVERRIDE_STATUS = {
  diajukan: { label: 'Diajukan', badge: 'badge-warning' },
  disetujui: { label: 'Disetujui', badge: 'badge-success' },
  ditolak: { label: 'Ditolak', badge: 'badge-danger' },
};

const MIN_ALASAN = 5;
const MAX_ALASAN = 500;

const formatDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const formatDate = (value) => {
  if (!value) return 'Belum ditentukan';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Belum ditentukan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
};

const formatTime = (value) => {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(11, 16);
};

const formatScheduleMeta = (sesi) => {
  const mulai = formatTime(sesi?.jam_mulai);
  const selesai = formatTime(sesi?.jam_selesai);
  const rentangJam = mulai && selesai ? `${mulai}–${selesai} WIB` : mulai ? `${mulai} WIB` : null;
  return [
    formatDate(sesi?.tanggal),
    rentangJam,
    sesi?.ruang || 'Ruang belum ditentukan',
  ].filter(Boolean).join(' · ');
};

const sortOverrides = (items) => [...items].sort((a, b) => {
  if (a.status === 'diajukan' && b.status !== 'diajukan') return -1;
  if (a.status !== 'diajukan' && b.status === 'diajukan') return 1;
  return new Date(b.tanggal_ajuan || 0) - new Date(a.tanggal_ajuan || 0);
});

const isSameUserId = (a, b) => {
  if (a === null || a === undefined || a === '' || b === null || b === undefined || b === '') {
    return false;
  }
  const numA = Number(a);
  const numB = Number(b);
  return Number.isInteger(numA) && numA > 0 && numA === numB;
};

function SuperAdminOverrideToeflPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'super_admin';

  const [overrides, setOverrides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');

  // Filter, Pencarian & Pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Modal State terpadu (Tinjau -> Pilih Setuju/Tolak -> Catatan)
  const [reviewTarget, setReviewTarget] = useState(null);
  const [decision, setDecision] = useState('');
  const [decisionNote, setDecisionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadOverrides = useCallback(async ({ silent = false } = {}) => {
    if (!isSuperAdmin) return;
    if (!silent) {
      setLoading(true);
      setErrorMessage('');
    }
    try {
      const res = await api.get('/toefl/override');
      const rows = Array.isArray(res.data?.data) ? res.data.data : [];
      setOverrides(sortOverrides(rows));
      setErrorMessage('');
    } catch (err) {
      if (!silent) {
        const msg = err.response?.data?.message || 'Gagal memuat daftar pengajuan override TOEFL.';
        setErrorMessage(msg);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    loadOverrides();
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadOverrides({ silent: true });
    }, 30000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadOverrides({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadOverrides]);

  const stats = useMemo(() => {
    let diajukan = 0;
    let disetujui = 0;
    let ditolak = 0;
    for (const item of overrides) {
      if (item.status === 'diajukan') diajukan += 1;
      else if (item.status === 'disetujui') disetujui += 1;
      else if (item.status === 'ditolak') ditolak += 1;
    }
    return { total: overrides.length, diajukan, disetujui, ditolak };
  }, [overrides]);

  const filteredOverrides = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overrides.filter((item) => {
      if (statusFilter && item.status !== statusFilter) return false;
      if (!q) return true;
      const namaSesi = (item.sesi?.nama_sesi || '').toLowerCase();
      const namaPengaju = (item.pengaju?.nama_lengkap || '').toLowerCase();
      const emailPengaju = (item.pengaju?.email || '').toLowerCase();
      const alasan = (item.alasan || '').toLowerCase();
      return namaSesi.includes(q) || namaPengaju.includes(q) || emailPengaju.includes(q) || alasan.includes(q);
    });
  }, [overrides, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOverrides.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedOverrides = useMemo(
    () => filteredOverrides.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredOverrides, safePage, pageSize],
  );

  const openReviewModal = (item) => {
    if (submitting) return;
    setReviewTarget(item);
    setDecision('');
    setDecisionNote('');
  };

  const closeReviewModal = () => {
    if (submitting) return;
    setReviewTarget(null);
    setDecision('');
    setDecisionNote('');
  };

  const currentUserId = user?.id_pengguna ?? user?.id;
  const trimmedNote = decisionNote.trim();
  const isSelfRequest = Boolean(reviewTarget) && isSameUserId(reviewTarget.pengaju?.id_pengguna, currentUserId);
  const isNoteTooLong = trimmedNote.length > MAX_ALASAN;
  const isRejectNoteTooShort = decision === 'tolak' && decisionNote.length > 0 && trimmedNote.length < MIN_ALASAN;
  const canSubmitDecision = !submitting
    && Boolean(reviewTarget)
    && reviewTarget.status === 'diajukan'
    && !isSelfRequest
    && Boolean(decision)
    && !isNoteTooLong
    && (decision === 'setuju' || trimmedNote.length >= MIN_ALASAN);

  const handleSubmitDecision = async (e) => {
    e?.preventDefault();
    if (!canSubmitDecision) return;
    setSubmitting(true);
    try {
      const payload = { keputusan: decision };
      if (trimmedNote) payload.catatan_putusan = trimmedNote;
      const res = await api.patch(`/toefl/override/${reviewTarget.id_override}/putusan`, payload);
      toast.success(
        res.data?.message || (decision === 'setuju'
          ? 'Permohonan override kuota TOEFL berhasil disetujui'
          : 'Permohonan override kuota TOEFL berhasil ditolak'),
      );
      setReviewTarget(null);
      setDecision('');
      setDecisionNote('');
      await loadOverrides();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan keputusan override');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <EmptyState
        icon="shield"
        title="Akses terbatas"
        text="Halaman persetujuan override TOEFL hanya dapat diakses oleh Kepala UPT Bahasa (Super Admin)."
      />
    );
  }

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Dashboard / Super Admin / Override TOEFL"
        title="Persetujuan Override Kuota TOEFL"
        subtitle="Tinjau dan putuskan permohonan pengecualian kuota minimum sesi TOEFL yang diajukan oleh Staf UPT."
      />

      {!loading && !errorMessage && stats.diajukan > 0 && (
        <div className="notice notice-warning" role="status">
          <Icon name="alert" size={18} />
          <p>
            <strong>{stats.diajukan} pengajuan override menunggu keputusan.</strong> Permohonan berstatus{' '}
            <strong>Diajukan</strong> diprioritaskan di bagian atas daftar.
          </p>
        </div>
      )}

      <StatGrid
        items={[
          { label: 'Menunggu keputusan', value: stats.diajukan, icon: 'clock', hint: 'Berstatus diajukan' },
          { label: 'Disetujui', value: stats.disetujui, icon: 'checkCircle', hint: 'Lanjut rilis jadwal oleh Staf UPT' },
          { label: 'Ditolak', value: stats.ditolak, icon: 'alert', hint: 'Sesi kembali berstatus terbuka' },
          { label: 'Total pengajuan', value: stats.total, icon: 'shield', hint: 'Seluruh riwayat override' },
        ]}
      />

      <section className="panel">
        <header className="panel-head">
          <div className="panel-title-wrap">
            <span className="icon-tile"><Icon name="shield" /></span>
            <div>
              <h2 className="panel-title">Daftar pengajuan override kuota</h2>
              <p className="panel-sub">
                Persetujuan hanya mengizinkan sesi melewati batas kuota minimum; rilis jadwal tetap dilakukan Staf UPT setelah jadwal lengkap.
              </p>
            </div>
          </div>
          <span className="badge badge-muted">{filteredOverrides.length} tampil</span>
        </header>

        <div className="panel-body">
          <div className="toolbar">
            <div className="input-wrap toolbar-search">
              <Icon name="search" size={18} className="input-icon" />
              <input
                type="text"
                className="input"
                placeholder="Cari nama sesi, pengaju, atau alasan..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              />
            </div>

            <select
              className="input input-plain select"
              style={{ minWidth: 185 }}
              aria-label="Filter status pengajuan"
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            >
              <option value="">Semua status</option>
              <option value="diajukan">Diajukan</option>
              <option value="disetujui">Disetujui</option>
              <option value="ditolak">Ditolak</option>
            </select>
          </div>

          {loading ? (
            <p className="table-message">Memuat daftar pengajuan override TOEFL...</p>
          ) : errorMessage ? (
            <div className="table-message" role="alert">
              <p>{errorMessage}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadOverrides()}>
                <Icon name="refresh" size={15} />
                Coba lagi
              </button>
            </div>
          ) : filteredOverrides.length === 0 ? (
            <EmptyState
              icon="shield"
              title={overrides.length === 0 ? 'Belum ada pengajuan override' : 'Tidak ada pengajuan yang cocok'}
              text={
                overrides.length === 0
                  ? 'Permohonan override kuota minimum TOEFL yang diajukan Staf UPT akan muncul di sini.'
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
                      <th>Tanggal pengajuan</th>
                      <th>Pengaju</th>
                      <th>Peserta / Kuota min</th>
                      <th>Alasan pengajuan</th>
                      <th>Status</th>
                      <th className="actions" style={{ textAlign: 'right' }}>Aksi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedOverrides.map((item) => {
                      const statusMeta = OVERRIDE_STATUS[item.status] || { label: item.status, badge: 'badge-muted' };
                      const isPending = item.status === 'diajukan';

                      return (
                        <tr key={item.id_override}>
                          <td>
                            <p className="cell-title">{item.sesi?.nama_sesi || `Sesi #${item.sesi?.id_sesi ?? '-'}`}</p>
                            <p className="cell-sub">
                              {formatScheduleMeta(item.sesi)}
                            </p>
                          </td>
                          <td className="nowrap">
                            <p>{formatDateTime(item.tanggal_ajuan)}</p>
                            {item.tanggal_putusan && (
                              <p className="cell-sub">Diputus: {formatDateTime(item.tanggal_putusan)}</p>
                            )}
                          </td>
                          <td>
                            <p className="cell-title">{item.pengaju?.nama_lengkap || '—'}</p>
                            {item.pengaju?.email && <p className="cell-sub">{item.pengaju.email}</p>}
                          </td>
                          <td className="nowrap">
                            <p>
                              <strong>{item.jumlah_terverifikasi ?? 0}</strong> / {item.kuota_min ?? item.sesi?.kuota_min ?? 0} peserta
                            </p>
                            <p className="cell-sub">Terverifikasi / Min.</p>
                          </td>
                          <td style={{ maxWidth: '280px' }}>
                            <p
                              style={{
                                margin: 0,
                                display: '-webkit-box',
                                WebkitLineClamp: 3,
                                WebkitBoxOrient: 'vertical',
                                overflow: 'hidden',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-word',
                              }}
                              title={item.alasan}
                            >
                              {item.alasan}
                            </p>
                            {item.status === 'ditolak' && item.catatan_putusan && (
                              <p className="cell-sub" style={{ color: 'var(--danger)', marginTop: 4 }} title={item.catatan_putusan}>
                                Alasan tolak: {item.catatan_putusan}
                              </p>
                            )}
                          </td>
                          <td className="nowrap">
                            <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                          </td>
                          <td className="actions" style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                            {isPending ? (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => openReviewModal(item)}
                                disabled={submitting}
                              >
                                <Icon name="eye" size={14} /> Tinjau
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-outline btn-sm"
                                onClick={() => openReviewModal(item)}
                                disabled={submitting}
                              >
                                <Icon name="eye" size={14} /> Detail
                              </button>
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
                  total={filteredOverrides.length}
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

      {/* MODAL TERPADU: Tinjau & Keputusan Override */}
      {reviewTarget && (() => {
        const isPending = reviewTarget.status === 'diajukan';
        const statusMeta = OVERRIDE_STATUS[reviewTarget.status] || { label: reviewTarget.status, badge: 'badge-muted' };
        return (
          <Modal
            title={isPending ? 'Tinjau Pengajuan Override Kuota' : 'Detail Pengajuan Override Kuota'}
            subtitle={`${reviewTarget.sesi?.nama_sesi || `Sesi #${reviewTarget.sesi?.id_sesi ?? '-'}`} · Diajukan ${formatDateTime(reviewTarget.tanggal_ajuan)}`}
            onClose={closeReviewModal}
            busy={submitting}
            size="md"
            footer={isPending ? (
              <>
                <button type="button" className="btn btn-outline" onClick={closeReviewModal} disabled={submitting}>
                  Batal
                </button>
                <button
                  type="submit"
                  form="review-override-form"
                  className={`btn ${decision === 'tolak' ? 'btn-danger' : 'btn-primary'}`}
                  disabled={!canSubmitDecision}
                >
                  {submitting
                    ? 'Memproses...'
                    : decision === 'setuju'
                      ? 'Setujui Override'
                      : decision === 'tolak'
                        ? 'Tolak Override'
                        : 'Pilih Keputusan'}
                </button>
              </>
            ) : (
              <button type="button" className="btn btn-outline" onClick={closeReviewModal}>
                Tutup
              </button>
            )}
          >
            <form id="review-override-form" onSubmit={handleSubmitDecision} style={{ display: 'grid', gap: 16 }}>
              {/* Ringkasan Sesi & Pengajuan */}
              <div style={{
                padding: '14px 16px',
                borderRadius: 10,
                background: '#f5f8f7',
                border: '1px solid #dfeae7',
                display: 'grid',
                gap: 8,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '0.95rem', color: 'var(--brand-900, #1f3c37)' }}>
                    {reviewTarget.sesi?.nama_sesi || '—'}
                  </strong>
                  <span className={`badge ${statusMeta.badge}`}>{statusMeta.label}</span>
                </div>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                  Jadwal: <strong style={{ color: 'var(--ink)' }}>{formatScheduleMeta(reviewTarget.sesi)}</strong>
                </p>
                <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--muted)' }}>
                  Peserta terverifikasi:{' '}
                  <strong style={{ color: 'var(--ink)' }}>
                    {reviewTarget.jumlah_terverifikasi ?? 0} / {reviewTarget.kuota_min ?? reviewTarget.sesi?.kuota_min ?? 0} kuota min
                  </strong>
                  {' · '}Pengaju: <strong style={{ color: 'var(--ink)' }}>{reviewTarget.pengaju?.nama_lengkap || '—'}</strong>
                </p>
                <div style={{ paddingTop: 8, borderTop: '1px solid #dfeae7' }}>
                  <small style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)', marginBottom: 2 }}>
                    Alasan pengajuan Staf UPT
                  </small>
                  <p style={{ margin: 0, fontSize: '0.88rem', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                    {reviewTarget.alasan}
                  </p>
                </div>
              </div>

              {isPending ? (
                <>
                  {isSelfRequest && (
                    <div className="notice notice-warning" style={{ margin: 0 }}>
                      <Icon name="alert" size={18} />
                      <p style={{ margin: 0 }}>
                        <strong>Prinsip empat mata (Four-Eyes):</strong> Pengajuan ini dibuat oleh akun Anda sendiri dan tidak dapat diputuskan oleh pengaju yang sama.
                      </p>
                    </div>
                  )}

                  <div className="field">
                    <span className="field-label">Keputusan Kepala UPT *</span>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <button
                        type="button"
                        disabled={submitting || isSelfRequest}
                        onClick={() => setDecision('setuju')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: '11px 14px',
                          borderRadius: 10,
                          border: `1.5px solid ${decision === 'setuju' ? '#166534' : 'var(--line)'}`,
                          background: decision === 'setuju' ? '#e8f5ee' : '#fff',
                          color: decision === 'setuju' ? '#166534' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          cursor: isSelfRequest ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <Icon name="checkCircle" size={16} /> Setujui Override
                      </button>
                      <button
                        type="button"
                        disabled={submitting || isSelfRequest}
                        onClick={() => setDecision('tolak')}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          padding: '11px 14px',
                          borderRadius: 10,
                          border: `1.5px solid ${decision === 'tolak' ? '#b91c1c' : 'var(--line)'}`,
                          background: decision === 'tolak' ? '#fef2f2' : '#fff',
                          color: decision === 'tolak' ? '#b91c1c' : 'var(--ink)',
                          fontWeight: 700,
                          fontSize: '0.88rem',
                          cursor: isSelfRequest ? 'not-allowed' : 'pointer',
                        }}
                      >
                        <Icon name="x" size={16} /> Tolak Override
                      </button>
                    </div>
                  </div>

                  {decision && (
                    <div
                      role="note"
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        background: decision === 'setuju' ? '#eef7f3' : '#fef2f2',
                        border: `1px solid ${decision === 'setuju' ? '#cde5d9' : '#fecaca'}`,
                        color: decision === 'setuju' ? '#166534' : '#991b1b',
                        fontSize: '0.83rem',
                        lineHeight: 1.45,
                      }}
                    >
                      <Icon name={decision === 'setuju' ? 'shield' : 'alert'} size={16} />
                      <p style={{ margin: 0 }}>
                        {decision === 'setuju'
                          ? 'Persetujuan mengizinkan sesi melewati batas kuota minimum. Staf UPT tetap perlu menekan Rilis jadwal setelah jadwal lengkap.'
                          : 'Setelah ditolak, status sesi akan dikembalikan ke Pendaftaran dibuka.'}
                      </p>
                    </div>
                  )}

                  <div className="field">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <label htmlFor="catatan-putusan-override" className="field-label" style={{ margin: 0 }}>
                        Catatan keputusan {decision === 'tolak' ? '(wajib)' : '(opsional)'}
                      </label>
                      <span style={{ fontSize: '0.76rem', color: isNoteTooLong ? 'var(--danger)' : 'var(--muted)' }}>
                        {trimmedNote.length} / {MAX_ALASAN} karakter
                      </span>
                    </div>
                    <textarea
                      id="catatan-putusan-override"
                      className="input input-plain"
                      style={{ fontFamily: 'inherit', minHeight: 96, resize: 'vertical', lineHeight: 1.5 }}
                      rows={4}
                      maxLength={MAX_ALASAN}
                      placeholder={decision === 'tolak'
                        ? 'Jelaskan alasan penolakan pengajuan override (minimal 5 karakter)...'
                        : 'Tambahkan catatan keputusan jika diperlukan (opsional)...'}
                      value={decisionNote}
                      onChange={(e) => setDecisionNote(e.target.value)}
                      disabled={submitting || isSelfRequest}
                    />
                    {isRejectNoteTooShort && (
                      <p className="field-error">
                        Alasan penolakan wajib diisi minimal {MIN_ALASAN} karakter.
                      </p>
                    )}
                    {isNoteTooLong && (
                      <p className="field-error">
                        Catatan keputusan maksimal {MAX_ALASAN} karakter.
                      </p>
                    )}
                  </div>
                </>
              ) : (
                <div style={{
                  padding: '12px 14px',
                  borderRadius: 10,
                  border: '1px solid var(--line)',
                  background: '#fff',
                }}>
                  <small style={{ display: 'block', fontSize: '0.74rem', color: 'var(--muted)', marginBottom: 4 }}>
                    {reviewTarget.status === 'ditolak' ? 'Alasan penolakan' : 'Catatan keputusan'}
                  </small>
                  <p style={{ margin: 0, fontSize: '0.88rem', whiteSpace: 'pre-wrap' }}>
                    {reviewTarget.catatan_putusan || 'Tidak ada catatan tambahan.'}
                  </p>
                  {reviewTarget.penyetuju && (
                    <p className="cell-sub" style={{ marginTop: 6 }}>
                      Diputuskan oleh <strong>{reviewTarget.penyetuju.nama_lengkap}</strong> pada {formatDateTime(reviewTarget.tanggal_putusan)}
                    </p>
                  )}
                </div>
              )}
            </form>
          </Modal>
        );
      })()}
    </div>
  );
}

export default SuperAdminOverrideToeflPage;
