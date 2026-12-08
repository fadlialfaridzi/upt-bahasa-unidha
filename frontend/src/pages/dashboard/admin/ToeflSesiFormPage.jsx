import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import { PageHeader } from '../../../components/dashboard/Widgets.jsx';

const EMPTY = {
  nama_sesi: '',
  batas_pendaftaran: '',
  tanggal: '',
  jam_mulai: '',
  jam_selesai: '',
  ruang: '',
  id_pengawas: '',
  kuota_min: 10,
  kuota_maks: 24,
  status: 'terbuka',
};

const toDateInput = (value) => value ? new Date(value).toISOString().slice(0, 10) : '';

const toDateTimeLocalWib = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
};

const toIsoWib = (localValue) => {
  if (!localValue) return null;
  const trimmed = String(localValue).trim();
  if (!trimmed) return null;
  return trimmed.length === 16 ? `${trimmed}:00+07:00` : trimmed;
};

const getMaxBatasHMin1 = (tanggalYmd) => {
  if (!tanggalYmd || !/^\d{4}-\d{2}-\d{2}$/.test(tanggalYmd)) return undefined;
  const [y, m, d] = tanggalYmd.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  return `${prev.toISOString().slice(0, 10)}T23:59`;
};

const toTimeInput = (value) => {
  if (!value) return '';
  const raw = new Date(value);
  if (!Number.isNaN(raw.getTime()) && String(value).includes('T')) {
    return raw.toISOString().slice(11, 16);
  }
  return String(value).slice(0, 5);
};

const statusForm = (status) => (
  ['terbuka', 'dijadwalkan', 'selesai', 'dibatalkan'].includes(status) ? status : 'terbuka'
);

const formatTanggal = (value) => value
  ? new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date(`${value}T00:00:00`))
  : 'Belum ditentukan';

