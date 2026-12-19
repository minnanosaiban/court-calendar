-- 3事件の原告・被告（代理人）・裁判官・裁判について欄と、さいたまの期日2件を追記（2026-12-20）。期日の日時は松竹氏のブログによる。
UPDATE cases SET plaintiff_name='松竹伸幸
平裕介
伊藤建
堀田有大
佃克彦', defendant_name='日本共産党
小林亮淳
長澤彰
加藤健次
尾林芳匡
山田大輔
松島暁', judge='', call_text='松竹伸幸氏は、2023年に著書で党首公選制の導入などを訴えたことを理由に、日本共産党京都南地区委員会から除名されました。これを不当として、2024年3月7日、東京地裁に、党員としての地位の確認と、損害賠償などを求めて提訴しました。

訴状では、除名処分による損害110万円と、しんぶん赤旗の記事による名誉毀損の損害440万円（合計550万円）などを求めています。2024年11月には訴えを変更し、赤旗への反論文の掲載も求めています。

被告の日本共産党は、政党の内部問題には裁判所の審判権が及ばないとして、地位確認の訴えの却下と、損害賠償請求の棄却を求めています。原告は、除名の手続や要件が党の規約に反していると主張しています。

2026年12月10日に最終弁論があり、判決は2027年3月25日に言い渡される予定です。このページの各書面の要約は、AIが書面から作ったものです。ここから先の事実や評価は、書面の原本で確認してください。', updated_by='minnawomamorukaisei@gmail.com', updated_at='2026-12-20T18:00:00.000Z' WHERE id='cmxul0j9wdat6w';
UPDATE cases SET plaintiff_name='松竹伸幸
平裕介
伊藤建
堀田有大
佃克彦', defendant_name='伊藤岳（元参議院議員）
小林亮淳
長澤彰
加藤健次
尾林芳匡
山田大輔', judge='', call_text='松竹伸幸氏が、元参議院議員の伊藤岳氏に対し、名誉毀損による損害賠償165万円などを求めた訴訟です。2024年10月7日にさいたま地裁へ提訴しました。

問題とされている発言は、2023年2月26日の党の集会での演説です。松竹氏が「権力側」から本を出さないかと言われてそれに応じ、取り込まれ利用されている、という趣旨だとして、原告は党を裏切った者という印象を与えると主張しています。被告は、請求の棄却を求めています。

次の期日は2027年2月17日の最終弁論です。このページの各書面の要約は、AIが書面から作ったものです。判決はまだ出ていません。書面の原本で確認してください。', updated_by='minnawomamorukaisei@gmail.com', updated_at='2026-12-20T18:00:00.000Z' WHERE id='cmxum356j2gev9';
UPDATE cases SET plaintiff_name='松竹伸幸
平裕介
伊藤建
堀田有大
佃克彦', defendant_name='市田忠義
小林亮淳
長澤彰
加藤健次
山田大輔
尾林芳匡', judge='高裁 古谷恭一郎（裁判長）
高裁 渡邉和義
高裁 渡邉達之輔', call_text='松竹伸幸氏が、日本共産党の市田忠義副委員長に対し、名誉毀損による損害賠償165万円などを求めた訴訟です。2024年10月7日に東京地裁へ提訴しました。

問題とされている発言は、2023年2月19日に京都府長岡京市であった演説会での、松竹氏の著書の値段が「党内をかく乱するため」に安くされた、という趣旨の発言です。原告は、党を裏切ったという印象を与えると主張しています。被告は、請求の棄却を求めています。

東京地裁は2025年6月13日に請求を棄却し、原告が控訴しました。東京高裁は2025年12月10日に控訴を棄却しています。報道では、その後に上告できず、判決が確定したとされています。このページの各書面の要約は、AIが書面から作ったものです。書面の原本で確認してください。', updated_by='minnawomamorukaisei@gmail.com', updated_at='2026-12-20T18:00:00.000Z' WHERE id='cmxuny26yd6npr';
INSERT INTO events (id, case_id, date, time, type, court, place, open, report_meeting, plaintiff_argument, defendant_argument, created_by, updated_by, updated_at) VALUES ('e-meiyo-s-09','cmxum356j2gev9','2026-11-11','13:30','本人尋問（被告・伊藤岳氏）','さいたま地裁',NULL,1,1,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-20T18:00:00.000Z');
INSERT INTO events (id, case_id, date, time, type, court, place, open, report_meeting, plaintiff_argument, defendant_argument, created_by, updated_by, updated_at) VALUES ('e-meiyo-s-10','cmxum356j2gev9','2027-02-17','13:30','最終弁論','さいたま地裁','101号法廷',1,0,'','','minnawomamorukaisei@gmail.com','minnawomamorukaisei@gmail.com','2026-12-20T18:00:00.000Z');
