-- 一度だけ実行（2026-12-12）。天海訴訟・柏市GH事件のスライドと期日を、出典との突き合わせで直す。
-- 出典: 千葉地裁の裁判員裁判開廷期日情報(12/10更新)・千葉日報(2026-02-11)・初公判の報道(2026-12-07)・天海訴訟を支援する会ニュースNo.58。
-- 画像は scripts/case_slides/fix_065.py がR2へ上げ済み。差し替え前のキーは scripts/case_slides/plan_064.json。

UPDATE case_images SET r2_key='i/imxk29wodixev7n/mxk2nqyw.jpg', web_r2_key='i/imxk29wodixev7n/mxk2nqyw.jpg', file_name='天海訴訟_スライド_p01.jpg', web_file_name='天海訴訟_スライド_p01.jpg', file_size=54792, web_file_size=54792, sort_order=0 WHERE id='imxk29wodixev7n';
UPDATE case_images SET r2_key='i/imxk29wohdlm009/mxk2nvt6.jpg', web_r2_key='i/imxk29wohdlm009/mxk2nvt6.jpg', file_name='天海訴訟_スライド_p05.jpg', web_file_name='天海訴訟_スライド_p05.jpg', file_size=48036, web_file_size=48036, sort_order=4 WHERE id='imxk29wohdlm009';
UPDATE case_images SET r2_key='i/imxk29woi0o8i1t/mxk2nzzy.jpg', web_r2_key='i/imxk29woi0o8i1t/mxk2nzzy.jpg', file_name='天海訴訟_スライド_p06.jpg', web_file_name='天海訴訟_スライド_p06.jpg', file_size=91926, web_file_size=91926, sort_order=5 WHERE id='imxk29woi0o8i1t';
UPDATE case_images SET r2_key='i/imxk29wow72n51a/mxk2o4gx.jpg', web_r2_key='i/imxk29wow72n51a/mxk2o4gx.jpg', file_name='柏市グループホーム傷害致死事件_スライド_p08.jpg', web_file_name='柏市グループホーム傷害致死事件_スライド_p08.jpg', file_size=88411, web_file_size=88411, sort_order=7 WHERE id='imxk29wow72n51a';
UPDATE case_images SET r2_key='i/imxk29woyy10pwc/mxk2o8uh.jpg', web_r2_key='i/imxk29woyy10pwc/mxk2o8uh.jpg', file_name='柏市グループホーム傷害致死事件_スライド_p11.jpg', web_file_name='柏市グループホーム傷害致死事件_スライド_p11.jpg', file_size=89241, web_file_size=89241, sort_order=10 WHERE id='imxk29woyy10pwc';
UPDATE case_images SET sort_order=11, file_name='柏市グループホーム傷害致死事件_スライド_p12.jpg', web_file_name='柏市グループホーム傷害致死事件_スライド_p12.jpg' WHERE id='imxk29wozhi6z6e';
INSERT INTO case_images (id, case_id, r2_key, file_name, file_size, mime, caption, sort_order, created_at, web_r2_key, web_file_name, web_file_size, web_mime) VALUES ('imxk2odlwzo2rcz', 'cmx91nx3i8np3o', 'i/imxk2odlwzo2rcz/mxk2odm1.jpg', '柏市グループホーム傷害致死事件_スライド_p10.jpg', 73304, 'image/jpeg', '', 9, '2026-12-12T12:00:00.000Z', 'i/imxk2odlwzo2rcz/mxk2odm1.jpg', '柏市グループホーム傷害致死事件_スライド_p10.jpg', 73304, 'image/jpeg');

UPDATE cases SET call_text = replace(call_text, '根本康基被告（36）', '根本康基被告（37）'), updated_at = '2026-12-12T12:00:00.000Z' WHERE id = 'cmx91nx3i8np3o';
UPDATE cases SET updated_at = '2026-12-12T12:00:00.000Z' WHERE id = 'cmx7lme5oswmgw';
UPDATE events SET type='第6回公判（裁判員裁判）', time='10:00', place='201法廷', updated_at='2026-12-12T12:00:00.000Z' WHERE id='e-kashiwagh-007';
UPDATE events SET type='第7回公判（裁判員裁判）　10:00〜11:45の予定', place='201法廷', updated_at='2026-12-12T12:00:00.000Z' WHERE id='e-kashiwagh-008';
UPDATE events SET place='201法廷', updated_at='2026-12-12T12:00:00.000Z' WHERE id IN ('e-kashiwagh-005','e-kashiwagh-006','e-kashiwagh-009');
