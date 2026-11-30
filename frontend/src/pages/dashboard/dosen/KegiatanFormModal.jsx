import { useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../../services/api.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { HARI, todayInput } from '../../../config/pelatihan.js';

const tambahBulan = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

const JENIS = [
  { value: 'rutin', label: 'Rutin mingguan' },
  { value: 'sekali', label: 'Sekali (tanggal tertentu)' },
];

const NAMA_HARI_PANJANG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

let nextRowKey = 1;
const buatBarisBaru = (hari = 1, jamMulai = '08:00', jamSelesai = '10:00', tanggal = '') => ({
  key: nextRowKey++,
  judul: '',
  hari,
  tanggal,
  tanggal_selesai: tanggal,
  seharian: false,
  jam_mulai: jamMulai,
  jam_selesai: jamSelesai,
});

function KegiatanFormModal({ kegiatan, kegiatanLain = [], onClose, onSaved }) {
  const isEdit = Boolean(kegiatan);
  const hariIni = todayInput();
  const [form, setForm] = useState(
    isEdit
      ? {
          judul: kegiatan.judul,
          jenis: kegiatan.jenis,
          hari: kegiatan.hari,
          tanggal: kegiatan.tanggal_mulai,
          tanggal_mulai: kegiatan.tanggal_mulai,
          tanggal_selesai: kegiatan.tanggal_selesai,
          jam_mulai: kegiatan.jam_mulai,
          jam_selesai: kegiatan.jam_selesai,
        }
      : {
          judul: '',
          jenis: 'rutin',
          hari: 1,
          tanggal: hariIni,
          tanggal_mulai: hariIni,
          tanggal_selesai: tambahBulan(hariIni, 6),
          jam_mulai: '08:00',
          jam_selesai: '10:00',
        }
  );
  const [daftar, setDaftar] = useState(() => [buatBarisBaru(1, '08:00', '10:00', hariIni)]);
  const [errors, setErrors] = useState({});
  const [konfirmasiTimpa, setKonfirmasiTimpa] = useState([]);
  const [saving, setSaving] = useState(false);

  const isBatch = !isEdit;
  const isBatchRutin = isBatch && form.jenis === 'rutin';

  const set = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    setErrors((er) => ({ ...er, [name]: undefined, periode: undefined, jam: undefined }));
  };

  const ubahBaris = (key, field, value) => {
    setDaftar((list) =>
      list.map((b) => {
        if (b.key !== key) return b;
        if (field === 'tanggal') {
          const ikutSelesai = !b.tanggal_selesai || b.tanggal_selesai === b.tanggal || b.tanggal_selesai < value;
          return { ...b, tanggal: value, ...(ikutSelesai ? { tanggal_selesai: value } : {}) };
        }
        if (field === 'tanggal_selesai') {
          const jadiMultiHari = value > b.tanggal && b.tanggal_selesai <= b.tanggal;
          return {
            ...b,
            tanggal_selesai: value,
            ...(jadiMultiHari ? { seharian: true, jam_mulai: '00:00', jam_selesai: '23:59' } : {}),
          };
        }
        if (field === 'seharian') {
          return value
            ? { ...b, seharian: true, jam_mulai: '00:00', jam_selesai: '23:59' }
            : { ...b, seharian: false, jam_mulai: '08:00', jam_selesai: '10:00' };
        }
        return { ...b, [field]: value };
      })
    );
    setErrors((er) => ({ ...er, daftar: undefined }));
  };

  const tambahBaris = () => {
    setDaftar((list) => {
      const terakhir = list[list.length - 1];
      const hariBerikut = terakhir ? ((Number(terakhir.hari) % 6) + 1) : 1;
      return [
        ...list,
        buatBarisBaru(hariBerikut, terakhir?.jam_mulai || '08:00', terakhir?.jam_selesai || '10:00', terakhir?.tanggal || hariIni),
      ];
    });
  };

  const hapusBaris = (key) => {
    setDaftar((list) => (list.length > 1 ? list.filter((b) => b.key !== key) : list));
  };

  const validate = () => {
    const e = {};
    if (isBatch) {
      if (isBatchRutin) {
        if (!form.tanggal_mulai || !form.tanggal_selesai) e.periode = 'Isi periode berlaku';
        else if (form.tanggal_mulai > form.tanggal_selesai) e.periode = 'Tanggal mulai harus sebelum tanggal selesai';
      }

      for (let i = 0; i < daftar.length; i += 1) {
        const b = daftar[i];
        const no = i + 1;
        if (b.judul.trim().length < 2 || b.judul.trim().length > 100) {
          e.daftar = `Baris ${no}: isi nama kegiatan (2–100 karakter)`;
          break;
        }
        if (!isBatchRutin) {
          if (!b.tanggal || !b.tanggal_selesai) {
            e.daftar = `Baris ${no}: isi tanggal kegiatan`;
            break;
          }
          if (b.tanggal > b.tanggal_selesai) {
            e.daftar = `Baris ${no}: tanggal mulai harus sebelum atau sama dengan tanggal selesai`;
            break;
          }
        }
        if (!b.jam_mulai || !b.jam_selesai || b.jam_mulai >= b.jam_selesai) {
          e.daftar = `Baris ${no}: jam mulai harus sebelum jam selesai`;
          break;
        }
      }
      if (!e.daftar) {
        for (let i = 0; i < daftar.length; i += 1) {
          for (let j = i + 1; j < daftar.length; j += 1) {
            const a = daftar[i];
            const b = daftar[j];
            const samaSlot = isBatchRutin
              ? Number(a.hari) === Number(b.hari)
              : a.tanggal <= b.tanggal_selesai && a.tanggal_selesai >= b.tanggal;
            if (samaSlot && a.jam_mulai < b.jam_selesai && b.jam_mulai < a.jam_selesai) {
              e.daftar = isBatchRutin
                ? `Baris ${i + 1} dan baris ${j + 1} bertabrakan pada hari ${NAMA_HARI_PANJANG[Number(a.hari)]}`
                : `Baris ${i + 1} dan baris ${j + 1} memiliki rentang tanggal & jam yang bertabrakan`;
              break;
            }
          }
          if (e.daftar) break;
        }
      }
      return e;
    }

    const judul = form.judul.trim();
    if (judul.length < 2 || judul.length > 100) e.judul = 'Isi nama kegiatan (2–100 karakter)';
    if (!form.jam_mulai || !form.jam_selesai || form.jam_mulai >= form.jam_selesai) e.jam = 'Jam mulai harus sebelum jam selesai';
    if (form.jenis === 'sekali') {
      if (!form.tanggal) e.tanggal = 'Wajib diisi';
    } else {
      if (!form.tanggal_mulai || !form.tanggal_selesai) e.periode = 'Isi periode berlaku';
      else if (form.tanggal_mulai > form.tanggal_selesai) e.periode = 'Tanggal mulai harus sebelum tanggal selesai';
    }
    return e;
  };

  const cariBentrokLokal = () => {
    const kandidat = [];
    if (isBatchRutin) {
      for (const b of daftar) {
        kandidat.push({
          judul: b.judul.trim(),
          hari: Number(b.hari),
          tanggal_mulai: form.tanggal_mulai,
          tanggal_selesai: form.tanggal_selesai,
          jam_mulai: b.jam_mulai,
          jam_selesai: b.jam_selesai,
        });
      }
    } else if (isBatch) {
      for (const b of daftar) {
        const t1 = Date.parse(`${b.tanggal}T00:00:00Z`);
        const t2 = Date.parse(`${(b.tanggal_selesai || b.tanggal)}T00:00:00Z`);
        const jmlHari = Math.min(7, Math.floor((t2 - t1) / 86400000) + 1);
        for (let off = 0; off < jmlHari; off += 1) {
          const h = new Date(t1 + off * 86400000).getUTCDay();
          kandidat.push({
            judul: b.judul.trim(),
            hari: h,
            tanggal_mulai: b.tanggal,
            tanggal_selesai: b.tanggal_selesai || b.tanggal,
            jam_mulai: b.jam_mulai,
            jam_selesai: b.jam_selesai,
          });
        }
      }
    } else {
      const tglMulai = form.jenis === 'sekali' ? form.tanggal : form.tanggal_mulai;
      const tglSelesai = form.jenis === 'sekali' ? form.tanggal : form.tanggal_selesai;
      const hariVal = form.jenis === 'sekali' ? new Date(`${form.tanggal}T00:00:00Z`).getUTCDay() : Number(form.hari);
      kandidat.push({
        judul: form.judul.trim(),
        hari: hariVal,
        tanggal_mulai: tglMulai,
        tanggal_selesai: tglSelesai,
        jam_mulai: form.jam_mulai,
        jam_selesai: form.jam_selesai,
      });
    }

    const pesanSet = new Set();
    for (const r of kandidat) {
      for (const e of kegiatanLain) {
        if (isEdit && e.id_kegiatan === kegiatan.id_kegiatan) continue;
        if (
          e.hari === r.hari &&
          e.tanggal_mulai <= r.tanggal_selesai &&
          e.tanggal_selesai >= r.tanggal_mulai &&
          e.jam_mulai < r.jam_selesai &&
          r.jam_mulai < e.jam_selesai
        ) {
          const jamTeks = e.jam_mulai === '00:00' && e.jam_selesai === '23:59' ? 'Seharian penuh' : `${e.jam_mulai}–${e.jam_selesai}`;
          pesanSet.add(`"${e.judul}" (${NAMA_HARI_PANJANG[e.hari]}, ${jamTeks})`);
        }
      }
    }
    return [...pesanSet];
  };

  const kirimKeServer = async () => {
    const payload = isBatchRutin
      ? {
          jenis: 'rutin',
          tanggal_mulai: form.tanggal_mulai,
          tanggal_selesai: form.tanggal_selesai,
          daftar: daftar.map((b) => ({
            judul: b.judul.trim(),
            hari: Number(b.hari),
            jam_mulai: b.jam_mulai,
            jam_selesai: b.jam_selesai,
          })),
        }
      : isBatch
        ? {
            jenis: 'sekali',
            daftar: daftar.map((b) => ({
              judul: b.judul.trim(),
              tanggal: b.tanggal,
              tanggal_selesai: b.tanggal_selesai || b.tanggal,
              jam_mulai: b.jam_mulai,
              jam_selesai: b.jam_selesai,
            })),
          }
        : form.jenis === 'sekali'
          ? {
              jenis: 'sekali',
              judul: form.judul.trim(),
              tanggal: form.tanggal,
              jam_mulai: form.jam_mulai,
              jam_selesai: form.jam_selesai,
            }
          : {
              jenis: 'rutin',
              judul: form.judul.trim(),
              hari: [Number(form.hari)],
              tanggal_mulai: form.tanggal_mulai,
              tanggal_selesai: form.tanggal_selesai,
              jam_mulai: form.jam_mulai,
              jam_selesai: form.jam_selesai,
            };

    setSaving(true);
    try {
      const res = isEdit
        ? await api.put(`/kegiatan-dosen/${kegiatan.id_kegiatan}`, payload)
        : await api.post('/kegiatan-dosen', payload);
      toast.success(res.data.message);
      onSaved(res.data.data, res.data.pertemuan_terdampak ?? [], {
        tutupModal: true,
        peringatanPribadi: res.data.peringatan_pribadi ?? [],
      });
    } catch (err) {
      toast.error(err.response?.data?.message || 'Gagal menyimpan kegiatan');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length) return;

    const bentrok = cariBentrokLokal();
    if (bentrok.length > 0 && konfirmasiTimpa.length === 0) {
      setKonfirmasiTimpa(bentrok);
      return;
    }

    await kirimKeServer();
  };

  return (
    <Modal
      title={konfirmasiTimpa.length > 0 ? 'Konfirmasi jadwal bertumpuk' : isEdit ? 'Ubah kegiatan' : 'Tambah kegiatan'}
      subtitle={
        konfirmasiTimpa.length > 0
          ? 'Jadwal yang akan disimpan bertumpuk dengan kegiatan pribadi Anda sebelumnya.'
          : 'Waktu saat Anda tidak bisa mengajar di UPT Bahasa'
      }
      onClose={onClose}
      busy={saving}
      size={konfirmasiTimpa.length > 0 ? 'md' : 'lg'}
      footer={
        konfirmasiTimpa.length > 0 ? (
          <>
            <button type="button" className="btn btn-outline" onClick={() => setKonfirmasiTimpa([])} disabled={saving}>
              Kembali &amp; ubah
            </button>
            <button type="button" className="btn btn-primary" onClick={kirimKeServer} disabled={saving}>
              {saving ? 'Menyimpan...' : 'Tetap simpan & timpa'}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-outline" onClick={onClose} disabled={saving}>Batal</button>
            <button type="submit" form="kegiatan-form" className="btn btn-primary" disabled={saving}>
              {saving
                ? 'Menyimpan...'
                : isEdit
                  ? 'Simpan perubahan'
                  : daftar.length > 1
                    ? `Simpan ${daftar.length} kegiatan`
                    : 'Tambah kegiatan'}
            </button>
          </>
        )
      }
    >
      {konfirmasiTimpa.length > 0 ? (
        <div className="alert alert-warning" role="alert" style={{ marginBottom: 0 }}>
          <Icon name="alert" size={18} />
          <div>
            <strong>Bertumpuk dengan kegiatan pribadi Anda:</strong>
            <ul>
              {konfirmasiTimpa.map((t) => <li key={t}>{t}</li>)}
            </ul>
            <p className="alert-meta" style={{ margin: '6px 0 0' }}>
              Jika ini memang agenda insidental (mis. dinas/cuti), Anda dapat tetap menyimpan untuk menimpa jadwal rutin pada tanggal terkait.
            </p>
          </div>
        </div>
      ) : (
      <form id="kegiatan-form" className="form-grid" onSubmit={handleSubmit} noValidate>
        {!isEdit && (
          <div className="field field-full">
            <span className="field-label">Jenis</span>
            <div className="segmented" role="radiogroup" aria-label="Jenis kegiatan">
              {JENIS.map((j) => (
                <label key={j.value} className={form.jenis === j.value ? 'active' : ''}>
                  <input type="radio" name="jenis" value={j.value} checked={form.jenis === j.value} onChange={set('jenis')} />
                  {j.label}
                </label>
              ))}
            </div>
          </div>
        )}

        {isBatch ? (
          <>
            {isBatchRutin && (
              <>
                <div className="field">
                  <span className="field-label">Berlaku mulai</span>
                  <input className="input input-plain" type="date" value={form.tanggal_mulai} onChange={set('tanggal_mulai')} />
                </div>
                <div className="field field-span-2">
                  <span className="field-label">Berlaku sampai</span>
                  <input className="input input-plain" type="date" value={form.tanggal_selesai} onChange={set('tanggal_selesai')} />
                  {errors.periode ? <span className="field-error">{errors.periode}</span> : <span className="field-hint">Periode berlaku untuk semua baris di bawah (maksimal 1 tahun).</span>}
                </div>
              </>
            )}

            <div className="field field-full">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <span className="field-label" style={{ margin: 0 }}>
                  {isBatchRutin ? `Daftar jadwal rutin (${daftar.length})` : `Daftar kegiatan (${daftar.length})`}
                </span>
                <button type="button" className="btn btn-outline btn-sm" onClick={tambahBaris} disabled={saving || daftar.length >= 30}>
                  <Icon name="plus" size={14} /> Tambah baris
                </button>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                {daftar.map((b, idx) => (
                  isBatchRutin ? (
                    <div
                      key={b.key}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(160px, 1.6fr) 120px 110px 110px auto',
                        gap: 8,
                        alignItems: 'center',
                        padding: 10,
                        border: '1px solid var(--line)',
                        borderRadius: 'var(--radius)',
                        background: 'var(--surface)',
                      }}
                    >
                      <input
                        className="input input-plain"
                        style={{ height: 38, fontSize: '0.86rem' }}
                        placeholder={`Kegiatan ${idx + 1} (mis. Basis Data)`}
                        value={b.judul}
                        onChange={(e) => ubahBaris(b.key, 'judul', e.target.value)}
                        maxLength={100}
                        autoFocus={idx === 0}
                      />
                      <select
                        className="input input-plain select"
                        style={{ height: 38, fontSize: '0.86rem' }}
                        value={b.hari}
                        onChange={(e) => ubahBaris(b.key, 'hari', Number(e.target.value))}
                        aria-label={`Hari baris ${idx + 1}`}
                      >
                        {HARI.map((h) => (
                          <option key={h.value} value={h.value}>{NAMA_HARI_PANJANG[h.value]}</option>
                        ))}
                      </select>
                      <input
                        className="input input-plain"
                        style={{ height: 38, fontSize: '0.86rem' }}
                        type="time"
                        value={b.jam_mulai}
                        onChange={(e) => ubahBaris(b.key, 'jam_mulai', e.target.value)}
                        aria-label={`Jam mulai baris ${idx + 1}`}
                      />
                      <input
                        className="input input-plain"
                        style={{ height: 38, fontSize: '0.86rem' }}
                        type="time"
                        value={b.jam_selesai}
                        onChange={(e) => ubahBaris(b.key, 'jam_selesai', e.target.value)}
                        aria-label={`Jam selesai baris ${idx + 1}`}
                      />
                      <button
                        type="button"
                        className="icon-action danger"
                        onClick={() => hapusBaris(b.key)}
                        disabled={daftar.length === 1 || saving}
                        aria-label={`Hapus baris ${idx + 1}`}
                        title="Hapus baris"
                      >
                        <Icon name="x" size={16} />
                      </button>
                    </div>
                  ) : (
                    <div
                      key={b.key}
                      style={{
                        display: 'grid',
                        gap: 8,
                        padding: 10,
                        border: '1px solid var(--line)',
                        borderRadius: 'var(--radius)',
                        background: 'var(--surface)',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <input
                          className="input input-plain"
                          style={{ height: 38, fontSize: '0.86rem', flex: 1 }}
                          placeholder={`Kegiatan ${idx + 1} (mis. Dinas Bandung, Seminar, Rapat)`}
                          value={b.judul}
                          onChange={(e) => ubahBaris(b.key, 'judul', e.target.value)}
                          maxLength={100}
                          autoFocus={idx === 0}
                        />
                        <button
                          type="button"
                          className="icon-action danger"
                          onClick={() => hapusBaris(b.key)}
                          disabled={daftar.length === 1 || saving}
                          aria-label={`Hapus baris ${idx + 1}`}
                          title="Hapus baris"
                        >
                          <Icon name="x" size={16} />
                        </button>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 110px 110px', gap: 8 }}>
                        <div>
                          <span className="cell-sub" style={{ display: 'block', marginBottom: 3 }}>Dari tanggal</span>
                          <input
                            className="input input-plain"
                            style={{ height: 36, fontSize: '0.84rem' }}
                            type="date"
                            value={b.tanggal}
                            onChange={(e) => ubahBaris(b.key, 'tanggal', e.target.value)}
                            aria-label={`Dari tanggal baris ${idx + 1}`}
                          />
                        </div>
                        <div>
                          <span className="cell-sub" style={{ display: 'block', marginBottom: 3 }}>Sampai tanggal</span>
                          <input
                            className="input input-plain"
                            style={{ height: 36, fontSize: '0.84rem' }}
                            type="date"
                            min={b.tanggal || undefined}
                            value={b.tanggal_selesai}
                            onChange={(e) => ubahBaris(b.key, 'tanggal_selesai', e.target.value)}
                            aria-label={`Sampai tanggal baris ${idx + 1}`}
                          />
                        </div>
                        <div>
                          <span className="cell-sub" style={{ display: 'block', marginBottom: 3 }}>Jam mulai</span>
                          <input
                            className="input input-plain"
                            style={{ height: 36, fontSize: '0.84rem' }}
                            type="time"
                            value={b.jam_mulai}
                            onChange={(e) => ubahBaris(b.key, 'jam_mulai', e.target.value)}
                            disabled={b.seharian}
                            aria-label={`Jam mulai baris ${idx + 1}`}
                          />
                        </div>
                        <div>
                          <span className="cell-sub" style={{ display: 'block', marginBottom: 3 }}>Jam selesai</span>
                          <input
                            className="input input-plain"
                            style={{ height: 36, fontSize: '0.84rem' }}
                            type="time"
                            value={b.jam_selesai}
                            onChange={(e) => ubahBaris(b.key, 'jam_selesai', e.target.value)}
                            disabled={b.seharian}
                            aria-label={`Jam selesai baris ${idx + 1}`}
                          />
                        </div>
                      </div>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: 'var(--muted)', cursor: 'pointer', width: 'fit-content' }}>
                        <input
                          type="checkbox"
                          checked={b.seharian}
                          onChange={(e) => ubahBaris(b.key, 'seharian', e.target.checked)}
                        />
                        Seharian penuh (00:00–23:59{b.tanggal_selesai > b.tanggal ? ' setiap hari dalam rentang tanggal' : ''})
                      </label>
                    </div>
                  )
                ))}
              </div>
              {errors.daftar && <span className="field-error" style={{ marginTop: 6 }}>{errors.daftar}</span>}
            </div>
          </>
        ) : (
          <>
            <div className="field field-full">
              <span className="field-label">Nama kegiatan</span>
              <input
                className="input input-plain"
                value={form.judul}
                onChange={set('judul')}
                placeholder="Contoh: Mengajar Basis Data (S1), Rapat prodi"
                maxLength={100}
                autoFocus
              />
              {errors.judul && <span className="field-error">{errors.judul}</span>}
            </div>

            {isEdit && (
              <div className="field field-full">
                <span className="field-label">Jenis</span>
                <div className="segmented" role="radiogroup" aria-label="Jenis kegiatan">
                  {JENIS.map((j) => (
                    <label key={j.value} className={form.jenis === j.value ? 'active' : ''}>
                      <input type="radio" name="jenis" value={j.value} checked={form.jenis === j.value} onChange={set('jenis')} />
                      {j.label}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {form.jenis === 'rutin' ? (
              <>
                <div className="field field-full">
                  <span className="field-label">Hari</span>
                  <div className="day-picker" role="group" aria-label="Hari kegiatan">
                    {HARI.map((h) => (
                      <button
                        key={h.value}
                        type="button"
                        className={`day-chip ${Number(form.hari) === h.value ? 'active' : ''}`}
                        aria-pressed={Number(form.hari) === h.value}
                        onClick={() => setForm((f) => ({ ...f, hari: h.value }))}
                      >
                        {h.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field">
                  <span className="field-label">Berlaku mulai</span>
                  <input className="input input-plain" type="date" value={form.tanggal_mulai} onChange={set('tanggal_mulai')} />
                </div>
                <div className="field field-span-2">
                  <span className="field-label">Berlaku sampai</span>
                  <input className="input input-plain" type="date" value={form.tanggal_selesai} onChange={set('tanggal_selesai')} />
                  {errors.periode ? <span className="field-error">{errors.periode}</span> : <span className="field-hint">Misalnya akhir semester. Maksimal 1 tahun.</span>}
                </div>
              </>
            ) : (
              <div className="field">
                <span className="field-label">Tanggal</span>
                <input className="input input-plain" type="date" value={form.tanggal} onChange={set('tanggal')} />
                {errors.tanggal && <span className="field-error">{errors.tanggal}</span>}
              </div>
            )}

            <div className="field">
              <span className="field-label">Jam mulai</span>
              <input className="input input-plain" type="time" value={form.jam_mulai} onChange={set('jam_mulai')} />
            </div>
            <div className="field">
              <span className="field-label">Jam selesai</span>
              <input className="input input-plain" type="time" value={form.jam_selesai} onChange={set('jam_selesai')} />
              {errors.jam && <span className="field-error">{errors.jam}</span>}
            </div>
          </>
        )}
      </form>
      )}
    </Modal>
  );
}

export default KegiatanFormModal;
