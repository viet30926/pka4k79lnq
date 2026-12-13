-- Default Vietnamese high-school subjects (reference data). Teachers can add or disable subjects in the app.
INSERT OR IGNORE INTO subjects (id, name, is_active, sort_order, created_at) VALUES
  ('sub_toan',   'Toán',                              1, 1,  '2026-01-01T00:00:00.000Z'),
  ('sub_van',    'Ngữ văn',                           1, 2,  '2026-01-01T00:00:00.000Z'),
  ('sub_anh',    'Tiếng Anh',                         1, 3,  '2026-01-01T00:00:00.000Z'),
  ('sub_ly',     'Vật lí',                            1, 4,  '2026-01-01T00:00:00.000Z'),
  ('sub_hoa',    'Hóa học',                           1, 5,  '2026-01-01T00:00:00.000Z'),
  ('sub_sinh',   'Sinh học',                          1, 6,  '2026-01-01T00:00:00.000Z'),
  ('sub_su',     'Lịch sử',                           1, 7,  '2026-01-01T00:00:00.000Z'),
  ('sub_dia',    'Địa lí',                            1, 8,  '2026-01-01T00:00:00.000Z'),
  ('sub_ktpl',   'Giáo dục kinh tế và pháp luật',     1, 9,  '2026-01-01T00:00:00.000Z'),
  ('sub_tin',    'Tin học',                           1, 10, '2026-01-01T00:00:00.000Z'),
  ('sub_congnghe','Công nghệ',                        1, 11, '2026-01-01T00:00:00.000Z');
