import { useCallback, useEffect, useState } from 'react';
import api from '../../../services/api.js';
import Modal from '../../../components/ui/Modal.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { LABEL_JENIS_KELAMIN } from '../../../utils/dataDiriToefl.js';
import { getFotoProfilUrl } from '../../../utils/profil.js';

export const kategoriPeserta = (tipePengguna) => (tipePengguna === 'umum'
  ? { label: 'Umum', badge: 'badge-muted' }
  : { label: 'Civitas', badge: 'badge-accent' });

const formatTanggalLahir = (value) => new Intl.DateTimeFormat('id-ID', {
  day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(new Date(value));

function DetailPesertaToeflModal({ pendaftaran, onClose }) {
  const [data, setData] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const load = useCallback(async () => {
    setErrorMessage('');
    try {
      const response = await api.get(`/toefl/pendaftaran/${pendaftaran.id_pendaftaran}/data-peserta`);
      setData(response.data.data);
    } catch (error) {
      setErrorMessage(error.response?.data?.message || 'Gagal memuat data peserta.');
    }
  }, [pendaftaran.id_pendaftaran]);

  useEffect(() => {
    load();
  }, [load]);

  const umum = data?.tipe_pengguna === 'umum';
  const baris = data ? [
    ['Jenis peserta', kategoriPeserta(data.tipe_pengguna).label],
    ['Nama lengkap', data.nama_lengkap],
    ['NIK', data.nik],
    ['Tempat lahir', data.tempat_lahir],
    ['Tanggal lahir', data.tanggal_lahir && formatTanggalLahir(data.tanggal_lahir)],
    ['Jenis kelamin', LABEL_JENIS_KELAMIN[data.jenis_kelamin]],
    ['Nomor WhatsApp', data.no_hp],
    ['Email', data.email],
    ...(umum
      ? [['Asal instansi', data.program_studi]]
      : [['NIM / NIDN / NIP', data.nim], ['Program studi / unit kerja', data.program_studi]]),
  ] : [];

  return (
    <Modal
      title="Detail peserta"
      subtitle={pendaftaran.pengguna?.nama_lengkap || 'Peserta TOEFL'}
      onClose={onClose}
      size="lg"
    >
      {errorMessage ? (
        <div className="table-message" role="alert">
          <p>{errorMessage}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      ) : !data ? (
        <p className="table-message">Memuat data peserta...</p>
      ) : (
        <div style={{ display: 'flex', gap: 22, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            {getFotoProfilUrl(data.foto_profil) ? (
              <img
                src={getFotoProfilUrl(data.foto_profil)}
                alt={`Pas foto ${data.nama_lengkap}`}
                style={{
                  width: 112,
                  height: 148,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '1.5px solid var(--line)',
                  background: '#f8faf9',
                }}
              />
            ) : (
              <div style={{
                width: 112,
                height: 148,
                borderRadius: 10,
                border: '1.5px dashed #b9ccc8',
                background: '#f7faf9',
                color: 'var(--muted)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                textAlign: 'center',
                padding: 10,
                gap: 6,
                fontSize: '0.75rem',
              }}>
                <Icon name="user" size={26} />
                <span>Belum ada pas foto</span>
              </div>
            )}
            <span style={{ fontSize: '0.74rem', color: 'var(--muted)' }}>Pas Foto 3×4</span>
          </div>

          <dl className="preview-list" style={{ flex: 1, minWidth: 240, margin: 0 }}>
            {baris.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || 'Belum diisi'}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </Modal>
  );
}

export default DetailPesertaToeflModal;
