-- 「裁判について」末尾のAI作成の注意書きを削除（ページ上部に表示しているため）（2026-12-20）。
UPDATE cases SET call_text = REPLACE(call_text, 'このページの各書面の要約は、AIが書面から作ったものです。ここから先の事実や評価は、書面の原本で確認してください。', '') WHERE id='cmxul0j9wdat6w';
UPDATE cases SET call_text = REPLACE(REPLACE(call_text, 'このページの各書面の要約は、AIが書面から作ったものです。', ''), '書面の原本で確認してください。', '') WHERE id IN ('cmxum356j2gev9','cmxuny26yd6npr');
