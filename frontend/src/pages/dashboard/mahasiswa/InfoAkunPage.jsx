import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { LABEL_JENIS_KELAMIN, validasiDataDiri } from '../../../utils/dataDiriToefl.js';
import { cekProfilPeserta, getFotoProfilUrl } from '../../../utils/profil.js';

const LABEL_TIPE = {
  mahasiswa: 'Mahasiswa Unidha',
  umum: 'Umum / Luar Kampus',
  internal: 'Civitas Internal',
};

const formatTanggalLahir = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
};

function InfoRow({ label, value }) {
  const kosong = !value || String(value).trim() === '';
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'minmax(160px, 220px) minmax(0, 1fr)',
      alignItems: 'baseline',
      gap: 16,
      padding: '12px 2px',
      borderBottom: '1px solid var(--line)',
    }}>
      <dt style={{ fontSize: '0.86rem', color: 'var(--muted)', fontWeight: 500, margin: 0 }}>
        {label}
      </dt>
      <dd style={{
        margin: 0,
        fontSize: '0.92rem',
        color: kosong ? 'var(--muted)' : 'var(--ink)',
        fontWeight: kosong ? 400 : 600,
        fontStyle: kosong ? 'italic' : 'normal',
        wordBreak: 'break-word',
      }}>
        {kosong ? 'Belum diisi' : value}
      </dd>
    </div>
  );
}

