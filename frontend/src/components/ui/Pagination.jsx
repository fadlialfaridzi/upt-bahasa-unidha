const DEFAULT_OPTIONS = [5, 10, 20, 50];

export default function Pagination({
  total,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  options = DEFAULT_OPTIONS,
}) {
  if (total === 0) return null;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  return (
    <div className="table-pagination" role="navigation" aria-label="Navigasi halaman tabel">
      <div className="table-pagination-left">
        <label className="table-pagination-size">
          <span>Tampilkan</span>
          <select
            className="input input-plain select table-pagination-select"
            value={pageSize}
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            aria-label="Jumlah baris per halaman"
          >
            {options.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <span>baris</span>
        </label>
        <span className="table-pagination-info">
          Menampilkan {start}–{end} dari {total}
        </span>
      </div>

      <div className="table-pagination-nav">
        <button
          type="button"
          className="page-nav-btn"
          onClick={() => onPageChange(safePage - 1)}
          disabled={safePage <= 1}
          aria-label="Halaman sebelumnya"
        >
          <span aria-hidden="true">‹</span> Sebelumnya
        </button>
        <span className="table-pagination-counter">
          {safePage} / {totalPages}
        </span>
        <button
          type="button"
          className="page-nav-btn"
          onClick={() => onPageChange(safePage + 1)}
          disabled={safePage >= totalPages}
          aria-label="Halaman berikutnya"
        >
          Berikutnya <span aria-hidden="true">›</span>
        </button>
      </div>
    </div>
  );
}
