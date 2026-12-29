export default function DateTimeFields({ label, value, onChange, step = 60 }) {
  const [date, time = ''] = value.split('T');
  return (
    <div className="d-flex flex-wrap gap-2">
      <label className="flex-grow-1">{label} date
        <input className="form-control" type="date" required value={date}
          onChange={(event) => onChange(event.target.value + 'T' + time)} />
      </label>
      <label className="flex-grow-1">{label} time
        <input className="form-control" type="time" required step={step} value={time}
          onChange={(event) => onChange(date + 'T' + event.target.value)} />
      </label>
    </div>
  );
}
