// card.png.js（横長=Large）・card-square.png.js（正方形）の共通部品。
// ファイル名が _ で始まるので Pages Functions のルーティング対象にはならない（_common.js と同じ扱い）。
import React from "react";
import { ImageResponse, CustomFont, cache } from "@cf-wasm/og/workerd";

export { cache, ImageResponse, CustomFont };

const h = React.createElement;
export { h };

export const BG = "#f3f2ee";
export const PAPER = "#fcfbf6";
export const INK = "#221f1a";
export const RED = "#b93226";
export const GRAY = "#6b695f";
export const FAINT = "#a8a59a";
export const RING = "#dedbd3";

export const MIN_B = "Shippori Mincho Bold";
export const MIN_SB = "Shippori Mincho SemiBold";
export const GO_R = "Zen Kaku Gothic New";
export const GO_M = "Zen Kaku Gothic New Medium";

export const SITE_LABEL = "応援傍聴ナビ";
export const MESSAGE = "傍聴に行って応援しよう！";
const WEEK = ["月", "火", "水", "木", "金", "土", "日"];

// 横長カード「傍聴案内」版の日付：数字と時刻は大きく、月・日・曜日は小さく（2026-10-13）
export function wideDateRow(dateStr, time) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const wd = WEEK[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7] + "曜日";
  const big = (key, t, ml) => h("div", { key, style: { display: "flex", fontFamily: MIN_B, fontSize: 92, lineHeight: 1, color: INK, marginLeft: ml || 0 } }, t);
  const small = (key, t, ml) => h("div", { key, style: { display: "flex", fontFamily: MIN_B, fontSize: 46, lineHeight: 1, color: INK, marginLeft: ml || 0 } }, t);
  return h("div", { style: { display: "flex", alignItems: "baseline" } }, [
    big("m", String(m)), small("mu", "月", 8), big("d", String(d), 8), small("du", "日", 8),
    small("wd", wd, 30), time ? big("t", time, 40) : null,
  ].filter(Boolean));
}

export function jpDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const wd = WEEK[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7];
  return { year: `${y}年`, ymd: `${m}月${d}日（${wd}）` };
}
// サーバーはUTCで動くので、JSTの「今日」をここで作る（月またぎ・日またぎの誤差を防ぐ）
export function todayJst() {
  const j = new Date(Date.now() + 9 * 3600 * 1000);
  return `${j.getUTCFullYear()}-${String(j.getUTCMonth() + 1).padStart(2, "0")}-${String(j.getUTCDate()).padStart(2, "0")}`;
}
// 大きい配列を一括で String.fromCharCode(...) に展開すると引数が多すぎて落ちるので、chunk して結合する
export function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const CHUNK = 8192;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

// ---- フォント（public/fonts/ の静的ファイルを env.ASSETS から読む。isolate 内で使い回す） ----
let FONT_CACHE = null;
export async function loadFonts(env, request) {
  if (FONT_CACHE) return FONT_CACHE;
  const files = {
    [MIN_B]: "ShipporiMincho-Bold.ttf",
    [MIN_SB]: "ShipporiMincho-SemiBold.ttf",
    [GO_R]: "ZenKakuGothicNew-Regular.ttf",
    [GO_M]: "ZenKakuGothicNew-Medium.ttf",
  };
  const entries = await Promise.all(
    Object.entries(files).map(async ([name, file]) => {
      const res = await env.ASSETS.fetch(new URL("/fonts/" + file, request.url));
      if (!res.ok) throw new Error("font fetch failed: " + file);
      return [name, await res.arrayBuffer()];
    })
  );
  FONT_CACHE = Object.fromEntries(entries);
  return FONT_CACHE;
}
export function fontList(fonts) {
  return [
    new CustomFont(MIN_B, () => fonts[MIN_B]),
    new CustomFont(MIN_SB, () => fonts[MIN_SB]),
    new CustomFont(GO_R, () => fonts[GO_R]),
    new CustomFont(GO_M, () => fonts[GO_M]),
  ];
}

export function stamp(size) {
  return h(
    "div",
    {
      style: {
        display: "flex", width: size, height: size, borderRadius: size * 0.13,
        border: `${Math.max(2, Math.round(size * 0.045))}px solid ${RED}`,
        color: RED, fontFamily: MIN_B, fontSize: size * 0.33,
        alignItems: "center", justifyContent: "center",
        transform: "rotate(-4deg)", // og-home.html の .stamp と同じ角度
      },
    },
    "傍聴"
  );
}

