import { ChevronLeft, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react';

export function AdminFeedback({ loading, error }) {
  return (
    <>
      {loading && <p className="admin-loading" role="status"><LoaderCircle size={19} aria-hidden="true" />Loading records…</p>}
      {error && <p className="alert alert-danger" role="alert">{error}</p>}
    </>
  );
}

export function AdminRefresh({ onClick, disabled }) {
  return (
    <button type="button" className="vh-button vh-button--outline" disabled={disabled} onClick={onClick}>
      <RefreshCw size={16} aria-hidden="true" />Refresh
    </button>
  );
}

export function AdminPager({ page, pages, onPage }) {
  if (pages <= 1) return null;

  return (
    <nav className="admin-pagination" aria-label="Management pages">
      <button className="btn btn-outline-secondary" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={16} aria-hidden="true" />Previous
      </button>
      <span aria-current="page">Page {page} of {pages}</span>
      <button className="btn btn-outline-secondary" type="button" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Next<ChevronRight size={16} aria-hidden="true" />
      </button>
    </nav>
  );
}
