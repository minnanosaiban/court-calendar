-- 報道・掲載を登録（2026-12-20）。除名撤回裁判に4本と判決言渡（2027-03-25予定）の期日、東京地裁・高裁の事件に2本。さいたま地裁の事件は報道が見つからず未登録。
-- 元に戻すとき: press は事前の値が空だったので UPDATE cases SET press='' WHERE id IN ('cmxul0j9wdat6w','cmxuny26yd6npr'); DELETE FROM events WHERE id='e-matsutake-11';
UPDATE cases SET press = CASE WHEN press IS NULL OR press='' THEN '弁護士JPニュース「志位議長の主張「専守防衛の自衛隊に」を共産党の政策にすべきと著書に書いたら除名…元党員・松竹氏が処分無効を訴えた裁判が結審、来年3月判決へ」（2026年12月11日） https://www.ben54.jp/news/4182
J-CASTニュース「共産党除名の松竹伸幸氏「判決楽しみ」も...法廷闘争長期化の可能性 「赤旗」思わせる新媒体にかける思い」（2026年12月10日） https://www.j-cast.com/2026/12/10519744.html
弁護士JPニュース「共産党、党員除名巡る裁判で「処分決定の議事録なし」回答…原告側は文書提出命令を申立、司法の介入を訴える」（2025年12月23日、第8回弁論） https://www.ben54.jp/news/3038
J-CASTニュース「共産党除名の松竹伸幸氏「法廷闘争」へ 集会では「現役党員」の発言も」（2024年3月7日、提訴） https://www.j-cast.com/2024/03/07479272.html' ELSE press || char(10) || '弁護士JPニュース「志位議長の主張「専守防衛の自衛隊に」を共産党の政策にすべきと著書に書いたら除名…元党員・松竹氏が処分無効を訴えた裁判が結審、来年3月判決へ」（2026年12月11日） https://www.ben54.jp/news/4182
J-CASTニュース「共産党除名の松竹伸幸氏「判決楽しみ」も...法廷闘争長期化の可能性 「赤旗」思わせる新媒体にかける思い」（2026年12月10日） https://www.j-cast.com/2026/12/10519744.html
弁護士JPニュース「共産党、党員除名巡る裁判で「処分決定の議事録なし」回答…原告側は文書提出命令を申立、司法の介入を訴える」（2025年12月23日、第8回弁論） https://www.ben54.jp/news/3038
J-CASTニュース「共産党除名の松竹伸幸氏「法廷闘争」へ 集会では「現役党員」の発言も」（2024年3月7日、提訴） https://www.j-cast.com/2024/03/07479272.html' END, updated_at='2026-12-20T15:00:00.000Z' WHERE id='cmxul0j9wdat6w';
UPDATE cases SET press = CASE WHEN press IS NULL OR press='' THEN 'しんぶん赤旗（日本共産党の機関紙）「松竹氏訴え 東京地裁棄却 名誉毀損巡る訴訟 市田副委員長が勝訴」（2025年6月14日、地裁判決） https://www.jcp.or.jp/akahata/aik25/2025-06-14/2025061413_04_0.html
しんぶん赤旗（日本共産党の機関紙）「市田副委員長 勝訴が確定 名誉毀損訴訟 松竹氏、上告できず」（2026年1月7日） https://www.jcp.or.jp/akahata/aik25/2026-01-07/2026010713_01_0.php' ELSE press || char(10) || 'しんぶん赤旗（日本共産党の機関紙）「松竹氏訴え 東京地裁棄却 名誉毀損巡る訴訟 市田副委員長が勝訴」（2025年6月14日、地裁判決） https://www.jcp.or.jp/akahata/aik25/2025-06-14/2025061413_04_0.html
しんぶん赤旗（日本共産党の機関紙）「市田副委員長 勝訴が確定 名誉毀損訴訟 松竹氏、上告できず」（2026年1月7日） https://www.jcp.or.jp/akahata/aik25/2026-01-07/2026010713_01_0.php' END, updated_at='2026-12-20T15:00:00.000Z' WHERE id='cmxuny26yd6npr';
INSERT INTO events (id, case_id, date, time, type, court, place, open, report_meeting, plaintiff_argument, defendant_argument, created_by, updated_by, updated_at) VALUES ('e-matsutake-11','cmxul0j9wdat6w','2027-03-25',NULL,'判決言渡','東京地裁',NULL,1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-20T15:00:00.000Z');
