const trainingCredentials = new Set([
  'synthetic credential', 'synthetic demo qualification', 'fictional qualification',
]);

export function displayDoctorQualification(qualification) {
  return trainingCredentials.has(qualification?.trim().toLowerCase()) ? 'Training profile' : qualification;
}
