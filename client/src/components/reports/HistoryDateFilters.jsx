export default function HistoryDateFilters({ from, through, onApply }) {
  return <form key={`${from}:${through}`} className="report-date-filters" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    onApply({ from: fields.get('from'), through: fields.get('through') });
  }}>
    <label>From date<input className="form-control" name="from" type="date" defaultValue={from} /></label>
    <label>Through date<input className="form-control" name="through" type="date" defaultValue={through} /></label>
    <button type="submit" className="btn btn-outline-secondary">Apply dates</button>
    <button type="button" className="btn btn-outline-secondary" onClick={(event) => {
      event.currentTarget.form.reset();
      onApply({ from: '', through: '' });
    }}>Clear dates</button>
  </form>;
}
