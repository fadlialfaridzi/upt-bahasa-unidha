import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Modal from '../../../components/ui/Modal.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { EmptyState } from '../../../components/dashboard/Widgets.jsx';
import { JENIS_PELATIHAN, STATUS_KELAS, TIPE_KELAS, formatRupiah, formatTanggal } from '../../../config/pelatihan.js';

const BADGE_PENDAFTARAN = {
  terverifikasi: { label: 'Terverifikasi', badge: 'badge-success' },
  menunggu_pembayaran: { label: 'Menunggu bayar', badge: 'badge-warning' },
};

export default function RelokasiPesertaModal({ kelas, onClose, onRelocated }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gagal, setGagal] = useState(false);
  const [dipilih, setDipilih] = useState([]);
  const [idTujuan, setIdTujuan] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setGagal(false);
    try {
      const res = await api.get(`/kelas/${kelas.id_kelas}/peserta`);
      const d = res.data.data;
      setData(d);
      const bisaPindah = d.peserta.filter((p) => p.jumlah_presensi === 0).map((p) => p.id_pendaftaran);
      setDipilih(bisaPindah);
      if (d.kelas_tujuan.length === 1) {
        setIdTujuan(String(d.kelas_tujuan[0].id_kelas));
      }
    } catch {
      setGagal(true);
    } finally {
      setLoading(false);
    }
  }, [kelas.id_kelas]);

  useEffect(() => {
    load();
  }, [load]);

  const bisaPindahIds = useMemo(
    () => (data?.peserta ?? []).filter((p) => p.jumlah_presensi === 0).map((p) => p.id_pendaftaran),
    [data]
  );

  const semuaDipilih = bisaPindahIds.length > 0 && dipilih.length === bisaPindahIds.length;
  const togglePilih = (id) => setDipilih((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const toggleSemua = () => setDipilih(semuaDipilih ? [] : bisaPindahIds);

  const tujuanTerpilih = useMemo(
    () => (data?.kelas_tujuan ?? []).find((k) => String(k.id_kelas) === String(idTujuan)) ?? null,
    [data, idTujuan]
  );

  const kuotaKurang = tujuanTerpilih && dipilih.length > tujuanTerpilih.sisa_kuota;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!idTujuan) {
      toast.warning('Pilih kelas tujuan yang setara');
      return;
    }
    if (!dipilih.length) {
      toast.warning('Pilih minimal satu peserta');
      return;
    }
    if (kuotaKurang) {
      toast.error(`Sisa kuota kelas ${tujuanTerpilih.nama_kelas} hanya ${tujuanTerpilih.sisa_kuota} kursi`);
      return;
    }

    setSaving(true);
    try {
      const res = await api.post(`/kelas/${kelas.id_kelas}/relokasi`, {
        id_kelas_tujuan: Number(idTujuan),
        id_pendaftaran: dipilih,
      });
      toast.success(res.data.message);
      onRelocated();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal merelokasi peserta');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="Relokasi peserta ke kelas setara"
      subtitle={`${kelas.nama_kelas} · ${JENIS_PELATIHAN[kelas.jenis_pelatihan]} · ${formatRupiah(kelas.tarif)}`}
      onClose={onClose}
      busy={saving}
      size="lg"
      footer={
        <>
          <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Batal</button>
          <button
            type="submit"
            form="relokasi-form"
            className="btn btn-primary"
            disabled={saving || loading || !idTujuan || !dipilih.length || kuotaKurang}
          >
            <Icon name="switch" size={16} />
            {saving ? 'Memindahkan...' : `Pindahkan ${dipilih.length} peserta`}
          </button>
        </>
      }
    >
      {loading ? (
        <p className="table-message">Memuat daftar peserta &amp; kelas setara...</p>
      ) : gagal || !data ? (
        <div className="table-message">
          <p>Gagal memuat data relokasi.</p>
          <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
        </div>
      ) : data.peserta.length === 0 ? (
        <EmptyState
          icon="users"
          title="Tidak ada pendaftar aktif"
          text="Kelas ini sudah tidak memiliki peserta aktif. Anda dapat membatalkan atau menghapus kelas bila diperlukan."
        />
      ) : (
        <form id="relokasi-form" style={{ display: 'grid', gap: 16 }} onSubmit={handleSubmit}>
          <div className="notice" role="note" style={{ marginBottom: 0 }}>
            <Icon name="alert" size={18} />
            <p>
              Relokasi hanya tersedia ke kelas dengan <strong>jenis pelatihan &amp; tarif yang sama</strong> ({formatRupiah(data.kelas.tarif)})
              agar tagihan, bukti transfer, dan skema cicilan peserta tetap 100% valid.
            </p>
          </div>

          <div className="field">
            <span className="field-label">Pilih kelas tujuan setara</span>
            {data.kelas_tujuan.length === 0 ? (
              <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                <Icon name="alert" size={18} />
                <div>
                  <strong>Belum ada kelas setara yang tersedia</strong>
                  <p style={{ margin: '4px 0 0' }}>
                    Tidak ditemukan kelas lain berjenis <strong>{JENIS_PELATIHAN[data.kelas.jenis_pelatihan]}</strong> dengan tarif{' '}
                    <strong>{formatRupiah(data.kelas.tarif)}</strong> yang masih memiliki sisa kuota. Buat kelas baru terlebih dahulu atau selesaikan secara manual.
                  </p>
                </div>
              </div>
            ) : (
              <>
                <select
                  className="input input-plain select"
                  value={idTujuan}
                  onChange={(e) => setIdTujuan(e.target.value)}
                  disabled={saving}
                >
                  <option value="">Pilih kelas tujuan...</option>
                  {data.kelas_tujuan.map((kt) => (
                    <option key={kt.id_kelas} value={kt.id_kelas}>
                      {kt.nama_kelas} ({TIPE_KELAS[kt.tipe_kelas]} · {STATUS_KELAS[kt.status]?.label}) — Sisa {kt.sisa_kuota} kursi
                      {kt.tanggal_mulai ? ` · Mulai ${formatTanggal(kt.tanggal_mulai)}` : ''}
                    </option>
                  ))}
                </select>
                {kuotaKurang && (
                  <span className="field-error">
                    Sisa kuota {tujuanTerpilih.nama_kelas} hanya {tujuanTerpilih.sisa_kuota} kursi, sedangkan Anda memilih {dipilih.length} peserta.
                  </span>
                )}
              </>
            )}
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <span className="field-label" style={{ margin: 0 }}>
                Peserta yang akan dipindahkan ({dipilih.length} / {data.peserta.length})
              </span>
              {bisaPindahIds.length > 0 && (
                <button type="button" className="link-btn" onClick={toggleSemua}>
                  {semuaDipilih ? 'Batal pilih semua' : 'Pilih semua'}
                </button>
              )}
            </div>
            <ul className="hapus-list" style={{ maxHeight: 280, overflowY: 'auto' }}>
              {data.peserta.map((p) => {
                const terkunciPresensi = p.jumlah_presensi > 0;
                const st = BADGE_PENDAFTARAN[p.status] || { label: p.status, badge: 'badge-muted' };
                return (
                  <li key={p.id_pendaftaran} style={{ justifyContent: 'space-between', gap: 10 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, cursor: terkunciPresensi ? 'not-allowed' : 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={dipilih.includes(p.id_pendaftaran)}
                        disabled={terkunciPresensi || saving}
                        onChange={() => togglePilih(p.id_pendaftaran)}
                      />
                      <div>
                        <strong style={{ display: 'block', fontSize: '0.88rem' }}>{p.nama_lengkap}</strong>
                        <span className="cell-sub">
                          {[p.nim, p.program_studi].filter(Boolean).join(' · ') || 'Peserta umum'}
                          {p.tagihan ? ` · ${p.tagihan.kode_tagihan}` : ''}
                          {terkunciPresensi ? ` · Sudah ada ${p.jumlah_presensi} presensi (tidak bisa dipindah)` : ''}
                        </span>
                      </div>
                    </label>
                    <span className={`badge ${st.badge}`}>{st.label}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        </form>
      )}
    </Modal>
  );
}
