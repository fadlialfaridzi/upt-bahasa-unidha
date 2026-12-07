import { Link } from 'react-router-dom';
import Icon from '../ui/Icon.jsx';
import { cekProfilPeserta } from '../../utils/profil.js';

/**
 * Kartu gerbang jika peserta belum melengkapi Info Akun (data diri + pas foto formal).
 * Dipakai di halaman pendaftaran TOEFL, Pelatihan, dan Penerjemahan.
 */
function ProfilBelumLengkapGate({ user, namaLayanan = 'layanan ini' }) {
  const { errors } = cekProfilPeserta(user);
  const daftarKurang = Object.values(errors);

  return (
    <section className="panel" style={{ maxWidth: 680, margin: '12px auto', textAlign: 'center', padding: '36px 28px' }}>
      <div style={{ display: 'grid', justifyItems: 'center', gap: 12 }}>
        <span className="icon-tile icon-tile-accent" style={{ width: 52, height: 52 }}>
          <Icon name="user" size={24} />
        </span>
        <h2 style={{ margin: 0, fontSize: '1.2rem' }}>Lengkapi Info Akun Terlebih Dahulu</h2>
        <p style={{ margin: 0, color: 'var(--muted)', maxWidth: 520, lineHeight: 1.6 }}>
          Sebelum mendaftar <strong>{namaLayanan}</strong>, Anda wajib melengkapi data diri dan mengunggah{' '}
          <strong>pas foto formal</strong> di halaman Info Akun. Data tersebut cukup diisi sekali dan otomatis
          digunakan untuk seluruh layanan serta Kartu Peserta Ujian.
        </p>
        {daftarKurang.length > 0 && (
          <div
            style={{
              width: '100%',
              maxWidth: 480,
              textAlign: 'left',
              background: 'var(--yellow-50)',
              border: '1px solid #f0dc8a',
              borderRadius: 10,
              padding: '12px 16px',
              fontSize: '0.84rem',
              color: 'var(--ink-2)',
            }}
          >
            <strong style={{ display: 'block', marginBottom: 6, color: 'var(--yellow-ink)' }}>
              Data yang masih perlu dilengkapi:
            </strong>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 4 }}>
              {daftarKurang.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          </div>
        )}
        <Link to="/dashboard/mahasiswa/akun" className="btn btn-primary" style={{ marginTop: 6 }}>
          <Icon name="user" size={16} /> Lengkapi Info Akun Sekarang
        </Link>
      </div>
    </section>
  );
}

export default ProfilBelumLengkapGate;
