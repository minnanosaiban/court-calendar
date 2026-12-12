-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)の差戻し審判決の同内容の記事3件を、全文が無料で読めるデイリースポーツの1件にする。
-- 元に戻すとき: migrate_058・059 の共同通信と中日新聞の行を press に足し直す
UPDATE cases SET
  press = replace(replace(press,
    char(10) || '共同通信「65歳で給付打ち切り、適法　東京高裁差し戻し審判決」（2026年12月11日、Yahoo!ニュース掲載） https://news.yahoo.co.jp/articles/3732e7dd79b1b5a0713d1bb3d61c3aa6a8d27d88', ''),
    char(10) || '中日新聞「65歳で給付打ち切り、適法　東京高裁差し戻し審判決」（2026年12月11日、会員限定） https://www.chunichi.co.jp/article/1352164', ''),
  updated_at = '2026-12-12T02:00:00.000Z'
WHERE id = 'cmx7lme5oswmgw';
