-- 一度だけ実行（2026-12-05）。自治医大の事件(cmtk0g074gryv2)の掲載に日経メディカルの編集長コラムを足す。会員限定のため見出し・リンクのみ。
-- 元に戻すとき: press の末尾1行を削る
UPDATE cases SET
  press = press || '
日経メディカル「自治医大の修学資金貸与制度訴訟に1人賛否」江本哲朗編集長のコラム（2025年4月19日、会員限定） https://medical.nikkeibp.co.jp/leaf/all/blog/editors/202504/588345.html',
  updated_at = '2026-12-05T05:00:00.000Z'
WHERE id = 'cmtk0g074gryv2';
