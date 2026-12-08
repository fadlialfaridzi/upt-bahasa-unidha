import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../../context/AuthContext.jsx';
import Icon from '../../components/ui/Icon.jsx';
import BrandLogo from '../../components/ui/BrandLogo.jsx';

function RegisterPage() {
  const { register, requestRegistrationOtp, verifyRegistrationOtp } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    nama_lengkap: '',
    email: '',
    password: '',
    konfirmasi: '',
    no_hp: '',
    nim: '',
    program_studi: '',
    tipe_pengguna: 'mahasiswa',
  });
  const [step, setStep] = useState('email');
  const [kode, setKode] = useState('');
  const [registrationToken, setRegistrationToken] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showKonf, setShowKonf] = useState(false);
  const [loading, setLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = window.setTimeout(() => {
      setResendCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  const handleChange = (e) =>
    setForm((current) => ({ ...current, [e.target.name]: e.target.value }));

  const handleRequestOtp = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      await requestRegistrationOtp(form.email.trim());
      setStep('otp');
      setKode('');
      setResendCooldown(60);
      toast.success('Kode verifikasi dikirim. Periksa kotak masuk atau folder spam email Anda.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengirim kode verifikasi. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(kode)) {
      toast.error('Masukkan kode OTP 6 digit.');
      return;
    }

    setLoading(true);
    try {
      const result = await verifyRegistrationOtp(form.email.trim(), kode);
      setRegistrationToken(result.registration_token);
      setStep('details');
      toast.success('Email terverifikasi. Lengkapi data dan buat kata sandi.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Kode OTP tidak valid. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.password !== form.konfirmasi) {
      toast.error('Konfirmasi password tidak cocok');
      return;
    }
    if (form.password.length < 8) {
      toast.error('Password minimal 8 karakter');
      return;
    }

    setLoading(true);
    try {
      const { nama_lengkap, email, password, no_hp, nim, program_studi, tipe_pengguna } = form;
      await register({
        registration_token: registrationToken,
        nama_lengkap,
        email: email.trim(),
        password,
        no_hp,
        nim,
        program_studi,
        tipe_pengguna,
      });
      toast.success('Registrasi berhasil! Silakan masuk.');
      navigate('/login');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Registrasi gagal. Coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const handleChangeEmail = () => {
    setStep('email');
    setKode('');
    setRegistrationToken('');
  };

  const handleResendOtp = async () => {
    if (resendCooldown > 0 || loading) return;
    setLoading(true);
    try {
      await requestRegistrationOtp(form.email.trim());
      setKode('');
      setResendCooldown(60);
      toast.success('Kode OTP baru telah dikirim.');
    } catch (err) {
      const retryAfter = Number(err.response?.data?.retry_after_seconds);
      if (retryAfter > 0) setResendCooldown(retryAfter);
      toast.error(err.response?.data?.message || 'Gagal mengirim ulang kode OTP.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-aside">
        <Link to="/" className="brand" aria-label="UPT Bahasa Unidha - Beranda">
          <BrandLogo size={38} />
          <span className="brand-text">
            <strong>UPT Bahasa Unidha</strong>
            <small>Universitas Dharma Andalas</small>
          </span>
        </Link>

        <div style={{ position: 'relative', zIndex: 1 }}>
          <p className="hero-eyebrow">Daftar akun baru</p>
          <h1>Mulai akses layanan UPT Bahasa hari ini.</h1>
          <p className="auth-aside-lead">
            Satu akun untuk mendaftar tes TOEFL, mengikuti pelatihan, dan mengajukan jasa penerjemahan dokumen.
          </p>
          <ul className="check-list">
            <li><Icon name="checkCircle" size={18} />Pendaftaran tes TOEFL online</li>
            <li><Icon name="checkCircle" size={18} />Kelas pelatihan TOEFL &amp; IELTS</li>
            <li><Icon name="checkCircle" size={18} />Jasa penerjemahan dokumen resmi</li>
          </ul>
        </div>

        <p className="auth-aside-foot">© {new Date().getFullYear()} UPT Bahasa · Universitas Dharma Andalas</p>
      </aside>

      <main className="auth-main">
        <div className="auth-card" style={{ maxWidth: '480px' }}>
          <Link to="/login" className="back-link">
            <Icon name="arrowLeft" size={16} /> Sudah punya akun? Masuk
          </Link>

          <p className="hero-eyebrow" style={{ marginTop: 24 }}>
            {step === 'email' ? 'Langkah 1 dari 3' : step === 'otp' ? 'Langkah 2 dari 3' : 'Langkah 3 dari 3'}
          </p>
          <h2>{step === 'email' ? 'Verifikasi email' : step === 'otp' ? 'Masukkan kode OTP' : 'Lengkapi data akun'}</h2>
          <p className="auth-card-sub">
            {step === 'email' && 'Masukkan email aktif. Kami akan mengirim kode sebelum Anda membuat password.'}
            {step === 'otp' && `Kode 6 digit telah dikirim ke ${form.email}.`}
            {step === 'details' && 'Email Anda sudah terverifikasi. Sekarang lengkapi data dan buat password.'}
          </p>

          {step === 'email' && (
            <form className="auth-form" onSubmit={handleRequestOtp}>
              <div className="field">
                <label className="field-label" htmlFor="email">
                  Email <span style={{ color: 'var(--danger, #ef4444)' }}>*</span>
                </label>
                <div className="input-wrap">
                  <Icon name="mail" size={18} className="input-icon" />
                  <input
                    id="email"
                    name="email"
                    type="email"
                    className="input"
                    placeholder="nama@email.com"
                    autoComplete="email"
                    autoCapitalize="none"
                    value={form.email}
                    onChange={handleChange}
                    maxLength={100}
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                {loading ? 'Mengirim kode...' : 'Kirim Kode OTP'}
                {!loading && <Icon name="arrowRight" size={18} />}
              </button>
            </form>
          )}

          {step === 'otp' && (
            <form className="auth-form" onSubmit={handleVerifyOtp}>
              <div className="field">
                <label className="field-label" htmlFor="kode">Kode OTP</label>
                <div className="input-wrap">
                  <Icon name="shield" size={18} className="input-icon" />
                  <input
                    id="kode"
                    name="kode"
                    type="text"
                    className="input"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="6 digit kode"
                    value={kode}
                    onChange={(e) => setKode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    pattern="[0-9]{6}"
                    required
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                {loading ? 'Memverifikasi...' : 'Verifikasi Email'}
                {!loading && <Icon name="arrowRight" size={18} />}
              </button>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-outline btn-sm" onClick={handleChangeEmail} disabled={loading}>
                  Ganti email
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleResendOtp}
                  disabled={loading || resendCooldown > 0}
                >
                  {resendCooldown > 0 ? `Kirim ulang (${resendCooldown} dtk)` : 'Kirim ulang kode'}
                </button>
              </div>
            </form>
          )}

          {step === 'details' && (
            <form className="auth-form" onSubmit={handleSubmit}>
              <div className="field">
                <label className="field-label" htmlFor="verified-email">Email terverifikasi</label>
                <div className="input-wrap">
                  <Icon name="mail" size={18} className="input-icon" />
                  <input id="verified-email" className="input" type="email" value={form.email} readOnly />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="nama_lengkap">
                  Nama Lengkap <span style={{ color: 'var(--danger, #ef4444)' }}>*</span>
                </label>
                <div className="input-wrap">
                  <Icon name="user" size={18} className="input-icon" />
                  <input
                    id="nama_lengkap"
                    name="nama_lengkap"
                    type="text"
                    className="input"
                    placeholder="Nama sesuai KTP / KTM"
                    autoComplete="name"
                    value={form.nama_lengkap}
                    onChange={handleChange}
                    maxLength={100}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="no_hp">No. HP / WhatsApp</label>
                <div className="input-wrap">
                  <Icon name="phone" size={18} className="input-icon" />
                  <input
                    id="no_hp"
                    name="no_hp"
                    type="tel"
                    className="input"
                    placeholder="08xxxxxxxxxx"
                    value={form.no_hp}
                    onChange={handleChange}
                  />
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="tipe_pengguna">
                  Tipe Pengguna <span style={{ color: 'var(--danger, #ef4444)' }}>*</span>
                </label>
                <div className="input-wrap">
                  <Icon name="users" size={18} className="input-icon" />
                  <select
                    id="tipe_pengguna"
                    name="tipe_pengguna"
                    className="input"
                    value={form.tipe_pengguna}
                    onChange={handleChange}
                    style={{ cursor: 'pointer' }}
                  >
                    <option value="mahasiswa">Mahasiswa Unidha</option>
                    <option value="umum">Umum / Luar Kampus</option>
                  </select>
                </div>
              </div>

              {form.tipe_pengguna === 'mahasiswa' && (
                <>
                  <div className="field">
                    <label className="field-label" htmlFor="nim">NIM</label>
                    <div className="input-wrap">
                      <Icon name="hash" size={18} className="input-icon" />
                      <input
                        id="nim"
                        name="nim"
                        type="text"
                        className="input"
                        placeholder="Nomor Induk Mahasiswa"
                        value={form.nim}
                        onChange={handleChange}
                      />
                    </div>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="program_studi">Program Studi</label>
                    <div className="input-wrap">
                      <Icon name="book" size={18} className="input-icon" />
                      <input
                        id="program_studi"
                        name="program_studi"
                        type="text"
                        className="input"
                        placeholder="mis. Sistem Informasi"
                        value={form.program_studi}
                        onChange={handleChange}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="field">
                <label className="field-label" htmlFor="password">
                  Kata Sandi <span style={{ color: 'var(--danger, #ef4444)' }}>*</span>
                </label>
                <div className="input-wrap">
                  <Icon name="lock" size={18} className="input-icon" />
                  <input
                    id="password"
                    name="password"
                    type={showPass ? 'text' : 'password'}
                    className="input input-has-action"
                    placeholder="Min. 8 karakter"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={handleChange}
                    minLength={8}
                    maxLength={256}
                    required
                  />
                  <button
                    type="button"
                    className="input-action"
                    onClick={() => setShowPass((value) => !value)}
                    aria-label={showPass ? 'Sembunyikan' : 'Tampilkan'}
                  >
                    <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} />
                  </button>
                </div>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="konfirmasi">
                  Konfirmasi Kata Sandi <span style={{ color: 'var(--danger, #ef4444)' }}>*</span>
                </label>
                <div className="input-wrap">
                  <Icon name="lock" size={18} className="input-icon" />
                  <input
                    id="konfirmasi"
                    name="konfirmasi"
                    type={showKonf ? 'text' : 'password'}
                    className="input input-has-action"
                    placeholder="Ulangi kata sandi"
                    autoComplete="new-password"
                    value={form.konfirmasi}
                    onChange={handleChange}
                    minLength={8}
                    maxLength={256}
                    required
                  />
                  <button
                    type="button"
                    className="input-action"
                    onClick={() => setShowKonf((value) => !value)}
                    aria-label={showKonf ? 'Sembunyikan' : 'Tampilkan'}
                  >
                    <Icon name={showKonf ? 'eyeOff' : 'eye'} size={18} />
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
                {loading ? 'Membuat akun...' : 'Buat Akun'}
                {!loading && <Icon name="arrowRight" size={18} />}
              </button>
              <button type="button" className="btn btn-outline btn-block" onClick={handleChangeEmail} disabled={loading}>
                Gunakan email lain
              </button>
            </form>
          )}

          <p className="auth-switch">
            Sudah punya akun? <Link to="/login">Masuk sekarang</Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default RegisterPage;
