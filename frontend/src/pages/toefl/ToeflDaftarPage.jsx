import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { EmptyState } from '../../components/dashboard/Widgets.jsx';
import ProfilBelumLengkapGate from '../../components/dashboard/ProfilBelumLengkapGate.jsx';
import { DATA_DIRI_KOSONG, LABEL_JENIS_KELAMIN } from '../../utils/dataDiriToefl.js';
import { cekProfilPeserta, getFotoProfilUrl } from '../../utils/profil.js';
import logoUnidha from '../../assets/logo-unidha.png';
import './ToeflDaftarPage.css';

const STEPS = [
  'Pilih sesi',
  'Konfirmasi',
  'Pembayaran',
  'Menunggu verifikasi',
  'Kartu ujian',
];

const formatTanggal = (value) => value
  ? new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(value))
  : 'Belum ditentukan';

const formatTanggalLahir = (value) => new Intl.DateTimeFormat('id-ID', {
  day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(value));

const formatRupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value || 0));

const formatWaktu = (value) => {
  if (!value) return 'Belum ditentukan';
  const raw = String(value);
  const jam = raw.includes('T') ? raw.slice(11, 16) : raw.slice(0, 5);
  return /^\d{2}:\d{2}$/.test(jam) ? jam : 'Belum ditentukan';
};

const isSesiBelumSelesai = (pendaftaran) => !['selesai', 'dibatalkan'].includes(pendaftaran?.sesi?.status);

const getStepPendaftaran = (item) => {
  if (item.status === 'terverifikasi') return 6;
  if (item.tagihan?.pembayaran?.status === 'menunggu') return 5;
  return 4;
};

const LABEL_KATEGORI_TARIF = {
  mahasiswa: 'Civitas Unidha (Mahasiswa)',
  umum: 'Umum',
  internal: 'Civitas Unidha (Dosen/Staf)',
};

const getBuktiUrl = (buktiPath) => {
  return buktiPath ? '' : '';
};

const getBuktiUrlByPendaftaran = (idPendaftaran) => {
  if (!idPendaftaran) return '';
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/?$/, '');
  return `${base}/toefl/pendaftaran/${idPendaftaran}/bukti`;
};

const getBuktiStaticUrl = (buktiPath) => {
  if (!buktiPath) return '';
  const normalized = String(buktiPath).replace(/\\/g, '/').replace(/^\/+/, '');
  const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');
  return `${base}/${normalized}`;
};