export function perforation() {
  const dots = [];
  for (let i = 0; i < 13; i++) {
    dots.push(h("div", { key: i, style: { display: "flex", width: 3, height: 10, background: RING, borderRadius: 2 } }));
  }
  return h(
    "div",
    { style: { display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "space-between", width: 3, height: "100%", paddingTop: 26, paddingBottom: 26 } },
    dots
  );
}

// 応援の面（2026-09-10）。期日が決まっていないときと、問題提起人のプロフィールカードで使う。
// 「次回期日は未定です」と空白を報告して終わるより、サイトのコピーをカードの主役に据えて
// 「傍聴に行く意味」をそのまま伝えるほうが、シェアされたときに効くという判断。
// sub には小さなグレーの1行（期日の状況・件数など、その場で言える事実）を渡す。
// headline は呼び出し側（card.png.js / presenters/card.png.js）が cardHeadlineFrom() 経由で渡す。
// cardHeadlineFrom は常にfallback（事件名／ニックネーム由来）を持つため、実運用で headline が
// 空になることはない。以下の CHEER_DEFAULT は headline が万一空文字のときだけの保険
// （2026-09-11、専用のカード文言欄を廃止しSEOタイトル由来に一本化した際、既定の2行が主役だった頃の名残）。
const CHEER_DEFAULT = ["傍聴席に、ひとり増える。", "それだけで法廷は変わる。"];

export function cheerSection(sub, opts) {
  const { center = false, size = 40, headline = "" } = opts || {};
  const align = center ? { alignItems: "center", textAlign: "center" } : {};
  // headline は改行区切りで何行でも受ける（空文字のときだけ保険としてCHEER_DEFAULTを使う）
  const lines = String(headline || "").split(/\r?\n/).map((t) => t.trim()).filter(Boolean);
  const rows = (lines.length ? lines : CHEER_DEFAULT).map((t, i) =>
    h("div", { key: "l" + i, style: { display: "flex", fontFamily: MIN_B, fontSize: size, color: INK, marginTop: i ? Math.round(size * 0.25) : 0 } }, t)
  );
  if (sub) {
    rows.push(h("div", { key: "sub", style: { display: "flex", fontFamily: GO_R, fontSize: 23, color: FAINT, marginTop: 18, ...align } }, sub));
  }
  return h("div", { style: { display: "flex", flexDirection: "column", ...align } }, rows);
}

// 期日欄：直近期日／終結案内／未定案内のどれかを返す。center=true なら正方形版向けに中央寄せにする
export function dateSection(c, center) {
  const align = center ? { alignItems: "center", textAlign: "center" } : {};
  if (c.nextEvent) {
    const { year, ymd } = jpDate(c.nextEvent.date);
    return h("div", { style: { display: "flex", flexDirection: "column", ...align } }, [
      h("div", { key: "y", style: { display: "flex", fontFamily: GO_R, fontSize: 23, color: FAINT } }, year),
      h("div", { key: "dt", style: { display: "flex", alignItems: "baseline", marginTop: 12, ...(center ? { justifyContent: "center" } : {}) } }, [
        h("div", { key: "d", style: { display: "flex", fontFamily: MIN_B, fontSize: 58, color: INK } }, ymd),
        c.nextEvent.time
          ? h("div", { key: "t", style: { display: "flex", fontFamily: MIN_SB, fontSize: 36, color: INK, marginLeft: 24 } }, c.nextEvent.time)
          : null,
      ].filter(Boolean)),
      h(
        "div",
        { key: "p", style: { display: "flex", fontFamily: GO_R, fontSize: 27, color: GRAY, marginTop: 18, ...align } },
        [c.nextEvent.court, c.nextEvent.place].filter(Boolean).join("　") || "傍聴できます"
      ),
    ]);
  }
  if (c.archivedAt) {
    const { year, ymd } = jpDate(c.archivedAt);
    return h("div", { style: { display: "flex", flexDirection: "column", ...align } }, [
      h("div", { key: "y", style: { display: "flex", fontFamily: GO_R, fontSize: 23, color: FAINT } }, "終結"),
      h("div", { key: "dt", style: { display: "flex", fontFamily: MIN_B, fontSize: 44, color: INK, marginTop: 12 } }, `${year}${ymd}`),
      c.closeType
        ? h("div", { key: "p", style: { display: "flex", fontFamily: GO_R, fontSize: 27, color: GRAY, marginTop: 18 } }, c.closeType)
        : null,
    ].filter(Boolean));
  }
  // 終結日が分からない（isClosedだけの）事件は、日付なしで「終結」とだけ出す（2026-09-22）
  if (c.isClosed) {
    return h("div", { style: { display: "flex", flexDirection: "column", ...align } }, [
      h("div", { key: "d", style: { display: "flex", fontFamily: MIN_B, fontSize: 40, color: INK } }, "終結"),
      c.closeType
        ? h("div", { key: "p", style: { display: "flex", fontFamily: GO_R, fontSize: 27, color: GRAY, marginTop: 18, ...align } }, c.closeType)
        : null,
    ].filter(Boolean));
  }
  return h("div", { style: { display: "flex", flexDirection: "column", ...align } }, [
    h("div", { key: "d", style: { display: "flex", fontFamily: MIN_B, fontSize: 40, color: INK } }, "次回期日は未定です"),
  ]);
}

