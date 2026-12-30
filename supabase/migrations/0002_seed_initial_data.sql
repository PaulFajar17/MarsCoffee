-- Seed awal Mars Shift berdasarkan Shift_Scedule_Bulanan.xlsx

INSERT INTO public.shift_codes (code, display_label, is_off, is_split, is_mid_extra, counts_as_morning, counts_as_evening, is_closing, sessions, total_hours, color_hex, aliases, sort_order) VALUES
  ('O',       'Libur',           true,  false, false, false, false, false, '[]'::jsonb, 0,  '#DC2626', ARRAY['OFF', 'LIBUR'], 1),
  ('EM',      'Early Morning',   false, false, false, true,  false, false, '[{"start":"06:00","end":"14:00"}]'::jsonb, 8,  '#93C5FD', ARRAY['6.00', '06.00'], 2),
  ('M',       'Morning',         false, false, false, true,  false, false, '[{"start":"07:00","end":"15:00"}]'::jsonb, 8,  '#0EA5E9', ARRAY['7.00', '07.00'], 3),
  ('M9',      'Morning 9',       false, false, false, true,  false, false, '[{"start":"09:00","end":"17:00"}]'::jsonb, 8,  '#EAB308', ARRAY['M 9', '9.00', '09.00'], 4),
  ('Mid11',   'Middle 11',       false, false, true,  false, false, false, '[{"start":"11:00","end":"19:00"}]'::jsonb, 8,  '#FACC15', ARRAY['Mid 11', 'MID 11', 'MID11'], 5),
  ('Mid13',   'Middle 13',       false, false, true,  false, false, false, '[{"start":"13:00","end":"21:00"}]'::jsonb, 8,  '#F97316', ARRAY['Mid 13', 'MID 13', 'MID13'], 6),
  ('A',       'Afternoon',       false, false, false, false, true,  true,  '[{"start":"15:00","end":"23:00"}]'::jsonb, 8,  '#D97706', ARRAY['15.00'], 7),
  ('EV',      'Evening',         false, false, false, false, true,  true,  '[{"start":"17:00","end":"23:00"}]'::jsonb, 6,  '#7BA7A0', ARRAY['17.00'], 8),
  ('Split',   'Split 07 & 19',   false, true,  false, true,  true,  true,  '[{"start":"07:00","end":"13:00"},{"start":"19:00","end":"23:00"}]'::jsonb, 10, '#15803D', ARRAY['SPLIT'], 9),
  ('Split11', 'Split 11 & 19',   false, true,  false, true,  true,  true,  '[{"start":"11:00","end":"15:00"},{"start":"19:00","end":"23:00"}]'::jsonb, 8,  '#1E3A8A', ARRAY['Split 11', 'SPLIT 11', 'SPLIT11'], 10),
  ('Split9',  'Split 09 & 18',   false, true,  false, true,  true,  true,  '[{"start":"09:00","end":"13:00"},{"start":"18:00","end":"23:00"}]'::jsonb, 9,  '#312E81', ARRAY['Split 9', 'SPLIT 9', 'SPLIT9'], 11)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.division_rules (division, leave_deadline_days_before, max_weekly_hour_diff, closing_time, min_rules) VALUES
  ('bar', 3, 2.0, '23:00', '{"weekday_min_open":1,"weekday_min_close":1,"weekend_min_morning":2,"weekend_min_evening":2,"prefer_off_days":[1,2,3,4]}'::jsonb),
  ('kitchen', 3, 2.0, '23:00', '{"daily_min_morning":2,"daily_min_evening":2,"require_leader":true,"split_counts_both":true}'::jsonb)
ON CONFLICT (division) DO NOTHING;

-- Data awal Bar (4 staf) & Kitchen (7 staf)
INSERT INTO public.staff_members (full_name, short_name, division, position, app_role, is_leader, badge_color, sort_order) VALUES
  ('Andika Sukarno', 'Andika', 'bar', 'Captain', 'captain_bar', true, '#B4492D', 1),
  ('Anggi Wahyu', 'Anggi', 'bar', 'Barista', 'staf', false, '#7BA7A0', 2),
  ('Trixa Aulya', 'Trixa', 'bar', 'Barista', 'staf', false, '#E89B6C', 3),
  ('Arinda Shinta', 'Arinda', 'bar', 'Barista', 'staf', false, '#5C6F68', 4),
  ('Adit Alfian', 'Adit', 'kitchen', 'Head Chef', 'head_chef', true, '#B4492D', 1),
  ('Steaven Arneleo', 'Steaven', 'kitchen', 'Capt', 'staf', true, '#8C3B2B', 2),
  ('Muhammad Zaki Ramadan', 'Zaki', 'kitchen', 'Cook Helper', 'staf', false, '#7BA7A0', 3),
  ('Mega Silvi F', 'Mega', 'kitchen', 'Pastry Cook', 'staf', false, '#E89B6C', 4),
  ('Yutisa Elok P', 'Yutisa', 'kitchen', 'Pastry Cook', 'staf', false, '#A67B5B', 5),
  ('Haidar Dewa', 'Haidar', 'kitchen', 'Cook Helper', 'staf', false, '#4F7770', 6),
  ('Lusi Safiatul F', 'Lusi', 'kitchen', 'Cook Helper', 'staf', false, '#9D5C63', 7);
