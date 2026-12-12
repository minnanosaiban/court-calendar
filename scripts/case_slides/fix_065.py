# -*- coding: utf-8 -*-
"""
2026-12-12の内容検証で直したスライドを差し替える（一度だけ）。直した画像をR2へ新しいキーで上げ、
migrate_065_slides_fix.sql を書き出す（DBはこのSQLを流すまで変わらない）。
"""
import os, json, time, random, subprocess, sys
BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(BASE))
NOW = "2026-12-12T12:00:00.000Z"
A, K = "cmx7lme5oswmgw", "cmx91nx3i8np3o"
plan = json.load(open(os.path.join(BASE, "plan_064.json"), encoding="utf-8"))
old = {(p["case_id"], p["sort"]): p for p in plan}

def b36(n):
    d = "0123456789abcdefghijklmnopqrstuvwxyz"; s = ""
    while n: n, r = divmod(n, 36); s = d[r] + s
    return s or "0"
def q(s): return "'" + s.replace("'", "''") + "'"
def put(iid, path, n):
    key = "i/%s/%s.jpg" % (iid, b36(int(time.time() * 1000) + n))
    r = subprocess.run(["npx", "wrangler", "r2", "object", "put", "court-calendar-files/" + key, "--file", path,
                        "--content-type", "image/jpeg", "--remote"], capture_output=True, encoding="utf-8", errors="replace", shell=(os.name == "nt"))
    print(("OK " if r.returncode == 0 else "FAIL ") + key)
    if r.returncode: print(r.stdout[-600:], r.stderr[-600:]); sys.exit(1)
    return key

L = ["-- 一度だけ実行（2026-12-12）。天海訴訟・柏市GH事件のスライドと期日を、出典との突き合わせで直す。",
     "-- 出典: 千葉地裁の裁判員裁判開廷期日情報(12/10更新)・千葉日報(2026-02-11)・初公判の報道(2026-12-07)・天海訴訟を支援する会ニュースNo.58。",
     "-- 画像は scripts/case_slides/fix_065.py がR2へ上げ済み。差し替え前のキーは scripts/case_slides/plan_064.json。", ""]
def update(case_id, old_sort, new_sort, path, stem, n):
    p = old[(case_id, old_sort)]
    key, size, name = put(p["id"], path, n), os.path.getsize(path), "%s_p%02d.jpg" % (stem, new_sort + 1)
    L.append("UPDATE case_images SET r2_key=%s, web_r2_key=%s, file_name=%s, web_file_name=%s, file_size=%d, web_file_size=%d, sort_order=%d WHERE id=%s;"
             % (q(key), q(key), q(name), q(name), size, size, new_sort, q(p["id"])))

a = lambda n: os.path.join(BASE, "amagai", "out", "p%02d.jpg" % n)
k = lambda n: os.path.join(BASE, "kashiwa_gh", "out", "p%02d.jpg" % n)
AS, KS = "天海訴訟_スライド", "柏市グループホーム傷害致死事件_スライド"
for i, s in enumerate((0, 4, 5)): update(A, s, s, a(s + 1), AS, i)
update(K, 7, 7, k(8), KS, 3)
update(K, 9, 10, k(11), KS, 4)
p = old[(K, 10)]
L.append("UPDATE case_images SET sort_order=11, file_name=%s, web_file_name=%s WHERE id=%s;" % (q(KS + "_p12.jpg"), q(KS + "_p12.jpg"), q(p["id"])))
iid = "i" + b36(int(time.time() * 1000)) + "".join(random.choice("0123456789abcdefghijklmnopqrstuvwxyz") for _ in range(6))
key, size, name = put(iid, k(10), 5), os.path.getsize(k(10)), KS + "_p10.jpg"
L.append("INSERT INTO case_images (id, case_id, r2_key, file_name, file_size, mime, caption, sort_order, created_at, web_r2_key, web_file_name, web_file_size, web_mime) "
         "VALUES (%s, %s, %s, %s, %d, 'image/jpeg', '', 9, %s, %s, %s, %d, 'image/jpeg');" % (q(iid), q(K), q(key), q(name), size, q(NOW), q(key), q(name), size))
L += ["",
 "UPDATE cases SET call_text = replace(call_text, '根本康基被告（36）', '根本康基被告（37）'), updated_at = %s WHERE id = %s;" % (q(NOW), q(K)),
 "UPDATE cases SET updated_at = %s WHERE id = %s;" % (q(NOW), q(A)),
 "UPDATE events SET type='第6回公判（裁判員裁判）', time='10:00', place='201法廷', updated_at=%s WHERE id='e-kashiwagh-007';" % q(NOW),
 "UPDATE events SET type='第7回公判（裁判員裁判）　10:00〜11:45の予定', place='201法廷', updated_at=%s WHERE id='e-kashiwagh-008';" % q(NOW),
 "UPDATE events SET place='201法廷', updated_at=%s WHERE id IN ('e-kashiwagh-005','e-kashiwagh-006','e-kashiwagh-009');" % q(NOW)]
open(os.path.join(ROOT, "migrate_065_slides_fix.sql"), "w", encoding="utf-8", newline="\n").write("\n".join(L) + "\n")
print("wrote migrate_065_slides_fix.sql")
