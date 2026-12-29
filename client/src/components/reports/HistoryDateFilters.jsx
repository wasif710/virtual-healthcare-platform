export default function HistoryDateFilters({ from, through, onApply, resetRange }) {
  return <form key={`${from}:${through}`} className="report-date-filters" onSubmit={(event) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const through = fields.get('through') || resetRange?.().through || '';
    event.currentTarget.elements.namedItem('through').value = through;
    onApply({ from: fields.get('from'), through });
  }}>
    <label>From date<input className="form-control" name="from" type="date" defaultValue={from} /></label>
    <label>Through date<input className="form-control" name="through" type="date" defaultValue={through} /></label>
    <button type="submit" className="btn btn-outline-secondary">Apply dates</button>
    <button type="button" className="btn btn-outline-secondary" onClick={(event) => {
      const range = resetRange ? resetRange() : { from: '', through: '' };
      event.currentTarget.form.elements.namedItem('from').value = range.from;
      event.currentTarget.form.elements.namedItem('through').value = range.through;
      onApply(range);
    }}>{resetRange ? 'Reset dates' : 'Clear dates'}</button>
  </form>;
}