function ToeflDaftarPage() {
  const { jadwalId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const [step, setStep] = useState(2);
  const [profile, setProfile] = useState(DATA_DIRI_KOSONG);
  const [setujuJadwal, setSetujuJadwal] = useState(false);
  const [sessions, setSessions] = useState([]);
  const [tarifSaya, setTarifSaya] = useState(null);
  const [selectedId, setSelectedId] = useState(jadwalId ? Number(jadwalId) : null);
  const [selected, setSelected] = useState(null);
  const [pendaftaran, setPendaftaran] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [file, setFile] = useState(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState('');
  const [storedProofUrl, setStoredProofUrl] = useState('');
  const [storedProofIsPdf, setStoredProofIsPdf] = useState(false);
  const [loadingProof, setLoadingProof] = useState(false);
  const [buktiPreview, setBuktiPreview] = useState(false);
  const [activeRegistration, setActiveRegistration] = useState(null);
  const [registeredSessionIds, setRegisteredSessionIds] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [verifiedTab, setVerifiedTab] = useState('kartu');

  useEffect(() => {
    let active = true;
    Promise.all([
      api.get('/toefl/data-diri'),
      api.get('/toefl/jadwal'),
      api.get('/toefl/my-pendaftaran'),
      api.get('/toefl/tarif'),
    ]).then(([profileRes, sessionRes, registrationRes, tarifRes]) => {
      if (!active) return;
      setTarifSaya(tarifRes.data.data.saya);
      const p = profileRes.data.data;
      const dataDiri = Object.fromEntries(Object.keys(DATA_DIRI_KOSONG).map((field) => [field, p[field] || '']));
      setProfile(dataDiri);
      setSessions(sessionRes.data.data || []);
      const semuaPendaftaran = registrationRes.data.data || [];
      const aktifList = semuaPendaftaran.filter((item) => item.status !== 'dibatalkan');
      setRegisteredSessionIds(aktifList.map((item) => item.sesi?.id_sesi).filter(Boolean));
      const resumeMode = searchParams.get('mode') === 'lanjut';
      const registrationInProgress = aktifList.find(isSesiBelumSelesai);
      const registrationToShow = registrationInProgress
        || (resumeMode ? aktifList[0] : null)
        || (jadwalId ? aktifList.find((item) => item.sesi?.id_sesi === Number(jadwalId)) : null);

      setActiveRegistration(registrationInProgress || null);
      if (registrationToShow) {
        setPendaftaran(registrationToShow);
        setSelectedId(registrationToShow.sesi?.id_sesi || null);
        setSelected(registrationToShow.sesi || null);
        const buktiPath = registrationToShow.tagihan?.pembayaran?.bukti_path;
        if (buktiPath) setFilePreviewUrl(getBuktiUrlByPendaftaran(registrationToShow.id_pendaftaran));
        setStep(getStepPendaftaran(registrationToShow));
      } else if (jadwalId) {
        setPendaftaran(null);
        setSelectedId(Number(jadwalId));
        setSelected(null);
        setStep(2);
      } else {
        setPendaftaran(null);
        setSelectedId(null);
        setSelected(null);
        setStep(2);
      }
    }).catch((error) => {
      if (!active) return;
      const message = error.response?.data?.message || 'Gagal memuat data pendaftaran TOEFL. Coba muat ulang halaman.';
      setLoadError(message);
      toast.error(message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [jadwalId, searchParams]);

  useEffect(() => {
    if (!selectedId) return;
    api.get(`/toefl/jadwal/${selectedId}`)
      .then((res) => setSelected(res.data.data))
      .catch(() => setSelected(null));
  }, [selectedId]);

  const currentSession = useMemo(() => {
    const session = selected || sessions.find((item) => item.id === selectedId) || null;
    if (!session) return null;
    return {
      ...session,
      waktu: session.waktu ?? session.jam_mulai ?? null,
      waktu_selesai: session.waktu_selesai ?? session.jam_selesai ?? null,
      lokasi: session.lokasi ?? session.ruang ?? null,
    };
  },
    [selected, sessions, selectedId],
  );
  const jadwalKartuSiap = Boolean(
    currentSession
    && ['dijadwalkan', 'ujian_dibuka', 'selesai'].includes(currentSession.status)
    && currentSession.tanggal
    && currentSession.waktu
    && currentSession.waktu_selesai
    && currentSession.lokasi?.trim(),
  );
  const waktuUjian = currentSession?.waktu && currentSession?.waktu_selesai
    ? `${formatWaktu(currentSession.waktu)} - ${formatWaktu(currentSession.waktu_selesai)} WIB`
    : 'Belum ditentukan';
  const lokasiUjian = currentSession?.lokasi?.trim() || 'Belum ditentukan';

  const updateProfile = (event) => {
    const { name } = event.target;
    const value = name === 'nik' ? event.target.value.replace(/\D/g, '').slice(0, 16) : event.target.value;
    setProfile((old) => ({ ...old, [name]: value }));
    setErrors((old) => ({ ...old, [name]: undefined }));
  };

  const chooseProof = (event) => {
    const nextFile = event.target.files?.[0] || null;
    setFile(nextFile);
    if (filePreviewUrl.startsWith('blob:')) URL.revokeObjectURL(filePreviewUrl);
    if (nextFile) {
      setFilePreviewUrl(nextFile.type === 'application/pdf'
        ? ''
        : URL.createObjectURL(nextFile));
    } else {
      setFilePreviewUrl('');
    }
  };

  const removeProof = () => {
    if (filePreviewUrl.startsWith('blob:')) URL.revokeObjectURL(filePreviewUrl);
    setFile(null);
    setFilePreviewUrl('');
  };

  useEffect(() => {
    if (!filePreviewUrl) {
      setStoredProofUrl('');
      setStoredProofIsPdf(false);
      return;
    }
    if (filePreviewUrl.startsWith('blob:')) {
      setStoredProofUrl(filePreviewUrl);
      setStoredProofIsPdf(file?.type === 'application/pdf');
      return;
    }
    if (!filePreviewUrl.includes('/pendaftaran/') || !filePreviewUrl.includes('/bukti')) {
      setStoredProofUrl(filePreviewUrl);
      setStoredProofIsPdf(/\.pdf($|\?)/i.test(filePreviewUrl));
      return;
    }
    let active = true;
    setLoadingProof(true);
    const relativeProofUrl = filePreviewUrl.includes('/api/')
      ? filePreviewUrl.slice(filePreviewUrl.indexOf('/api/') + 4)
      : filePreviewUrl;
    api.get(relativeProofUrl, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        const mime = res.data?.type || res.headers?.['content-type'] || '';
        const isPdf = mime.includes('pdf') || /\.pdf$/i.test(pendaftaran?.tagihan?.pembayaran?.bukti_path || '');
        const url = URL.createObjectURL(res.data);
        setStoredProofIsPdf(isPdf);
        setStoredProofUrl((old) => {
          if (old.startsWith('blob:')) URL.revokeObjectURL(old);
          return url;
        });
      })
      .catch(() => {
        if (active) {
          setStoredProofUrl('');
          setStoredProofIsPdf(false);
        }
      })
      .finally(() => {
        if (active) setLoadingProof(false);
      });
    return () => { active = false; };
  }, [filePreviewUrl, file?.type, pendaftaran?.tagihan?.pembayaran?.bukti_path]);

  const goNext = async () => {
    if (activeRegistration) {
      toast.error('Selesaikan sesi TOEFL yang sedang berjalan sebelum mendaftar sesi lain.');
      return;
    }
    if (step === 2) {
      if (!selectedId) {
        toast.error('Pilih satu sesi TOEFL terlebih dahulu');
        return;
      }
      if (registeredSessionIds.includes(selectedId)) {
        toast.error('Anda sudah terdaftar di sesi ini');
        return;
      }
      setStep(3);
    }
  };

  const createRegistration = async () => {
    if (!selectedId || submitting || activeRegistration || !setujuJadwal) return;
    setSubmitting(true);
    try {
      const res = await api.post('/toefl/daftar', {
        id_sesi: selectedId,
        data_peserta: profile,
      });
      setPendaftaran(res.data.data);
      setActiveRegistration(res.data.data);
      setStep(4);
      toast.success(res.data.message);
    } catch (err) {
      if (err.response?.status === 409 && err.response?.data?.data) {
        const existingRegistration = err.response.data.data;
        setPendaftaran(existingRegistration);
        setActiveRegistration(existingRegistration);
        setSelectedId(existingRegistration.sesi?.id_sesi || null);
        setSelected(existingRegistration.sesi || null);
        setStep(getStepPendaftaran(existingRegistration));
      }
      toast.error(err.response?.data?.message || 'Gagal membuat pendaftaran');
    } finally {
      setSubmitting(false);
    }
  };

  const uploadProof = async (event) => {
    event.preventDefault();
    if (!file) {
      toast.error('Pilih file bukti pembayaran');
      return;
    }
    if (!pendaftaran?.id_pendaftaran) return;
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedTypes.includes(file.type)) {
      toast.error('Format bukti harus JPG, PNG, WebP, atau PDF');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Ukuran bukti maksimal 5 MB');
      return;
    }
    const form = new FormData();
    form.append('bukti', file);
    form.append('id_pendaftaran', pendaftaran.id_pendaftaran);
    setSubmitting(true);
    try {
      const uploadRes = await api.post('/toefl/pembayaran/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const uploaded = uploadRes.data.data;
      setPendaftaran((old) => ({
        ...old,
        tagihan: {
          ...old.tagihan,
          status: 'menunggu_verifikasi',
          pembayaran: {
            status: 'menunggu',
            nominal: old.tagihan.total_tagihan,
            bukti_path: uploaded?.bukti_path,
            tanggal_unggah: uploaded?.tanggal_unggah,
            tanggal_verifikasi: null,
            catatan: null,
          },
        },
      }));
      setFilePreviewUrl(getBuktiUrlByPendaftaran(pendaftaran.id_pendaftaran));
      setStep(5);
      toast.success('Bukti pembayaran berhasil diunggah');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunggah bukti');
    } finally {
      setSubmitting(false);
    }
  };

  const refreshStatus = useCallback(async (silent = false) => {
    if (!pendaftaran?.id_pendaftaran) return;
    if (!silent) setSubmitting(true);
    try {
      const res = await api.get('/toefl/my-pendaftaran');
      const owned = (res.data.data || []).find((item) => item.id_pendaftaran === pendaftaran?.id_pendaftaran);
      if (owned) {
        setPendaftaran(owned);
        const buktiPath = owned.tagihan?.pembayaran?.bukti_path;
        if (buktiPath) setFilePreviewUrl(getBuktiUrlByPendaftaran(owned.id_pendaftaran));
        if (owned.status === 'terverifikasi') {
          setStep(6);
          if (pendaftaran.status !== 'terverifikasi') {
            toast.success('Pembayaran terverifikasi. Kartu peserta TOEFL sudah tersedia.');
          }
        } else if (owned.tagihan?.pembayaran?.status === 'ditolak') {
          setStep(4);
          if (pendaftaran.tagihan?.pembayaran?.status !== 'ditolak') {
            toast.error(owned.tagihan.pembayaran.catatan || 'Bukti pembayaran ditolak. Silakan unggah ulang.');
          }
        } else if (!silent) {
          toast.info('Pembayaran masih menunggu verifikasi admin');
        }
      } else if (!silent) {
        toast.error('Data pendaftaran TOEFL tidak ditemukan');
      }
    } catch (error) {
      if (silent) console.error('Gagal memperbarui status pendaftaran TOEFL:', error);
      else toast.error('Gagal memeriksa status pendaftaran');
    } finally {
      if (!silent) setSubmitting(false);
    }
  }, [pendaftaran?.id_pendaftaran, pendaftaran?.status, pendaftaran?.tagihan?.pembayaran?.status]);

  useEffect(() => {
    if (step !== 5 || pendaftaran?.tagihan?.pembayaran?.status !== 'menunggu') return undefined;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refreshStatus(true);
    }, 10000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshStatus(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step, pendaftaran?.id_pendaftaran, pendaftaran?.tagihan?.pembayaran?.status, refreshStatus]);

  const printSlip = () => {
    document.body.classList.add('printing-slip');
    window.print();
    window.setTimeout(() => document.body.classList.remove('printing-slip'), 250);
  };

  const biaya = Number(pendaftaran?.tagihan?.total_tagihan ?? tarifSaya?.nominal ?? 0);
  const kategoriPeserta = LABEL_KATEGORI_TARIF[tarifSaya?.tipe_pengguna] || '-';
  const uniqueAmount = biaya;
  const pesertaUmum = tarifSaya?.tipe_pengguna === 'umum';
  const nomorIdentitas = (pesertaUmum ? profile.nik : profile.nim) || '-';
  const labelNomorIdentitas = pesertaUmum ? 'NIK' : 'NIM / NIDN / NIP';
  const labelUnit = pesertaUmum ? 'Asal instansi' : 'Program studi / unit kerja';
  const uniqueCode = pendaftaran?.tagihan?.kode_tagihan?.slice(-4) || '123';
  const uniquePayment = uniqueAmount + Number(uniqueCode) / 1000;
  const buktiDitolak = pendaftaran?.tagihan?.pembayaran?.status === 'ditolak';

  if (loading) return <div className="toefl-register-page"><p className="table-message">Memuat pendaftaran TOEFL...</p></div>;
  if (loadError) {
    return (
      <div className="toefl-register-page">
        <section className="panel toefl-register-main">
          <div className="panel-body">
            <div className="alert alert-danger" role="alert">
              <Icon name="alert" size={18} />
              <span>{loadError}</span>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Muat ulang
            </button>
          </div>
        </section>
      </div>
    );
  }

  const profilLengkap = cekProfilPeserta(user).lengkap;
  const fotoUrl = getFotoProfilUrl(user?.foto_profil);
  const sudahTerverifikasi = Boolean(pendaftaran && pendaftaran.status === 'terverifikasi' && step === 6);
  const namaSesiAktif = activeRegistration?.sesi?.nama_sesi || currentSession?.nama_sesi || 'sesi TOEFL aktif';

  return (
    <div className="toefl-register-page">
      <section className="toefl-register-hero">
        <div className="toefl-register-hero-copy">
          <p>LAYANAN TOEFL / {sudahTerverifikasi ? (verifiedTab === 'kartu' ? 'UJIAN AKTIF & KARTU PESERTA' : 'DAFTAR SESI BARU') : 'PENDAFTARAN PESERTA'}</p>
          <h1>{sudahTerverifikasi ? (verifiedTab === 'kartu' ? 'Ujian TOEFL ITP Aktif' : 'Daftar Sesi TOEFL Baru') : 'Pendaftaran Ujian TOEFL ITP'}</h1>
          <span>UPT Bahasa Universitas Dharma Andalas</span>
        </div>
        {sudahTerverifikasi && (
          <span className="exam-card-status-pill">
            <Icon name="checkCircle" size={14} /> TERVERIFIKASI
          </span>
        )}
      </section>

      {!profilLengkap && !pendaftaran ? (
        <ProfilBelumLengkapGate user={user} namaLayanan="Tes TOEFL ITP" />
      ) : (
      <>
      {sudahTerverifikasi ? (
        <div className="toefl-verified-tabs exam-screen-actions" role="tablist" aria-label="Tampilan Ujian TOEFL">
          <button
            type="button"
            role="tab"
            aria-selected={verifiedTab === 'kartu'}
            className={`tab ${verifiedTab === 'kartu' ? 'active' : ''}`}
            onClick={() => setVerifiedTab('kartu')}
          >
            <Icon name="award" size={15} />
            Ujian Aktif / Kartu Peserta
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={verifiedTab === 'daftar'}
            className={`tab ${verifiedTab === 'daftar' ? 'active' : ''}`}
            onClick={() => setVerifiedTab('daftar')}
          >
            <Icon name="calendar" size={15} />
            Daftar Sesi Baru
          </button>
        </div>
      ) : (
        <>
          {activeRegistration && step === 2 && (
            <div className="alert alert-warning toefl-registration-lock" role="status">
              <Icon name="lock" size={18} />
              <div>
                <strong>Pendaftaran sesi lain dikunci</strong>
                <p>
                  Anda masih terdaftar pada {namaSesiAktif}.
                  Pendaftaran baru tersedia setelah sesi ujian tersebut selesai.
                </p>
              </div>
            </div>
          )}

          <nav className="toefl-stepper" aria-label="Tahapan pendaftaran">
            {STEPS.map((label, index) => {
              const stepValue = index + 2;
              const displayNumber = index + 1;
              const done = stepValue < step;
              const active = stepValue === step;
              return (
                <div key={label} className={`toefl-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
                  <span>{done ? <Icon name="check" size={13} /> : displayNumber}</span>
                  <small>{label}</small>
                </div>
              );
            })}
          </nav>
        </>
      )}

      {step === 2 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Pilih jadwal yang sesuai</h2><p className="panel-sub">Data diri {profile.nama_lengkap} · {labelNomorIdentitas} {nomorIdentitas}</p></div></header>
            <div className="panel-body">
              <div className="toefl-session-list">
                {sessions.length === 0 ? (
                  <EmptyState
                    icon="calendar"
                    title="Belum ada sesi TOEFL yang dibuka"
                    text="Jadwal sesi TOEFL baru akan tampil di sini segera setelah dibuka oleh UPT Bahasa."
                  />
                ) : sessions.map((item) => {
                  const remaining = item.kuota - item.kuotaTerisi;
                  const alreadyRegistered = registeredSessionIds.includes(item.id);
                  const disabled = alreadyRegistered || remaining <= 0;
                  const active = selectedId === item.id && !alreadyRegistered;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      disabled={disabled}
                      className={`toefl-session-card ${active ? 'active' : ''}`}
                      style={disabled ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
                      onClick={() => { if (!disabled) { setSelectedId(item.id); setSelected(item); } }}
                    >
                      <span className="radio-dot" />
                      <span className="session-card-main">
                        <strong>
                          {item.nama_sesi}
                          {alreadyRegistered && <span className="badge badge-accent" style={{ marginLeft: '8px', fontSize: '0.72rem' }}>Sudah terdaftar</span>}
                        </strong>
                        <small>
                          {item.tanggal ? `${formatTanggal(item.tanggal)} · ` : ''}
                          {item.waktu
                            ? `${formatWaktu(item.waktu)}${item.waktu_selesai ? ` - ${formatWaktu(item.waktu_selesai)}` : ''} WIB`
                            : 'Waktu belum ditentukan'}
                          {` · ${item.lokasi || 'Lokasi belum ditentukan'}`}
                        </small>
                      </span>
                      <span className="session-card-amount"><small>Kuota: {remaining}/{item.kuota}</small><div className="progress"><span style={{ width: `${Math.min(100, (item.kuotaTerisi / item.kuota) * 100)}%` }} /></div></span>
                    </button>
                  );
                })}
              </div>
              <div className="toefl-register-actions">
                <Link to="/dashboard/mahasiswa/akun" className="btn btn-outline">Ubah Data di Info Akun</Link>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={goNext}
                  disabled={!selectedId || sessions.length === 0}
                >
                  Lanjut: Konfirmasi Pendaftaran
                </button>
              </div>
            </div>
          </section>
          <SideSummary session={currentSession} user={profile} biaya={tarifSaya?.nominal} kategori={kategoriPeserta} />
        </div>
      )}

      {step === 3 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Periksa pendaftaran Anda</h2><p className="panel-sub">Pastikan data peserta dan jadwal ujian sudah benar.</p></div></header>
            <div className="panel-body">
              <div className="confirm-grid">
                <div>
                  <h3>Data peserta</h3>
                  <dl>
                    <ConfirmRow label="Nama lengkap" value={profile.nama_lengkap} />
                    <ConfirmRow label="NIK" value={profile.nik || '-'} />
                    <ConfirmRow label="Tempat, tanggal lahir" value={`${profile.tempat_lahir || '-'}, ${profile.tanggal_lahir ? formatTanggalLahir(profile.tanggal_lahir) : '-'}`} />
                    <ConfirmRow label="Jenis kelamin" value={LABEL_JENIS_KELAMIN[profile.jenis_kelamin] || '-'} />
                    {!pesertaUmum && <ConfirmRow label="NIM / NIDN / NIP" value={profile.nim || '-'} />}
                    <ConfirmRow label={labelUnit} value={profile.program_studi || '-'} />
                    <ConfirmRow label="WhatsApp" value={profile.no_hp || '-'} />
                    <ConfirmRow label="Email" value={profile.email} />
                  </dl>
                </div>
                <div>
                  <h3>Jadwal &amp; biaya ujian</h3>
                  <dl>
                    <ConfirmRow label="Jenis ujian" value="TOEFL ITP" />
                    <ConfirmRow label="Sesi" value={currentSession?.nama_sesi || '-'} />
                    <ConfirmRow label="Tanggal" value={formatTanggal(currentSession?.tanggal)} />
                    <ConfirmRow
                      label="Waktu"
                      value={currentSession?.waktu
                        ? `${formatWaktu(currentSession.waktu)}${currentSession.waktu_selesai ? ` - ${formatWaktu(currentSession.waktu_selesai)}` : ''} WIB`
                        : 'Belum ditentukan'}
                    />
                    <ConfirmRow label="Lokasi" value={currentSession?.lokasi || '-'} />
                    <ConfirmRow label="Kategori peserta" value={kategoriPeserta} />
                    <ConfirmRow label="Biaya ujian" value={formatRupiah(tarifSaya?.nominal)} />
                  </dl>
                </div>
              </div>
              <label className="toefl-consent"><input type="checkbox" checked={setujuJadwal} onChange={(event) => setSetujuJadwal(event.target.checked)} /> Saya telah memeriksa data dan jadwal ujian.</label>
              <div className="toefl-register-actions">
                <button type="button" className="btn btn-outline" onClick={() => { setSetujuJadwal(false); setStep(2); }}>Kembali: Pilih Sesi</button>
                <button type="button" className="btn btn-primary" onClick={createRegistration} disabled={submitting || !setujuJadwal}>{submitting ? 'Memproses...' : 'Buat Tagihan Pembayaran'}</button>
              </div>
            </div>
          </section>
          <SideSummary session={currentSession} user={profile} biaya={tarifSaya?.nominal} kategori={kategoriPeserta} />
        </div>
      )}

      {step === 4 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Rincian tagihan</h2><p className="panel-sub">Selesaikan pembayaran sebelum batas yang ditentukan.</p></div></header>
            <div className="panel-body">
              {buktiDitolak && (
                <div className="alert alert-danger" role="alert">
                  <Icon name="alert" size={18} />
                  <div>
                    <strong>Bukti pembayaran perlu diperbaiki</strong>
                    <p>{pendaftaran.tagihan.pembayaran.catatan || 'Bukti pembayaran ditolak. Silakan unggah ulang bukti yang benar.'}</p>
                    <small>Perbaiki sesuai catatan Staf UPT, lalu unggah bukti pengganti melalui formulir yang sama.</small>
                    <div className="toefl-reupload-action">
                      <a className="btn btn-primary btn-sm" href="#toefl-proof-upload">
                        Unggah Ulang Bukti Pembayaran
                      </a>
                    </div>
                  </div>
                </div>
              )}
              <div className="payment-layout">
                <div>
                  <p className="cell-sub">Kode tagihan</p><strong>{pendaftaran?.tagihan?.kode_tagihan || '-'}</strong>
                  <h3 className="unique-amount">{formatRupiah(biaya)}</h3>
                  <p className="cell-sub">Bayar sesuai nominal tagihan secara langsung di loket pembayaran resmi kampus.</p>
                  <div className="bank-box">
                    <small>Lokasi pembayaran resmi</small>
                    <strong>Dharma Andalas Laboratory (DAL) Bank · UNIDHA</strong>
                    <p>Hanya menerima pembayaran langsung di loket (tidak menerima transfer bank maupun QRIS).</p>
                  </div>
                  <button type="button" className="btn btn-outline btn-block toefl-download-slip" onClick={printSlip}>
                    <Icon name="download" size={17} /> Unduh Slip Tagihan PDF
                  </button>
                </div>
                <form id="toefl-proof-upload" className="proof-upload" onSubmit={uploadProof}>
                  <h3>{buktiDitolak ? 'Unggah ulang bukti pembayaran' : 'Unggah bukti pembayaran'}</h3>
                  {buktiDitolak && <p className="cell-sub">Pilih bukti pengganti di sini. Bukti baru akan dikirim untuk divalidasi kembali.</p>}
                  <label className="proof-drop">
                    <input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf" onChange={chooseProof} />
                    {filePreviewUrl ? (
                      <img className="proof-image-preview" src={storedProofUrl || filePreviewUrl} alt="Preview bukti pembayaran" />
                    ) : (
                      <Icon name={file?.type === 'application/pdf' ? 'file' : 'upload'} size={22} />
                    )}
                    <strong>{file ? file.name : 'Pilih atau jatuhkan bukti pembayaran DAL Bank'}</strong>
                    {file && <span className="proof-ready"><Icon name="checkCircle" size={14} /> Siap dikirim</span>}
                    <small>{file ? `${(file.size / 1024).toFixed(0)} KB · ` : ''}JPG, PNG, WebP, atau PDF · Maks. 5 MB</small>
                    {file && (
                      <button type="button" className="proof-remove-btn" onClick={(event) => { event.preventDefault(); removeProof(); }}>
                        <Icon name="x" size={14} /> Hapus pilihan
                      </button>
                    )}
                  </label>
                  <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                    {submitting ? 'Mengunggah...' : buktiDitolak ? 'Unggah Ulang Bukti Pembayaran' : 'Kirim Bukti Pembayaran'}
                  </button>
                </form>
              </div>
            </div>
          </section>
          <PaymentSide session={currentSession} />
        </div>
      )}

      {step === 4 && (
        <article className="toefl-slip-print">
          <header>
            <img src={logoUnidha} alt="Logo UNIDHA" style={{ width: 44, height: 44, objectFit: 'contain' }} />
            <div><strong>UPT Bahasa UNIDHA</strong><small>Universitas Dharma Andalas</small></div>
            <span>SLIP TAGIHAN TOEFL</span>
          </header>
          <dl>
            <ConfirmRow label="Kode Tagihan" value={pendaftaran?.tagihan?.kode_tagihan || '-'} />
            <ConfirmRow label="Nama Peserta" value={profile.nama_lengkap || '-'} />
            <ConfirmRow label={labelNomorIdentitas} value={nomorIdentitas} />
            <ConfirmRow label="Jenis Peserta" value={kategoriPeserta} />
            <ConfirmRow label="Jenis Ujian" value="TOEFL ITP" />
            <ConfirmRow label="Sesi" value={currentSession?.nama_sesi || '-'} />
            <ConfirmRow label="Tanggal Ujian" value={formatTanggal(currentSession?.tanggal)} />
            <ConfirmRow label="Nominal Tagihan" value={formatRupiah(biaya)} />
          </dl>
          <div className="toefl-slip-bank">
            <strong>Dharma Andalas Laboratory (DAL) Bank · UNIDHA</strong>
            <span>Metode: Pembayaran langsung di loket (tidak menerima transfer bank maupun QRIS)</span>
            <small>Tunjukkan slip ini ke petugas loket DAL Bank, bayar sesuai nominal tagihan, lalu simpan bukti setoran.</small>
          </div>
          <footer>Setelah pembayaran, kembali ke portal untuk mengunggah bukti pembayaran pada menu Tes TOEFL.</footer>
        </article>
      )}

      {step === 5 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head">
              <div>
                <h2 className="panel-title">Bukti pembayaran telah diunggah</h2>
                <p className="panel-sub">Pembayaran Anda sedang diperiksa oleh Staf UPT Bahasa.</p>
              </div>
              <span className="badge badge-warning">Menunggu verifikasi</span>
            </header>
            <div className="panel-body">
              <div className="toefl-waiting-grid">
                <dl className="toefl-waiting-details">
                  <ConfirmRow label="Kode tagihan" value={pendaftaran?.tagihan?.kode_tagihan || '-'} />
                  <ConfirmRow label="Nominal tagihan" value={formatRupiah(pendaftaran?.tagihan?.total_tagihan)} />
                  <ConfirmRow label="Sesi ujian" value={currentSession?.nama_sesi || '-'} />
                  <ConfirmRow label="Tanggal ujian" value={formatTanggal(currentSession?.tanggal)} />
                  <ConfirmRow label="Lokasi pembayaran" value="DAL Bank UNIDHA (Loket)" />
                </dl>

                <button type="button" className="toefl-waiting-proof-card" onClick={() => setBuktiPreview(true)}>
                  {storedProofUrl && !storedProofIsPdf ? (
                    <img className="toefl-waiting-proof-thumb" src={storedProofUrl} alt="Bukti pembayaran" />
                  ) : (
                    <div className="toefl-waiting-proof-file">
                      <Icon name="file" size={26} />
                      <span>{storedProofIsPdf ? 'Dokumen PDF' : 'Pratinjau Bukti'}</span>
                    </div>
                  )}
                  <div>
                    <strong style={{ display: 'block', fontSize: '0.88rem', color: 'var(--ink)' }}>Bukti pembayaran</strong>
                    <small style={{ color: 'var(--muted)', fontSize: '0.78rem' }}>
                      {loadingProof ? 'Memuat pratinjau...' : 'Klik untuk memperbesar'}
                    </small>
                  </div>
                </button>
              </div>

              <div className="toefl-waiting-note" role="status">
                <Icon name="clock" size={17} />
                <span>Status verifikasi akan diperbarui secara otomatis begitu Staf UPT Bahasa menyelesaikan pemeriksaan.</span>
              </div>
            </div>
          </section>
          <PaymentSide session={currentSession} waiting />
        </div>
      )}

      {step === 6 && (!sudahTerverifikasi || verifiedTab === 'kartu') && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head exam-screen-heading">
              <div>
                <h2 className="panel-title">Kartu Peserta TOEFL ITP</h2>
                <p className="panel-sub">Pendaftaran Anda telah terverifikasi. Unduh kartu peserta dan bawa saat hari ujian.</p>
              </div>
            </header>
            <div className="panel-body exam-print-root">
              <div className="exam-card exam-card-print">
                <div className="exam-card-brand">
                  <img src={logoUnidha} alt="Logo Universitas Dharma Andalas" style={{ width: 48, height: 48, objectFit: 'contain' }} />
                  <div>
                    <strong>UPT Bahasa UNIDHA</strong>
                    <small>Universitas Dharma Andalas</small>
                  </div>
                  <div className="exam-card-brand-meta">
                    <span className="exam-card-brand-title">Kartu Peserta TOEFL ITP</span>
                    <span className="exam-card-status-pill">TERVERIFIKASI</span>
                  </div>
                </div>

                <div className="exam-card-body">
                  <div className="exam-card-photo-box">
                    {fotoUrl ? (
                      <img
                        src={fotoUrl}
                        alt={`Pas foto ${profile.nama_lengkap}`}
                        className="exam-card-photo"
                      />
                    ) : (
                      <div className="exam-card-photo-empty">
                        <Icon name="user" size={26} />
                        <span>Pas Foto 3×4</span>
                        <Link to="/dashboard/mahasiswa/akun" className="exam-card-photo-upload-hint">
                          Unggah di Info Akun
                        </Link>
                      </div>
                    )}
                  </div>

                  <dl>
                    <ConfirmRow label="Nama Peserta" value={profile.nama_lengkap} />
                    <ConfirmRow label={labelNomorIdentitas} value={nomorIdentitas} />
                    <ConfirmRow label={labelUnit} value={profile.program_studi || '-'} />
                    <ConfirmRow label="Nomor Pendaftaran" value={pendaftaran ? `TFL-${new Date().getFullYear()}-${String(pendaftaran.id_pendaftaran).padStart(4, '0')}` : '-'} />
                    <ConfirmRow label="Tanggal Ujian" value={formatTanggal(currentSession?.tanggal)} />
                    <ConfirmRow label="Waktu" value={waktuUjian} />
                    <ConfirmRow label="Lokasi" value={lokasiUjian} />
                    <ConfirmRow label="Sesi" value={currentSession?.nama_sesi || '-'} />
                  </dl>
                </div>

                <div className="exam-card-rules">
                  <strong>Hal yang wajib dibawa dan diperhatikan:</strong>
                  <ul>
                    <li>Pensil 2B, penghapus, dan kartu identitas diri.</li>
                    <li>Peserta wajib hadir 15 menit sebelum ujian dimulai.</li>
                    <li>Keterlambatan maksimal 30 menit tanpa tambahan waktu.</li>
                  </ul>
                </div>

                <footer className="exam-card-footer">
                  <span>UPT Bahasa Universitas Dharma Andalas</span>
                  <strong>Hadir tepat waktu</strong>
                </footer>
              </div>

              {!jadwalKartuSiap && (
                <div className="notice exam-screen-actions" role="status" style={{ marginTop: 14 }}>
                  <Icon name="alert" size={18} />
                  <p>Kartu ujian dapat diunduh setelah waktu dan lokasi ditetapkan, lalu jadwal sesi dirilis oleh UPT.</p>
                </div>
              )}
            </div>
          </section>

          <aside className="toefl-register-side exam-screen-actions">
            <section className="panel">
              <header className="panel-head">
                <h2 className="panel-title">Detail Jadwal Ujian</h2>
                <span className="badge badge-success">Terverifikasi</span>
              </header>
              <div className="panel-body">
                <p className="cell-sub" style={{ marginBottom: 2 }}>Sesi terdaftar</p>
                <strong style={{ fontSize: '1.02rem' }}>{currentSession?.nama_sesi || '-'}</strong>

                <div className="toefl-schedule-meta">
                  <div className="toefl-schedule-row">
                    <span className="toefl-schedule-row-icon"><Icon name="calendar" size={15} /></span>
                    <div>
                      <small>Tanggal Ujian</small>
                      <strong>{formatTanggal(currentSession?.tanggal)}</strong>
                    </div>
                  </div>
                  <div className="toefl-schedule-row">
                    <span className="toefl-schedule-row-icon"><Icon name="clock" size={15} /></span>
                    <div>
                      <small>Waktu Pelaksanaan</small>
                      <strong>{waktuUjian}</strong>
                    </div>
                  </div>
                  <div className="toefl-schedule-row">
                    <span className="toefl-schedule-row-icon"><Icon name="pin" size={15} /></span>
                    <div>
                      <small>Lokasi / Ruang</small>
                      <strong>{lokasiUjian}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="panel">
              <header className="panel-head">
                <h2 className="panel-title">Tindakan Cepat</h2>
              </header>
              <div className="panel-body toefl-side-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => window.print()}
                  disabled={!jadwalKartuSiap}
                  title={!jadwalKartuSiap ? 'Jadwal ujian belum dirilis lengkap' : undefined}
                >
                  <Icon name="download" size={16} /> Unduh Kartu Ujian PDF
                </button>
                <Link to="/dashboard/mahasiswa/presensi?tab=toefl" className="btn btn-soft btn-block" style={{ textDecoration: 'none' }}>
                  <Icon name="qr" size={16} /> Absensi QR Ujian TOEFL
                </Link>
                <Link to="/dashboard/mahasiswa/toefl/pindah-jadwal" className="btn btn-outline btn-block" style={{ textDecoration: 'none' }}>
                  <Icon name="calendar" size={16} /> Ajukan Pindah Jadwal
                </Link>
              </div>
            </section>
          </aside>
        </div>
      )}

      {sudahTerverifikasi && verifiedTab === 'daftar' && (
        <section className="panel toefl-register-main">
          <header className="panel-head">
            <div>
              <h2 className="panel-title">Daftar Sesi TOEFL Baru</h2>
              <p className="panel-sub">Setiap peserta hanya dapat mengikuti 1 sesi TOEFL aktif dalam satu waktu.</p>
            </div>
          </header>
          <div className="panel-body">
            <div className="alert alert-warning" role="status" style={{ marginBottom: 18 }}>
              <Icon name="lock" size={18} />
              <div>
                <strong>Pendaftaran sesi lain dikunci hingga {namaSesiAktif} selesai</strong>
                <p style={{ marginTop: 4 }}>
                  Anda saat ini sudah terdaftar dan terverifikasi pada <strong>{namaSesiAktif}</strong>.
                  Pendaftaran sesi TOEFL baru akan otomatis dibuka kembali setelah sesi ujian tersebut selesai dilaksanakan.
                </p>
              </div>
            </div>
            <div className="toefl-register-actions" style={{ justifyContent: 'flex-start', gap: 10 }}>
              <button type="button" className="btn btn-primary" onClick={() => setVerifiedTab('kartu')}>
                Lihat Kartu Peserta &amp; Jadwal Aktif
              </button>
              <Link to="/dashboard/mahasiswa/toefl/pindah-jadwal" className="btn btn-outline">
                Ajukan Pindah Jadwal
              </Link>
            </div>
          </div>
        </section>
      )}

      {buktiPreview && (
        <Modal
          title="Bukti pembayaran"
          onClose={() => setBuktiPreview(false)}
          size="lg"
          footer={storedProofUrl ? (
            <a href={storedProofUrl} target="_blank" rel="noreferrer" className="btn btn-soft btn-sm">
              <Icon name="externalLink" size={15} /> Buka di tab baru
            </a>
          ) : null}
        >
          {loadingProof ? (
            <div className="proof-modal-empty"><p>Memuat bukti pembayaran...</p></div>
          ) : storedProofUrl ? (
            storedProofIsPdf ? (
              <iframe
                src={storedProofUrl}
                title="Bukti pembayaran PDF"
                style={{ width: '100%', height: '65vh', border: '1px solid var(--line)', borderRadius: 8 }}
              />
            ) : (
              <img className="proof-modal-preview" src={storedProofUrl} alt="Preview bukti pembayaran" />
            )
          ) : (
            <div className="proof-modal-empty">
              <Icon name="file" size={28} />
              <strong>Bukti pembayaran tidak dapat dimuat</strong>
              <p>Pastikan server backend berjalan lalu muat ulang halaman.</p>
            </div>
          )}
        </Modal>
      )}
      </>
      )}
    </div>
  );
}

function Field({ label, hint, error, full, children }) {
  return <div className={`field ${full ? 'field-full' : ''}`}><span className="field-label">{label}</span>{children}{error ? <span className="field-error" role="alert">{error}</span> : hint && <span className="field-hint">{hint}</span>}</div>;
}

function ConfirmRow({ label, value }) {
  return <div><dt>{label}</dt><dd>{value}</dd></div>;
}

function SideSummary({ session, user, biaya, kategori }) {
  return (
    <aside className="toefl-register-side">
      <section className="panel"><header className="panel-head"><h2 className="panel-title">Ringkasan ujian</h2></header><div className="panel-body"><p className="cell-sub">{session?.nama_sesi || 'Pilih sesi berikutnya'}</p><strong>{session?.tanggal ? formatTanggal(session.tanggal) : 'Tanggal belum dipilih'}</strong><dl className="summary-rows"><ConfirmRow label="Jenis peserta" value={kategori} /><ConfirmRow label="Biaya" value={formatRupiah(biaya)} /><ConfirmRow label="Status" value={session ? 'Dibuka' : 'Belum memilih'} /></dl></div></section>
      <section className="panel"><header className="panel-head"><h2 className="panel-title">Peserta</h2></header><div className="panel-body"><strong>{user?.nama_lengkap || '-'}</strong><p className="cell-sub">{user?.nim ? `NIM / NIDN / NIP ${user.nim}` : `NIK ${user?.nik || '-'}`}</p></div></section>
    </aside>
  );
}

function PaymentSide({ session, waiting }) {
  const steps = [
    { label: 'Lakukan pembayaran langsung di loket DAL Bank UNIDHA sesuai nominal tagihan.', state: waiting ? 'done' : 'current' },
    { label: 'Unggah bukti pembayaran dari DAL Bank.', state: waiting ? 'done' : 'pending' },
    { label: 'Tunggu verifikasi dari Staf UPT Bahasa.', state: waiting ? 'current' : 'pending' },
    { label: 'Kartu Peserta TOEFL aktif setelah pembayaran terverifikasi.', state: 'pending' },
  ];
  return (
    <aside className="toefl-register-side">
      <section className="panel">
        <header className="panel-head"><h2 className="panel-title">Status tahapan</h2></header>
        <div className="panel-body">
          <ol className="toefl-step-checklist">
            {steps.map((item, idx) => (
              <li key={item.label} className={item.state === 'done' ? 'is-done' : item.state === 'current' ? 'is-current' : ''}>
                <span className="toefl-step-dot">
                  {item.state === 'done' ? <Icon name="check" size={12} /> : idx + 1}
                </span>
                <span>{item.label}</span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </aside>
  );
}

export default ToeflDaftarPage;
