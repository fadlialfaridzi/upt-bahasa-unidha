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
        <form id="relokasi-toefl-form" className="toefl-relokasi-form" onSubmit={handleSubmit} style={{ display: 'grid', gap: 16 }}>
          <div
            role="note"
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              padding: '12px 14px',
              borderRadius: 10,
              background: '#fef9e7',
              border: '1px solid #f0dc96',
              color: '#715308',
              fontSize: '0.84rem',
              lineHeight: 1.45,
            }}
          >
            <Icon name="alert" size={17} />
            <p style={{ margin: 0 }}>
              Relokasi dilakukan langsung oleh admin dan <strong>tagihan peserta tidak berubah</strong>.
              Peserta yang sudah presensi atau masih memiliki pengajuan pindah jadwal menunggu keputusan tidak dapat dipindahkan.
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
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
            <ul
              style={{
                listStyle: 'none',
                margin: 0,
                padding: 0,
                border: '1px solid var(--line)',
                borderRadius: 10,
                maxHeight: 240,
                overflowY: 'auto',
                background: '#fff',
              }}
            >
              {data.peserta.map((peserta, idx) => {
                const status = STATUS_PENDAFTARAN[peserta.status] || { label: peserta.status, badge: 'badge-muted' };
                const checked = dipilih.includes(peserta.id_pendaftaran);
                const terkunci = !peserta.dapat_direlokasi;
                return (
                  <li
                    key={peserta.id_pendaftaran}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 12,
                      padding: '12px 14px',
                      borderBottom: idx === data.peserta.length - 1 ? 0 : '1px solid var(--line)',
                      background: checked ? '#f2f8f6' : terkunci ? '#fafbfa' : '#fff',
                    }}
                  >
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 12,
                        flex: 1,
                        cursor: terkunci ? 'not-allowed' : 'pointer',
                        margin: 0,
                      }}
                    >
                      <input
                        type="checkbox"
                        style={{ marginTop: 3, width: 16, height: 16, flexShrink: 0 }}
                        checked={checked}
                        disabled={terkunci || saving}
                        onChange={() => togglePilih(peserta.id_pendaftaran)}
                      />
                      <span style={{ display: 'grid', gap: 2 }}>
                        <strong style={{ fontSize: '0.9rem', color: terkunci ? 'var(--muted)' : 'var(--ink)' }}>
                          {peserta.nama_lengkap}
                        </strong>
                        <span className="cell-sub">
                          {[peserta.nim, peserta.program_studi].filter(Boolean).join(' · ') || 'Peserta umum'}
                          {peserta.tagihan ? ` · ${peserta.tagihan.kode_tagihan}` : ''}
                        </span>
                        {peserta.alasan_tidak_dapat_direlokasi && (
                          <span style={{ fontSize: '0.78rem', color: '#b45309', marginTop: 2 }}>
                            {peserta.alasan_tidak_dapat_direlokasi}
                          </span>
                        )}
                      </span>
                    </label>
                    <span className={`badge ${status.badge}`} style={{ flexShrink: 0 }}>{status.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="field">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <label className="field-label" htmlFor="relokasi-alasan" style={{ margin: 0 }}>Alasan relokasi</label>
              <span style={{ fontSize: '0.76rem', color: 'var(--muted)' }}>
                {alasan.trim().length}/500 karakter (minimal 5)
              </span>
            </div>
            <textarea
              id="relokasi-alasan"
              className="input input-plain"
              style={{ fontFamily: 'inherit', minHeight: 92, resize: 'vertical', lineHeight: 1.5 }}
              value={alasan}
              onChange={(event) => setAlasan(event.target.value)}
              minLength={5}
              maxLength={500}
              rows={3}
              required
              disabled={saving}
              placeholder="Contoh: penyesuaian jadwal ujian karena ruang digunakan."
            />
          </div>
        </form>
      )}
    </Modal>
  );
}
