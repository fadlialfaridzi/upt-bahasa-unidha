import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';

const rupiah = (value) => new Intl.NumberFormat('id-ID', {
  style: 'currency',
  currency: 'IDR',
  maximumFractionDigits: 0,
}).format(Number(value || 0));

const KATEGORI = [
  { key: 'civitas', label: 'Civitas Akademika Unidha', hint: 'Mahasiswa, dosen, dan staf Unidha' },
  { key: 'umum', label: 'Umum / Luar Kampus', hint: 'Peserta di luar Universitas Dharma Andalas' },
];

function TarifToeflPanel() {
  const [tarif, setTarif] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const res = await api.get('/toefl/tarif');
      setTarif(res.data.data);
    } catch {
      setLoadError(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const bukaForm = () => setForm({ civitas: String(tarif.civitas), umum: String(tarif.umum) });

  const valid = form && KATEGORI.every(({ key }) => {
    const nilai = Number(form[key]);
    return Number.isInteger(nilai) && nilai >= 1000 && nilai <= 100000000;
  });

  const simpan = async (event) => {
    event.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      const res = await api.put('/toefl/tarif', {
        civitas: Number(form.civitas),
        umum: Number(form.umum),
      });
      setTarif(res.data.data);
      setForm(null);
      toast.success(res.data.message);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal memperbarui tarif TOEFL.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="panel">
      <div className="panel-head">
        <div className="panel-title-wrap">
          <div>
            <h2 className="panel-title">Tarif ujian TOEFL</h2>
            <p className="panel-sub">Berlaku untuk semua sesi, dibedakan menurut jenis peserta.</p>
          </div>
        </div>
        <button type="button" className="btn btn-soft btn-sm" onClick={bukaForm} disabled={!tarif}>
          <Icon name="edit" size={15} /> Ubah tarif
        </button>
      </div>
      <div className="panel-body">
        {loadError ? (
          <div className="table-message" role="alert">
            <p>Gagal memuat tarif TOEFL.</p>
            <button type="button" className="btn btn-soft btn-sm" onClick={load}>Coba lagi</button>
          </div>
        ) : !tarif ? (
          <p className="table-message">Memuat tarif TOEFL...</p>
        ) : (
          <div className="nilai-stat-strip" style={{ marginBottom: 0 }}>
            {KATEGORI.map(({ key, label, hint }) => (
              <div className="nilai-stat-box" key={key}>
                <span>{label}</span>
                <strong>{rupiah(tarif[key])}</strong>
                <small>{hint}</small>
              </div>
            ))}
          </div>
        )}
      </div>

      {form && (
        <Modal
          title="Ubah tarif ujian TOEFL"
          onClose={() => setForm(null)}
          busy={saving}
          size="sm"
          footer={(
            <>
              <button type="button" className="btn btn-outline" onClick={() => setForm(null)} disabled={saving}>Batal</button>
              <button type="submit" form="tarif-toefl-form" className="btn btn-primary" disabled={saving || !valid}>
                {saving ? 'Menyimpan...' : 'Simpan tarif'}
              </button>
            </>
          )}
        >
          <form id="tarif-toefl-form" onSubmit={simpan} style={{ display: 'grid', gap: 14 }}>
            {KATEGORI.map(({ key, label }) => (
              <label className="field" key={key}>
                <span className="field-label">Tarif {label} (Rp)</span>
                <input
                  className="input input-plain"
                  type="number"
                  min="1000"
                  max="100000000"
                  step="1"
                  required
                  value={form[key]}
                  disabled={saving}
                  onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))}
                />
                <span className="field-hint">{rupiah(form[key])}</span>
              </label>
            ))}
            <div className="notice" role="note" style={{ marginBottom: 0 }}>
              <Icon name="alert" size={18} />
              <p>Tarif baru hanya berlaku untuk pendaftaran berikutnya. Tagihan yang sudah terbit tidak berubah.</p>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}

export default TarifToeflPanel;
