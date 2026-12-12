-- 事件に「SNSでの意見」の欄を足す。デプロイより前に一度だけ実行する（先にデプロイすると事件が読めなくなる）。
-- 本番: npx wrangler d1 execute court-calendar --remote --file migrate_061_sns_posts.sql
ALTER TABLE cases ADD COLUMN sns_posts TEXT;