// カードの見出しは、編集画面の「SEOとタイトル」の値をそのまま使う（2026-09-11、専用の
// カード文言欄を廃止したため）。空ならページ自身のSEOタイトルと同じ既定値（fallback）を使う。
// 見出しの枠は固定幅なので、SEOタイトル（最大100字・改行なし）が長くても崩れないよう、
// 表示に使う分だけ Unicode コードポイント単位で切り詰める（validateCardText と同じ数え方）
export function cardHeadlineFrom(seoTitle, fallback) {
  const s = (seoTitle || fallback || "").trim();
  const chars = [...s];
  return chars.length > 40 ? chars.slice(0, 40).join("") + "…" : s;
}

// 事件データの読み出し＋非公開チェック＋問題提起人アイコンのdata URI化。card.png.js・card-square.png.js共通。
// card_r2_key・card_square_r2_key の両方を読んでおき、どちらを見るかは呼び出し側（variant）に任せる
export async function loadCardContext(env, request, id) {
  const c = await env.DB.prepare(
    `SELECT c.id, c.name, c.archived_at, c.close_type, c.is_closed, c.view_key, c.card_r2_key, c.card_square_r2_key,
            c.card_headline, c.card_sub, c.card_message, c.seo_title,
            p.nickname AS presenter_nickname, p.icon_r2_key AS presenter_icon_r2_key
       FROM cases c LEFT JOIN presenters p ON p.id = c.presenter_id
      WHERE c.id = ?`
  ).bind(id).first();
  if (!c) return null;

  // 非公開事件は、鍵が合っていてもカードを一切生成・配信しない（2026-09-11）。
  // 正しい鍵付きURLをチャットアプリ等に貼ると、そのアプリのリンク展開ボットが勝手にURLを
  // 取得して実物のカードを表示してしまい、鍵を知らない人にも中身が見える経路になるため
  if (c.view_key) return null;

  // ここに来る時点で非公開事件は全てnullで弾かれているので isPrivate は常にfalse。
  // それでも呼び出し側（card.png.js等）はこのフィールド経由でキャッシュ可否を判定させ、
  // ベタ書きのtrue/falseを持たせない：将来「本人だけ非公開カードをプレビューできる」機能を
  // 足すなら、この関数のこの1箇所だけ直せば済むようにするため（2026-09-11）
  return { row: c, isPrivate: false };
}

export async function loadPresenterIconDataUri(env, c) {
  if (!c.presenter_icon_r2_key || !env.FILES) return null;
  const obj = await env.FILES.get(c.presenter_icon_r2_key).catch(() => null);
  if (!obj) return null;
  const contentType = obj.httpMetadata?.contentType || "";
  // resvg は WebP のデコードに対応していない（無音で空描画になる）ので、その場合は写真を諦める
  if (contentType === "image/webp") return null;
  const buf = await obj.arrayBuffer();
  return `data:${contentType || "image/jpeg"};base64,${arrayBufferToBase64(buf)}`;
}

// keepPast=true なら、次の期日が無いとき直近に終わった期日を返す（2026-12-19。期日が終わっても
// 次の期日が入るまで「傍聴案内」のカードを切り替えない）。終結した事件は呼び出し側が false を渡し、「終結」の面にする
export async function loadCardData(env, id, keepPast = false) {
  const today = todayJst();
  const nextEvent = await env.DB.prepare(
    `SELECT date, time, type, court, place, report_meeting FROM events WHERE case_id = ? AND date >= ? ORDER BY date ASC, time ASC LIMIT 1`
  ).bind(id, today).first();
  if (nextEvent || !keepPast) return nextEvent || null;
  const last = await env.DB.prepare(
    `SELECT date, time, type, court, place, report_meeting FROM events WHERE case_id = ? AND date < ? ORDER BY date DESC, time DESC LIMIT 1`
  ).bind(id, today).first();
  return last || null;
}