function InfoAkunPage() {
  const { user, setUser, refreshUser } = useAuth();
  const fileRef = useRef(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({
    nama_lengkap: '',
    nik: '',
    tempat_lahir: '',
    tanggal_lahir: '',
    jenis_kelamin: '',
    no_hp: '',
    nim: '',
    program_studi: '',
  });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showCompleteBanner, setShowCompleteBanner] = useState(false);
  const [pwForm, setPwForm] = useState({ password_lama: '', password_baru: '', konfirmasi: '' });
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    if (!showCompleteBanner) return undefined;
    const timer = window.setTimeout(() => setShowCompleteBanner(false), 6000);
    return () => window.clearTimeout(timer);
  }, [showCompleteBanner]);

  const syncFormFromUser = (u) => {
    if (!u) return;
    setForm({
      nama_lengkap: u.nama_lengkap ?? '',
      nik: u.nik ?? '',
      tempat_lahir: u.tempat_lahir ?? '',
      tanggal_lahir: u.tanggal_lahir ? String(u.tanggal_lahir).slice(0, 10) : '',
      jenis_kelamin: u.jenis_kelamin ?? '',
      no_hp: u.no_hp ?? '',
      nim: u.nim ?? '',
      program_studi: u.program_studi ?? '',
    });
  };

  useEffect(() => {
    refreshUser().catch(() => {});
  }, [refreshUser]);

  useEffect(() => {
    syncFormFromUser(user);
  }, [user]);

  const handleStartEdit = () => {
    syncFormFromUser(user);
    setErrors({});
    setEditing(true);
  };

  const handleCancelEdit = () => {
    syncFormFromUser(user);
    setErrors({});
    setEditing(false);
  };

  const civitas = user?.tipe_pengguna !== 'umum';
  const cek = cekProfilPeserta(user);
  const fotoUrl = getFotoProfilUrl(user?.foto_profil);

  const handleChange = (field) => (e) => {
    const val = field === 'nik' ? e.target.value.replace(/\D/g, '').slice(0, 16) : e.target.value;
    setForm((prev) => ({ ...prev, [field]: val }));
    setErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const errs = validasiDataDiri(form, user?.tipe_pengguna);
    if (Object.keys(errs).length) {
      setErrors(errs);
      toast.warn(Object.values(errs)[0]);
      return;
    }
    setSaving(true);
    try {
      const res = await api.put('/auth/profile', form);
      setUser(res.data.data);
      toast.success('Data diri berhasil disimpan.');
      if (cekProfilPeserta(res.data.data).lengkap) setShowCompleteBanner(true);
      setEditing(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan data diri.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Pas foto harus berupa file JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran pas foto maksimal 2 MB.');
      return;
    }
    const fd = new FormData();
    fd.append('foto', file);
    setUploading(true);
    try {
      const res = await api.post('/auth/profile/foto', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setUser(res.data.data);
      toast.success('Pas foto formal berhasil diperbarui.');
      if (cekProfilPeserta(res.data.data).lengkap) setShowCompleteBanner(true);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunggah pas foto.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (!pwForm.password_lama || !pwForm.password_baru) {
      toast.warn('Isi kata sandi saat ini dan kata sandi baru.');
      return;
    }
    if (pwForm.password_baru.length < 8) {
      toast.warn('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (pwForm.password_baru !== pwForm.konfirmasi) {
      toast.warn('Konfirmasi kata sandi baru tidak cocok.');
      return;
    }
    setSavingPw(true);
    try {
      const res = await api.put('/auth/change-password', {
        password_lama: pwForm.password_lama,
        password_baru: pwForm.password_baru,
      });
      toast.success(res.data?.message || 'Kata sandi berhasil diperbarui.');
      setPwForm({ password_lama: '', password_baru: '', konfirmasi: '' });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui kata sandi.');
    } finally {
      setSavingPw(false);
    }
  };

  const ttlDisplay = user?.tempat_lahir || user?.tanggal_lahir
    ? [user?.tempat_lahir, formatTanggalLahir(user?.tanggal_lahir)].filter(Boolean).join(', ')
    : '';

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow="Akun Peserta / Info Akun"
        title="Info Akun & Pas Foto Formal"
        subtitle="Data diri dan pas foto formal Anda digunakan otomatis untuk pendaftaran TOEFL, Pelatihan, Penerjemahan, dan Kartu Peserta Ujian."
        action={
          !editing ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={handleStartEdit}>
              <Icon name="edit" size={15} /> Edit Info Akun
            </button>
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={handleCancelEdit} disabled={saving}>
              <Icon name="x" size={15} /> Batal Edit
            </button>
          )
        }
      />

      {/* Status kelengkapan: warning selalu tampil jika belum lengkap; banner lengkap hanya tampil sementara setelah simpan */}
      {(!cek.lengkap || showCompleteBanner) && (
        <div
          className={`alert ${cek.lengkap ? 'alert-success' : 'alert-warning'}`}
          role="status"
          style={{ marginBottom: 20, display: 'flex', alignItems: 'flex-start', gap: 12 }}
        >
          <Icon name={cek.lengkap ? 'checkCircle' : 'alert'} size={18} />
          <div>
            <strong>
              {cek.lengkap
                ? 'Info akun Anda sudah lengkap'
                : 'Info akun belum lengkap — lengkapi sebelum mendaftar layanan'}
            </strong>
            <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
              {cek.lengkap
                ? 'Anda dapat langsung mendaftar Tes TOEFL, Kelas Pelatihan, maupun Jasa Penerjemahan tanpa perlu mengisi ulang data diri.'
                : `Yang masih perlu dilengkapi: ${Object.values(cek.errors).join(' · ')}`}
            </p>
          </div>
        </div>
      )}

      <div className="dash-grid cols-2-1" style={{ alignItems: 'start' }}>
        {/* Data Diri: Read-only formal default, Edit saat klik Edit Info Akun */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile"><Icon name="user" /></span>
              <div>
                <h2 className="panel-title">
                  {editing ? 'Edit Data Diri Peserta' : 'Data Diri Peserta'}
                </h2>
                <p className="panel-sub">
                  {user?.email} · {LABEL_TIPE[user?.tipe_pengguna] ?? user?.tipe_pengguna}
                </p>
              </div>
            </div>
          </header>

          {!editing ? (
            <dl style={{ margin: 0, borderTop: '1px solid var(--line)' }}>
              <InfoRow label="Nama Lengkap" value={user?.nama_lengkap} />
              <InfoRow label="Email Akun" value={user?.email} />
              <InfoRow label="NIK (16 digit)" value={user?.nik} />
              <InfoRow label="Jenis Kelamin" value={LABEL_JENIS_KELAMIN[user?.jenis_kelamin] || ''} />
              <InfoRow label="Tempat, Tanggal Lahir" value={ttlDisplay} />
              <InfoRow label="No. HP / WhatsApp" value={user?.no_hp} />
              {civitas ? (
                <>
                  <InfoRow label="NIM / NIDN / NIP" value={user?.nim} />
                  <InfoRow label="Program Studi / Unit Kerja" value={user?.program_studi} />
                </>
              ) : (
                <InfoRow label="Asal Instansi" value={user?.program_studi} />
              )}
              <InfoRow label="Kategori Peserta" value={LABEL_TIPE[user?.tipe_pengguna] ?? user?.tipe_pengguna} />
            </dl>
          ) : (
            <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
            <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
              <div className="field">
                <label className="field-label" htmlFor="ia_nama">Nama Lengkap *</label>
                <input
                  id="ia_nama"
                  className="input input-plain"
                  value={form.nama_lengkap}
                  onChange={handleChange('nama_lengkap')}
                  placeholder="Nama lengkap sesuai KTP / KTM"
                  required
                />
                {errors.nama_lengkap && <p className="field-error">{errors.nama_lengkap}</p>}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ia_nik">NIK (16 digit) *</label>
                <input
                  id="ia_nik"
                  className="input input-plain"
                  value={form.nik}
                  onChange={handleChange('nik')}
                  placeholder="16 digit angka KTP"
                  inputMode="numeric"
                  maxLength={16}
                  required
                />
                {errors.nik && <p className="field-error">{errors.nik}</p>}
              </div>
            </div>

            <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
              <div className="field">
                <label className="field-label" htmlFor="ia_tempat">Tempat Lahir *</label>
                <input
                  id="ia_tempat"
                  className="input input-plain"
                  value={form.tempat_lahir}
                  onChange={handleChange('tempat_lahir')}
                  placeholder="Contoh: Padang"
                  required
                />
                {errors.tempat_lahir && <p className="field-error">{errors.tempat_lahir}</p>}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ia_tgl">Tanggal Lahir *</label>
                <input
                  id="ia_tgl"
                  type="date"
                  className="input input-plain"
                  value={form.tanggal_lahir}
                  onChange={handleChange('tanggal_lahir')}
                  required
                />
                {errors.tanggal_lahir && <p className="field-error">{errors.tanggal_lahir}</p>}
              </div>
            </div>

            <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
              <div className="field">
                <label className="field-label" htmlFor="ia_jk">Jenis Kelamin *</label>
                <select
                  id="ia_jk"
                  className="input input-plain select"
                  value={form.jenis_kelamin}
                  onChange={handleChange('jenis_kelamin')}
                  required
                >
                  <option value="">Pilih jenis kelamin</option>
                  {Object.entries(LABEL_JENIS_KELAMIN).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                {errors.jenis_kelamin && <p className="field-error">{errors.jenis_kelamin}</p>}
              </div>
              <div className="field">
                <label className="field-label" htmlFor="ia_hp">No. HP / WhatsApp *</label>
                <input
                  id="ia_hp"
                  type="tel"
                  className="input input-plain"
                  value={form.no_hp}
                  onChange={handleChange('no_hp')}
                  placeholder="08xxxxxxxxxx"
                  required
                />
                {errors.no_hp && <p className="field-error">{errors.no_hp}</p>}
              </div>
            </div>

            {civitas ? (
              <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
                <div className="field">
                  <label className="field-label" htmlFor="ia_nim">NIM *</label>
                  <input
                    id="ia_nim"
                    className="input input-plain"
                    value={form.nim}
                    onChange={handleChange('nim')}
                    placeholder="Nomor Induk Mahasiswa"
                    required
                  />
                  {errors.nim && <p className="field-error">{errors.nim}</p>}
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="ia_prodi">Program Studi *</label>
                  <input
                    id="ia_prodi"
                    className="input input-plain"
                    value={form.program_studi}
                    onChange={handleChange('program_studi')}
                    placeholder="Contoh: Sistem Informasi"
                    required
                  />
                  {errors.program_studi && <p className="field-error">{errors.program_studi}</p>}
                </div>
              </div>
            ) : (
              <div className="field">
                <label className="field-label" htmlFor="ia_instansi">Asal Instansi (opsional)</label>
                <input
                  id="ia_instansi"
                  className="input input-plain"
                  value={form.program_studi}
                  onChange={handleChange('program_studi')}
                  placeholder="Nama kampus / instansi / perusahaan"
                />
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 6 }}>
              <button type="button" className="btn btn-outline" onClick={handleCancelEdit} disabled={saving}>
                Batal
              </button>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                <Icon name="checkCircle" size={16} /> {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
          )}
        </section>

        {/* Pas Foto Formal */}
        <section className="panel">
          <header className="panel-head">
            <div className="panel-title-wrap">
              <span className="icon-tile icon-tile-accent"><Icon name="user" /></span>
              <div>
                <h2 className="panel-title">Pas Foto Formal *</h2>
                <p className="panel-sub">Untuk kartu ujian TOEFL &amp; profil akun</p>
              </div>
            </div>
          </header>

          <div style={{ display: 'grid', justifyItems: 'center', gap: 14 }}>
            <div
              style={{
                width: 150,
                height: 200,
                borderRadius: 12,
                border: `2px ${fotoUrl ? 'solid var(--brand-200)' : 'dashed var(--line)'}`,
                background: 'var(--brand-50)',
                overflow: 'hidden',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--muted)',
              }}
            >
              {fotoUrl ? (
                <img
                  src={fotoUrl}
                  alt={`Pas foto ${user?.nama_lengkap || 'peserta'}`}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <div style={{ textAlign: 'center', padding: 12 }}>
                  <Icon name="user" size={32} />
                  <p style={{ fontSize: '0.78rem', marginTop: 6 }}>Belum ada pas foto</p>
                </div>
              )}
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadFoto}
              style={{ display: 'none' }}
            />

            {editing ? (
              <>
                <button
                  type="button"
                  className={`btn ${fotoUrl ? 'btn-soft' : 'btn-primary'} btn-sm btn-block`}
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                >
                  <Icon name="upload" size={15} />
                  {uploading ? 'Mengunggah...' : fotoUrl ? 'Ganti Pas Foto Formal' : 'Unggah Pas Foto Formal'}
                </button>
                <p className="field-hint" style={{ margin: 0, textAlign: 'center' }}>
                  Gunakan pas foto formal (rasio 3×4, wajah jelas, latar rapi). Format JPG, PNG, atau WebP maksimal 2 MB.
                </p>
              </>
            ) : (
              <p className="field-hint" style={{ margin: 0, textAlign: 'center' }}>
                {fotoUrl
                  ? 'Pas foto formal aktif untuk profil akun & Kartu Peserta Ujian. Klik Edit untuk mengganti.'
                  : 'Belum ada pas foto formal. Klik tombol Edit Info Akun untuk mengunggah.'}
              </p>
            )}
          </div>
        </section>
      </div>

      <section className="panel" style={{ padding: 22, marginTop: 18 }}>
        <header className="panel-head" style={{ marginBottom: 12 }}>
          <div>
            <h2 className="panel-title">Keamanan Kata Sandi</h2>
            <p className="panel-sub">Gunakan kata sandi minimal 8 karakter untuk menjaga keamanan akun Anda.</p>
          </div>
        </header>

        <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: 14 }}>
          <div className="form-grid">
            <div className="field field-full">
              <label className="field-label" htmlFor="mhs-pw-lama">Kata sandi saat ini</label>
              <input
                id="mhs-pw-lama"
                type="password"
                className="input input-plain"
                value={pwForm.password_lama}
                onChange={(e) => setPwForm((p) => ({ ...p, password_lama: e.target.value }))}
                placeholder="Masukkan kata sandi saat ini"
                autoComplete="current-password"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="mhs-pw-baru">Kata sandi baru</label>
              <input
                id="mhs-pw-baru"
                type="password"
                className="input input-plain"
                value={pwForm.password_baru}
                onChange={(e) => setPwForm((p) => ({ ...p, password_baru: e.target.value }))}
                placeholder="Minimal 8 karakter"
                autoComplete="new-password"
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="mhs-pw-konfirmasi">Konfirmasi kata sandi baru</label>
              <input
                id="mhs-pw-konfirmasi"
                type="password"
                className="input input-plain"
                value={pwForm.konfirmasi}
                onChange={(e) => setPwForm((p) => ({ ...p, konfirmasi: e.target.value }))}
                placeholder="Ulangi kata sandi baru"
                autoComplete="new-password"
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 6 }}>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={savingPw}
            >
              <Icon name="check" size={14} /> {savingPw ? 'Memperbarui...' : 'Perbarui Kata Sandi'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default InfoAkunPage;
