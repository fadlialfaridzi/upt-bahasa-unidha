import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import Modal from '../../components/ui/Modal.jsx';
import { DATA_DIRI_KOSONG, LABEL_JENIS_KELAMIN, validasiDataDiri } from '../../utils/dataDiriToefl.js';

const STEPS = [
  'Data diri',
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
  const [step, setStep] = useState(1);
  const [profile, setProfile] = useState(DATA_DIRI_KOSONG);
  const [errors, setErrors] = useState({});
  const [setujuData, setSetujuData] = useState(false);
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
  const [buktiPreview, setBuktiPreview] = useState(false);
  const [activeRegistration, setActiveRegistration] = useState(null);
  const [registeredSessionIds, setRegisteredSessionIds] = useState([]);
  const [loadError, setLoadError] = useState('');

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
      const dataLengkap = Object.keys(validasiDataDiri(dataDiri, p.tipe_pengguna)).length === 0;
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
        // Tautan langsung dari jadwal publik tetap harus melewati data diri bila belum lengkap
        setStep(dataLengkap ? 2 : 1);
      } else {
        setPendaftaran(null);
        setSelectedId(null);
        setSelected(null);
        setStep(1);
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
      return;
    }
    if (filePreviewUrl.startsWith('blob:') || filePreviewUrl.startsWith('/')) {
      setStoredProofUrl(filePreviewUrl);
      return;
    }
    if (!filePreviewUrl.includes('/pendaftaran/') || !filePreviewUrl.includes('/bukti')) {
      setStoredProofUrl(filePreviewUrl);
      return;
    }
    let active = true;
    const relativeProofUrl = filePreviewUrl.includes('/api/')
      ? filePreviewUrl.slice(filePreviewUrl.indexOf('/api/') + 4)
      : filePreviewUrl;
    api.get(relativeProofUrl, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        const url = URL.createObjectURL(res.data);
        setStoredProofUrl((old) => {
          if (old.startsWith('blob:')) URL.revokeObjectURL(old);
          return url;
        });
      })
      .catch(() => {
        if (active) setStoredProofUrl('');
      });
    return () => { active = false; };
  }, [filePreviewUrl]);

  const goNext = async () => {
    if (activeRegistration) {
      toast.error('Selesaikan sesi TOEFL yang sedang berjalan sebelum mendaftar sesi lain.');
      return;
    }
    if (step === 1) {
      const ditemukan = validasiDataDiri(profile, tarifSaya?.tipe_pengguna);
      setErrors(ditemukan);
      if (Object.keys(ditemukan).length) {
        toast.error('Lengkapi data diri yang masih kosong atau belum sesuai');
        return;
      }
      if (!setujuData) {
        toast.error('Centang pernyataan kebenaran data terlebih dahulu');
        return;
      }
      setSubmitting(true);
      try {
        await api.put('/toefl/data-diri', profile);
      } catch (err) {
        setErrors(err.response?.data?.errors || {});
        toast.error(err.response?.data?.message || 'Gagal menyimpan data diri');
        return;
      } finally {
        setSubmitting(false);
      }
      setStep(2);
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
    const interval = window.setInterval(() => refreshStatus(true), 15000);
    return () => window.clearInterval(interval);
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

  return (
    <div className="toefl-register-page">
      <section className="toefl-register-hero">
        <p>LAYANAN TOEFL / PENDAFTARAN PESERTA</p>
        <h1>Pendaftaran Ujian TOEFL ITP</h1>
        <span>UPT Bahasa Universitas Dharma Andalas</span>
      </section>

      {activeRegistration && (
        <div className="alert alert-warning toefl-registration-lock" role="status">
          <Icon name="lock" size={18} />
          <div>
            <strong>Pendaftaran sesi lain dikunci</strong>
            <p>
              Anda masih terdaftar pada {activeRegistration.sesi?.nama_sesi || 'sesi TOEFL'}.
              Pendaftaran baru tersedia setelah sesi ujian tersebut selesai.
            </p>
          </div>
        </div>
      )}

      <nav className="toefl-stepper" aria-label="Tahapan pendaftaran">
        {STEPS.map((label, index) => {
          const number = index + 1;
          const done = number < step;
          const active = number === step;
          return (
            <div key={label} className={`toefl-step ${done ? 'done' : ''} ${active ? 'active' : ''}`}>
              <span>{done ? <Icon name="check" size={13} /> : number}</span>
              <small>{label}</small>
            </div>
          );
        })}
      </nav>

      {step === 1 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Lengkapi data diri</h2><p className="panel-sub">Pastikan identitas sesuai kartu identitas sebelum mencetak kartu ujian.</p></div></header>
            <div className="panel-body">
              {activeRegistration && (
                <div className="toefl-active-registration">
                  <div>
                    <strong>Pendaftaran sebelumnya ditemukan</strong>
                    <p className="cell-sub">{activeRegistration.sesi?.nama_sesi || 'Sesi TOEFL'} · Status {activeRegistration.status === 'terverifikasi' ? 'Terverifikasi' : 'Dalam proses'}</p>
                  </div>
                  <button type="button" className="btn btn-soft btn-sm" onClick={() => navigate('/dashboard/mahasiswa/toefl?mode=lanjut')}>
                    Lanjutkan pendaftaran
                  </button>
                </div>
              )}
              <div className="form-grid">
                <Field label="Nama lengkap" hint="Sesuai KTP, dicetak pada sertifikat" error={errors.nama_lengkap}>
                  <input className="input input-plain" name="nama_lengkap" value={profile.nama_lengkap} onChange={updateProfile} maxLength={100} />
                </Field>
                <Field label="NIK" hint={`16 digit sesuai KTP (${profile.nik.length}/16)`} error={errors.nik}>
                  <input className="input input-plain" name="nik" inputMode="numeric" value={profile.nik} onChange={updateProfile} />
                </Field>
                <Field label="Tempat lahir" error={errors.tempat_lahir}>
                  <input className="input input-plain" name="tempat_lahir" value={profile.tempat_lahir} onChange={updateProfile} maxLength={50} />
                </Field>
                <Field label="Tanggal lahir" error={errors.tanggal_lahir}>
                  <input className="input input-plain" type="date" name="tanggal_lahir" value={profile.tanggal_lahir} onChange={updateProfile} min="1930-01-01" />
                </Field>
                <Field label="Jenis kelamin" error={errors.jenis_kelamin}>
                  <select className="input input-plain select" name="jenis_kelamin" value={profile.jenis_kelamin} onChange={updateProfile}>
                    <option value="">Pilih jenis kelamin</option>
                    {Object.entries(LABEL_JENIS_KELAMIN).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Field>
                <Field label="Nomor WhatsApp" error={errors.no_hp}>
                  <input className="input input-plain" name="no_hp" inputMode="tel" value={profile.no_hp} onChange={updateProfile} maxLength={20} />
                </Field>
                <Field label="Email">
                  <input className="input input-plain" name="email" value={profile.email} disabled />
                </Field>
                {!pesertaUmum && (
                  <Field label="NIM / NIDN / NIP" hint="Nomor induk civitas akademika Unidha" error={errors.nim}>
                    <input className="input input-plain" name="nim" value={profile.nim} onChange={updateProfile} maxLength={20} />
                  </Field>
                )}
                <Field label={pesertaUmum ? 'Asal instansi (opsional)' : labelUnit} error={errors.program_studi} full>
                  <input className="input input-plain" name="program_studi" value={profile.program_studi} onChange={updateProfile} maxLength={100} placeholder={pesertaUmum ? 'Contoh: nama sekolah, kampus, atau perusahaan' : 'Contoh: Sistem Informasi'} />
                </Field>
              </div>
              <label className="toefl-consent"><input type="checkbox" checked={setujuData} onChange={(event) => setSetujuData(event.target.checked)} /> Saya menyatakan data di atas benar dan dapat diverifikasi.</label>
              <div className="toefl-register-actions">
                <button type="button" className="btn btn-outline" disabled>Sebelum</button>
                <button type="button" className="btn btn-primary" onClick={goNext} disabled={submitting || !setujuData}>{submitting ? 'Memproses...' : 'Lanjut: Pilih Sesi'}</button>
              </div>
            </div>
          </section>
          <SideSummary session={null} user={profile} biaya={tarifSaya?.nominal} kategori={kategoriPeserta} />
        </div>
      )}

      {step === 2 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Pilih jadwal yang sesuai</h2><p className="panel-sub">Data diri {profile.nama_lengkap} · {labelNomorIdentitas} {nomorIdentitas}</p></div></header>
            <div className="panel-body">
              <div className="toefl-session-list">
                {sessions.length === 0 ? <p className="table-message">Belum ada sesi TOEFL yang dibuka.</p> : sessions.map((item) => {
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
                        <small>{formatWaktu(item.waktu)}-{item.waktu_selesai ? formatWaktu(item.waktu_selesai) : '-'} WIB · {item.lokasi || 'Lokasi belum ditentukan'}</small>
                      </span>
                      <span className="session-card-amount"><small>Kuota: {remaining}/{item.kuota}</small><div className="progress"><span style={{ width: `${Math.min(100, (item.kuotaTerisi / item.kuota) * 100)}%` }} /></div></span>
                    </button>
                  );
                })}
              </div>
              <div className="toefl-register-actions">
                <button type="button" className="btn btn-outline" onClick={() => setStep(1)}>Kembali: Data Diri</button>
                <button type="button" className="btn btn-primary" onClick={goNext}>Lanjut: Konfirmasi Pendaftaran</button>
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
                <div><h3>Data peserta</h3><dl><ConfirmRow label="Nama lengkap" value={profile.nama_lengkap} /><ConfirmRow label="NIK" value={profile.nik || '-'} /><ConfirmRow label="Tempat, tanggal lahir" value={`${profile.tempat_lahir || '-'}, ${profile.tanggal_lahir ? formatTanggalLahir(profile.tanggal_lahir) : '-'}`} /><ConfirmRow label="Jenis kelamin" value={LABEL_JENIS_KELAMIN[profile.jenis_kelamin] || '-'} />{!pesertaUmum && <ConfirmRow label="NIM / NIDN / NIP" value={profile.nim || '-'} />}<ConfirmRow label={labelUnit} value={profile.program_studi || '-'} /><ConfirmRow label="WhatsApp" value={profile.no_hp || '-'} /><ConfirmRow label="Email" value={profile.email} /><ConfirmRow label="Jenis peserta" value={kategoriPeserta} /><ConfirmRow label="Biaya ujian" value={formatRupiah(tarifSaya?.nominal)} /></dl></div>
                <div><h3>Jadwal ujian</h3><dl><ConfirmRow label="Jenis" value="TOEFL ITP" /><ConfirmRow label="Tanggal" value={formatTanggal(currentSession?.tanggal)} /><ConfirmRow label="Sesi" value={currentSession?.nama_sesi || '-'} /><ConfirmRow label="Waktu" value={`${formatWaktu(currentSession?.waktu)} WIB`} /><ConfirmRow label="Lokasi" value={currentSession?.lokasi || '-'} /></dl></div>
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
                  <h3 className="unique-amount">{formatRupiah(uniquePayment).replace(',00', '')}</h3>
                  <p className="cell-sub">Transfer sesuai nominal unik untuk mempermudah verifikasi.</p>
                  <div className="bank-box"><small>Rekening tujuan</small><strong>0000 0000 0000</strong><p>Bank Nagari Syariah · UPT Bahasa UNIDHA</p></div>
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
                    <strong>{file ? file.name : 'Pilih atau jatuhkan bukti transfer'}</strong>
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
            <div className="toefl-slip-logo">U</div>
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
            <ConfirmRow label="Nominal Tagihan" value={formatRupiah(uniquePayment).replace(',00', '')} />
          </dl>
          <div className="toefl-slip-bank">
            <strong>Bank Nagari Syariah · UPT Bahasa UNIDHA</strong>
            <span>Nomor rekening: 0000 0000 0000</span>
            <small>Bayar melalui teller dan simpan bukti transaksi bank.</small>
          </div>
          <footer>Setelah pembayaran, kembali ke portal untuk mengunggah bukti pembayaran pada menu Tes TOEFL.</footer>
        </article>
      )}

      {step === 5 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head"><div><h2 className="panel-title">Bukti pembayaran telah diunggah</h2><p className="panel-sub">Pembayaran Anda sedang diperiksa oleh Staf UPT Bahasa.</p></div></header>
            <div className="panel-body">
              <span className="badge badge-warning">Menunggu verifikasi</span>
              <div className="waiting-proof">
                <div><p className="cell-sub">Kode tagihan</p><strong>{pendaftaran?.tagihan?.kode_tagihan}</strong><p className="cell-sub">Nominal</p><strong>{formatRupiah(pendaftaran?.tagihan?.total_tagihan)}</strong></div>
                <button type="button" className="proof-preview" onClick={() => setBuktiPreview(true)}>
                  {storedProofUrl || filePreviewUrl ? <img className="proof-image-preview uploaded" src={storedProofUrl || filePreviewUrl} alt="Bukti pembayaran" /> : <Icon name="file" size={22} />}
                  <strong>Bukti pembayaran</strong>
                  <small>Klik untuk meninjau</small>
                </button>
              </div>
              <button type="button" className="btn btn-soft" onClick={refreshStatus} disabled={submitting}>{submitting ? 'Memeriksa...' : 'Periksa Status Terbaru'}</button>
            </div>
          </section>
          <PaymentSide session={currentSession} waiting />
        </div>
      )}

      {step === 6 && (
        <div className="toefl-register-layout">
          <section className="panel toefl-register-main">
            <header className="panel-head exam-screen-heading"><div><h2 className="panel-title">Pendaftaran Anda terverifikasi</h2><p className="panel-sub">Unduh bukti pendaftaran sebagai kartu peserta, lalu bawa saat hari ujian.</p></div></header>
            <div className="panel-body exam-print-root">
              <div className="exam-card exam-card-print">
                <div className="exam-card-brand">
                  <div className="exam-card-logo">U</div>
                  <div><strong>UPT Bahasa UNIDHA</strong><small>Universitas Dharma Andalas</small></div>
                  <span>KARTU PESERTA TOEFL ITP</span>
                </div>
                <div className="exam-card-status">TERVERIFIKASI</div>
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
                <div className="notice exam-screen-actions" role="status">
                  <Icon name="alert" size={18} />
                  <p>Kartu ujian dapat diunduh setelah waktu dan lokasi ditetapkan, lalu jadwal sesi dirilis oleh UPT.</p>
                </div>
              )}
              <button
                type="button"
                className="btn btn-primary btn-block exam-screen-actions"
                onClick={() => window.print()}
                disabled={!jadwalKartuSiap}
                title={!jadwalKartuSiap ? 'Jadwal ujian belum dirilis lengkap' : undefined}
              >
                <Icon name="download" size={17} /> Unduh Bukti Pendaftaran / Kartu Ujian PDF
              </button>
              <Link to="/dashboard/mahasiswa/presensi?tab=toefl" className="btn btn-soft btn-block exam-screen-actions" style={{ textDecoration: 'none' }}>
                <Icon name="qr" size={17} /> Absensi QR Ujian TOEFL
              </Link>
            </div>
          </section>
          <aside className="toefl-register-side">
            <section className="panel"><header className="panel-head"><h2 className="panel-title">Anda siap mengikuti ujian</h2></header><div className="panel-body"><p>{formatTanggal(currentSession?.tanggal)}</p><p>{waktuUjian}</p><p>{lokasiUjian}</p></div></section>
          </aside>
        </div>
      )}

      {buktiPreview && (
        <Modal title="Bukti pembayaran" onClose={() => setBuktiPreview(false)} size="lg">
          {filePreviewUrl ? (
            <img className="proof-modal-preview" src={storedProofUrl || filePreviewUrl} alt="Preview bukti pembayaran" />
          ) : (
            <div className="proof-modal-empty"><Icon name="file" size={28} /><strong>{file?.name || 'Bukti pembayaran tersimpan'}</strong><p>Bukti sudah dikirim dan akan ditinjau oleh admin.</p></div>
          )}
        </Modal>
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
  return (
    <aside className="toefl-register-side">
      <section className="panel"><header className="panel-head"><h2 className="panel-title">Langkah selanjutnya</h2></header><div className="panel-body"><ol className="toefl-next"><li>Transfer sesuai nominal tagihan.</li><li>Unggah bukti pembayaran.</li><li>Tunggu verifikasi Staf UPT.</li>{!waiting && <li>Kartu ujian akan tersedia setelah terverifikasi.</li>}</ol></div></section>
    </aside>
  );
}

export default ToeflDaftarPage;
