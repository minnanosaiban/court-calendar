-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)の「SNSでの意見」にXの投稿2件を登録する。
-- 元に戻すとき: sns_posts を NULL にする
UPDATE cases SET
  sns_posts = '支援団体に参加している人の意見（判決を受けて） https://x.com/tad61487/status/2131331831765098798
同じ投稿者の意見（65歳の壁のこれから） https://x.com/tad61487/status/2131357689775317389',
  updated_at = '2026-12-12T03:00:00.000Z'
WHERE id = 'cmx7lme5oswmgw';
