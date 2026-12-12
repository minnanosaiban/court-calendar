-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)の掲載に中日新聞の差戻し審判決の記事を足す。会員限定のため見出し・リンクのみ。
-- 元に戻すとき: press の末尾1行を削る
UPDATE cases SET
  press = press || '
中日新聞「65歳で給付打ち切り、適法　東京高裁差し戻し審判決」（2026年12月11日、会員限定） https://www.chunichi.co.jp/article/1352164',
  updated_at = '2026-12-12T01:00:00.000Z'
WHERE id = 'cmx7lme5oswmgw';
