export function ReportFeedback({ loading, error }) {
  if (loading) return <p className="report-feedback" role="status">Loading report…</p>;
  if (error) return <p className="alert alert-danger" role="alert">{error}</p>;
  return null;
}

export function ReportPagination({ pagination, onChange }) {
  if (pagination.totalPages === 1 && pagination.page === 1) return null;
  return (
    <nav className="report-pagination" aria-label="Report pages">
      <button type="button" className="vh-button vh-button--outline" disabled={pagination.page <= 1}
        onClick={() => onChange(pagination.page - 1)}>Previous</button>
      <span>Page {pagination.page} of {pagination.totalPages}</span>
      <button type="button" className="vh-button vh-button--outline" disabled={pagination.page >= pagination.totalPages}
        onClick={() => onChange(pagination.page + 1)}>Next</button>
    </nav>
  );
}
