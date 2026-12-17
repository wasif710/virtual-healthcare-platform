import { createHash } from 'node:crypto';
import { pakistanMonth } from '../src/constants/diseaseMapCatalog.js';
import { previousMonth } from '../src/services/diseaseMapService.js';
import { activeQuestions, EMERGENCY, evaluateSymptoms } from '../src/services/symptomEngine.js';
import { addCareReservations } from '../src/services/careScheduleStore.js';

const day = 86400000;
const halfHour = 1800000;
const email = (label) => `${label}@vph-demo.example`;
export const demoId = (label) => createHash('sha256').update(`vph-committee:${label}`).digest('hex').slice(0, 24);
const uuid = (label) => `${demoId(label).slice(0, 8)}-0000-4000-8000-${demoId(label).slice(12)}`;
const specialties = ['pulmonology', 'general-medicine', 'internal-medicine', 'cardiology', 'dermatology',
  'neurology', 'pediatrics', 'orthopedics', 'oncology', 'psychiatry'];
const summary = JSON.stringify({ complaint: 'Consultation history.', findings: 'No detailed findings recorded.',
  assessment: 'No clinical assessment recorded.', advice: 'No detailed advice recorded.', followUp: 'Review the follow-up plan.' });

export async function seedCommitteeFixtures(query, passwords, anchor, { roster, adminId } = {}) {
  const names = (kind, index) => `DEMO ${kind} ${String(index).padStart(2, '0')}`;
  const patientName = (index) => roster?.patients[index - 1]?.fullName ?? names('Patient', index);
  const doctorName = (index) => roster?.doctors[index - 1]?.fullName ?? names('Doctor', index);
  const former = (offset) => new Date(anchor.getTime() - offset * day);
  const future = (offset) => new Date(anchor.getTime() + offset * day);
  async function staff(label, name, password, roles, address = email(label)) {
    const id = demoId(label);
    await query(`INSERT INTO vph.users (id,full_name,email,password_hash,roles)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING`, [id, name, address, password, roles]);
    return id;
  }
  const admin = adminId ?? await staff('admin', 'DEMO Administrator', passwords.admin, ['user', 'admin']);
  for (let index = 1; index <= (roster?.patients.length ?? 50); index++) {
    const person = roster?.patients[index - 1];
    await staff(`patient${index}`, patientName(index), person?.passwordHash ?? passwords.patient, ['user'], person?.email);
  }
  async function slot(doctor, label, starts, status) {
    const id = demoId(`slot:${label}`);
    await query(`INSERT INTO vph.consultation_slots
      (id,doctor_id,doctor_profile_id,starts_at,ends_at,mode,fee_pkr,clinic_address,status)
      VALUES ($1,$2,$3,$4,$5,'in-person',500,'VHP Clinic, Abbottabad',$6) ON CONFLICT (id) DO NOTHING`,
    [id, demoId(`doctor${doctor}`), demoId(`profile${doctor}`), starts, new Date(starts.getTime() + halfHour), status]);
    return id;
  }
  const rosterSpecialties = roster?.doctors.map((doctor) => doctor.specialty) ?? specialties;
  for (const [offset, specialty] of rosterSpecialties.entries()) {
    const index = offset + 1;
    const person = roster?.doctors[offset];
    const doctor = await staff(`doctor${index}`, doctorName(index), person?.passwordHash ?? passwords.doctor, ['user', 'doctor'], person?.email);
    await query(`INSERT INTO vph.doctor_profiles (id,user_id,professional_name,registration_number,specialty,qualification,
      experience_years,phone,city,workplace,biography,status)
      VALUES ($1,$2,$3,$4,$5,'',5,'+12025550147','Abbottabad','VHP Clinic',
      '','approved') ON CONFLICT (id) DO NOTHING`,
    [demoId(`profile${index}`), doctor, doctorName(index), `VPH-DEMO-${index}`, specialty]);
    await slot(index, `available:${index}:1`, future(2), 'available');
    await slot(index, `available:${index}:2`, future(4), 'available');
  }

  async function appointment(label, doctor, patient, starts, status = 'completed') {
    const booking = demoId(`booking:${label}`);
    const doctorId = demoId(`doctor${doctor}`), patientId = demoId(`patient${patient}`);
    const slotId = await slot(doctor, label, starts, 'booked');
    const bookedAt = new Date(starts.getTime() - day);
    const completedAt = new Date(starts.getTime() + 20 * 60000);
    const inserted = await query(`INSERT INTO vph.appointments (id,slot_id,doctor_id,patient_id,reason,booked_at)
      VALUES ($1,$2,$3,$4,'Consultation appointment.',$5) ON CONFLICT (id) DO NOTHING`,
    [booking, slotId, doctorId, patientId, bookedAt]);
    await query(`INSERT INTO vph.consultations (appointment_id,status,version,started_at,completed_at,recorded_by,summary,no_show_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (appointment_id) DO NOTHING`,
    [booking, status, status === 'completed' ? 3 : 1, status === 'completed' ? starts : null,
      status === 'completed' ? completedAt : null, status === 'completed' ? doctorId : null,
      status === 'completed' ? summary : null, status === 'no-show' ? completedAt : null]);
    if (status === 'scheduled' && inserted.rowCount) {
      await addCareReservations(query, [doctorId, patientId], starts, new Date(starts.getTime() + halfHour), { bookingId: booking });
    }
    return { booking, slotId, doctorId, patientId, completedAt };
  }

  const primary = await appointment('repeat:1', 1, 1, former(1));
  for (let index = 2; index <= 6; index++) await appointment(`repeat:${index}`, 1, 1, former(index * 8));
  for (let index = 1; index <= 5; index++) await appointment(`five:${index}`, 1, 2, former(index * 8 + 1));
  await appointment('second-doctor', 2, 1, former(2));
  await appointment('no-show', 1, 2, former(3), 'no-show');
  const billing = await appointment('billing', 1, 1, future(3), 'scheduled');

  const input = { age: 30, symptoms: ['fever', 'cough', 'aches'], days: 2, severity: 'mild',
    flags: Object.fromEntries(EMERGENCY.map(({ code }) => [code, 'no'])),
    answers: Object.fromEntries(activeQuestions(['fever', 'cough', 'aches']).map(({ code }) => [code, 'no'])) };
  const triage = JSON.stringify(input);
  const month = pakistanMonth(anchor);
  for (const [period, reportingMonth] of [month, previousMonth(month)].entries()) {
    for (let index = 3; index <= 5; index++) {
      const label = `heatmap:${period}:${index}`;
      const at = period ? new Date(`${reportingMonth}-15T0${index}:00:00Z`) : new Date(former(0).getTime() - index * halfHour);
      const linked = await appointment(label, 3, index, at);
      await query(`INSERT INTO vph.health_cases (id,user_id,title,description,concern_type,clinical_status,creation_key,created_at,updated_at)
        VALUES ($1,$2,'Respiratory symptoms','Respiratory symptoms recorded for review.','symptoms','active',$3,$4,$4)
        ON CONFLICT (id) DO NOTHING`, [demoId(`case:${label}`), linked.patientId, uuid(`case:${label}`), at]);
      await query(`INSERT INTO vph.disease_reports (id,health_case,patient,doctor,slot,booking_id,synthetic,disease,city,reporting_month)
        VALUES ($1,$2,$3,$4,$5,$6,true,'influenza','abbottabad',$7) ON CONFLICT (id) DO NOTHING`,
      [demoId(`report:${label}`), demoId(`case:${label}`), linked.patientId, linked.doctorId, linked.slotId, linked.booking, reportingMonth]);
    }
  }
  await query(`INSERT INTO vph.health_profiles (id,user_id,blood_group,allergy_status) VALUES ($1,$2,'A+','unknown')
    ON CONFLICT (id) DO NOTHING`, [demoId('health-profile'), primary.patientId]);
  await query(`INSERT INTO vph.health_cases (id,user_id,title,description,concern_type,creation_key)
    VALUES ($1,$2,'Consultation intake','Symptoms recorded for consultation.','symptoms',$3)
    ON CONFLICT (id) DO NOTHING`, [demoId('intake'), primary.patientId, uuid('intake')]);
  await query(`INSERT INTO vph.symptom_assessments (id,user_id,creation_key,fingerprint,input,result,case_creation_key)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`, [demoId('triage'), primary.patientId, uuid('triage'),
    createHash('sha256').update(triage).digest('hex'), triage, JSON.stringify(evaluateSymptoms(input)), uuid('intake')]);
  await query(`INSERT INTO vph.follow_up_plans (id,doctor,patient,slot,booking_id,consultation_at,case_title,review_at,instructions)
    VALUES ($1,$2,$3,$4,$5,$6,'Follow-up consultation',$7,'Arrange a separate review appointment.') ON CONFLICT (id) DO NOTHING`,
  [demoId('follow-up'), primary.doctorId, primary.patientId, primary.slotId, primary.booking, primary.completedAt, future(1)]);
  await query(`INSERT INTO vph.prescriptions (id,appointment_id,creation_key,medications,notes,status,issued_at)
    VALUES ($1,$2,$3,$4,'Sample prescription record.','issued',$5) ON CONFLICT (id) DO NOTHING`,
  [demoId('prescription'), primary.booking, uuid('prescription'), JSON.stringify([{ name: 'Sample prescription entry',
    dose: 'Demonstration only', route: 'Not applicable', frequency: 'No regimen', duration: 'No regimen', instructions: 'No medication or dosage specified.' }]), primary.completedAt]);
  await query(`INSERT INTO vph.lab_orders (id,appointment_id,creation_key,test_name,instructions,result,status,released_at)
    VALUES ($1,$2,$3,'Lab panel','No specific collection instructions recorded.','No clinical measurements recorded.','released',$4)
    ON CONFLICT (id) DO NOTHING`, [demoId('lab'), primary.booking, uuid('lab'), primary.completedAt]);
  await query(`INSERT INTO vph.lab_orders (id,appointment_id,creation_key,test_name,instructions)
    VALUES ($1,$2,$3,'Lab panel','No specific collection instructions recorded.') ON CONFLICT (id) DO NOTHING`,
  [demoId('lab-open'), primary.booking, uuid('lab-open')]);
  await query(`INSERT INTO vph.insurance_requests (id,appointment_id,plan_name,reference,request_note)
    VALUES ($1,$2,'Appointment review plan','VPH-DEMO-001','Internal VHP review.') ON CONFLICT (id) DO NOTHING`,
  [demoId('insurance'), billing.booking]);
  await query(`INSERT INTO vph.home_visits (id,patient_id,doctor_id,patient_name,doctor_name,city,address,contact_phone,reason,creation_key)
    VALUES ($1,$2,$3,$4,$5,'Abbottabad','Simulated visit location','+12025550147',
    'Home consultation requested.',$6) ON CONFLICT (id) DO NOTHING`,
  [demoId('visit'), primary.patientId, primary.doctorId, patientName(1), doctorName(1), uuid('visit')]);
  await query(`INSERT INTO vph.emergency_requests (id,patient,patient_name,contact_phone,city,address,description,creation_key)
    VALUES ($1,$2,$3,'+12025550147','Abbottabad','Simulated visit location','Assistance requested for dispatch simulation.',$4)
    ON CONFLICT (id) DO NOTHING`, [demoId('emergency'), primary.patientId, patientName(1), uuid('emergency')]);
  if (roster) {
    for (const [index, status] of [[2, 'dispatched'], [3, 'completed']]) {
      const patient = demoId(`patient${index}`);
      const states = status === 'completed' ? ['requested', 'dispatched', 'arrived', 'completed'] : ['requested', 'dispatched'];
      const events = states.map((entry, offset) => ({ status: entry, actor: offset ? admin : patient,
        note: 'Dispatch simulation status updated.', at: new Date(anchor.getTime() - (states.length - offset) * 60000) }));
      await query(`INSERT INTO vph.emergency_requests
        (id,patient,patient_name,contact_phone,city,address,description,creation_key,status,unit_reference,unit_busy,version,events)
        VALUES ($1,$2,$3,'+12025550147','Abbottabad','Simulated visit location','Assistance requested for dispatch simulation.',$4,$5,$6,$7,$8,$9)
        ON CONFLICT (id) DO NOTHING`, [demoId(`emergency:${index}`), patient, patientName(index),
        uuid(`emergency:${index}`), status, `DEMO-UNIT-${index}`, status === 'dispatched', states.length, JSON.stringify(events)]);
    }
  }
  await query(`INSERT INTO vph.wellness_articles (id,title,summary,body,category,status,reviewed_at,reviewed_by,published_at,created_by,updated_by,creation_key)
    VALUES ($1,'Using the wellness library','Committee demonstration content.','Browse wellness topics and review the references provided with each article.',
    'general','published',$2,$3,$2,$3,$3,$4) ON CONFLICT (id) DO NOTHING`, [demoId('wellness'), anchor, admin, uuid('wellness')]);
}