// 手動差し替え画像（あれば）をそのまま返すレスポンスを作る。無ければnullを返す
export async function overrideResponse(env, r2Key, isPrivate, cacheKey, context) {
  if (!r2Key || !env.FILES) return null;
  const obj = await env.FILES.get(r2Key).catch(() => null);
  if (!obj) return null;
  const response = new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType || "image/jpeg",
      "cache-control": isPrivate ? "private, no-store" : "public, max-age=3600",
    },
  });
  if (!isPrivate) context.waitUntil(caches.default.put(cacheKey, response.clone()));
  return response;
}

// 期日の種別から、カード左上のハンコの文言を決める（2026-12-05）。
// 判決・初公判・弁論は一目で分かるように専用の文言にし、それ以外は従来どおり「傍聴案内」
export function noticeLabelFor(type) {
  const t = String(type || "");
  if (/判決/.test(t)) return "判決の日";
  if (/第1回公判|初公判/.test(t)) return "初公判";
  if (/弁論/.test(t)) return "口頭弁論";
  return "傍聴案内";
}
// 場所の行の末尾に添える期日の種別（「第9回弁論」など）。長いときは載せない
function noticeTypeSuffix(type) {
  const t = String(type || "").trim();
  return t && [...t].length <= 16 ? t : "";
}

// 次回期日がある事件の「傍聴案内」カード（2026-10-13）。
// ハンコ（期日の種別）／事件名／ひとこと（card_sub）／期日（数字と時刻は大きく）／場所と種別／報告会の有無／右下にハンコ＋サイト名。
// ハンコは右肩上がり（2026-12-05。手作りカードで好評だったデザインを自動生成に取り込んだ）
export function buildNoticeTree(c) {
  const ev = c.nextEvent;
  const name = [...c.name];
  const size = name.length > 38 ? 44 : 52;
  const title = name.length > 44 ? name.slice(0, 43).join("") + "…" : c.name;
  // 読点・句点のあとで改行して、2行に収める（文字数での機械的な折り返しだと語の途中で切れるため）
  const lines = title.split(/(?<=[、。])|　/).map((x) => x.trim()).filter(Boolean);
  const place = [[ev.court, ev.place].filter(Boolean).join(" "), noticeTypeSuffix(ev.type)].filter(Boolean).join("　");
  const label = h("div", {
    style: { display: "flex", alignSelf: "flex-start", border: `4px solid ${RED}`, borderRadius: 8, padding: "6px 22px", color: RED, fontFamily: MIN_B, fontSize: 34, letterSpacing: 4, transform: "rotate(-3deg)" },
  }, noticeLabelFor(ev.type));
  const ticket = h("div", {
    style: { display: "flex", flexDirection: "column", position: "relative", width: 1120, height: 550, borderRadius: 28, border: `2px solid ${RING}`, background: PAPER, padding: "34px 56px 0 56px" },
  }, [
    label,
    h("div", { key: "title", style: { display: "flex", flexDirection: "column", marginTop: 20 } },
      lines.map((t, i) => h("div", { key: "t" + i, style: { display: "flex", fontFamily: MIN_B, fontSize: size, color: INK, lineHeight: 1.25 } }, t))),
    c.cardSub ? h("div", { key: "sub", style: { display: "flex", fontFamily: GO_M, fontSize: 26, lineHeight: 1.3, color: GRAY, marginTop: 14 } }, c.cardSub) : null,
    h("div", { key: "date", style: { display: "flex", marginTop: c.cardSub ? 16 : 22 } }, wideDateRow(ev.date, ev.time)),
    place ? h("div", { key: "place", style: { display: "flex", fontFamily: GO_M, fontSize: 32, lineHeight: 1.2, color: GRAY, marginTop: 20 } }, place) : null,
    ev.report_meeting ? h("div", { key: "rm", style: { display: "flex", fontFamily: MIN_B, fontSize: 36, lineHeight: 1.2, color: RED, letterSpacing: 3, marginTop: 12 } }, "報告会あります") : null,
    h("div", { key: "brand", style: { display: "flex", alignItems: "center", position: "absolute", right: 56, bottom: 38 } }, [
      stamp(52),
      h("div", { key: "bn", style: { display: "flex", marginLeft: 14, fontFamily: MIN_B, fontSize: 34, color: INK, letterSpacing: 3 } }, SITE_LABEL),
    ]),
  ].filter(Boolean));
  return h("div", { style: { display: "flex", width: 1200, height: 630, background: BG, alignItems: "center", justifyContent: "center" } }, ticket);
}

