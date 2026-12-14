-- The exam number (SBD) differs for every exam, so students enter it per registration and it is stored
-- on the request. students.student_number is kept only as a legacy internal key: new students get their
-- own id there (SQLite cannot drop a NOT NULL UNIQUE column that other tables depend on without a risky rebuild).
ALTER TABLE review_requests ADD COLUMN exam_number TEXT NOT NULL DEFAULT '';
UPDATE review_requests
SET exam_number = COALESCE((SELECT s.student_number FROM students s WHERE s.id = review_requests.student_id), '');
CREATE INDEX idx_requests_exam_number ON review_requests(period_id, exam_number);
CREATE INDEX idx_students_class ON students(class_name);
