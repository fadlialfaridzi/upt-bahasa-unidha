import { useCallback, useEffect, useState } from 'react';
import api from '../../../services/api.js';
import Modal from '../../../components/ui/Modal.jsx';
import { LABEL_JENIS_KELAMIN } from '../../../utils/dataDiriToefl.js';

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
    >
      {errorMessage ? (
        <div className="table-message" role="alert">
          <p>{errorMessage}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      ) : !data ? (
        <p className="table-message">Memuat data peserta...</p>
      ) : (
        <dl className="preview-list">
          {baris.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value || 'Belum diisi'}</dd>
            </div>
          ))}
        </dl>
      )}
    </Modal>
  );
}

export default DetailPesertaToeflModal;
