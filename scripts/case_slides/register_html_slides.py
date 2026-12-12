# -*- coding: utf-8 -*-
"""
render_html_slides.py が作った <名前>/out/pNN.jpg を、事件の写真欄（case_images）に新しく足すための補助。
2026-12-12、天海訴訟と柏市GH事件の「裁判について」をスライドに置き換えたときのもの。
  python register_html_slides.py            … 登録用のSQL（migrate_064_*.sql）と plan_064.json を書くだけ（本番は変わらない）
  python register_html_slides.py --upload   … plan_064.json のとおりR2へアップロードする（DBはまだ変わらない）
最後に npx wrangler d1 execute court-calendar --remote --file migrate_064_amagai_kashiwa_slides.sql で反映。
"""
import os, sys, json, time, random, subprocess, glob

BASE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(BASE))
PLAN = os.path.join(BASE, "plan_064.json")
SQL = os.path.join(ROOT, "migrate_064_amagai_kashiwa_slides.sql")
BUCKET = "court-calendar-files"
NOW = "2026-12-12T09:00:00.000Z"

CASES = [
    dict(dir="amagai", case_id="cmx7lme5oswmgw", stem="天海訴訟_スライド", call_text="""脳性まひの重い障害がある千葉市の天海正克（あまがい・まさかつ）さんが、65歳の誕生日を境に障害福祉サービスをすべて打ち切られたのは違法だとして、千葉市を訴えた裁判です。障害のある人が65歳で介護保険へ移される「65歳問題」をめぐる裁判として知られています。

一審は敗訴、二審は逆転勝訴、最高裁は2025年7月に高裁へ差し戻しました。差戻し審の東京高裁は2026年12月11日、千葉市の処分は適法だとして請求を棄却しました。くわしい経過は、上のスライドをご覧ください。

支援は「天海訴訟を支援する会」（https://amagai65.iinaa.net/）が行っています。"""),
    dict(dir="kashiwa_gh", case_id="cmx91nx3i8np3o", stem="柏市グループホーム傷害致死事件_スライド", call_text="""千葉県柏市の障害者グループホーム「プロスペリテ柏南逆井」で、知的障害などがある入居者の男性（当時19歳）が暴行を受けて亡くなった事件の刑事裁判です。ホームの代表を務めていた根本康基被告（36）が傷害致死と犯人隠避教唆の罪で起訴され、千葉地裁の裁判員裁判で審理されています。事件のあらましは、上のスライドをご覧ください。

判決は2027年1月6日（水）午後3時の予定です。日時や法廷は変更されることがあります。傍聴希望者が多い場合は抽選になることがあるので、千葉地裁の傍聴券交付情報を確認してください。"""),
]

def b36(n):
    d = "0123456789abcdefghijklmnopqrstuvwxyz"; s = ""
    while n: n, r = divmod(n, 36); s = d[r] + s
    return s or "0"
def q(s): return "'" + s.replace("'", "''") + "'"

def build():
    now = int(time.time() * 1000); plan = []; k = 0
    for c in CASES:
        for i, path in enumerate(sorted(glob.glob(os.path.join(BASE, c["dir"], "out", "p*.jpg")))):
            ts = b36(now + k); k += 1
            iid = "i" + ts + "".join(random.choice("0123456789abcdefghijklmnopqrstuvwxyz") for _ in range(6))
            plan.append(dict(id=iid, case_id=c["case_id"], path=path, key="i/%s/%s.jpg" % (iid, ts),
                             name="%s_p%02d.jpg" % (c["stem"], i + 1), size=os.path.getsize(path), sort=i))
    json.dump(plan, open(PLAN, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    L = ["-- 一度だけ実行（2026-12-12）。天海訴訟(cmx7lme5oswmgw)・柏市GH事件(cmx91nx3i8np3o)の「裁判について」が長いので、",
         "-- 中身をスライド画像（写真欄）に移し、本文は短くする。画像は先に scripts/case_slides/register_html_slides.py --upload でR2へ。",
         "-- 元に戻すとき: backup_before_064.sql の call_text に戻し、下の case_images 行とR2の i/<id>/ を消す。", ""]
    for c in CASES:
        L.append("UPDATE cases SET call_text = %s, updated_at = %s WHERE id = %s;\n" % (q(c["call_text"]), q(NOW), q(c["case_id"])))
    for p in plan:
        L.append("INSERT INTO case_images (id, case_id, r2_key, file_name, file_size, mime, caption, sort_order, created_at, web_r2_key, web_file_name, web_file_size, web_mime) "
                 "VALUES (%s, %s, %s, %s, %d, 'image/jpeg', '', %d, %s, %s, %s, %d, 'image/jpeg');"
                 % (q(p["id"]), q(p["case_id"]), q(p["key"]), q(p["name"]), p["size"], p["sort"], q(NOW), q(p["key"]), q(p["name"]), p["size"]))
    open(SQL, "w", encoding="utf-8", newline="\n").write("\n".join(L) + "\n")
    print("wrote", SQL, "and", PLAN, "(%d images)" % len(plan))

def upload():
    for p in json.load(open(PLAN, encoding="utf-8")):
        assert os.path.getsize(p["path"]) == p["size"], "画像が作り直されている。引数なしで実行し直す: " + p["path"]
        r = subprocess.run(["npx", "wrangler", "r2", "object", "put", BUCKET + "/" + p["key"], "--file", p["path"],
                            "--content-type", "image/jpeg", "--remote"], capture_output=True, encoding="utf-8", errors="replace", shell=(os.name == "nt"))
        print(("OK " if r.returncode == 0 else "FAIL ") + p["key"])
        if r.returncode: print(r.stdout[-600:], r.stderr[-600:]); sys.exit(1)

if __name__ == "__main__":
    upload() if "--upload" in sys.argv else build()
