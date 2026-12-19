-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)のカードを差戻し審の判決結果版にする。
-- 画像は scripts/case_card/make_amagai_result_card.py で作ってR2へ上げ済み。自動生成に戻すとき: 2列をNULLにする。
UPDATE cases SET card_r2_key='cd/cmx7lme5oswmgw/result-1797059593910.png', card_square_r2_key='cd/cmx7lme5oswmgw/result-sq-1797059593910.png', updated_at='2026-12-12T13:00:00.000Z' WHERE id='cmx7lme5oswmgw';
