-- 一度だけ実行（2026-12-08）。柏市GH傷害致死事件(cmx91nx3i8np3o)の公判全日程を追加。
-- 出典: ユーザー提供の日程メモ（12/9 10〜17時、12/11 10〜14:45、12/14 10〜15:45、12/15 予備日、
--   12/18 10〜11:45、判決 1/6 15〜15:30）。法廷は未確認なので place は空。回数は開廷日の通し番号で付けた。
-- 元に戻すとき: DELETE FROM events WHERE id IN ('e-kashiwagh-005','e-kashiwagh-006','e-kashiwagh-007','e-kashiwagh-008','e-kashiwagh-009');
--   e-kashiwagh-004 の type を '第3回公判（裁判員裁判）　第4回以降は後日指定' に戻す

UPDATE events SET type='第3回公判（裁判員裁判）　10:00〜17:00の予定', updated_at='2026-12-08T09:00:00.000Z' WHERE id='e-kashiwagh-004';

UPDATE cases SET
  call_text = replace(call_text,
    '第4回以降の期日は後日指定とされています。',
    '第4回以降は、12月11日（金）、14日（月）、18日（金）にも公判があり、12月15日（火）は予備日です。判決は2027年1月6日（水）午後3時の予定です。'),
  updated_at = '2026-12-08T09:00:00.000Z'
WHERE id = 'cmx91nx3i8np3o';

INSERT INTO events (id, case_id, date, time, type, court, place, open, report_meeting, plaintiff_argument, defendant_argument, created_by, updated_by, updated_at) VALUES
('e-kashiwagh-005','cmx91nx3i8np3o','2026-12-11','10:00','第4回公判（裁判員裁判）　10:00〜14:45の予定','千葉地裁','',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-08T09:00:00.000Z'),
('e-kashiwagh-006','cmx91nx3i8np3o','2026-12-14','10:00','第5回公判（裁判員裁判）　10:00〜15:45の予定','千葉地裁','',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-08T09:00:00.000Z'),
('e-kashiwagh-007','cmx91nx3i8np3o','2026-12-15',NULL,'予備日（公判が開かれるかは未定）','千葉地裁','',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-08T09:00:00.000Z'),
('e-kashiwagh-008','cmx91nx3i8np3o','2026-12-18','10:00','第6回公判（裁判員裁判）　10:00〜11:45の予定','千葉地裁','',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-08T09:00:00.000Z'),
('e-kashiwagh-009','cmx91nx3i8np3o','2027-01-06','15:00','判決（裁判員裁判）　15:00〜15:30の予定','千葉地裁','',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-08T09:00:00.000Z');
