import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import { EmptyState, PageHeader, Panel } from '../../../components/dashboard/Widgets.jsx';

const NOTICE_MS = 24 * 60 * 60 * 1000;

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

const formatRupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value || 0));

const waktuMulaiSesi = (sesi) => {
  const tanggalRaw = sesi?.tanggal;
  const jamRaw = sesi?.jam_mulai ?? sesi?.waktu;
  if (!tanggalRaw || !jamRaw) return null;
  const tanggal = new Date(tanggalRaw);
  const jam = new Date(jamRaw);
  if (Number.isNaN(tanggal.getTime()) || Number.isNaN(jam.getTime())) return null;
  return new Date(`${tanggal.toISOString().slice(0, 10)}T${jam.toISOString().slice(11, 16)}:00+07:00`);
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

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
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
    } catch (error) {
      const message = error.response?.data?.message || 'Gagal memuat data pindah jadwal TOEFL.';
      setErrorMsg(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') loadData();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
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
    () => verifiedRegistrations.filter((item) => {
      const start = waktuMulaiSesi(item.sesi);
      return start && start.getTime() - Date.now() >= NOTICE_MS;
    }),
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
    const currentPrice = Number(selectedRegistration.sesi.tarif);
    return sessions.filter((session) => {
      const start = waktuMulaiSesi(session);
      return session.id !== selectedRegistration.sesi.id_sesi
        && !previousSessionIds.has(session.id)
        && Number(session.biaya) === currentPrice
        && Number(session.kuotaTerisi) < Number(session.kuota)
        && start
        && start.getTime() - Date.now() >= NOTICE_MS;
    });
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

  return (
    <>
      <PageHeader
        eyebrow="TOEFL / Peserta"
        title="Pindah Jadwal TOEFL"
        subtitle="Ajukan perpindahan dari sesi TOEFL yang sudah terverifikasi ke sesi lain dengan tarif yang sama."
        action={(
          <div className="toefl-move-actions">
            <button type="button" className="btn btn-soft btn-sm" onClick={loadData} disabled={loading}>
              <Icon name="refresh" size={15} /> Muat ulang
            </button>
            <Link to="/dashboard/mahasiswa/toefl/riwayat" className="btn btn-outline btn-sm">
              <Icon name="history" size={15} /> Riwayat TOEFL
            </Link>
          </div>
        )}
      />

      <Panel
        title="Buat pengajuan"
        subtitle="Admin akan meninjau pengajuan sebelum sesi Anda dipindahkan."
        icon="calendar"
      >
        {loading ? (
          <p className="table-message">Memuat sesi dan pendaftaran TOEFL...</p>
        ) : errorMsg ? (
          <div className="table-message" role="alert">
            <p>{errorMsg}</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={loadData}>
              <Icon name="refresh" size={15} /> Coba lagi
            </button>
          </div>
        ) : eligibleRegistrations.length === 0 ? (
          <div className="toefl-move-empty">
            <EmptyState
              icon="calendar"
              title={verifiedRegistrations.length ? 'Batas pengajuan sudah lewat' : 'Belum ada sesi TOEFL yang memenuhi syarat'}
              text={verifiedRegistrations.length
                ? 'Pengajuan pindah jadwal harus dikirim minimal 24 jam sebelum sesi asal dimulai.'
                : 'Pengajuan pindah jadwal tersedia setelah pembayaran terverifikasi dan sebelum sesi TOEFL dimulai.'}
            />
            <Link to="/dashboard/mahasiswa/toefl" className="btn btn-outline btn-sm">
              Lihat pendaftaran TOEFL
            </Link>
          </div>
        ) : (
          <form className="toefl-move-form" onSubmit={handleSubmit}>
            {eligibleRegistrations.length > 1 && (
              <div className="toefl-move-field">
                <label htmlFor="toefl-move-registration">Pilih pendaftaran</label>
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

            <div className="toefl-move-session-card">
              <span className="toefl-move-label">Sesi saat ini</span>
              <strong>{selectedRegistration?.sesi?.nama_sesi}</strong>
              <span>{formatTanggal(selectedRegistration?.sesi?.tanggal)} · {formatJam(selectedRegistration?.sesi?.jam_mulai)}</span>
              <span>Tarif terverifikasi: {formatRupiah(selectedRegistration?.sesi?.tarif)}</span>
            </div>

            {pendingRequest ? (
              <div className="toefl-move-notice" role="status">
                <Icon name="clock" size={18} />
                <div>
                  <strong>Pengajuan sedang menunggu persetujuan</strong>
                  <p>Pengajuan lain untuk pendaftaran ini dapat dikirim setelah admin memberi keputusan.</p>
                </div>
              </div>
            ) : (
              <>
                <div className="toefl-move-field">
                  <label htmlFor="toefl-move-target">Pilih sesi tujuan</label>
                  <select
                    id="toefl-move-target"
                    className="input input-plain select"
                    value={targetSessionId}
                    onChange={(event) => setTargetSessionId(event.target.value)}
                    required
                    disabled={!targetSessions.length}
                  >
                    <option value="">Pilih sesi TOEFL</option>
                    {targetSessions.map((session) => (
                      <option key={session.id} value={session.id}>
                        {formatRingkasanSesi(session)} · {session.kuota - session.kuotaTerisi} kuota tersisa
                      </option>
                    ))}
                  </select>
                  {!targetSessions.length && (
                    <span className="toefl-move-hint">
                      Belum ada sesi lain dengan tarif yang sama dan kuota tersedia.
                    </span>
                  )}
                </div>

                <div className="toefl-move-field">
                  <label htmlFor="toefl-move-reason">Alasan pindah jadwal</label>
                  <textarea
                    id="toefl-move-reason"
                    className="input input-plain"
                    value={alasan}
                    onChange={(event) => setAlasan(event.target.value)}
                    minLength={10}
                    maxLength={500}
                    rows={4}
                    placeholder="Jelaskan alasan Anda ingin pindah sesi (10-500 karakter)."
                    required
                    disabled={Boolean(pendingRequest)}
                  />
                  <span className="toefl-move-hint">{alasan.length}/500 karakter</span>
                </div>

                <div className="toefl-move-notice" role="note">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>Ketentuan pengajuan</strong>
                    <p>Ajukan minimal 24 jam sebelum sesi dimulai (H-1). Sesi baru berlaku setelah disetujui admin; kuota belum ditahan selama pengajuan menunggu.</p>
                  </div>
                </div>

                <div className="toefl-move-submit">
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
        title="Riwayat pengajuan"
        subtitle="Pengajuan yang sudah diputuskan dapat diajukan kembali selama masih memenuhi batas waktu."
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
          <div className="toefl-move-history">
            {requests.map((request) => {
              const status = STATUS_PENGAJUAN[request.status] || STATUS_PENGAJUAN.diajukan;
              return (
                <article className="toefl-move-history-card" key={request.id_pengajuan}>
                  <div className="toefl-move-history-head">
                    <div>
                      <span className={`badge ${status.badge}`}>{status.label}</span>
                      <h3>{request.sesi_asal?.nama_sesi || request.nama_pendaftaran}</h3>
                    </div>
                    <time dateTime={request.tanggal_ajuan}>
                      {new Intl.DateTimeFormat('id-ID', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Asia/Jakarta',
                      }).format(new Date(request.tanggal_ajuan))}
                    </time>
                  </div>
                  <div className="toefl-move-history-route">
                    <span>{request.sesi_asal?.nama_sesi || 'Sesi asal'}</span>
                    <Icon name="arrowRight" size={16} />
                    <span>{request.sesi_tujuan?.nama_sesi || 'Sesi tujuan'}</span>
                  </div>
                  <p className="toefl-move-history-reason">{request.alasan}</p>
                  {request.catatan_putusan && (
                    <p className="toefl-move-history-note">
                      <strong>Catatan admin:</strong> {request.catatan_putusan}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </Panel>
    </>
  );
}
