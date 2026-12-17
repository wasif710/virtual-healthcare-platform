BEGIN;

CREATE OR REPLACE VIEW vph.completed_consultations AS
    SELECT service_id, patient_id, doctor_id, service_type, service_at
      FROM vph.completed_services
     WHERE service_type IN ('online', 'in-person');

CREATE OR REPLACE VIEW vph.repeat_patients AS
    SELECT doctor_id, patient_id, count(*) AS completed_visits
      FROM vph.completed_consultations
     GROUP BY doctor_id, patient_id
    HAVING count(*) >= 6;

COMMIT;
