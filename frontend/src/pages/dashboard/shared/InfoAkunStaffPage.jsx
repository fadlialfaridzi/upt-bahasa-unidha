import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { PageHeader } from '../../../components/dashboard/Widgets.jsx';
import { getFotoProfilUrl } from '../../../utils/profil.js';

const ROLE_META = {
  super_admin: {
    eyebrow: 'Kepala UPT / Pengaturan',
    badge: 'Kepala UPT Bahasa',
    jabatan: 'Kepala UPT Bahasa (Super Admin)',
    unit: 'UPT Bahasa Universitas Dharma Andalas',
  },
  staf_upt: {
    eyebrow: 'Admin UPT / Pengaturan',
    badge: 'Admin UPT',
    jabatan: 'Staf Administrasi UPT Bahasa',
    unit: 'UPT Bahasa Universitas Dharma Andalas',
  },
  pengajar: {
    eyebrow: 'Dosen / Pengaturan',
    badge: 'Dosen / Pengajar',
    jabatan: 'Dosen / Instruktur UPT Bahasa',
    unit: 'UPT Bahasa Universitas Dharma Andalas',
  },
};

const LABEL_JK = { L: 'Laki-laki', P: 'Perempuan' };

const initialsOf = (name = '') => (
  name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?'
);

const formatTanggal = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(d);
};

function InfoRow({ label, value }) {
  const kosong = !value || String(value).trim() === '';
  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'minmax(150px, 210px) minmax(0, 1fr)',
      alignItems: 'baseline',
      gap: 16,
      padding: '11px 2px',
      borderBottom: '1px solid var(--line)',
    }}>
      <dt style={{ fontSize: '0.85rem', color: 'var(--muted)', fontWeight: 500, margin: 0 }}>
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

