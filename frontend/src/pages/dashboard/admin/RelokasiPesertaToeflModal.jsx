import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Modal from '../../../components/ui/Modal.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { EmptyState } from '../../../components/dashboard/Widgets.jsx';

const STATUS_PENDAFTARAN = {
  terverifikasi: { label: 'Terverifikasi', badge: 'badge-success' },
  menunggu_pembayaran: { label: 'Menunggu pembayaran', badge: 'badge-warning' },
};

const formatTanggal = (value) => {
  if (!value) return 'Tanggal belum ditetapkan';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value));
};

const formatJam = (value) => {
  if (!value) return 'Waktu belum ditetapkan';
  return new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(new Date(value));
};

export default function RelokasiPesertaToeflModal({ sesi, onClose, onRelocated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [dipilih, setDipilih] = useState([]);
  const [idTujuan, setIdTujuan] = useState('');
  const [alasan, setAlasan] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const response = await api.get(`/toefl/sesi/${sesi.id_sesi}/relokasi`);
      const result = response.data.data;
      setData(result);
      setDipilih([]);
      setIdTujuan(result.sesi_tujuan.length === 1 ? String(result.sesi_tujuan[0].id_sesi) : '');
    } catch (error) {
      setErrorMessage(error.response?.data?.message || 'Gagal memuat data relokasi peserta TOEFL.');
    } finally {
      setLoading(false);
    }
  }, [sesi.id_sesi]);

  useEffect(() => {
    load();
  }, [load]);

  const sesiTujuan = useMemo(
    () => data?.sesi_tujuan.find((item) => String(item.id_sesi) === String(idTujuan)) ?? null,
    [data, idTujuan]
  );
  const kuotaKurang = sesiTujuan && dipilih.length > sesiTujuan.sisa_kuota;
  const belumLunasKeSesiDitutup = Boolean(sesiTujuan?.pendaftaran_ditutup)
    && (data?.peserta ?? []).some((item) => dipilih.includes(item.id_pendaftaran) && item.status !== 'terverifikasi');
  const semuaBisaDipilih = (data?.peserta ?? []).filter((item) => item.dapat_direlokasi);
  const semuaDipilih = semuaBisaDipilih.length > 0 && dipilih.length === semuaBisaDipilih.length;

  const togglePilih = (id) => {
    setDipilih((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  };

  const toggleSemua = () => {
    setDipilih(semuaDipilih ? [] : semuaBisaDipilih.map((item) => item.id_pendaftaran));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!idTujuan) {
      toast.warning('Pilih sesi tujuan');
      return;
    }
    if (!dipilih.length) {
      toast.warning('Pilih minimal satu peserta');
      return;
    }
    if (kuotaKurang) {
      toast.error(`Sisa kuota sesi ${sesiTujuan.nama_sesi} hanya ${sesiTujuan.sisa_kuota} peserta`);
      return;
    }
    if (belumLunasKeSesiDitutup) {
      toast.error('Hanya peserta yang sudah lunas yang dapat dipindahkan ke sesi dengan pendaftaran ditutup');
      return;
    }
    if (alasan.trim().length < 5) {
      toast.warning('Alasan relokasi minimal 5 karakter');
      return;
    }

    setSaving(true);
    try {
      const response = await api.post(`/toefl/sesi/${sesi.id_sesi}/relokasi`, {
        id_sesi_tujuan: Number(idTujuan),
        id_pendaftaran: dipilih,
        alasan: alasan.trim(),
      });
      toast.success(response.data.message);
      onRelocated();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal merelokasi peserta TOEFL.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Relokasi peserta TOEFL"
      subtitle={sesi.nama_sesi}
      onClose={onClose}
      busy={saving}
      size="lg"
      footer={(
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Batal</button>
          <button
            type="submit"
            form="relokasi-toefl-form"
            className="btn btn-primary"
            disabled={saving || loading || !idTujuan || !dipilih.length || kuotaKurang || belumLunasKeSesiDitutup || alasan.trim().length < 5}
          >
            <Icon name="switch" size={16} />
            {saving ? 'Memindahkan...' : `Pindahkan ${dipilih.length} peserta`}
          </button>
        </>
      )}
    >
      {loading ? (
        <p className="table-message">Memuat daftar peserta dan sesi tujuan...</p>
      ) : errorMessage ? (
        <div className="table-message" role="alert">
          <p>{errorMessage}</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      ) : !data || data.peserta.length === 0 ? (
        <EmptyState
          icon="users"
          title="Tidak ada pendaftar aktif"
          text="Sesi ini tidak memiliki peserta aktif yang dapat direlokasi."
        />
      ) : (
        <form id="relokasi-toefl-form" className="toefl-relokasi-form" onSubmit={handleSubmit}>
          <div className="notice" role="note" style={{ marginBottom: 0 }}>
            <Icon name="alert" size={18} />
            <p>
              Relokasi dilakukan langsung oleh admin. Tagihan peserta tidak berubah.
              Peserta yang sudah presensi atau masih memiliki pengajuan pindah jadwal menunggu keputusan tidak dapat dipindahkan dari sini.
            </p>
          </div>

          <div className="field">
            <span className="field-label">Pilih sesi tujuan</span>
            {data.sesi_tujuan.length === 0 ? (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                <Icon name="alert" size={18} />
                <div>
                  <strong>Belum ada sesi tujuan yang tersedia</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    Sesi tujuan harus masih menerima peserta, belum dimulai, dan memiliki kuota.
                  </p>
                </div>
              </div>
            ) : (
              <select
                className="input input-plain select"
                value={idTujuan}
                onChange={(event) => setIdTujuan(event.target.value)}
                disabled={saving}
              >
                <option value="">Pilih sesi tujuan...</option>
                {data.sesi_tujuan.map((item) => (
                  <option key={item.id_sesi} value={item.id_sesi}>
                    {item.nama_sesi} · {formatTanggal(item.tanggal)} {formatJam(item.jam_mulai)} · Sisa {item.sisa_kuota} kursi{item.pendaftaran_ditutup ? ' · Pendaftaran ditutup' : ''}
                  </option>
                ))}
              </select>
            )}
            {kuotaKurang && (
              <span className="field-error">
                Kuota sesi {sesiTujuan.nama_sesi} hanya tersisa {sesiTujuan.sisa_kuota} kursi, sedangkan Anda memilih {dipilih.length} peserta.
              </span>
            )}
            {belumLunasKeSesiDitutup && (
              <span className="field-error">
                Pendaftaran sesi {sesiTujuan.nama_sesi} sudah ditutup. Hapus centang peserta yang belum lunas.
              </span>
            )}
          </div>

          <div>
            <div className="toefl-relokasi-list-head">
              <span className="field-label" style={{ margin: 0 }}>
                Peserta dipilih ({dipilih.length} / {semuaBisaDipilih.length} dapat dipindahkan)
              </span>
              {semuaBisaDipilih.length > 0 && (
                <button
                  type="button"
                  className="link-btn"
                  aria-label={semuaDipilih ? 'Batal pilih semua peserta yang dapat dipindahkan' : 'Pilih semua peserta yang dapat dipindahkan'}
                  onClick={toggleSemua}
                  disabled={saving}
                >
                  {semuaDipilih ? 'Batal pilih semua' : 'Pilih semua'}
                </button>
              )}
            </div>
            <ul className="hapus-list toefl-relokasi-list">
              {data.peserta.map((peserta) => {
                const status = STATUS_PENDAFTARAN[peserta.status] || { label: peserta.status, badge: 'badge-muted' };
                return (
                  <li key={peserta.id_pendaftaran}>
                    <label className="toefl-relokasi-participant">
                      <input
                        type="checkbox"
                        checked={dipilih.includes(peserta.id_pendaftaran)}
                        disabled={!peserta.dapat_direlokasi || saving}
                        onChange={() => togglePilih(peserta.id_pendaftaran)}
                      />
                      <span className="toefl-relokasi-participant-info">
                        <strong>{peserta.nama_lengkap}</strong>
                        <span className="cell-sub">
                          {[peserta.nim, peserta.program_studi].filter(Boolean).join(' · ') || 'Peserta umum'}
                          {peserta.tagihan ? ` · ${peserta.tagihan.kode_tagihan}` : ''}
                        </span>
                        {peserta.alasan_tidak_dapat_direlokasi && (
                          <span className="field-hint">{peserta.alasan_tidak_dapat_direlokasi}</span>
                        )}
                      </span>
                    </label>
                    <span className={`badge ${status.badge}`}>{status.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <label className="field">
            <span className="field-label">Alasan relokasi</span>
            <textarea
              className="input input-plain"
              value={alasan}
              onChange={(event) => setAlasan(event.target.value)}
              minLength={5}
              maxLength={500}
              rows={3}
              required
              disabled={saving}
              placeholder="Contoh: penyesuaian jadwal ujian."
            />
            <span className="field-hint">{alasan.trim().length}/500 karakter (minimal 5)</span>
          </label>
        </form>
      )}
    </Modal>
  );
}
