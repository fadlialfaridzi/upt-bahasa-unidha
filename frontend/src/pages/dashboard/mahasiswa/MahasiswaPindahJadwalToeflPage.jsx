import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Pagination from '../../../components/ui/Pagination.jsx';
import { EmptyState, PageHeader, Panel } from '../../../components/dashboard/Widgets.jsx';
import { formatBatasPindah, masihDalamBatasPindah } from '../../../utils/batasPindahToefl.js';

const STATUS_PENGAJUAN = {
  diajukan: { label: 'Menunggu persetujuan', badge: 'badge-warning' },
  disetujui: { label: 'Disetujui', badge: 'badge-success' },
  ditolak: { label: 'Ditolak', badge: 'badge-danger' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal tidak tersedia';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Tanggal tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

const formatJam = (value) => {
  if (!value) return 'Waktu belum ditentukan';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Waktu belum ditentukan' : `${date.toISOString().slice(11, 16)} WIB`;
};

const formatRingkasanSesi = (sesi) => (
  `${sesi?.nama_sesi || 'Sesi TOEFL'} · ${formatTanggal(sesi?.tanggal)} · ${formatJam(sesi?.jam_mulai ?? sesi?.waktu)}`
);

export default function MahasiswaPindahJadwalToeflPage() {
  const [pendaftaran, setPendaftaran] = useState([]);
  const [requests, setRequests] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [selectedRegistrationId, setSelectedRegistrationId] = useState('');
  const [targetSessionId, setTargetSessionId] = useState('');
  const [alasan, setAlasan] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const loadData = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setLoading(true);
      setErrorMsg('');
    }
    try {
      const [registrationResponse, sessionResponse, requestResponse] = await Promise.all([
        api.get('/toefl/my-pendaftaran'),
        api.get('/toefl/jadwal'),
        api.get('/toefl/pindah-jadwal/saya'),
      ]);
      const registrationList = registrationResponse.data?.data || [];
      setPendaftaran(registrationList);
      setSessions(sessionResponse.data?.data || []);
      setRequests(requestResponse.data?.data || []);
      setSelectedRegistrationId((current) => (
        registrationList.some((item) => String(item.id_pendaftaran) === current)
          ? current
          : String(registrationList.find((item) => item.status === 'terverifikasi')?.id_pendaftaran || '')
      ));
      setErrorMsg('');
    } catch (error) {
      if (!silent) {
        const message = error.response?.data?.message || 'Gagal memuat data pindah jadwal TOEFL.';
        setErrorMsg(message);
        toast.error(message);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') loadData({ silent: true });
    }, 30000);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [loadData]);

  const verifiedRegistrations = useMemo(
    () => pendaftaran.filter((item) => (
      item.status === 'terverifikasi'
      && item.sesi
      && !['selesai', 'dibatalkan'].includes(item.sesi.status)
    )),
    [pendaftaran],
  );
  const eligibleRegistrations = useMemo(
    () => verifiedRegistrations.filter((item) => masihDalamBatasPindah(item.sesi.tanggal)),
    [verifiedRegistrations],
  );
  const selectedRegistration = eligibleRegistrations.find(
    (item) => String(item.id_pendaftaran) === selectedRegistrationId,
  ) || eligibleRegistrations[0] || null;
  const pendingRequest = requests.find((item) => (
    item.id_pendaftaran === selectedRegistration?.id_pendaftaran && item.status === 'diajukan'
  ));
  const previousSessionIds = useMemo(
    () => new Set(pendaftaran
      .filter((item) => item.status !== 'dibatalkan')
      .map((item) => item.sesi?.id_sesi)
      .filter(Boolean)),
    [pendaftaran],
  );
  const targetSessions = useMemo(() => {
    if (!selectedRegistration?.sesi) return [];
    return sessions.filter((session) => (
      session.id !== selectedRegistration.sesi.id_sesi
        && !previousSessionIds.has(session.id)
        && Number(session.kuotaTerisi) < Number(session.kuota)
        && masihDalamBatasPindah(session.tanggal)
    ));
  }, [previousSessionIds, selectedRegistration, sessions]);
  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!selectedRegistration || !targetSessionId || pendingRequest) return;
    setSubmitting(true);
    try {
      await api.post(`/toefl/pendaftaran/${selectedRegistration.id_pendaftaran}/pindah-jadwal`, {
        id_sesi_tujuan: Number(targetSessionId),
        alasan: alasan.trim(),
      });
      toast.success('Pengajuan pindah jadwal dikirim dan menunggu persetujuan admin.');
      setTargetSessionId('');
      setAlasan('');
      await loadData();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengirim pengajuan pindah jadwal.');
    } finally {
      setSubmitting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(requests.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRequests = useMemo(
    () => requests.slice((safePage - 1) * pageSize, safePage * pageSize),
    [requests, safePage, pageSize],
  );

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="TOEFL / Peserta"
        title="Pindah Jadwal TOEFL"
        subtitle="Ajukan perpindahan dari sesi TOEFL yang sudah terverifikasi ke sesi lain yang tersedia."
        action={(
          <div className="toefl-move-actions">
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-soft btn-sm">
              <Icon name="graduation" size={15} /> Kartu Peserta
            </Link>
            <Link to="/dashboard/mahasiswa/toefl/riwayat" className="btn btn-outline btn-sm">
              <Icon name="history" size={15} /> Riwayat TOEFL
            </Link>
          </div>
        )}
      />

      <div className="dash-grid cols-2-1" style={{ alignItems: 'start', marginBottom: 20 }}>
        <Panel
          title="Buat pengajuan pindah jadwal"
          subtitle="Admin akan meninjau pengajuan sebelum sesi Anda dipindahkan."
          icon="calendar"
        >
          {loading ? (
            <p className="table-message">Memuat sesi dan pendaftaran TOEFL...</p>
          ) : errorMsg ? (
            <div className="table-message" role="alert">
              <p>{errorMsg}</p>
              <button type="button" className="btn btn-soft btn-sm" onClick={() => loadData()}>
                <Icon name="refresh" size={15} /> Coba lagi
              </button>
            </div>
          ) : eligibleRegistrations.length === 0 ? (
            <div className="toefl-move-empty">
              <EmptyState
                icon="calendar"
                title={verifiedRegistrations.length ? 'Batas pengajuan sudah lewat' : 'Belum ada sesi TOEFL yang memenuhi syarat'}
                text={verifiedRegistrations.length
                  ? 'Pengajuan pindah jadwal harus dikirim paling lambat hari kerja sebelum ujian, pukul 15.00 WIB.'
                  : 'Pengajuan pindah jadwal tersedia setelah pembayaran terverifikasi dan sebelum sesi TOEFL dimulai.'}
              />
              <Link to="/dashboard/mahasiswa/toefl" className="btn btn-outline btn-sm">
                Lihat pendaftaran TOEFL
              </Link>
            </div>
          ) : (
            <form className="toefl-move-form" onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
              {eligibleRegistrations.length > 1 && (
                <div className="field">
                  <label className="field-label" htmlFor="toefl-move-registration">Pilih pendaftaran</label>
                  <select
                    id="toefl-move-registration"
                    className="input input-plain select"
                    value={selectedRegistration?.id_pendaftaran || ''}
                    onChange={(event) => {
                      setSelectedRegistrationId(event.target.value);
                      setTargetSessionId('');
                    }}
                  >
                    {eligibleRegistrations.map((item) => (
                      <option key={item.id_pendaftaran} value={item.id_pendaftaran}>
                        {item.sesi.nama_sesi} — {formatTanggal(item.sesi.tanggal)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {pendingRequest ? (
                <div style={{ display: 'grid', gap: 14 }}>
                  <div className="alert alert-warning" role="status" style={{ display: 'flex', alignItems: 'flex-start', gap: 10, margin: 0 }}>
                    <Icon name="clock" size={18} />
                    <div>
                      <strong>Pengajuan pindah jadwal sedang menunggu persetujuan</strong>
                      <p style={{ margin: '4px 0 0', fontSize: '0.86rem' }}>
                        Admin UPT Bahasa sedang meninjau pengajuan Anda. Pengajuan baru hanya dapat dikirim setelah keputusan diberikan.
                      </p>
                    </div>
                  </div>
                  <dl style={{ margin: 0, borderTop: '1px solid var(--line)' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 12, padding: '10px 2px', borderBottom: '1px solid var(--line)' }}>
                      <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Perpindahan</dt>
                      <dd style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <span>{pendingRequest.sesi_asal?.nama_sesi || selectedRegistration?.sesi?.nama_sesi}</span>
                        <Icon name="arrowRight" size={14} />
                        <span>{pendingRequest.sesi_tujuan?.nama_sesi || 'Sesi tujuan'}</span>
                      </dd>
                    </div>
                    {pendingRequest.sesi_tujuan?.tanggal && (
                      <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 12, padding: '10px 2px', borderBottom: '1px solid var(--line)' }}>
                        <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Jadwal tujuan</dt>
                        <dd style={{ margin: 0, fontWeight: 600, fontSize: '0.88rem' }}>{formatTanggal(pendingRequest.sesi_tujuan.tanggal)}</dd>
                      </div>
                    )}
                    <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 12, padding: '10px 2px', borderBottom: '1px solid var(--line)' }}>
                      <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Alasan</dt>
                      <dd style={{ margin: 0, fontSize: '0.88rem' }}>{pendingRequest.alasan || '-'}</dd>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '140px minmax(0, 1fr)', gap: 12, padding: '10px 2px' }}>
                      <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Status</dt>
                      <dd style={{ margin: 0 }}><span className="badge badge-warning">Menunggu persetujuan</span></dd>
                    </div>
                  </dl>
                </div>
              ) : (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="toefl-move-target">Pilih sesi tujuan *</label>
                    <select
                      id="toefl-move-target"
                      className="input input-plain select"
                      value={targetSessionId}
                      onChange={(event) => setTargetSessionId(event.target.value)}
                      required
                      disabled={!targetSessions.length}
                    >
                      <option value="">Pilih sesi TOEFL tujuan</option>
                      {targetSessions.map((session) => (
                        <option key={session.id} value={session.id}>
                          {formatRingkasanSesi(session)} · {session.kuota - session.kuotaTerisi} kuota tersisa
                        </option>
                      ))}
                    </select>
                    {!targetSessions.length && (
                      <span className="field-hint">
                        Belum ada sesi lain yang masih tersedia dan memiliki kuota.
                      </span>
                    )}
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="toefl-move-reason">Alasan pindah jadwal *</label>
                    <textarea
                      id="toefl-move-reason"
                      className="input input-plain"
                      style={{ fontFamily: 'inherit', resize: 'vertical', minHeight: 104 }}
                      value={alasan}
                      onChange={(event) => setAlasan(event.target.value)}
                      minLength={10}
                      maxLength={500}
                      rows={4}
                      placeholder="Jelaskan alasan Anda ingin pindah sesi (minimal 10 karakter)..."
                      required
                      disabled={Boolean(pendingRequest)}
                    />
                    <span className="field-hint">{alasan.length}/500 karakter</span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 4 }}>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={submitting || !targetSessionId || alasan.trim().length < 10}
                    >
                      <Icon name="calendar" size={16} />
                      {submitting ? 'Mengirim...' : 'Ajukan pindah jadwal'}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </Panel>

        <Panel
          title="Sesi aktif & ketentuan"
          subtitle="Jadwal TOEFL Anda saat ini dan aturan pindah jadwal."
          icon="graduation"
        >
          {selectedRegistration?.sesi && (
            <dl style={{ margin: 0, display: 'grid', gap: 0, borderTop: '1px solid var(--line)', marginBottom: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Sesi saat ini</dt>
                <dd style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', textAlign: 'right' }}>{selectedRegistration.sesi.nama_sesi}</dd>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Tanggal</dt>
                <dd style={{ margin: 0, fontWeight: 600, fontSize: '0.88rem', textAlign: 'right' }}>{formatTanggal(selectedRegistration.sesi.tanggal)}</dd>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Waktu</dt>
                <dd style={{ margin: 0, fontWeight: 600, fontSize: '0.88rem', textAlign: 'right' }}>{formatJam(selectedRegistration.sesi.jam_mulai)}</dd>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '9px 0', borderBottom: '1px solid var(--line)' }}>
                <dt style={{ color: 'var(--muted)', fontSize: '0.84rem' }}>Lokasi</dt>
                <dd style={{ margin: 0, fontWeight: 600, fontSize: '0.88rem', textAlign: 'right' }}>{selectedRegistration.sesi.ruang || 'Belum ditentukan'}</dd>
              </div>
            </dl>
          )}

          <div style={{ padding: '12px 14px', borderRadius: 10, background: '#f5f8f7', border: '1px solid #dfeae7' }}>
            <strong style={{ display: 'block', fontSize: '0.82rem', color: 'var(--brand-800, #2e554e)', marginBottom: 6 }}>
              Ketentuan pindah jadwal
            </strong>
            <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 5, fontSize: '0.82rem', color: 'var(--ink)', lineHeight: 1.45 }}>
              {selectedRegistration?.sesi?.tanggal ? (
                <li>
                  Paling lambat <strong>{formatBatasPindah(selectedRegistration.sesi.tanggal)}</strong> (H-1 hari kerja).
                </li>
              ) : (
                <li>Paling lambat H-1 hari kerja sebelum ujian pukul 15.00 WIB.</li>
              )}
              <li>Sesi baru berlaku setelah disetujui Admin UPT Bahasa.</li>
              <li>Kuota tujuan belum ditahan selama menunggu persetujuan.</li>
            </ul>
          </div>
        </Panel>
      </div>

      <Panel
        title="Riwayat pengajuan"
        subtitle="Status pengajuan diperbarui otomatis. Pengajuan yang sudah diputuskan dapat diajukan kembali selama masih memenuhi batas waktu."
        icon="history"
      >
        {loading ? (
          <p className="table-message">Memuat riwayat pengajuan...</p>
        ) : requests.length === 0 ? (
          <EmptyState
            icon="inbox"
            title="Belum ada pengajuan pindah jadwal"
            text="Pengajuan yang Anda kirim akan tampil di sini."
          />
        ) : (
          <>
            <div className="table-wrap table-wrap-flush-x">
              <table className="table">
                <thead>
                  <tr>
                    <th>Tanggal Ajuan</th>
                    <th>Perpindahan Sesi</th>
                    <th>Alasan</th>
                    <th>Status</th>
                    <th>Catatan Admin</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedRequests.map((request) => {
                    const status = STATUS_PENGAJUAN[request.status] || STATUS_PENGAJUAN.diajukan;
                    const waktuAjuan = request.tanggal_ajuan
                      ? new Intl.DateTimeFormat('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Asia/Jakarta',
                      }).format(new Date(request.tanggal_ajuan))
                      : '-';

                    return (
                      <tr key={request.id_pengajuan}>
                        <td style={{ whiteSpace: 'nowrap' }}>{waktuAjuan}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <strong>{request.sesi_asal?.nama_sesi || request.nama_pendaftaran || 'Sesi asal'}</strong>
                            <Icon name="arrowRight" size={14} />
                            <strong>{request.sesi_tujuan?.nama_sesi || 'Sesi tujuan'}</strong>
                          </div>
                          {request.sesi_tujuan?.tanggal && (
                            <span className="cell-sub" style={{ display: 'block', marginTop: 2 }}>
                              Tujuan: {formatTanggal(request.sesi_tujuan.tanggal)}
                            </span>
                          )}
                        </td>
                        <td style={{ maxWidth: 280 }}>{request.alasan || '-'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span className={`badge ${status.badge}`}>{status.label}</span>
                        </td>
                        <td style={{ maxWidth: 240 }}>
                          {request.catatan_putusan ? (
                            <span>{request.catatan_putusan}</span>
                          ) : (
                            <span className="cell-sub">-</span>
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
                total={requests.length}
                page={safePage}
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
