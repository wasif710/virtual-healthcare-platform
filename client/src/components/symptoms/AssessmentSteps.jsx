const stages = ['Symptoms', 'Follow-up questions', 'Review and guidance', 'Find a doctor'];

export default function AssessmentSteps({ current }) {
  return <ol className="sc-stages" aria-label="Assessment stages">
    {stages.map((stage, index) => <li key={stage} aria-current={index + 1 === current ? 'step' : undefined}>
      <span aria-hidden="true">{index + 1}</span> {stage}
    </li>)}
  </ol>;
}
