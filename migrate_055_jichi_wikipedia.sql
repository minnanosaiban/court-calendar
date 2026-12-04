-- 一度だけ実行（2026-12-05）。自治医大の事件(cmtk0g074gryv2)の掲載にウィキペディアの項目を足す。
-- 元に戻すとき: press の末尾1行を削る
UPDATE cases SET
  press = press || '
ウィキペディア「自治医科大学修学資金訴訟」（誰でも編集できる百科事典。2026年11月時点で第8回弁論の予定まで記載） https://ja.wikipedia.org/wiki/%E8%87%AA%E6%B2%BB%E5%8C%BB%E7%A7%91%E5%A4%A7%E5%AD%A6%E4%BF%AE%E5%AD%A6%E8%B3%87%E9%87%91%E8%A8%B4%E8%A8%9F',
  updated_at = '2026-12-05T04:00:00.000Z'
WHERE id = 'cmtk0g074gryv2';
