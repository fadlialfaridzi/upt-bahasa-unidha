import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { JENIS_PELATIHAN, TIPE_KELAS, formatRupiah, formatTanggal } from '../../config/pelatihan.js';

function PelatihanPage() {
  const [pelatihanList, setPelatihanList] = useState([]);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    api.get('/pelatihan')
      .then((res) => setPelatihanList(res.data.data || []))
      .catch(() => toast.error('Gagal memuat data pelatihan'))
      .finally(() => setLoading(false));
  }, []);

  const handleDaftar = () => {
    if (!user) {
      navigate('/login');
      return;
    }
    navigate('/dashboard/mahasiswa/pelatihan');
  };

  return (
    <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '3rem 2rem' }}>
      <h1 style={{ color: '#1e3a5f', marginBottom: '0.5rem' }}>Kelas Pelatihan Bahasa</h1>
      <p style={{ color: '#64748b', marginBottom: '2rem' }}>Program pelatihan intensif & reguler untuk meningkatkan kemampuan bahasa Anda.</p>

      {loading ? (
        <p>Memuat data pelatihan...</p>
      ) : pelatihanList.length === 0 ? (
        <p style={{ color: '#64748b' }}>Belum ada program pelatihan yang tersedia.</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.5rem' }}>
          {pelatihanList.map((p) => {
            const penuh = p.sisa_kuota <= 0;
            const tidakDibuka = p.status !== 'dibuka';
            const disabled = p.sudah_terdaftar || penuh || tidakDibuka;
            const labelBtn = p.sudah_terdaftar
              ? 'Terdaftar'
              : tidakDibuka
                ? 'Sedang Berjalan'
                : penuh
                  ? 'Penuh'
                  : 'Daftar';

            return (
              <div key={p.id_kelas} style={{ background: 'white', borderRadius: '10px', padding: '1.5rem', boxShadow: '0 2px 10px rgba(0,0,0,0.07)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e3a5f', background: '#e2e8f0', padding: '0.2rem 0.6rem', borderRadius: '999px' }}>
                    {JENIS_PELATIHAN[p.jenis_pelatihan] || p.jenis_pelatihan}
                  </span>
                  <span style={{ fontSize: '0.75rem', color: '#475569' }}>
                    {TIPE_KELAS[p.tipe_kelas] || p.tipe_kelas}
                  </span>
                </div>
                <h3 style={{ color: '#1e3a5f', marginBottom: '0.75rem' }}>{p.nama_kelas}</h3>
                <p style={{ fontSize: '0.85rem', color: '#475569' }}>
                  📅 Mulai: {p.tanggal_mulai ? formatTanggal(p.tanggal_mulai) : 'Belum ditentukan'} ({p.jumlah_pertemuan} pertemuan)
                </p>
                {p.jam_sesi && <p style={{ fontSize: '0.85rem', color: '#475569' }}>⏰ {p.jam_sesi} WIB</p>}
                {p.pengajar?.length > 0 && (
                  <p style={{ fontSize: '0.85rem', color: '#475569', marginBottom: '1rem' }}>👨‍🏫 {p.pengajar.join(', ')}</p>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem' }}>
                  <div>
                    <p style={{ fontWeight: 'bold', color: '#1e3a5f' }}>{formatRupiah(p.tarif)}</p>
                    <p style={{ fontSize: '0.8rem', color: penuh ? '#ef4444' : '#22c55e' }}>
                      Sisa: {p.sisa_kuota}/{p.kuota_maks}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleDaftar}
                    disabled={disabled}
                    style={{
                      background: disabled ? '#94a3b8' : '#1e3a5f',
                      color: 'white', padding: '0.5rem 1.2rem', borderRadius: '6px', border: 'none', fontSize: '0.9rem',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {labelBtn}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default PelatihanPage;
