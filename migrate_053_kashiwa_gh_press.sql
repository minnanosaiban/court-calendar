-- 一度だけ実行（2026-12-05）。柏市GH傷害致死事件(cmx91nx3i8np3o)の掲載に日経・共同通信（Yahoo!ニュース）の逮捕記事を足す。
-- 日経は会員限定のため見出し・リンクのみ。元に戻すとき: press から末尾2行を削る
UPDATE cases SET
  press = press || '
共同通信「障害者入居施設で傷害致死の疑い 元代表の男を逮捕、千葉県警」（2026年2月8日、Yahoo!ニュース掲載） https://news.yahoo.co.jp/articles/37fbe8afec0211207ff71463777a2613479aa124
日本経済新聞「入居障害者死亡で逮捕 千葉、グループホーム元代表 傷害致死疑い」（2026年2月9日、会員限定） https://www.nikkei.com/article/DGKKZO94298120Z00C26A2CE0000/',
  updated_at = '2026-12-05T01:00:00.000Z'
WHERE id = 'cmx91nx3i8np3o';
