// Presentation is derived from the saved assessment, never a new diagnosis.
// Clinical urgency, emergency handling and queue order remain unchanged.
export function symptomPresentation(result, input = {}) {
  const rules = Array.isArray(result.matchedRules) ? result.matchedRules : [];
  const context = input.careContext || 'none';
  const cancer = context === 'cancer-concern' || context === 'cancer-diagnosed';
  const focus = rules.includes('emergency:chest') ? 'Possible heart attack signs'
    : rules.includes('emergency:breathing') ? 'Severe breathing difficulty'
      : result.level === 'emergency' ? 'Emergency signs reported'
        : cancer ? 'Cancer-related concern' : null;
  const contextLabel = context === 'cancer-diagnosed' ? 'Patient reports an existing cancer diagnosis'
    : context === 'cancer-concern' ? 'Patient requests review of a cancer-related concern' : null;
  if (result.level === 'emergency') return {
    category: 'emergency', tone: 'emergency', title: focus, action: result.action,
    focus, contextLabel, timing: 'Seek emergency help now',
  };
  if (result.level === 'urgent') {
    const reviewOnly = rules.length > 0 && rules.every((code) =>
      ['scope:child', 'risk:older-adult', 'duration:persistent'].includes(code));
    return {
      category: reviewOnly ? 'review' : 'urgent', tone: reviewOnly ? 'review' : 'urgent',
      title: reviewOnly ? 'Clinical review recommended' : 'Same-day assessment recommended',
      action: 'Contact a clinician today for advice about the answers listed below. Choose care that is available within this timeframe.',
      focus, contextLabel, timing: 'Contact a clinician today',
    };
  }
  // Unknown categories cannot be presented as an ordinary result.
  if (result.level !== 'guidance') return {
    category: 'review', tone: 'review', title: 'Clinical review recommended',
    action: result.action || 'Contact a clinician for individual advice.',
    focus, contextLabel, timing: 'Follow the recorded guidance',
  };
  return {
    category: cancer ? 'review' : 'routine', tone: 'review',
    title: cancer ? 'Specialist review recommended' : 'Routine consultation',
    action: cancer ? 'Discuss your reported concern or existing diagnosis with your treating doctor. This assessment does not identify or rule out cancer.'
      : 'Choose a relevant doctor for evaluation. Contact a clinician if symptoms persist, worsen, or concern you.',
    focus, contextLabel, timing: cancer ? 'Arrange specialist review' : 'Choose a doctor for evaluation',
  };
}