export default function InfoAkunStaffPage() {
  const { user, setUser, refreshUser } = useAuth();
  const fileRef = useRef(null);
  const role = user?.role || 'staf_upt';
  const isDosen = role === 'pengajar';
  const meta = ROLE_META[role] || ROLE_META.staf_upt;

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({
    nama_lengkap: '',
    no_hp: '',
    jenis_kelamin: '',
    nim: '',
    program_studi: '',
  });

  const [pwForm, setPwForm] = useState({
    password_lama: '',
    password_baru: '',
    konfirmasi: '',
  });
  const [savingPw, setSavingPw] = useState(false);

  const syncForm = (u) => {
    if (!u) return;
    setForm({
      nama_lengkap: u.nama_lengkap ?? '',
      no_hp: u.no_hp ?? '',
      jenis_kelamin: u.jenis_kelamin ?? '',
      nim: u.nim ?? '',
      program_studi: u.program_studi ?? '',
    });
  };

  useEffect(() => {
    refreshUser().catch(() => {});
  }, [refreshUser]);

  useEffect(() => {
    syncForm(user);
  }, [user]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const nama = form.nama_lengkap.trim();
    if (nama.length < 3) {
      toast.warn('Nama lengkap minimal 3 karakter.');
      return;
    }
    if (form.no_hp.trim() && !/^[0-9+\s-]{8,25}$/.test(form.no_hp.trim())) {
      toast.warn('Nomor HP / WhatsApp tidak valid.');
      return;
    }

    const payload = {
      nama_lengkap: nama,
      no_hp: form.no_hp.trim() || '',
      jenis_kelamin: form.jenis_kelamin || '',
      ...(isDosen ? {
        nim: form.nim.trim() || '',
        program_studi: form.program_studi.trim() || '',
      } : {}),
    };

    setSaving(true);
    try {
      const res = await api.put('/auth/profile', payload);
      setUser(res.data.data);
      toast.success('Informasi akun berhasil diperbarui.');
      setEditing(false);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memperbarui informasi akun.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Foto profil harus berupa file JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error('Ukuran foto profil maksimal 2 MB.');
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
      toast.success('Foto profil berhasil diperbarui.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal mengunggah foto profil.');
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

  const fotoUrl = getFotoProfilUrl(user?.foto_profil);
  const roleEkstraLabel = user?.role_ekstra === 'pengajar'
    ? 'Dosen / Pengajar'
    : user?.role_ekstra === 'staf_upt'
      ? 'Admin UPT'
      : null;

  return (
    <div style={{ paddingBottom: 72 }}>
      <PageHeader
        eyebrow={meta.eyebrow}
        title="Info Akun"
        subtitle="Kelola informasi profil, foto akun, dan keamanan kata sandi Anda."
        action={
          !editing && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => { syncForm(user); setEditing(true); }}
            >
              <Icon name="pencil" size={15} /> Edit Profil
            </button>
          )
        }
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 320px) minmax(0, 1fr)', gap: 20, alignItems: 'start' }}>
        {/* Kolom Kiri: Kartu Ringkasan Akun & Foto Profil */}
        <section className="panel" style={{ padding: 22 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
            {fotoUrl ? (
              <img
                src={fotoUrl}
                alt={user?.nama_lengkap || 'Foto profil'}
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  border: '2px solid var(--brand-100)',
                }}
              />
            ) : (
              <div
                aria-hidden="true"
                style={{
                  width: 96,
                  height: 96,
                  borderRadius: '50%',
                  background: 'var(--brand-50)',
                  color: 'var(--brand-700)',
                  fontWeight: 700,
                  fontSize: '1.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: '2px solid var(--brand-100)',
                }}
              >
                {initialsOf(user?.nama_lengkap)}
              </div>
            )}

            <div>
              <h2 style={{ fontSize: '1.08rem', margin: '0 0 4px', color: 'var(--ink)' }}>
                {user?.nama_lengkap || '—'}
              </h2>
              <p className="cell-sub" style={{ margin: 0 }}>{user?.email || '—'}</p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              <span className="badge badge-success">{meta.badge}</span>
              {roleEkstraLabel && (
                <span className="badge badge-brand">+ {roleEkstraLabel}</span>
              )}
            </div>

            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleUploadFoto}
              style={{ display: 'none' }}
            />
            <button
              type="button"
              className="btn btn-outline btn-sm"
              style={{ width: '100%', justifyContent: 'center', marginTop: 4 }}
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
            >
              <Icon name="upload" size={14} /> {uploading ? 'Mengunggah...' : 'Ubah Foto Profil'}
            </button>
            <p className="field-hint" style={{ margin: 0 }}>JPG, PNG, atau WebP · Maksimal 2 MB</p>
          </div>

          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--line)', display: 'grid', gap: 8, fontSize: '0.84rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--muted)' }}>Status akun</span>
              <strong style={{ color: 'var(--brand-700)' }}>Aktif</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span style={{ color: 'var(--muted)' }}>Terdaftar sejak</span>
              <span>{formatTanggal(user?.created_at)}</span>
            </div>
          </div>
        </section>

        {/* Kolom Kanan: Detail Profil + Keamanan Kata Sandi */}
        <div style={{ display: 'grid', gap: 18 }}>
          <section className="panel" style={{ padding: 22 }}>
            <header className="panel-head" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title">Informasi Profil</h2>
                <p className="panel-sub">
                  {isDosen
                    ? 'Data identitas dosen yang tampil pada kelas pelatihan, jadwal kegiatan, dan pengawasan TOEFL.'
                    : 'Data identitas pengelola sistem UPT Bahasa Universitas Dharma Andalas.'}
                </p>
              </div>
            </header>

            {editing ? (
              <form onSubmit={handleSaveProfile} style={{ display: 'grid', gap: 14 }}>
                <div className="form-grid">
                  <div className="field field-full">
                    <label className="field-label" htmlFor="staff-nama">Nama lengkap &amp; gelar</label>
                    <input
                      id="staff-nama"
                      className="input input-plain"
                      value={form.nama_lengkap}
                      onChange={(e) => setForm((p) => ({ ...p, nama_lengkap: e.target.value }))}
                      placeholder="Contoh: Dr. Rizki Pratama, M.Pd."
                      required
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="staff-hp">No. HP / WhatsApp</label>
                    <input
                      id="staff-hp"
                      className="input input-plain"
                      value={form.no_hp}
                      onChange={(e) => setForm((p) => ({ ...p, no_hp: e.target.value }))}
                      placeholder="08xxxxxxxxxx"
                    />
                  </div>

                  <div className="field">
                    <label className="field-label" htmlFor="staff-jk">Jenis kelamin</label>
                    <select
                      id="staff-jk"
                      className="input input-plain select"
                      value={form.jenis_kelamin}
                      onChange={(e) => setForm((p) => ({ ...p, jenis_kelamin: e.target.value }))}
                    >
                      <option value="">— Pilih —</option>
                      <option value="L">Laki-laki</option>
                      <option value="P">Perempuan</option>
                    </select>
                  </div>

                  {isDosen && (
                    <>
                      <div className="field">
                        <label className="field-label" htmlFor="staff-nidn">NIDN / NIP</label>
                        <input
                          id="staff-nidn"
                          className="input input-plain"
                          value={form.nim}
                          onChange={(e) => setForm((p) => ({ ...p, nim: e.target.value }))}
                          placeholder="Opsional"
                        />
                      </div>

                      <div className="field">
                        <label className="field-label" htmlFor="staff-prodi">Program Studi / Homebase</label>
                        <input
                          id="staff-prodi"
                          className="input input-plain"
                          value={form.program_studi}
                          onChange={(e) => setForm((p) => ({ ...p, program_studi: e.target.value }))}
                          placeholder="Contoh: Sastra Inggris"
                        />
                      </div>
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10, borderTop: '1px solid var(--line)' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => { syncForm(user); setEditing(false); }}
                    disabled={saving}
                  >
                    Batal
                  </button>
                  <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
                    <Icon name="check" size={15} /> {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            ) : (
              <dl style={{ margin: 0 }}>
                <InfoRow label="Nama lengkap" value={user?.nama_lengkap} />
                <InfoRow label="Email akun" value={user?.email} />
                <InfoRow label="Jabatan / peran" value={meta.jabatan} />
                <InfoRow label="Unit kerja" value={meta.unit} />
                {isDosen && (
                  <>
                    <InfoRow label="NIDN / NIP" value={user?.nim} />
                    <InfoRow label="Program studi / homebase" value={user?.program_studi} />
                  </>
                )}
                <InfoRow label="No. HP / WhatsApp" value={user?.no_hp} />
                <InfoRow label="Jenis kelamin" value={LABEL_JK[user?.jenis_kelamin] || ''} />
              </dl>
            )}
          </section>

          <section className="panel" style={{ padding: 22 }}>
            <header className="panel-head" style={{ marginBottom: 12 }}>
              <div>
                <h2 className="panel-title">Keamanan Kata Sandi</h2>
                <p className="panel-sub">Gunakan kata sandi minimal 8 karakter untuk menjaga keamanan akses sistem.</p>
              </div>
            </header>

            <form onSubmit={handleChangePassword} style={{ display: 'grid', gap: 14 }}>
              <div className="form-grid">
                <div className="field field-full">
                  <label className="field-label" htmlFor="pw-lama">Kata sandi saat ini</label>
                  <input
                    id="pw-lama"
                    type="password"
                    className="input input-plain"
                    value={pwForm.password_lama}
                    onChange={(e) => setPwForm((p) => ({ ...p, password_lama: e.target.value }))}
                    placeholder="Masukkan kata sandi saat ini"
                    autoComplete="current-password"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="pw-baru">Kata sandi baru</label>
                  <input
                    id="pw-baru"
                    type="password"
                    className="input input-plain"
                    value={pwForm.password_baru}
                    onChange={(e) => setPwForm((p) => ({ ...p, password_baru: e.target.value }))}
                    placeholder="Minimal 8 karakter"
                    autoComplete="new-password"
                  />
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="pw-konfirmasi">Konfirmasi kata sandi baru</label>
                  <input
                    id="pw-konfirmasi"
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
      </div>
    </div>
  );
}
