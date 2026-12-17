import { useState } from 'react';

export default function SymptomPicker({ catalog, form, inlineQuestionCodes, onToggle, onDetail, onGuidedAnswer }) {
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const selected = catalog.symptoms.filter(({ code }) => form.symptoms.includes(code));
  const visible = term ? catalog.symptoms.filter(({ label, aliases }) =>
    [label, ...(aliases ?? [])].some((value) => value.toLowerCase().includes(term)))
    : catalog.categories.find(({ code }) => code === category)?.symptoms ?? [];

  return <section className="sc-picker" aria-labelledby="sc-picker-title">
    <h3 id="sc-picker-title">Choose a symptom category</h3>
    <label className="sc-context-field">Search symptoms
      <input type="search" placeholder="Try cough, khansi or bukhar" value={search} onChange={(event) => setSearch(event.target.value)} />
    </label>
    <div className="sc-category-buttons" role="group" aria-label="Symptom categories">
      {catalog.categories.map(({ code, label }) => <button type="button" key={code}
        aria-pressed={!term && category === code} onClick={() => { setSearch(''); setCategory(code); }}>{label}</button>)}
    </div>
    {selected.length > 0 && <div className="sc-selected-symptoms" aria-label="Selected symptoms">
      {selected.map(({ code, label }) => <button type="button" key={code} aria-label={'Remove ' + label}
        onClick={() => onToggle(code)}>{label} <span aria-hidden="true">×</span></button>)}
    </div>}
    {term && !visible.length && <p role="status">No symptoms match your search.</p>}
    {visible.length > 0 && <div className="sc-symptoms">{visible.map(({ code, label }) => {
      const checked = form.symptoms.includes(code);
      const questions = catalog.questionnaire.filter((item) => inlineQuestionCodes.includes(item.code) && item.when.includes(code));
      const details = catalog.symptomDetails.filter((detail) => detail.symptom === code);
      return <div className="sc-symptom-entry" key={code}>
        <label className={checked ? 'is-selected' : ''}>
          <input type="checkbox" checked={checked} onChange={() => onToggle(code)} />
          {label}
        </label>
        {checked && (questions.length > 0 || details.length > 0) && <div className="sc-inline-details">
          {questions.map((item) => <label key={item.code}>{item.label}
            <select value={form.details[item.code] ?? ''} onChange={(event) => onGuidedAnswer(item.code, event.target.value)}>
              <option value="">Answer now or in follow-ups</option>
              {item.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>)}
          {details.map(({ key, label, options }) => <label key={key}>{label}
            <select value={form.symptomDetails[key] ?? ''} onChange={(event) => onDetail(key, event.target.value)}>
              <option value="">Optional</option>
              {options.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>)}
        </div>}
      </div>;
    })}</div>}
  </section>;
}