// 正方形版の「傍聴案内」カード（1200x1200）。LINE・Slack等は中央を小さく切り出すので、文字を大きめにする。
// 次回期日がある事件だけ使う（期日が無い事件は従来のアイコン＋サイト名の簡素な正方形のまま）
export function buildSquareNoticeTree(c) {
  const ev = c.nextEvent;
  const [y, m, d] = ev.date.split("-").map(Number);
  const wd = WEEK[(new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7] + "曜日";
  const t = (key, text, o) => h("div", { key, style: { display: "flex", ...o } }, text);
  const big = (key, text, ml) => t(key, text, { fontFamily: MIN_B, fontSize: 120, lineHeight: 1, color: INK, marginLeft: ml || 0 });
  const small = (key, text, ml) => t(key, text, { fontFamily: MIN_B, fontSize: 56, lineHeight: 1, color: INK, marginLeft: ml || 0 });
  const name = [...c.name];
  const title = name.length > 44 ? name.slice(0, 43).join("") + "…" : c.name;
  const tsize = name.length <= 14 ? 64 : name.length <= 32 ? 58 : 48;
  const tlines = title.split(/(?<=[、。])|　/).map((x) => x.trim()).filter(Boolean);
  const place = [[ev.court, ev.place].filter(Boolean).join(" "), noticeTypeSuffix(ev.type)].filter(Boolean).join("　");
  const label = h("div", {
    style: { display: "flex", alignSelf: "flex-start", border: `5px solid ${RED}`, borderRadius: 10, padding: "8px 28px", color: RED, fontFamily: MIN_B, fontSize: 42, letterSpacing: 5, transform: "rotate(-3deg)" },
  }, noticeLabelFor(ev.type));
  const paper = h("div", {
    style: { display: "flex", flexDirection: "column", position: "relative", width: 1080, height: 1080, borderRadius: 36, border: `2px solid ${RING}`, background: PAPER, padding: "56px 72px 0 72px" },
  }, [
    label,
    h("div", { key: "title", style: { display: "flex", flexDirection: "column", marginTop: 36 } },
      tlines.map((x, i) => t("t" + i, x, { fontFamily: MIN_B, fontSize: tsize, lineHeight: 1.3, color: INK }))),
    c.cardSub ? t("sub", c.cardSub, { fontFamily: GO_M, fontSize: 34, lineHeight: 1.35, color: GRAY, marginTop: 20 }) : null,
    t("year", `${y}年`, { fontFamily: MIN_B, fontSize: 40, color: GRAY, marginTop: c.cardSub ? 30 : 44 }),
    h("div", { key: "date", style: { display: "flex", alignItems: "baseline", marginTop: 6 } }, [
      big("m", String(m)), small("mu", "月", 10), big("d", String(d), 10), small("du", "日", 10), small("wd", wd, 30),
    ]),
    ev.time ? h("div", { key: "time", style: { display: "flex", alignItems: "baseline", marginTop: 14 } }, [big("t", ev.time), small("tu", "開廷", 24)]) : null,
    place ? t("place", place, { fontFamily: GO_M, fontSize: 38, lineHeight: 1.2, color: GRAY, marginTop: 30 }) : null,
    ev.report_meeting ? t("rm", "報告会あります", { fontFamily: MIN_B, fontSize: 42, lineHeight: 1.2, color: RED, letterSpacing: 4, marginTop: 14 }) : null,
    h("div", { key: "brand", style: { display: "flex", alignItems: "center", position: "absolute", right: 72, bottom: 48 } }, [
      stamp(62),
      t("bn", SITE_LABEL, { marginLeft: 16, fontFamily: MIN_B, fontSize: 40, color: INK, letterSpacing: 4 }),
    ]),
  ].filter(Boolean));
  return h("div", { style: { display: "flex", width: 1200, height: 1200, background: BG, alignItems: "center", justifyContent: "center" } }, paper);
}