function Field({ label, error, hint, full, children }) {
  return (
    <div className={`field ${full ? 'field-full' : ''}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </div>
  );
}

function ToeflSesiFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [statusDiubah, setStatusDiubah] = useState(false);
  const [pengawasList, setPengawasList] = useState([]);
  const [cekJadwalAktif, setCekJadwalAktif] = useState(false);

  useEffect(() => {
    const params = {};
    if (form.tanggal && form.jam_mulai && form.jam_selesai && form.jam_mulai < form.jam_selesai) {
      params.tanggal = form.tanggal;
      params.jam_mulai = form.jam_mulai;
      params.jam_selesai = form.jam_selesai;
      if (isEdit && id) params.exclude_sesi_id = id;
    }
    let aktif = true;
    api.get('/toefl/pengawas', { params })
      .then((res) => {
        if (!aktif) return;
        setPengawasList(res.data?.data || []);
        setCekJadwalAktif(Boolean(res.data?.dicek_jadwal));
      })
      .catch(() => {
        if (!aktif) return;
        setPengawasList([]);
        setCekJadwalAktif(false);
      });
    return () => { aktif = false; };
  }, [form.tanggal, form.jam_mulai, form.jam_selesai, isEdit, id]);

  useEffect(() => {
    if (isEdit) {
      api.get(`/toefl/sesi/${id}`)
        .then((res) => {
          const item = res.data.data;
          setForm({
            nama_sesi: item.nama_sesi,
            batas_pendaftaran: toDateTimeLocalWib(item.batas_pendaftaran),
            tanggal: toDateInput(item.tanggal),
            jam_mulai: toTimeInput(item.jam_mulai),
            jam_selesai: toTimeInput(item.jam_selesai),
            ruang: item.ruang || '',
            id_pengawas: item.id_pengawas ? String(item.id_pengawas) : '',
            kuota_min: item.kuota_min,
            kuota_maks: item.kuota_maks,
            status: statusForm(item.status),
          });
          setStatusDiubah(false);
        })
        .catch((err) => toast.error(err.response?.data?.message || 'Gagal memuat sesi'))
        .finally(() => setLoading(false));
      return;
    }
    api.get('/toefl/tarif')
      .then((res) => {
        const d = res.data?.data;
        if (d?.kuota_min && d?.kuota_maks) {
          setForm((prev) => ({ ...prev, kuota_min: d.kuota_min, kuota_maks: d.kuota_maks }));
        }
      })
      .catch(() => {});
  }, [id, isEdit]);

  const set = (name) => (e) => {
    setForm((value) => ({ ...value, [name]: e.target.value }));
    if (name === 'status') setStatusDiubah(true);
    setErrors((value) => ({ ...value, [name]: undefined }));
  };

  const selectedPengawas = pengawasList.find((d) => String(d.id_pengguna) === form.id_pengawas) || null;
  const pengawasBentrok = Boolean(selectedPengawas && selectedPengawas.tersedia === false);

  const validate = () => {
    const found = {};
    if (form.nama_sesi.trim().length < 3 || form.nama_sesi.trim().length > 100) found.nama_sesi = 'Nama sesi 3-100 karakter';
    if (form.jam_mulai && form.jam_selesai && form.jam_mulai >= form.jam_selesai) found.jam_selesai = 'Harus setelah waktu mulai';
    if (form.batas_pendaftaran && form.tanggal) {
      const batasDate = form.batas_pendaftaran.slice(0, 10);
      if (batasDate >= form.tanggal) {
        found.batas_pendaftaran = 'Batas pendaftaran paling lambat H-1 sebelum tanggal ujian';
      }
    }
    if (pengawasBentrok) {
      found.id_pengawas = `Jadwal dosen bentrok (${selectedPengawas.alasan?.[0] || 'memiliki agenda lain'}). Pilih dosen lain atau gunakan Admin UPT.`;
    }
    return found;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    const payload = {
      nama_sesi: form.nama_sesi.trim(),
      batas_pendaftaran: toIsoWib(form.batas_pendaftaran),
      tanggal: form.tanggal || null,
      jam_mulai: form.jam_mulai || null,
      jam_selesai: form.jam_selesai || null,
      ruang: form.ruang || null,
      id_pengawas: form.id_pengawas ? Number(form.id_pengawas) : null,
      ...(isEdit ? (statusDiubah ? { status: form.status } : {}) : { status: form.status }),
    };

    setSaving(true);
    try {
      const res = isEdit
        ? await api.put(`/toefl/sesi/${id}`, payload)
        : await api.post('/toefl/sesi', payload);
      toast.success(res.data.message);
      navigate('/dashboard/admin/toefl/sesi');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan sesi TOEFL');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="table-message">Memuat data sesi TOEFL...</p>;

  return (
    <>
      <Link to="/dashboard/admin/toefl/sesi" className="back-link">
        <Icon name="arrowLeft" size={18} /> Kembali ke Kelola Sesi
      </Link>
      <PageHeader
        eyebrow="TOEFL / Kelola sesi"
        title={isEdit ? 'Ubah Sesi TOEFL' : 'Tambah Sesi TOEFL'}
        subtitle="Lengkapi informasi dan jadwal sesi ujian. Kuota peserta otomatis mengikuti Parameter Sistem."
      />

      <form id="toefl-sesi-form" className="toefl-form-layout" onSubmit={handleSubmit} noValidate>
        <div className="toefl-form-main">
          <section className="panel toefl-form-section">
            <header className="panel-head">
              <div className="toefl-section-number">01</div>
              <div>
                <h2 className="panel-title">Informasi sesi</h2>
                <p className="panel-sub">Nama dan identitas utama sesi TOEFL.</p>
              </div>
            </header>
            <div className="panel-body">
              <div className="form-grid">
                <Field label="Nama sesi" error={errors.nama_sesi} full>
                  <input className="input input-plain" value={form.nama_sesi} onChange={set('nama_sesi')} placeholder="Contoh: Sesi TOEFL - November" maxLength={100} autoFocus />
                </Field>
                {isEdit && (
                  <Field
                    label="Status sesi"
                    hint={form.status === 'selesai'
                      ? 'Status selesai ditetapkan otomatis setelah hari ujian berlalu.'
                      : 'Jadwal hanya dirilis jika kuota dan data ujian memenuhi syarat. Peserta terverifikasi harus dipindahkan sebelum sesi dibatalkan.'}
                  >
                    <select className="input input-plain select" value={form.status} onChange={set('status')} disabled={form.status === 'selesai'}>
                      <option value="terbuka">Pendaftaran dibuka</option>
                      <option value="dijadwalkan">Terjadwal</option>
                      <option value="dibatalkan">Dibatalkan</option>
                      {form.status === 'selesai' && <option value="selesai">Selesai (otomatis)</option>}
                    </select>
                  </Field>
                )}
              </div>
            </div>
          </section>

          <section className="panel toefl-form-section">
            <header className="panel-head">
              <div className="toefl-section-number">02</div>
              <div>
                <h2 className="panel-title">Jadwal dan lokasi ujian</h2>
                <p className="panel-sub">Tanggal boleh diisi kemudian jika sesi masih menunggu kuota.</p>
              </div>
            </header>
            <div className="panel-body">
              <div className="form-grid">
                <Field label="Tanggal ujian">
                  <input className="input input-plain" type="date" value={form.tanggal} onChange={set('tanggal')} />
                </Field>
                <Field label="Lokasi ujian">
                  <input className="input input-plain" value={form.ruang} onChange={set('ruang')} placeholder="Contoh: Laboratorium Bahasa" />
                </Field>
                <Field label="Waktu mulai" error={errors.jam_mulai}>
                  <input className="input input-plain" type="time" value={form.jam_mulai} onChange={set('jam_mulai')} />
                </Field>
                <Field label="Waktu selesai" error={errors.jam_selesai}>
                  <input className="input input-plain" type="time" value={form.jam_selesai} onChange={set('jam_selesai')} />
                </Field>
                <Field
                  label="Batas pendaftaran"
                  error={errors.batas_pendaftaran}
                  hint={form.tanggal ? 'WIB · Paling lambat H-1 sebelum tanggal ujian' : 'Opsional (WIB)'}
                >
                  <input
                    className="input input-plain"
                    type="datetime-local"
                    value={form.batas_pendaftaran}
                    max={getMaxBatasHMin1(form.tanggal)}
                    onChange={set('batas_pendaftaran')}
                  />
                </Field>
                <Field
                  label="Pengawas ujian (Dosen)"
                  error={errors.id_pengawas || (pengawasBentrok ? `Bentrok: ${selectedPengawas.alasan?.[0] || 'memiliki jadwal lain pada jam ini'}. Pilih dosen lain atau Admin UPT.` : undefined)}
                  hint={cekJadwalAktif
                    ? 'Dicek otomatis terhadap jadwal mengajar pelatihan, kegiatan dosen, & sesi TOEFL lain.'
                    : 'Opsional · Isi tanggal & jam ujian untuk cek ketersediaan jadwal dosen secara otomatis.'}
                >
                  <select className="input input-plain select" value={form.id_pengawas} onChange={set('id_pengawas')}>
                    <option value="">— Dikelola Admin UPT —</option>
                    {pengawasList.map((d) => {
                      const bentrok = d.tersedia === false;
                      return (
                        <option
                          key={d.id_pengguna}
                          value={String(d.id_pengguna)}
                          disabled={bentrok && String(d.id_pengguna) !== form.id_pengawas}
                        >
                          {bentrok
                            ? `${d.nama_lengkap} — Bentrok (${d.alasan?.[0] || 'jadwal terisi'})`
                            : `${d.nama_lengkap}${cekJadwalAktif ? ' · Tersedia' : ` (${d.email})`}`}
                        </option>
                      );
                    })}
                  </select>
                </Field>
              </div>
            </div>
          </section>
        </div>

        <aside className="toefl-form-side">
          <section className="panel preview-card">
            <header className="panel-head"><h2 className="panel-title">Ringkasan sesi</h2></header>
            <div className="panel-body">
              <span className="badge badge-muted">Draft informasi</span>
              <h3>{form.nama_sesi || 'Nama sesi TOEFL'}</h3>
              <dl className="preview-list">
                <div><dt>Tanggal ujian</dt><dd>{formatTanggal(form.tanggal)}</dd></div>
                <div><dt>Waktu</dt><dd>{form.jam_mulai || '-'} - {form.jam_selesai || '-'}</dd></div>
                <div><dt>Lokasi</dt><dd>{form.ruang || 'Belum ditentukan'}</dd></div>
                <div>
                  <dt>Pengawas</dt>
                  <dd>
                    {pengawasList.find((d) => String(d.id_pengguna) === form.id_pengawas)?.nama_lengkap || 'Admin UPT'}
                  </dd>
                </div>
                <div><dt>Kuota (Sistem)</dt><dd>{form.kuota_min} - {form.kuota_maks} peserta</dd></div>
              </dl>
            </div>
          </section>
          <section className="notice toefl-rule-note">
            <Icon name="alert" size={18} />
            <div>
              <strong>Kebijakan kuota minimum</strong>
              <p>Sesi dapat dirilis ketika peserta terverifikasi mencapai kuota minimum. Jika perlu pengecualian, gunakan mekanisme override kuota.</p>
            </div>
          </section>
        </aside>
      </form>

      <div className="toefl-form-footer">
        <span>{isEdit ? 'Perubahan akan segera diterapkan.' : 'Sesi baru dibuat dengan status pendaftaran terbuka.'}</span>
        <div>
          <Link to="/dashboard/admin/toefl/sesi" className="btn btn-outline">Batal</Link>
          <button type="submit" form="toefl-sesi-form" className="btn btn-primary" disabled={saving}>
            {saving ? 'Menyimpan...' : isEdit ? 'Simpan perubahan' : 'Buat sesi TOEFL'}
          </button>
        </div>
      </div>
    </>
  );
}

export default ToeflSesiFormPage;
