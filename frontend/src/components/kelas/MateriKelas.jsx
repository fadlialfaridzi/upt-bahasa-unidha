// Komponen materi ruang kelas: formulir unggah (dosen), kartu berkas, pratinjau, edit judul, dan unduhan lewat API.
import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../services/api.js';
import Icon from '../ui/Icon.jsx';
import Modal from '../ui/Modal.jsx';

export const ukuranTeks = (b) => {
  if (b === null || b === undefined) return 'berkas tidak ditemukan';
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
};

export const KELOMPOK_EKS = {
  pdf: 'PDF', doc: 'DOC', docx: 'DOC', ppt: 'PPT', pptx: 'PPT', xls: 'XLS', xlsx: 'XLS',
  txt: 'TXT', jpg: 'IMG', jpeg: 'IMG', png: 'IMG', zip: 'ZIP', rar: 'ZIP', mp3: 'AUD', mp4: 'VID',
};

const MIME_PREVIEW = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  mp3: 'audio/mpeg',
  mp4: 'video/mp4',
};

/** Unduh materi lewat API yang mengecek akses (bukan tautan publik). */
export async function unduhMateri(m) {
  const res = await api.get(`/materi/${m.id_materi}/unduh`, { responseType: 'blob', timeout: 0 });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = m.nama_file;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Kartu berkas: label ekstensi berwarna, nama berkas, ukuran, pratinjau, unduh (+ edit/hapus untuk dosen). */
export function BerkasMateri({ m, onUbah, onHapus }) {
  const [sibuk, setSibuk] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [memuatPreview, setMemuatPreview] = useState(false);
  const [editBuka, setEditBuka] = useState(false);
  const [judulBaru, setJudulBaru] = useState(m.judul);
  const [simpanEdit, setSimpanEdit] = useState(false);

  const eks = (m.ekstensi || '').toLowerCase();
  const bisaPreview = Boolean(MIME_PREVIEW[eks]) && m.ukuran !== null;
  const kelompok = KELOMPOK_EKS[eks] || (eks || 'file').toUpperCase().slice(0, 4);

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const tutupPreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  };

  const bukaPreview = async () => {
    setMemuatPreview(true);
    try {
      const res = await api.get(`/materi/${m.id_materi}/unduh?inline=1`, { responseType: 'blob', timeout: 0 });
      const blob = new Blob([res.data], { type: MIME_PREVIEW[eks] });
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      toast.error('Gagal memuat pratinjau materi');
    } finally {
      setMemuatPreview(false);
    }
  };

  const unduh = async () => {
    setSibuk(true);
    try {
      await unduhMateri(m);
    } catch {
      toast.error('Gagal mengunduh materi');
    } finally {
      setSibuk(false);
    }
  };

  const kirimEdit = async (e) => {
    e.preventDefault();
    const bersih = judulBaru.trim();
    if (bersih.length < 3) {
      toast.error('Judul materi minimal 3 karakter');
      return;
    }
    setSimpanEdit(true);
    try {
      await onUbah(m, bersih);
      setEditBuka(false);
    } finally {
      setSimpanEdit(false);
    }
  };

  return (
    <>
      <div className="berkas">
        <span className={`materi-eks eks-${kelompok.toLowerCase()}`}>{kelompok}</span>
        <div className="materi-info">
          <strong>{m.judul}</strong>
          <span>{m.nama_file} · {ukuranTeks(m.ukuran)}</span>
        </div>
        <div className="action-group">
          {bisaPreview && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={bukaPreview}
              disabled={memuatPreview}
              aria-label={`Pratinjau ${m.judul}`}
            >
              <Icon name="eye" size={14} /> {memuatPreview ? 'Memuat...' : 'Pratinjau'}
            </button>
          )}
          <button type="button" className="btn btn-outline btn-sm" onClick={unduh} disabled={sibuk || m.ukuran === null}>
            <Icon name="download" size={14} /> {sibuk ? 'Mengunduh...' : 'Unduh'}
          </button>
          {onUbah && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => { setJudulBaru(m.judul); setEditBuka(true); }}
              aria-label={`Edit judul ${m.judul}`}
            >
              <Icon name="pencil" size={15} />
            </button>
          )}
          {onHapus && (
            <button type="button" className="icon-btn" onClick={() => onHapus(m)} aria-label={`Hapus ${m.judul}`}>
              <Icon name="trash" size={16} />
            </button>
          )}
        </div>
      </div>

      {previewUrl && (
        <Modal
          title={m.judul}
          subtitle={`${m.nama_file} · ${ukuranTeks(m.ukuran)}`}
          size="lg"
          onClose={tutupPreview}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={tutupPreview}>Tutup</button>
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline"
              >
                <Icon name="eye" size={15} /> Buka di tab baru
              </a>
              <button type="button" className="btn btn-primary" onClick={unduh} disabled={sibuk}>
                <Icon name="download" size={15} /> {sibuk ? 'Mengunduh...' : 'Unduh berkas'}
              </button>
            </>
          }
        >
          {eks === 'pdf' ? (
            <iframe
              className="materi-preview-frame"
              src={`${previewUrl}#navpanes=0&view=FitH`}
              title={`Pratinjau ${m.judul}`}
            />
          ) : eks === 'mp3' ? (
            <div className="materi-preview-media-wrap">
              <audio className="materi-preview-audio" controls autoPlay src={previewUrl} />
            </div>
          ) : eks === 'mp4' ? (
            <div className="materi-preview-media-wrap">
              <video className="materi-preview-video" controls src={previewUrl} />
            </div>
          ) : (
            <div className="materi-preview-img-wrap">
              <img className="materi-preview-img" src={previewUrl} alt={m.judul} />
            </div>
          )}
        </Modal>
      )}

      {editBuka && (
        <Modal
          title="Ubah judul materi"
          subtitle={m.nama_file}
          size="sm"
          busy={simpanEdit}
          onClose={() => setEditBuka(false)}
          footer={
            <>
              <button type="button" className="btn btn-outline" onClick={() => setEditBuka(false)} disabled={simpanEdit}>Batal</button>
              <button
                type="submit"
                form={`form-edit-materi-${m.id_materi}`}
                className="btn btn-primary"
                disabled={simpanEdit || judulBaru.trim().length < 3}
              >
                {simpanEdit ? 'Menyimpan...' : 'Simpan'}
              </button>
            </>
          }
        >
          <form id={`form-edit-materi-${m.id_materi}`} onSubmit={kirimEdit}>
            <div className="field">
              <label className="field-label" htmlFor={`edit-judul-materi-${m.id_materi}`}>Judul materi</label>
              <input
                id={`edit-judul-materi-${m.id_materi}`}
                className="input input-plain"
                value={judulBaru}
                maxLength={150}
                onChange={(e) => setJudulBaru(e.target.value)}
                disabled={simpanEdit}
                autoFocus
              />
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}

/** Formulir unggah materi untuk dosen pengampu. */
export function FormUnggahMateri({ idKelas, batas, onSelesai }) {
  const [judul, setJudul] = useState('');
  const [file, setFile] = useState(null);
  const [progres, setProgres] = useState(null);
  const [error, setError] = useState('');
  const [seret, setSeret] = useState(false);
  const inputRef = useRef(null);

  const pilihFile = (f) => {
    setError('');
    if (!f) return;
    const eks = `.${f.name.split('.').pop().toLowerCase()}`;
    if (!batas.ekstensi.includes(eks)) return setError(`Tipe berkas ${eks} tidak didukung`);
    if (f.size > batas.maks_mb * 1024 * 1024) return setError(`Ukuran berkas maksimal ${batas.maks_mb} MB`);
    setFile(f);
    if (!judul.trim()) setJudul(f.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 150));
  };

  const kirim = async (e) => {
    e.preventDefault();
    if (!file) return setError('Pilih berkas materi');
    if (judul.trim().length < 3) return setError('Judul minimal 3 karakter');
    const form = new FormData();
    form.append('judul', judul.trim());
    form.append('file', file);
    setProgres(0);
    try {
      const res = await api.post(`/materi/kelas/${idKelas}`, form, {
        timeout: 0,
        onUploadProgress: (ev) => ev.total && setProgres(Math.round((ev.loaded / ev.total) * 100)),
      });
      toast.success(res.data.message);
      setJudul('');
      setFile(null);
      if (inputRef.current) inputRef.current.value = '';
      onSelesai();
    } catch (err) {
      setError(err.response?.data?.message || 'Gagal mengunggah materi');
    } finally {
      setProgres(null);
    }
  };

  const sibuk = progres !== null;
  return (
    <form className="materi-form-isi" onSubmit={kirim}>
      <label
        className={`dropzone${seret ? ' is-seret' : ''}${file ? ' is-terisi' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setSeret(true); }}
        onDragLeave={() => setSeret(false)}
        onDrop={(e) => { e.preventDefault(); setSeret(false); pilihFile(e.dataTransfer.files?.[0]); }}
      >
        <input ref={inputRef} type="file" accept={batas.ekstensi.join(',')} onChange={(e) => pilihFile(e.target.files?.[0])} disabled={sibuk} />
        <Icon name={file ? 'file' : 'upload'} size={26} />
        {file ? (
          <span><strong>{file.name}</strong> · {ukuranTeks(file.size)}<em>Klik untuk mengganti berkas</em></span>
        ) : (
          <span><strong>Pilih berkas</strong> atau seret ke sini<em>Maks. {batas.maks_mb} MB · PDF, Word, PowerPoint, Excel, gambar, ZIP, audio/video</em></span>
        )}
      </label>
      <div className="field">
        <label className="field-label" htmlFor="judul-materi">Judul materi</label>
        <input
          id="judul-materi"
          className="input input-plain"
          value={judul}
          maxLength={150}
          onChange={(e) => { setJudul(e.target.value); setError(''); }}
          placeholder="Contoh: Pertemuan 3 - Listening Part B"
          disabled={sibuk}
        />
      </div>
      {error && <p className="field-error">{error}</p>}
      {sibuk && (
        <div className="meter" role="progressbar" aria-valuenow={progres} aria-valuemin={0} aria-valuemax={100} aria-label="Progres unggah">
          <span className="meter-fill" style={{ width: `${progres}%` }} />
        </div>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={sibuk}>
        <Icon name="upload" size={16} /> {sibuk ? `Mengunggah ${progres}%` : 'Unggah & bagikan ke kelas'}
      </button>
    </form>
  );
}
