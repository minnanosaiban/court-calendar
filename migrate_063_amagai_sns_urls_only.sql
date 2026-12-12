-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)の「SNSでの意見」から説明文を外し、URLだけにする。
UPDATE cases SET
  sns_posts = 'https://x.com/tad61487/status/2131331831765098798
https://x.com/tad61487/status/2131357689775317389',
  updated_at = '2026-12-12T04:00:00.000Z'
WHERE id = 'cmx7lme5oswmgw';
