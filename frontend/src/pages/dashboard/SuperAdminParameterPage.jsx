import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../../components/ui/Icon.jsx';
import { PageHeader } from '../../components/dashboard/Widgets.jsx';
import { formatRupiah } from '../../config/pelatihan.js';

function SuperAdminParameterPage() {
  const [form, setForm] = useState({
    civitas: '',
    umum: '',
    kuota_min: '',
    kuota_maks: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/toefl/tarif');
      const d = res.data?.data ?? {};
      setForm({
        civitas: String(d.civitas ?? ''),
        umum: String(d.umum ?? ''),
        kuota_min: String(d.kuota_min ?? ''),
        kuota_maks: String(d.kuota_maks ?? ''),
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal memuat parameter sistem');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const set = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value.replace(/\D/g, '') }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const civitas = Number(form.civitas);
    const umum = Number(form.umum);
    const kuota_min = Number(form.kuota_min);
    const kuota_maks = Number(form.kuota_maks);

    if (!Number.isInteger(civitas) || civitas < 1000) {
      toast.error('Tarif Civitas Akademika minimal Rp1.000');
      return;
    }
    if (!Number.isInteger(umum) || umum < 1000) {
      toast.error('Tarif Peserta Umum minimal Rp1.000');
      return;
    }
    if (!Number.isInteger(kuota_min) || kuota_min < 1 || kuota_min > 100) {
      toast.error('Kuota minimum TOEFL harus antara 1 dan 100 peserta');
      return;
    }
    if (!Number.isInteger(kuota_maks) || kuota_maks < kuota_min || kuota_maks > 100) {
      toast.error('Kuota maksimum TOEFL harus lebih besar atau sama dengan kuota minimum (maks. 100)');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put('/toefl/tarif', { civitas, umum, kuota_min, kuota_maks });
      const d = res.data?.data ?? {};
      setForm({
        civitas: String(d.civitas ?? civitas),
        umum: String(d.umum ?? umum),
        kuota_min: String(d.kuota_min ?? kuota_min),
        kuota_maks: String(d.kuota_maks ?? kuota_maks),
      });
      toast.success(res.data?.message || 'Parameter sistem berhasil disimpan');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan parameter sistem');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="Super Admin / Pengaturan"
        title="Parameter Sistem"
        subtitle="Atur standar tarif ujian TOEFL dan batas kuota minimum serta maksimum per sesi TOEFL."
      />

      {loading ? (
        <p className="table-message">Memuat parameter sistem...</p>
      ) : (
        <form onSubmit={handleSubmit} className="dash-grid cols-2-1" style={{ alignItems: 'start' }}>
          <div className="stack">
            <section className="panel">
              <header className="panel-head">
                <div className="panel-title-wrap">
                  <span className="icon-tile"><Icon name="wallet" /></span>
                  <div>
                    <h2 className="panel-title">Tarif Ujian TOEFL</h2>
                    <p className="panel-sub">Berlaku otomatis untuk setiap pendaftaran ujian TOEFL baru</p>
                  </div>
                </div>
              </header>
              <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
                <div className="field">
                  <label className="field-label" htmlFor="param-civitas">Civitas Akademika UNIDHA (Rp) *</label>
                  <input
                    id="param-civitas"
                    className="input input-plain"
                    inputMode="numeric"
                    value={form.civitas}
                    onChange={set('civitas')}
                    placeholder="50000"
                    required
                  />
                  <span className="field-hint">
                    Mahasiswa, dosen, &amp; staf · {form.civitas ? formatRupiah(form.civitas) : '—'}
                  </span>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="param-umum">Peserta Umum (Rp) *</label>
                  <input
                    id="param-umum"
                    className="input input-plain"
                    inputMode="numeric"
                    value={form.umum}
                    onChange={set('umum')}
                    placeholder="60000"
                    required
                  />
                  <span className="field-hint">
                    Peserta luar kampus · {form.umum ? formatRupiah(form.umum) : '—'}
                  </span>
                </div>
              </div>
            </section>

            <section className="panel">
              <header className="panel-head">
                <div className="panel-title-wrap">
                  <span className="icon-tile"><Icon name="users" /></span>
                  <div>
                    <h2 className="panel-title">Kuota Sesi TOEFL</h2>
                    <p className="panel-sub">Standar kuota minimum untuk rilis jadwal &amp; kapasitas maksimum per sesi baru</p>
                  </div>
                </div>
              </header>
              <div className="dash-grid cols-2" style={{ marginBottom: 0 }}>
                <div className="field">
                  <label className="field-label" htmlFor="param-kmin">Kuota Minimum (peserta) *</label>
                  <input
                    id="param-kmin"
                    className="input input-plain"
                    inputMode="numeric"
                    value={form.kuota_min}
                    onChange={set('kuota_min')}
                    placeholder="8"
                    required
                  />
                  <span className="field-hint">Syarat minimal peserta terverifikasi agar sesi dapat dirilis tanpa override</span>
                </div>
                <div className="field">
                  <label className="field-label" htmlFor="param-kmaks">Kuota Maksimum (peserta) *</label>
                  <input
                    id="param-kmaks"
                    className="input input-plain"
                    inputMode="numeric"
                    value={form.kuota_maks}
                    onChange={set('kuota_maks')}
                    placeholder="24"
                    required
                  />
                  <span className="field-hint">Batas kapasitas maksimal peserta per sesi TOEFL</span>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  <Icon name="checkCircle" size={16} /> {saving ? 'Menyimpan...' : 'Simpan Parameter Sistem'}
                </button>
              </div>
            </section>
          </div>

          <section className="panel">
            <header className="panel-head">
              <div className="panel-title-wrap">
                <span className="icon-tile icon-tile-accent"><Icon name="sliders" /></span>
                <div>
                  <h2 className="panel-title">Ringkasan Aturan</h2>
                  <p className="panel-sub">Tersimpan di tabel parameter_sistem</p>
                </div>
              </div>
            </header>
            <ul className="todo-list">
              <li>
                <span className="todo-icon"><Icon name="wallet" size={15} /></span>
                <div>
                  <strong>Tarif TOEFL Berlaku</strong>
                  <span>
                    Civitas: {form.civitas ? formatRupiah(form.civitas) : '—'} · Umum: {form.umum ? formatRupiah(form.umum) : '—'}
                  </span>
                </div>
              </li>
              <li>
                <span className="todo-icon"><Icon name="users" size={15} /></span>
                <div>
                  <strong>Standar Kuota Sesi TOEFL</strong>
                  <span>Minimum {form.kuota_min || '—'} peserta · Maksimum {form.kuota_maks || '—'} peserta</span>
                </div>
              </li>
              <li>
                <span className="todo-icon"><Icon name="shield" size={15} /></span>
                <div>
                  <strong>Cakupan Perubahan</strong>
                  <span>Tagihan &amp; sesi yang sudah terbit sebelumnya tidak berubah. Setiap pembaruan tercatat di Audit Log.</span>
                </div>
              </li>
            </ul>
          </section>
        </form>
      )}
    </>
  );
}

export default SuperAdminParameterPage;
