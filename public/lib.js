// 裁判カレンダー・共通ロジック（index.html / case.html の両方から読み込む）
// モーダルや「編集パスワード」の状態など、両ページに共通のものはここに集約する。
// 呼び出す側（各ページ末尾のスクリプト）は window.CC 経由で使う。
window.CC = (function(){
  "use strict";
  const EDITKEY_LS = "court-calendar.editkey";
  const VIEWER_LS  = "court-calendar.viewer";
  const VIEWKEYS_LS = "court-calendar.viewkeys";
  const PRESENTERTOKEN_LS = "court-calendar.presentertoken";
  // 掲載レベル選択カード（最小限／標準的／詳細）で自分から選んだ値は、次回も初期状態にする
  // （2026-09-10。事件ごとではなく人ごとに覚える＝このキーの後ろに「.問題提起人ID」か「.admin」を付ける。
  // 当初は端末ごとに1つだったが、同じ端末で前の人が選んだ値が、初めてログインした人に引き継がれていた）
  const TIER_LS = "court-calendar.tier";
  const WD = ["日","月","火","水","木","金","土"];

  // ---- state ----
  let editKey = localStorage.getItem(EDITKEY_LS) || "";   // 編集パスワード（この端末に保存）
  // 問題提起人アカウントのログイントークン（この端末に保存。運営の編集パスワードとは別枠）
  let presenterToken = localStorage.getItem(PRESENTERTOKEN_LS) || "";
  // 非公開にした事件の合言葉。{ 事件id: 合言葉 } の形でこの端末に保存する。
  // /case?id=…&key=… で開いたときだけ、URLの key をここに取り込む（以後はURLに無くても効く）。
  let viewKeys = {};
  try{ viewKeys = JSON.parse(localStorage.getItem(VIEWKEYS_LS) || "{}") || {}; }catch(e){ viewKeys = {}; }
  try{
    const qs = new URLSearchParams(location.search);
    const kid = qs.get("id"), key = qs.get("key");
    if(kid && key){
      viewKeys[kid] = key;
      localStorage.setItem(VIEWKEYS_LS, JSON.stringify(viewKeys));
    }
  }catch(e){}
  let loaded = false;   // 最初のデータ取得が終わったか（終わるまで「まだありません」系の文言を出さない）
  let cases = [];
  let presenters = [];
  let events = [];
  let posts = [];
  let materials = [];
  let images = [];
  let me = { email:null, canWrite:false, viaAccess:false, allowAll:false, boardOpen:false, turnstileSiteKey:"", presenterId:"", presenterNickname:"" };
  let boardFormForCase = null;   // 投稿フォームを開いている事件ID
  let tsToken = "";
  let tsScriptPromise = null;
  let onChange = null;           // ページ側が登録する「データが変わったら呼ぶ」コールバック

  // いいねの二重押し防止に使う、この端末の識別子（中身に意味はない。サーバ側ではハッシュして保存）
  let viewer = localStorage.getItem(VIEWER_LS) || "";
  if(!/^[A-Za-z0-9_-]{16,64}$/.test(viewer)){
    const b = new Uint8Array(18); crypto.getRandomValues(b);
    viewer = btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
    localStorage.setItem(VIEWER_LS, viewer);
  }

  // ---- util ----
  function startOfMonth(d){ return new Date(d.getFullYear(), d.getMonth(), 1); }
  function ymd(d){ return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
  function parseYmd(s){ const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); }
  function todayStr(){ return ymd(new Date()); }
  function byTime(a,b){ return (a.time||"99:99").localeCompare(b.time||"99:99"); }
  function byDate(a,b){ return a.date===b.date ? byTime(a,b) : a.date.localeCompare(b.date); }
  function escapeHtml(s){ return String(s||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
  function escapeAttr(s){ return String(s||"").replace(/"/g,"&quot;"); }
  // 1行のテキストの末尾に「半角スペース＋URL」があれば、URLの文字列自体は表示せず、
  // 末尾に「外部サイトを開く」アイコンだけのリンクを添える（裁判官・当事者の行末リンクと同じ考え方・
  // 同じ見た目）。以前はURL文字列をそのままリンク化していたが、長いURLだと折り返してアイコンと
  // 重なって見えることがあった（2026-09-02）
  function linkify(s){
    const raw = String(s||"");
    const m = raw.match(/[\s　](https?:\/\/\S+)$/);
    if(!m) return escapeHtml(raw);
    const text = raw.slice(0, m.index).trim();
    return escapeHtml(text)
      + ` <a class="jlink" href="${escapeAttr(m[1])}" target="_blank" rel="noopener" title="外部サイトを見る" aria-label="外部サイトを見る"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i></a>`;
  }
  // 報道・掲載用：文字そのものをリンクにする（アイコンだけだと薄くて見落とされるため）。URLが無い行はそのまま文字
  function linkifyText(s){
    const raw = String(s||"");
    const m = raw.match(/[\s　](https?:\/\/\S+)$/);
    if(!m) return escapeHtml(raw);
    const text = raw.slice(0, m.index).trim();
    return `<a class="plink-text" href="${escapeAttr(m[1])}" target="_blank" rel="noopener">${escapeHtml(text)}</a>`;
  }
  function cssEsc(s){ return String(s).replace(/"/g,'\\"'); }
  function jpDate(s){ const d=parseYmd(s); return `${d.getFullYear()}年${d.getMonth()+1}月${d.getDate()}日（${WD[d.getDay()]}）`; }
  function dotDate(s){ return s ? s.replace(/-/g,".") : ""; }


  // ================= API =================
  async function api(method, path, body, extra){
    const opt = { method, headers:{ "X-Viewer": viewer } };
    if(editKey) opt.headers["X-Edit-Key"]=editKey;
    if(presenterToken) opt.headers["X-Presenter-Token"]=presenterToken;
    const vkPairs = Object.keys(viewKeys).map(id=>id+":"+viewKeys[id]).join(",");
    if(vkPairs) opt.headers["X-View-Keys"]=vkPairs;
    if(extra) Object.assign(opt.headers, extra);
    if(body instanceof FormData){ opt.body=body; }
    else if(body!==undefined){ opt.headers["content-type"]="application/json"; opt.body=JSON.stringify(body); }
    const res = await fetch(path, opt);
    if(!res.ok){
      let msg = "HTTP " + res.status;
      try{ const j=await res.json(); if(j&&j.error) msg=j.error; }catch(e){}
      const err = new Error(msg); err.status=res.status; throw err;
    }
    if(res.status===204) return null;
    return res.json();
  }
  const apiMe          = ()=> api("GET","/api/me");
  const apiListCases   = ()=> api("GET","/api/cases");
  const apiCreateCase  = (d)=> api("POST","/api/cases", d);
  const apiUpdateCase  = (id,d)=> api("PUT","/api/cases/"+encodeURIComponent(id), d);
  const apiDeleteCase  = (id)=> api("DELETE","/api/cases/"+encodeURIComponent(id));
  const apiLike        = (id)=> api("POST","/api/cases/"+encodeURIComponent(id)+"/like");
  const apiUnlike      = (id)=> api("DELETE","/api/cases/"+encodeURIComponent(id)+"/like");
  const apiBookmark    = (id)=> api("POST","/api/events/"+encodeURIComponent(id)+"/bookmark");
  const apiUnbookmark  = (id)=> api("DELETE","/api/events/"+encodeURIComponent(id)+"/bookmark");
  const apiList        = ()=> api("GET","/api/events");
  const apiCreate      = (d)=> api("POST","/api/events", d);
  const apiUpdate      = (id,d)=> api("PUT","/api/events/"+encodeURIComponent(id), d);
  const apiDelete      = (id)=> api("DELETE","/api/events/"+encodeURIComponent(id));
  const apiListPosts   = ()=> api("GET","/api/posts");
  const apiDeletePost  = (id)=> api("DELETE","/api/posts/"+encodeURIComponent(id));
  const apiListMats    = ()=> api("GET","/api/materials");
  const apiCreateMat   = (fd)=> api("POST","/api/materials", fd);
  const apiUpdateMat   = (id,fd)=> api("PUT","/api/materials/"+encodeURIComponent(id), fd);
  const apiDeleteMat   = (id)=> api("DELETE","/api/materials/"+encodeURIComponent(id));
  const apiListImages  = ()=> api("GET","/api/images");
  const apiCreateImage = (fd)=> api("POST","/api/images", fd);
  const apiUpdateImage = (id,fd)=> api("PUT","/api/images/"+encodeURIComponent(id), fd);
  const apiDeleteImage = (id)=> api("DELETE","/api/images/"+encodeURIComponent(id));
  const apiListPresenters  = ()=> api("GET","/api/presenters");
  const apiCreatePresenter = (d)=> api("POST","/api/presenters", d);
  const apiUpdatePresenter = (id,d)=> api("PUT","/api/presenters/"+encodeURIComponent(id), d);
  const apiDeletePresenter = (id)=> api("DELETE","/api/presenters/"+encodeURIComponent(id));
  const apiUpdatePresenterIcon = (id,fd)=> api("PUT","/api/presenters/"+encodeURIComponent(id)+"/icon", fd);
  const apiDeletePresenterIcon = (id)=> api("DELETE","/api/presenters/"+encodeURIComponent(id)+"/icon");
  const apiUpdateCaseNotice = (id,fd)=> api("PUT","/api/cases/"+encodeURIComponent(id)+"/notice", fd);
  const apiDeleteCaseNotice = (id)=> api("DELETE","/api/cases/"+encodeURIComponent(id)+"/notice");
  const apiUpdateCaseCard = (id,fd)=> api("PUT","/api/cases/"+encodeURIComponent(id)+"/card", fd);
  const apiDeleteCaseCard = (id)=> api("DELETE","/api/cases/"+encodeURIComponent(id)+"/card");
  const apiUpdateCaseCardSquare = (id,fd)=> api("PUT","/api/cases/"+encodeURIComponent(id)+"/card-square", fd);
  const apiDeleteCaseCardSquare = (id)=> api("DELETE","/api/cases/"+encodeURIComponent(id)+"/card-square");
  // 問題提起人（アカウントのページ）のカード画像。事件側と同じ差し替え専用の仕組み
  const apiUpdatePresenterCard = (id,fd)=> api("PUT","/api/presenters/"+encodeURIComponent(id)+"/card", fd);
  const apiDeletePresenterCard = (id)=> api("DELETE","/api/presenters/"+encodeURIComponent(id)+"/card");
  const apiUpdatePresenterCardSquare = (id,fd)=> api("PUT","/api/presenters/"+encodeURIComponent(id)+"/card-square", fd);
  const apiDeletePresenterCardSquare = (id)=> api("DELETE","/api/presenters/"+encodeURIComponent(id)+"/card-square");
  const apiPresenterCases = (id)=> api("GET","/api/presenters/"+encodeURIComponent(id)+"/cases");
  const apiPresenterLogin = (username,password)=> api("POST","/api/presenter-login", {username,password});
  const apiPresenterLogout = ()=> api("POST","/api/presenter-logout");
  const apiPresenterChangePassword = (currentPassword,newPassword)=> api("PUT","/api/presenter-password", {currentPassword,newPassword});
  function saveErr(err){
    if(err && err.status===403){
      // 問題提起人としてログイン中に403が返るのは、ほぼ「ログインし直す必要がある」場合
      // （パスワード再発行・ログイン解除などでこの端末のセッションが失効した）。
      // 一度も権限を持たない人への「閲覧のみです」という案内とは分けて伝える（2026-08-30）
      // ログイン画面（login.html）へのリンクは alert() には貼れないため、ページ名で案内する（2026-08-30）
      if(me.presenterId) return "編集セッションが切れました。お手数ですが、login.html からログインし直してください。";
      return "この操作は許可されていません（閲覧のみの権限です）。";
    }
    return "保存できませんでした：" + (err && err.message || err);
  }

  async function load(){
    try{ me = await apiMe(); }catch(e){ me={email:null,canWrite:false,allowAll:false,boardOpen:false,turnstileSiteKey:"",presenterId:"",presenterNickname:""}; }
    const [c,pr,e,p,m,im] = await Promise.all([
      apiListCases().catch(()=>[]), apiListPresenters().catch(()=>[]), apiList().catch(()=>[]),
      apiListPosts().catch(()=>[]), apiListMats().catch(()=>[]),
      apiListImages().catch(()=>[]),
    ]);
    cases=c; presenters=pr; events=e; posts=p; materials=m; images=im;
    loaded = true;
  }
  async function reloadCases(){ try{ cases = await apiListCases(); }catch(e){} }
  async function reloadPresenters(){ try{ presenters = await apiListPresenters(); }catch(e){} }

  // 「この事件を編集できるか」＝運営（me.canWrite）か、ログイン中の問題提起人が自分の事件を見ているか
  function canEditCase(caseId){
    if(me.canWrite) return true;
    if(!me.presenterId || !caseId) return false;
    const c = caseById(caseId);
    return !!(c && c.presenterId === me.presenterId);
  }

  // 問題提起人としてログイン／ログアウト（運営の編集パスワードとは別枠）
  async function presenterLogin(username, password){
    const r = await apiPresenterLogin(username, password);
    presenterToken = r.token;
    localStorage.setItem(PRESENTERTOKEN_LS, presenterToken);
    me = Object.assign({}, me, { presenterId:r.presenterId, presenterNickname:r.nickname });
    if(onChange) onChange();
    return r;
  }
  async function presenterLogout(){
    try{ if(presenterToken) await apiPresenterLogout(); }catch(e){}
    presenterToken=""; localStorage.removeItem(PRESENTERTOKEN_LS);
    me = Object.assign({}, me, { presenterId:"", presenterNickname:"" });
    if(onChange) onChange();
  }

  // ================= 事件 =================
  function caseById(id){ return cases.find(c=>c.id===id) || null; }
  function caseByName(name){ return cases.find(c=>c.name===name) || null; }
  function presenterById(id){ return presenters.find(p=>p.id===id) || null; }
  function caseEvents(caseId){ return events.filter(e=>e.caseId===caseId).sort(byDate); }
  function casePosts(caseId){ return posts.filter(p=>p.caseId===caseId); }
  function caseMaterials(caseId){ return materials.filter(m=>m.caseId===caseId); }
  function materialById(id){ return materials.find(m=>m.id===id) || null; }
  function caseImages(caseId){ return images.filter(im=>im.caseId===caseId).sort((a,b)=>a.sortOrder-b.sortOrder); }
  // 次の期日がいちばん近い事件（カレンダーの初期表示月に使う）
  function nearestCase(){
    const today=todayStr();
    const list=events.filter(e=>e.date>=today && !isArchived(e.caseId)).sort(byDate);
    return list[0] ? list[0].caseId : null;
  }
  function isArchived(caseId){
    const c=caseById(caseId);
    return !!(c && (c.archivedAt || c.isClosed));
  }
  // その事件の「最近の期日」＝これからの最初の回。すべて済んでいれば最後の回
  function nextEvent(caseId){
    const rounds=caseEvents(caseId);
    const today=todayStr();
    return rounds.find(e=>e.date>=today) || rounds[rounds.length-1] || null;
  }
  // 「第2回口頭弁論　東京地方裁判所 610号法廷　2026年8月26日（水）13:30」の1行
  function eventLine(ev){
    const place=[ev.court,ev.place].filter(Boolean).join(" ");
    return [ev.type, place, `${jpDate(ev.date)}${ev.time||""}`].filter(Boolean).join("　");
  }

  // ---- 当事者のリンク（URLのドメインでアイコンを決める。当事者のすぐ下にアイコンで出す） ----
  function linkIcon(url){
    let h=""; try{ h=new URL(url).hostname.replace(/^www\./,""); }catch(e){}
    if(h==="x.com"||h==="twitter.com") return ["bi-twitter-x","X"];
    if(h.endsWith("instagram.com")) return ["bi-instagram","Instagram"];
    if(h.endsWith("youtube.com")||h==="youtu.be") return ["bi-youtube","YouTube"];
    if(h.endsWith("facebook.com")) return ["bi-facebook","Facebook"];
    if(h==="note.com") return ["bi-journal-text","note"];
    return ["bi-box-arrow-up-right", "ウェブサイト"];
  }
  // ---- 裁判官・事件番号：1行1件で書く（複数あれば改行を増やすだけ。「地裁　坂巻陽士裁判官」のように
  // 書きたい文言をそのまま1行に書く）。行頭が「地裁」「高裁」などの審級＋スペースなら、名前の位置が
  // そろうように審級部分だけ幅をそろえて表示する（審級を書かなければ、その行はそのまま表示する）。
  // スペースを必須にしているのは、「地裁太郎」のように審級と同じ文字で始まる名前を
  // 「地裁」＋「太郎」に割ってしまわないため。行末に https://... を書くと、その裁判官のリンク
  // （「裁判官マップ」等）としてアイコンで添える（任意・URLの部分は表示上は隠れる） ----
  const COURT_LEVELS = "最高裁|高裁|地裁|簡裁|家裁";
  function courtLinesHtml(raw){
    const lines = String(raw||"").split("\n").map(s=>s.trim()).filter(Boolean);
    if(!lines.length) return "";
    const re = new RegExp(`^(${COURT_LEVELS})[\\s　]+(.*)$`);
    const urlRe = /[\s　](https?:\/\/\S+)$/;
    return lines.map(line=>{
      let url = "";
      const um = line.match(urlRe);
      if(um){ url = um[1]; line = line.slice(0, um.index).trim(); }
      const linkHtml = url
        ? ` <a class="jlink" href="${escapeAttr(url)}" target="_blank" rel="noopener" title="外部サイトを見る" aria-label="外部サイトを見る"><i class="bi bi-box-arrow-up-right" aria-hidden="true"></i></a>`
        : "";
      const m = line.match(re);
      // 名前＋リンクは1つの要素にまとめる（.court-lineはgridで2列固定なので、直接の子要素が
      // 3つになると3つ目が次の行の1列目に流れてレイアウトが崩れてしまうため）
      return m
        ? `<div class="court-line"><span class="cl-level">${escapeHtml(m[1])}</span><span>${escapeHtml(m[2].trim())}${linkHtml}</span></div>`
        : `<div>${escapeHtml(line)}${linkHtml}</div>`;
    }).join("");
  }
  // ---- 原告・被告名：1行目=本人の名前、2行目以降は「代理人　〇〇」のような補足（任意・改行を
  // 増やすだけで複数行書ける）。2行目以降はひとまわり小さく添える ----
  // inlineHtml（当事者のリンクアイコン）は、1行目の本人の名前のすぐ隣に置く。代理人などの2行目以降より
  // 下に回ってしまうと、誰のリンクか分かりにくいため。名前が空のときはアイコンだけを出す
  function partyNameHtml(raw){
    const lines = String(raw||"").split("\n").map(s=>s.trim()).filter(Boolean);
    const urlRe = /[\s　](https?:\/\/\S+)$/;
    // 2行目以降は代理人とみなす（大学教授などの肩書きがあっても、弁護士として代理人をしている人がいるので
    // 区別しない。事務所名が書かれていなくても見分けがつくよう、事務所名なども目印にしない）。行頭に「代理人」と書かれていない行は、本人と見分けがつくよう、
    // 連続するかたまりの頭に「代理人」の小さな見出しを1つ添える（名前の位置は見出しの分だけ右にそろえる）。
    // 書いた人が「代理人　〇〇」と明記した行はそのまま（見出しは足さない）
    const labeled = /^(?:(?:原告|被告)?(?:訴訟)?代理人)/;
    const lawyerish = (t)=> !labeled.test(t);
    const items = lines.map((line,i)=>{
      let linkHtml = "";
      const um = line.match(urlRe);
      if(um){
        const [cls,label]=linkIcon(um[1]);
        linkHtml = ` <a class="plink" href="${escapeAttr(um[1])}" target="_blank" rel="noopener" title="${escapeAttr(label)}" aria-label="${escapeAttr(label)}"><i class="bi ${cls}" aria-hidden="true"></i></a>`;
        line = line.slice(0, um.index).trim();
      }
      return { i, agent: i>0 && lawyerish(line), html: `${escapeHtml(line)}${linkHtml}` };
    });
    let out = "";
    for(let k=0; k<items.length; k++){
      const it = items[k];
      if(it.i===0){ out += it.html; continue; }
      if(!it.agent){ out += `<div class="party-sub">${it.html}</div>`; continue; }
      let rows = "";
      while(k<items.length && items[k].agent){ rows += `<div>${items[k].html}</div>`; k++; }
      k--;
      out += `<div class="party-sub party-agents"><span class="pa-label">代理人</span><div>${rows}</div></div>`;
    }
    return out;
  }

  // ---- 弁護士（代理人）でさがす（2026-11-20）----
  // 弁護士の名前は専用の欄ではなく、原告名・被告名の2行目以降に自由に書かれている
  // （「代理人　秋田一恵弁護士」「高野 隆　（高野隆法律事務所）」など書き方はまちまち）。
  // DBは変えず、その行をそのまま検索対象にする。
  // 空白の有無（「高野 隆」と「高野隆」）で取りこぼさないよう、空白を除いてから比べる
  function searchNorm(s){ return String(s||"").toLowerCase().replace(/[\s　]+/g,""); }
  // 原告名・被告名を、行末のURLを除いた行の並びにする
  function partyTextLines(raw){
    return String(raw||"").split("\n").map(s=>s.trim().replace(/[\s　]https?:\/\/\S+$/,"").trim()).filter(Boolean);
  }
  // 2行目以降の1行から人名の部分を取り出す。前置きの「代理人」、後ろの「弁護士」や
  // （事務所名）を除いた残りが名前。「弁護士（第二東京弁護士会所属）」のように名前が無い行は null
  function parsePersonLine(line){
    const m = String(line||"").match(/^((?:(?:原告|被告)?(?:訴訟)?代理人(?:弁護士)?[\s　:：]*)?)([^（(]*?)((?:弁護士)?[\s　]*(?:[（(].*)?)$/);
    if(!m) return null;
    const key = searchNorm(m[2]);
    return key.length>=2 ? { pre:m[1], name:m[2], post:m[3], key } : null;
  }
  // その事件の代理人（原告側・被告側の2行目以降に書かれた人）。「事件をさがす」の弁護士の札に使う。
  // 2行目以降は、肩書きに関係なくすべて代理人（弁護士）として札にする
  function caseLawyers(c){
    const seen=new Set(), out=[];
    [c.plaintiffName,c.defendantName].forEach(raw=>{
      partyTextLines(raw).slice(1).forEach(l=>{
        const p=parsePersonLine(l);
        if(!p || seen.has(p.key)) return;
        seen.add(p.key); out.push({ key:p.key, name:p.name.trim() });
      });
    });
    return out;
  }
  // 読み（lawyer-readings.js）。カタカナで入力されても同じに扱うため、ひらがなにそろえて比べる
  function toHira(s){ return String(s||"").replace(/[ァ-ヶ]/g, ch=>String.fromCharCode(ch.charCodeAt(0)-0x60)); }
  function lawyerKana(key){ return toHira((window.LAWYER_KANA||{})[key]||""); }
  // 読みの先頭から「あ行」「か行」…を決める。濁点・小書き文字は元の字にそろえる。読みが無ければ「ほか」
  const GYOU = [["あ","ぁぃぅぇぉあいうえお"],["か","かきくけこ"],["さ","さしすせそ"],["た","たちつてとっ"],
                ["な","なにぬねの"],["は","はひふへほ"],["ま","まみむめも"],["や","ゃゅょやゆよ"],["ら","らりるれろ"],["わ","ゎわをん"]];
  function lawyerGyou(kana){
    const ch = String(kana||"").normalize("NFD")[0];
    if(!ch) return "";   // 読みが無い（空文字は includes("") が真になって「あ行」に入ってしまうので先に除く）
    const g = GYOU.find(([,chars])=>chars.includes(ch));
    return g ? g[0] : "";
  }
  // 見えている事件に出てくる弁護士の一覧。読みのある人を読み順（あいうえお順）に並べ、
  // 読みの無い人は最後に、担当事件の多い順→名前順で並べる
  function allLawyers(){
    const m=new Map();
    cases.forEach(c=>caseLawyers(c).forEach(l=>{
      const e=m.get(l.key);
      if(e) e.count++;
      else { const kana=lawyerKana(l.key); m.set(l.key,{ key:l.key, name:l.name, count:1, kana, gyou:lawyerGyou(kana) }); }
    }));
    return [...m.values()].sort((a,b)=>{
      if(a.kana && b.kana) return a.kana<b.kana?-1:a.kana>b.kana?1:0;
      if(a.kana || b.kana) return a.kana?-1:1;
      return b.count-a.count || a.name.localeCompare(b.name,"ja");
    });
  }
  // 事件が検索語に合うか。合わなければ null。事件名ではなく当事者・代理人の行で合ったときは、
  // どの行で合ったのか一覧に出せるよう、その行を lines に入れて返す
  function caseSearchHit(c, query){
    const q = searchNorm(query);
    if(!q) return { lines:[] };
    if(!c) return null;
    if(searchNorm(c.name).includes(q)) return { lines:[] };
    const lines = [];
    const qh = toHira(q);   // 読み（ひらがな・カタカナ）で入れたときは、読みの表と照らす
    [["原告側",c.plaintiffName],["被告側",c.defendantName]].forEach(([side,raw])=>{
      partyTextLines(raw).forEach(l=>{
        const p = parsePersonLine(l);
        if(searchNorm(l).includes(q) || (p && /^[ぁ-ゖー]+$/.test(qh) && lawyerKana(p.key).includes(qh))) lines.push({ side, text:l });
      });
    });
    return lines.length ? { lines } : null;
  }
  // 一覧の行に添える「原告側　喜田村洋一（ミネルバ法律事務所）」。多いときは2行までにする
  function searchHitHtml(hit){
    if(!hit || !hit.lines.length) return "";
    const more = hit.lines.length>2 ? ` ほか${hit.lines.length-2}名` : "";
    return hit.lines.slice(0,2).map((l,i,a)=>
      `<div class="cnext">${escapeHtml(l.side)}　${escapeHtml(l.text)}${i===a.length-1?more:""}</div>`).join("");
  }
  // ファクトシートの1行。値が無ければ何も出さない（dt/ddのペアをまとめて返す）
  function factRow(label, valueHtml){ return valueHtml ? `<dt>${escapeHtml(label)}</dt><dd>${valueHtml}</dd>` : ""; }
  function likeHtml(c){
    return `<button type="button" class="like${c.liked?" on":""}" data-like="${escapeAttr(c.id)}" aria-pressed="${c.liked?"true":"false"}" aria-label="いいね">`+
      `<i class="bi ${c.liked?"bi-heart-fill":"bi-heart"}" aria-hidden="true"></i>${c.likes>0?`<span class="like-n">${c.likes}</span>`:""}</button>`;
  }
  // 裁判所名の略称（東京地方裁判所→東京地裁、大宮簡易裁判所→大宮簡裁 等）。
  // スマホでは正式名称だと長すぎるため、一覧ではこちらを出す（.court-abbr参照・2026-09-05）
  function courtAbbr(name){
    return String(name||"")
      .replace(/最高裁判所$/, "最高裁")
      .replace(/高等裁判所$/, "高裁")
      .replace(/地方裁判所$/, "地裁")
      .replace(/家庭裁判所$/, "家裁")
      .replace(/簡易裁判所$/, "簡裁");
  }
  // 期日一覧の「種別 ／ 裁判所＋法廷」（例：第1回口頭弁論 ／ 大宮簡易裁判所 2号法廷）。
  // PCでは全角スラッシュでつないだ1行・裁判所は正式名称のまま、スマホ（.tp-sep参照）では
  // 種別・場所をそれぞれ改行して2行にし、裁判所名も略称にする（.court-full/.court-abbrを
  // CSSの@mediaで出し分け）。トップ「今後の期日」・カレンダーのプレビュー・「期日をさがす」の
  // 一覧、3か所で共通に使う（2026-09-05）
  function typePlaceHtml(type, court, place){
    const t=String(type||"").trim(), c=String(court||"").trim(), pl=String(place||"").trim();
    const abbr = c ? courtAbbr(c) : "";
    const courtHtml = c
      ? (abbr===c ? escapeHtml(c) : `<span class="court-full">${escapeHtml(c)}</span><span class="court-abbr">${escapeHtml(abbr)}</span>`)
      : "";
    const p = [courtHtml, pl?escapeHtml(pl):""].filter(Boolean).join(" ");
    if(t && p) return `<span class="tp tp-type">${escapeHtml(t)}</span><span class="tp-sep"> ／ </span><span class="tp tp-place">${p}</span>`;
    if(t) return `<span class="tp tp-type">${escapeHtml(t)}</span>`;
    if(p) return `<span class="tp tp-place">${p}</span>`;
    return "";
  }
  // 期日のお気に入り。❤いいね（事件単位・件数表示あり）とは別に、期日単位・件数表示なしの自分専用の目印
  function bookmarkHtml(ev){
    return `<button type="button" class="bookmark${ev.bookmarked?" on":""}" data-bookmark="${escapeAttr(ev.id)}" aria-pressed="${ev.bookmarked?"true":"false"}" aria-label="お気に入り">`+
      `<i class="bi ${ev.bookmarked?"bi-bookmark-fill":"bi-bookmark"}" aria-hidden="true"></i></button>`;
  }
  // 関連裁判：自分の relatedCaseIds に加えて、「自分を関連裁判として挙げている他の事件」も拾う（片方に登録すれば両方に出る）
  function relatedCases(caseId){
    const ids=new Set(((caseById(caseId)||{}).relatedCaseIds)||[]);
    cases.forEach(o=>{ if(o.id!==caseId && (o.relatedCaseIds||[]).includes(caseId)) ids.add(o.id); });
    return [...ids].map(caseById).filter(Boolean);
  }
  function relatedCasesHtml(c){
    const rel=relatedCases(c.id);
    if(!rel.length) return "";
    const items=rel.map(r=>`<li><a href="case?id=${encodeURIComponent(r.id)}">${escapeHtml(r.name)}</a></li>`).join("");
    return `<p class="minih">関連裁判</p><ul class="pts">${items}</ul>`;
  }
  // 事件のアイコン（Twitterのアバターのように、一覧やカレンダーで事件を見分けるための小さな画像）。
  // 実体は問題提起人（アイコン＋ニックネーム）のアイコンで、複数の事件が同じ問題提起人を持てば
  // 自然に使い回される（2026-08-25、事件から問題提起人を独立させた）。問題提起人が未設定・
  // アイコン未登録のときは、事件名の頭文字を丸い札で代わりに出す。大きさは56px1種類
  function iconHtml(c){
    if(c.presenterIcon) return `<img class="cicon" src="${escapeAttr(c.presenterIcon)}" alt="">`;
    // 問題提起人は決まっているがまだ写真が無いときは、頭文字ではなく汎用の人物アイコンを仮に出す
    // （運営が仮でニックネーム・事件名だけ登録した直後の状態を想定。2026-08-30）。
    // 問題提起人自体が未設定の事件だけ、従来どおり事件名の頭文字で見分ける
    if(c.presenterId) return `<span class="cicon cicon-ph" aria-hidden="true"><i class="bi bi-person" aria-hidden="true"></i></span>`;
    const ch = placeholderChar(c.name);
    return `<span class="cicon cicon-ph" aria-hidden="true">${escapeHtml(ch)}</span>`;
  }
  // 事件詳細ページの見出し：アイコンは問題提起人の他の事件一覧（presenter.html）へのリンクにする。
  // 問題提起人が未設定の事件では、アイコン（頭文字の札）だけを非リンクで出す
  function presenterHeaderHtml(c){
    const icon = iconHtml(c);
    if(!c.presenterId) return icon;
    // ブラウザ標準のtitleツールチップ（OSごとの太い枠つき）ではなく、data-tip側の
    // 自前の吹き出し（枠なし・角丸）で出す（2026-08-30）
    const tip = `${escapeAttr(c.presenterNickname)}さんの他の事件を見る`;
    return `<a class="cicon-link" href="presenter?id=${encodeURIComponent(c.presenterId)}" data-tip="${tip}" aria-label="${tip}">${icon}</a>`;
  }
  // 事件名の下に添える、問題提起人のニックネーム（リンク）。アイコンの下だと名前が長いと省略されて
  // 読めなくなるため、タイトルの下の広い幅で全文出す（2026-08-26）。
  // 閲覧者向けの表示なので敬称「さん」を付ける（管理画面のプルダウン等、運営者向けの表示には付けない）
  // 問題提起人のウェブサイト（地球儀）・Xのアイコンリンク。どちらも複数並べられる（ウェブサイト→Xの順）
  // 2026-11-15 アイコン（地球儀・X）をやめ、「Tansaさん（ウェブサイト・X-Twitter）」の文字リンクにした。
  // 複数あるときは「ウェブサイト1・ウェブサイト2」のように番号を付ける
  // 2026-11-19 noteを追加（ウェブサイト→X→noteの順。引数は既存の呼び出しを変えないよう末尾に足した）
  function presenterLinksHtml(webs, xs, style, notes){
    const st = style ? ` style="${style}"` : "";
    const mk=(list,label)=>(list||[]).map((u,i)=>`<a class="presenter-x" href="${escapeAttr(u)}" target="_blank" rel="noopener" title="${escapeAttr(u)}">${label}${list.length>1?i+1:""}</a>`);
    const links=[...mk(webs,"ウェブサイト"),...mk(xs,"X-Twitter"),...mk(notes,"note")];
    if(!links.length) return "";
    return `<span class="presenter-links"${st}>（${links.join("・")}）</span>`;
  }
  function presenterNameHtml(c){
    if(!c.presenterId || !c.presenterNickname) return "";
    const nameLink = `<a class="presenter-name" href="presenter?id=${encodeURIComponent(c.presenterId)}">${escapeHtml(c.presenterNickname)}さん</a>`;
    // ウェブサイト・Xを登録している問題提起人だけ、ニックネームの右に「（ウェブサイト・X-Twitter）」を添える
    const icons = presenterLinksHtml(c.presenterWebsiteUrls, c.presenterXUrls, "", c.presenterNoteUrls);
    if(!icons) return nameLink;
    return `<span class="presenter-line">${nameLink}${icons}</span>`;
  }
  // 事件ページの一番上に出す、編集できる人だけのバー。運営（事務局）・ご本人（この事件の
  // 問題提起人）としてログイン中のどちらでも「＋ 事件情報を編集」を出す（2026-08-30。以前はdcardの
  // 中、タイトルの上に小さく置いていたが、写真・掲示板より下でスクロールしないと見えず、初見の人が
  // 見つけづらかったため、ここへ一本化した）。ご本人のときは、case-edit.htmlの自己確認バーと
  // 同じ見た目（アイコン＋「ログイン中」バッジ＋その下にログアウト）に揃える
  // （2026-09-01。以前は文字リンクの「自分の事件一覧」を並べていたが、アイコン自体が同じ
  // リンク先（presenter.html）を兼ねるので廃止した）。旧・ページ最下部の「Xさんとしてログイン中
  // です」はcase.html・presenter.htmlのどちらでも廃止しここへ一本化。画像等より上、ページの
  // 一番上に出したいので、caseCardHtmlの中ではなくcase.html側の別要素（#caseSelfBar）に
  // 呼び出し側が直接描く。クリック処理もcase.html側で、innerHTML差し替え後に付け直す）
  function caseSelfBarHtml(c){
    if(!canEditCase(c.id)) return "";
    // 他の.selfbar内リンク（下線だけの地味なテキスト）と同じ並びだと素通りされてしまうので、
    // .edit-fab（右端に寄せた正円のアイコンボタン）にして目立たせる（2026-08-31。この事件は
    // すでにあるので「編集」。presenter.htmlの「事件を追加」とは形（.edit-fab）だけ揃え、
    // 文言はページの役割ごとに分ける。2026-09-22に一度「事件を追加」へ揃えたが、既存事件の
    // 編集であることが伝わらず分かりづらいため「編集」に戻した）
    const editLink = `<a class="edit-fab" href="case-edit.html?id=${encodeURIComponent(c.id)}" aria-label="事件情報を編集"><span class="edit-fab-circle"><i class="bi bi-pencil-square" aria-hidden="true"></i></span><span class="edit-fab-label">編集</span></a>`;
    // アイコンとログアウトは、他のページと同じく「事件をさがすに戻る」の上（見出しの直下）に
    // 全ページ共通バーとして出すので、ここには置かない。この欄は「編集」ボタンだけ
    return `<div class="selfbar">${editLink}</div>`;
  }
  // ---- 一番上のバー（全ページ共通。2026-09-10）----
  // 見出し（応援傍聴ナビ）のさらに上に、ログインの入り口／ログイン中の目印を右寄せで置く。
  // ログアウト中は「ログイン」、問題提起人としてログイン中は「アイコン＋ログアウト」。
  // 以前は3ページだけ、しかも見出しの下に出していたので、他のページでは自分の状態が分からなかった。
  // ページ下部の「◯◯さんとしてログイン中です／自分の事件一覧・ログアウト」はここへ一本化して廃止。
  // パスワードの変更は自分のページ（presenter?id=…）にだけ置くので、ここには出さない。
  function topBarHtml(){
    // 運営（事務局）として編集ロックを外しているときは、同じ場所に「ロックする」を出す
    // （解除したまま離席しないよう、どのページからでも1押しで戻せるように。2026-09-10）
    if(!me.presenterId && me.canWrite){
      return `<div class="topbar"><a id="ccTopLock">`+
        `<i class="bi bi-unlock" aria-hidden="true"></i> ロックする</a></div>`;
    }
    if(!me.presenterId){
      return `<div class="topbar"><a class="topbar-login" href="login.html">`+
        `<i class="bi bi-box-arrow-in-right" aria-hidden="true"></i> ログイン</a></div>`;
    }
    // アイコンは問題提起人の一覧から引く（/api/me はニックネームまでしか返さないため）。
    // 以前は「自分の事件のどれか」から借りていたので、事件を1件も持っていない人だと
    // 仮アイコンのままだった（2026-09-10に修正）。一覧に無いときだけ事件側から拾う
    const self = presenterById(me.presenterId);
    const mine = self ? null : cases.find(c=>c.presenterId===me.presenterId);
    const pseudo = { presenterId: me.presenterId,
                     presenterNickname: (self && self.nickname) || me.presenterNickname || "",
                     presenterIcon: self ? self.icon : (mine ? mine.presenterIcon : ""),
                     name: me.presenterNickname||"" };
    // 問題提起人としてログイン中でも、同時に運営として編集ロックを外していることがある
    // （運営が自分の問題提起人アカウントにもログインしている等）。上のme.canWrite分岐は
    // !me.presenterIdの人しか通らないため、この場合「ロックする」がどこにも出せず、
    // 編集ロックを外したまま戻せなくなっていた。ログアウトの隣に並べて出す（2026-09-11）
    const lockLink = me.canWrite
      ? `<a id="ccTopLock"><i class="bi bi-unlock" aria-hidden="true"></i> ロックする</a>` : "";
    return `<div class="topbar">${presenterHeaderHtml(pseudo)}<a id="ccSelfLogout">ログアウト</a>${lockLink}</div>`;
  }
  function ensureTopBar(){
    let el=document.getElementById("ccTopBar");
    const host=document.querySelector(".masthead");
    if(!host) return;
    if(!el){
      el=document.createElement("div"); el.id="ccTopBar";
      host.insertAdjacentElement("beforebegin", el);
    }
    el.innerHTML=topBarHtml();
    const out=el.querySelector("#ccSelfLogout");
    if(out) out.addEventListener("click", async ()=>{ await presenterLogout(); location.href="index.html"; });
    const lock=el.querySelector("#ccTopLock");
    if(lock) lock.addEventListener("click", lockEditing);
  }

  // 仮アイコンに使う頭文字。「【サンプル】」「【控訴審】」のような先頭の囲みは、どの事件でも同じ文字になって
  // 見分けの役に立たないので読み飛ばし、囲みの後ろの頭文字を拾う（囲みだけで中身が無い名前は元の頭文字に戻す）
  function placeholderChar(name){
    const n=(name||"").trim();
    const stripped=n.replace(/^[【\[（(「『][^】\]）)」』]*[】\]）)」』]\s*/, "");
    return (stripped || n).slice(0,1) || "？";
  }
  // 事件のタグ。事件ページ等ではリンク（cases.html の絞り込みへ）、一覧ページの各行では非リンクの札として使う
  function tagsHtml(c, opts){
    if(!c.tags || !c.tags.length) return "";
    const link = !(opts && opts.plain);
    return `<div class="tags">`+c.tags.map(t=>
      link ? `<a class="tag" href="cases?tag=${encodeURIComponent(t)}">${escapeHtml(t)}</a>`
           : `<span class="tag">${escapeHtml(t)}</span>`
    ).join("")+`</div>`;
  }
  // シェア（事件ページのみ）：X・LINE はリンクを新しいタブで開くだけ、リンクをコピーだけJSが要る。
  // 非公開にした事件（isPrivate）は、閲覧キーを付けないと共有先で開けないURLになってしまうため、
  // ここに来ているcはすでに閲覧できている＝キーを知っている前提で、共有リンクにも同じキーを付ける（2026-09-02）
  function shareHtml(c){
    const keyQs = c.isPrivate && c.viewKey ? "&key=" + encodeURIComponent(c.viewKey) : "";
    const shareUrl = location.origin + "/case?id=" + encodeURIComponent(c.id) + keyQs;
    const text = encodeURIComponent(c.name);
    const u = encodeURIComponent(shareUrl);
    // LINEはURLに openExternalBrowser=1 を付けると、受け取った側が内蔵ブラウザでなく端末の
    // 標準ブラウザで開ける（LINE公式の仕組み）。写真選択や閲覧キー(localStorage)がLINEの
    // 内蔵ブラウザで不安定になる問題を避けられるため、LINE共有リンクにだけ付ける
    // （X向けリンクやコピー用リンクでは意味を持たないパラメータなので付けない）。
    const lineUrl = encodeURIComponent(shareUrl + "&openExternalBrowser=1");
    return `<div class="share">
      <span class="share-lab">シェア</span>
      <a href="https://twitter.com/intent/tweet?text=${text}&url=${u}" target="_blank" rel="noopener" title="Xでシェア" aria-label="Xでシェア"><i class="bi bi-twitter-x" aria-hidden="true"></i></a>
      <a href="https://social-plugins.line.me/lineit/share?url=${lineUrl}" target="_blank" rel="noopener" title="LINEで送る" aria-label="LINEで送る"><i class="bi bi-line" aria-hidden="true"></i></a>
      <button type="button" class="share-copy" data-copylink="${escapeAttr(shareUrl)}" title="リンクをコピー" aria-label="リンクをコピー"><i class="bi bi-link-45deg" aria-hidden="true"></i></button>
    </div>`;
  }

  // ---- 画像ギャラリー（事件ページ上部だけに出す） ----
  // 画像は事件ページの最上部（タイトルより上）に、これまでどおり独立したカードで出す。
  // 追加・並び替え・編集はcase-edit.htmlの「画像」節に一本化しており、ここへの入口
  // （旧「＋ 写真を編集」）は廃止したので、画像が無ければ何も出さない（2026-08-30）
  // 2枚以上あるときは中央の1枚を大きく・左右をチラ見せするカルーセルにする。実装は
  // hotline（agmページの質問カルーセル）と同じSwiper.js（CDN、case.htmlでだけ読み込む）を使う。
  // 1枚だけの事件では、チラ見せする隣が無いのでカルーセル化せず、素の1枚を出す（2026-09-05）
  function galleryHtml(caseId){
    const imgs = caseImages(caseId);
    if(!imgs.length) return "";
    // Web用（このサイトに合うフォント・サイズで作った版）があれば、画面幅に応じて出し分ける
    // （560px以上＝サイト全体の「スマホ以外」の基準に合わせてWeb用、未満はスマホ用＝元の画像。2026-08-30）。
    // 実機の種別ではなく画面の横幅で判定する（PCでも狭い幅なら元の画像になる）
    const itemHtml = (im)=>{
      const img = `<img src="${escapeAttr(im.url)}" alt="${escapeAttr(im.caption)}" loading="lazy">`;
      const picture = im.webUrl
        ? `<picture><source media="(min-width:560px)" srcset="${escapeAttr(im.webUrl)}">${img}</picture>`
        : img;
      return `<a class="gal-item" href="${escapeAttr(im.webUrl || im.url)}" target="_blank" rel="noopener">
      ${picture}
      ${im.caption?`<span class="gal-cap">${escapeHtml(im.caption)}</span>`:""}
    </a>`;
    };
    // 1枚だけのときは、複数枚用のフルブリード幅（.gal、画面いっぱい・最大1120px）は使わず、
    // 本文と同じ列幅に収める（.gal-single、2026-09-05）。フルブリードのままだと1枚だけ
    // 極端に大きく見えてしまっていた（複数枚のときはSwiperのslidesPerView指定で1枚あたりの
    // 幅が自然に抑えられるが、1枚だけの場合はSwiperを使わないためこの抑えが効かない）
    // スライドをPDFにして保存するボタン（ギャラリーの直下、2026-10-12）
    const pdfBtn = `<p class="gal-pdf"><button type="button" class="btn" data-galpdf="${escapeAttr(caseId)}"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i><span class="zlabel">スライドをPDFでダウンロード</span></button></p>`;
    if(imgs.length===1) return `<div class="gal gal-single">${itemHtml(imgs[0])}</div>` + pdfBtn;
    const slides = imgs.map(im=>`<div class="swiper-slide">${itemHtml(im)}</div>`).join("");
    return `<div class="gal swiper" data-gal="${escapeAttr(caseId)}">
      <div class="swiper-wrapper">${slides}</div>
      <div class="swiper-pagination"></div>
      <button type="button" class="gal-nav gal-prev" aria-label="前のスライド"><i class="bi bi-chevron-left" aria-hidden="true"></i></button>
      <button type="button" class="gal-nav gal-next" aria-label="次のスライド"><i class="bi bi-chevron-right" aria-hidden="true"></i></button>
    </div>` + pdfBtn;
  }
  // スライド画像を1枚1ページ（画像の縦横比のまま）のPDFにして保存する。jsPDFは押されたときだけCDNから読む。
  // 画像は同一オリジンの /files/ から取る（非公開事件のURLには?key=が埋め込み済み）。
  // webp等でも確実に入るよう、一度canvasでJPEGにしてから貼る
  const JSPDF_SRC = "https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js";
  function loadJsPdf(){
    if(window.jspdf) return Promise.resolve();
    return new Promise((res, rej)=>{
      const s = document.createElement("script");
      s.src = JSPDF_SRC; s.onload = ()=>res(); s.onerror = ()=>rej(new Error("PDF作成用の部品を読み込めませんでした。通信環境をご確認ください"));
      document.head.appendChild(s);
    });
  }
  async function imageToJpeg(url){
    const res = await fetch(url);
    if(!res.ok) throw new Error("画像の取得に失敗しました");
    const bmp = await createImageBitmap(await res.blob());
    const cv = document.createElement("canvas");
    cv.width = bmp.width; cv.height = bmp.height;
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bmp, 0, 0);
    return { data: cv.toDataURL("image/jpeg", 0.9), w: cv.width, h: cv.height };
  }
  async function galleryPdf(caseId, btn){
    const c = caseById(caseId);
    const imgs = caseImages(caseId);
    if(!imgs.length) return;
    const label = btn.querySelector(".zlabel");
    const orig = label ? label.textContent : "";
    btn.disabled = true;
    try{
      if(label) label.textContent = "準備中…";
      await loadJsPdf();
      let doc = null;
      for(let i=0;i<imgs.length;i++){
        if(label) label.textContent = `作成中… ${i+1}/${imgs.length}`;
        const im = await imageToJpeg(imgs[i].webUrl || imgs[i].url);
        // 1ページ＝画像の大きさ（幅297mm基準）。余白なしで画像をそのまま敷く
        const pw = 297, ph = pw * im.h / im.w, orient = pw >= ph ? "l" : "p";
        if(!doc) doc = new window.jspdf.jsPDF({ orientation: orient, unit: "mm", format: [pw, ph] });
        else doc.addPage([pw, ph], orient);
        doc.addImage(im.data, "JPEG", 0, 0, pw, ph);
      }
      doc.save(`${sanitizeFileName(c ? c.name : "スライド")}_スライド.pdf`);
    }catch(err){
      alert("PDFを作成できませんでした：" + (err && err.message || err));
    }finally{
      btn.disabled = false;
      if(label) label.textContent = orig;
    }
  }
  // Swiperの初期化（2枚以上のときだけ .gal.swiper が出るので、それだけを拾う）。
  // 設定値はhotline側（docs/js/qa-carousel.js）とそろえた：中央寄せ・ループ・自動送り、
  // 768px未満はslidesPerView 1.3、768px以上は2.2（.gal自体も.wrapの外まで広げているので、
  // 768px以上でだけ枚数を増やす意味がある。2026-09-05、hotline側のagmページを実測してそろえた。
  // 一度、画面幅を問わず1.5に固定していたが、狭い画面で大きすぎ・広い画面で小さすぎと
  // 両方から出てしまっていたのはこのbreakpointを外していたのが原因だった）
  // ホバー中に止める設定（pauseOnMouseEnter）は、見ている間ずっと止まって「自動で流れない」と見えるため外した（2026-10-12）
  function wireGallery(gal){
    new Swiper(gal, {
      slidesPerView: 1.3,
      spaceBetween: 16,
      centeredSlides: true,
      loop: true,
      autoplay: { delay: 4500, disableOnInteraction: false },
      speed: 700,
      pagination: { el: gal.querySelector(".swiper-pagination"), clickable: true },
      // 自動送りの途中で早送り・巻き戻しできるよう、←→ボタンとキーボードの←→キーを追加（2026-10-12）。
      // キーボードは画面内にギャラリーが見えているときだけ効く（入力欄での←→は邪魔しない）
      navigation: { prevEl: gal.querySelector(".gal-prev"), nextEl: gal.querySelector(".gal-next") },
      keyboard: { enabled: true, onlyInViewport: true },
      breakpoints: { 768: { slidesPerView: 2.2, spaceBetween: 28 } }
    });
  }
  async function moveImage(id, dir){
    const im = images.find(x=>x.id===id); if(!im) return;
    const siblings = caseImages(im.caseId);
    const i = siblings.findIndex(x=>x.id===id);
    const other = siblings[i+dir];
    if(!other) return;
    try{
      const fd1=new FormData(); fd1.append("caseId",im.caseId); fd1.append("caption",im.caption); fd1.append("sortOrder",String(other.sortOrder));
      const fd2=new FormData(); fd2.append("caseId",other.caseId); fd2.append("caption",other.caption); fd2.append("sortOrder",String(im.sortOrder));
      const [u1,u2] = await Promise.all([apiUpdateImage(im.id,fd1), apiUpdateImage(other.id,fd2)]);
      [u1,u2].forEach(u=>{ const j=images.findIndex(x=>x.id===u.id); if(j>=0) images[j]=u; });
      if(onChange) onChange();
    }catch(err){ alert("並び替えできませんでした：" + (err && err.message || err)); }
  }

  // ================= 事件のカード =================
  // 事件ページ（case.html）の中身一式：タイトル〜掲示板〜よびかけ・関連裁判・タイムライン・訴訟資料一覧。
  // 以前はトップページの「応援ピックアップ」用に、これの一部だけを出す簡易版（full=false）もあったが、
  // 応援ピックアップの廃止（2026-09-05）に伴いその分岐は削除し、常にこの全部入りの内容を返す
  function caseCardHtml(caseId){
    const c = caseById(caseId);
    if(!c) return null;
    const next = nextEvent(caseId);
    const points=(c.points||[]).map(p=>`<li>${escapeHtml(p)}</li>`).join("");

    // ファクトシート：最近の期日・手続・事件番号・争点・原告・被告・裁判官・掲載（値がある行だけ出す）
    // 終結した事件（終結フラグまたはアーカイブ済み）は、期日・手続の行を出さない（2026-11-15）
    const nextRow = (next && !isArchived(caseId))
      ? factRow("期日",
          `<div>${escapeHtml(jpDate(next.date))}${next.time?" "+escapeHtml(next.time):""}${next.open===false?`<span class="round-closed">非公開・その他手続き</span>`:""}${next.reportMeeting?`<span class="round-note">期日報告会あり</span>`:""}</div>`+
          ([next.court,next.place].filter(Boolean).length?`<div>${escapeHtml([next.court,next.place].filter(Boolean).join(" "))}</div>`:"")
        ) + factRow("手続", next.type?escapeHtml(next.type):"")
      : "";
    const caseNoRow = c.caseNoPublic ? factRow("事件番号", courtLinesHtml(c.caseNo)) : "";
    const pointsRow = factRow("争点", points?`<ul class="pts">${points}</ul>`:"");
    const plaintiffRow = factRow("原告", partyNameHtml(c.plaintiffName));
    const defendantRow = factRow("被告", partyNameHtml(c.defendantName));
    const judgeRow = factRow("裁判官", c.judge?courtLinesHtml(c.judge):"");
    const pressRow = factRow("掲載", c.press.length?`<ul class="pts">${c.press.map(line=>`<li>${linkifyText(line)}</li>`).join("")}</ul>`:"");
    const facts1 = nextRow+caseNoRow+pointsRow+plaintiffRow+defendantRow+judgeRow+pressRow;

    // 掲示板・事件本体（dcard）は、1つの塊として続けて出す（箱の中に箱、を解消するため）。
    // 継ぎ目は角丸にせず、塊の外側（掲示板の上／事件本体の下）だけ角丸にする（詳しくは style.css）。
    // 写真は塊の外＝白いカードに入れず、地の上に直接置く（2026-09-05。カードに入れると左右の
    // チラ見せがカードの内側で切れて窮屈になるため。hotline/agmの質問カルーセルと同じ見せ方）。
    // 表示はこれまでどおり画像がタイトルより上（2026-08-30、一度「裁判について」の下に動かしたが
    // 差し戻した。「裁判について」の下に置くのは入力欄＝case-edit.htmlの節の並びの方）。
    // 「＋ 事件情報を編集」はページ最上部の自己確認バー（caseSelfBarHtml）に一本化した（2026-08-30。
    // 以前はここ＝dcardの一番上にも小さく出していたが、写真・掲示板より下でスクロールしないと
    // 見えず、初見の人が見つけづらかったため廃止）
    // 公式サイトのある事件も載せているため、非公式であること・要約にAIを使っていること・正確な内容は
    // 公式サイトで確認してほしいことを、事件カードの上に短く添える（2026-11-14）
    let html = `<p class="unofficial-note">当サイトは非公式です。AIを活用しており、正確性を保証しません。<br>正確な情報は公式サイトをご確認ください。</p>` + galleryHtml(caseId) + boardHtml(caseId) + `
      <div class="card dcard">
        <div class="d-head">
          ${presenterHeaderHtml(c)}
          <div class="d-head-main">
            <h2 class="d-title">${escapeHtml(c.name)} ${likeHtml(c)}</h2>
            ${presenterNameHtml(c)}
          </div>
        </div>
        ${tagsHtml(c)}
        ${shareHtml(c)}
        ${facts1?`<dl class="facts">${facts1}</dl>`:""}
        ${noticeHtml(c)}`;

    html += callHtml(c) + relatedCasesHtml(c) + judgmentHtml(caseId) + timelineHtml(caseId) + materialsListHtml(caseId) + snsHtml(c);
    html += `</div>`;
    return html;
  }

  // ---- 期日案内（支援者が作る一覧チラシ。あれば埋め込み表示する。2026-08-27） ----
  // 新規アップロードはJPEGのみ（2026-08-28）。画像はそのまま<img>で出す（画像はどの環境でも確実に表示され、
  // 拡大はブラウザの標準機能・別タブで開いた先の画像表示に任せる）。isImageでないPDF分岐は、制限前に
  // アップロード済みの既存データ（PDF・PNG）を引き続き表示するための後方互換（新規には出てこない）。
  // PDFはブラウザのネイティブビューアで表示・拡大できる（埋め込みが効かない環境＝Android端末の一部に
  // 備えて「新しいタブで開く」を必ず添える）。原寸で拡大表示する（2026-08-27：以前は低めに切り詰めていたが変更）
  function noticeHtml(c){
    if(!c.noticeUrl) return "";
    const isImage = c.noticeMime==="image/png" || c.noticeMime==="image/jpeg";
    // 埋め込み側はツールバー（拡大・ページ送り・印刷・ダウンロードのアイコン列）を隠してすっきりさせる。
    // #toolbar=0 はChromeが慣習的に対応しているだけの指定（Adobeの古い仕様が起源）で、対応していない
    // ブラウザでは単に元のツールバー付きに戻るだけ・実害なし。拡大等が必要な人は「新しいタブで開く」
    // （こちらはtoolbar=0を付けないのでフル機能）へ誘導する
    const body = isImage
      ? `<img src="${escapeAttr(c.noticeUrl)}" alt="${escapeAttr(c.noticeFileName||"期日案内")}" loading="lazy">`
      : `<iframe src="${escapeAttr(c.noticeUrl)}#toolbar=0&navpanes=0" title="${escapeAttr(c.noticeFileName||"期日案内")}" loading="lazy"></iframe>`;
    // 見出し「期日案内」の隣に「（新しいタブで開く）」を畳み込む（2026-08-29）
    const head = `<span class="notice-lab">期日案内<a class="notice-lab-link" href="${escapeAttr(c.noticeUrl)}" target="_blank" rel="noopener">（新しいタブで開く <i class="bi bi-box-arrow-up-right" aria-hidden="true"></i>）</a></span>`;
    return `<div class="notice">
      <div class="notice-head">${head}</div>
      <div class="notice-frame">${body}</div>
    </div>`;
  }

  // ---- SNSでの意見 ----
  // Xの投稿は、押すまで読み込まない（押さない人のページは重くならず、X社との通信も起きない）。
  // 本文や画像は保存しないので、投稿が削除されれば表示もできなくなる
  function tweetId(url){
    const m = String(url).match(/^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/\w+\/status\/(\d+)/);
    return m ? m[1] : "";
  }
  // 開け閉めは「原告・被告の主張の要約を読む」と同じ形のボタン1つで、全部まとめて切り替える。
  // 状態は画面の再描画（いいね等）をまたいで保つ
  // 件数が10件を超える事件は、開いたときは最初の3件だけ読み込み、残りは「もっと見る」で読み込む
  const SNS_MAX_AT_ONCE = 10, SNS_FIRST = 3;
  const snsOpen = new Set();   // 開いている事件のid
  const snsAll = new Set();    // 「もっと見る」を押した事件のid
  function snsToggleInner(open){
    return `<i class="bi ${open?"bi-arrows-collapse":"bi-arrows-expand"}" aria-hidden="true"></i>${open?"Xの投稿を閉じる":"Xの投稿を表示"}`;
  }
  function snsHtml(c){
    const ids = (c.snsPosts||[]).map(line=>{
      const m = line.match(/(https?:\/\/\S+)$/);
      return m ? tweetId(m[1]) : "";
    }).filter(Boolean);
    if(!ids.length) return "";
    const shown = (ids.length > SNS_MAX_AT_ONCE && !snsAll.has(c.id)) ? SNS_FIRST : ids.length;
    const posts = ids.map((id,i)=>`<div data-tweet="${id}"${i<shown?"":" hidden"}></div>`).join("")
      + (shown<ids.length ? `<p class="tl-togglerow"><button type="button" class="tl-toggle" data-snsmore="${escapeAttr(c.id)}">もっと見る（残り${ids.length-shown}件）</button></p>` : "");
    const open = snsOpen.has(c.id);
    // 再描画で開いたままのときは、描き直した枠に投稿を入れ直す
    if(open) setTimeout(renderTweets, 0);
    return `<p class="subhead">SNSでの意見</p>
      <p class="tl-togglerow"><button type="button" class="tl-toggle" data-snstoggle="${escapeAttr(c.id)}" aria-expanded="${open}">${snsToggleInner(open)}</button></p>
      <div class="sns-posts"${open?"":" hidden"}>${posts}</div>`;
  }
  let xWidgets = null;
  function loadXWidgets(){
    if(!xWidgets) xWidgets = new Promise((resolve,reject)=>{
      const s = document.createElement("script");
      s.src = "https://platform.twitter.com/widgets.js";
      s.onload = ()=> window.twttr ? window.twttr.ready(resolve) : reject(new Error("no twttr"));
      s.onerror = ()=>{ xWidgets=null; s.remove(); reject(new Error("load failed")); };
      document.head.appendChild(s);
    });
    return xWidgets;
  }
  async function renderTweets(){
    const boxes = [...document.querySelectorAll(".sns-posts:not([hidden]) [data-tweet]:not([hidden])")].filter(el=>!el.dataset.loading);
    boxes.forEach(el=>{ el.dataset.loading="1"; el.textContent="読み込み中…"; });
    await Promise.all(boxes.map(async el=>{
      try{
        const tw = await loadXWidgets();
        const frame = document.createElement("div");
        el.textContent = ""; el.appendChild(frame);
        if(!await tw.widgets.createTweet(el.dataset.tweet, frame, { lang:"ja", dnt:true, conversation:"none" })) throw new Error("not found");
      }catch(err){
        delete el.dataset.loading;   // もう一度開いたときに読み直す
        el.textContent = "投稿を表示できませんでした。";
      }
    }));
  }
  document.addEventListener("click", (e)=>{
    const more = e.target.closest("[data-snsmore]");
    if(!more) return;
    snsAll.add(more.dataset.snsmore);
    more.closest(".sns-posts").querySelectorAll("[data-tweet]").forEach(el=>{ el.hidden=false; });
    more.closest("p").remove();
    renderTweets();
  });
  document.addEventListener("click", (e)=>{
    const btn = e.target.closest("[data-snstoggle]");
    if(!btn) return;
    const id = btn.dataset.snstoggle, open = !snsOpen.has(id);
    if(open) snsOpen.add(id); else snsOpen.delete(id);
    btn.setAttribute("aria-expanded", open);
    btn.innerHTML = snsToggleInner(open);
    btn.closest("p").nextElementSibling.hidden = !open;
    if(open) renderTweets();
  });

  // ---- 裁判について（よびかけ文。呼びかけ団体・連絡先はここには出さない） ----
  function callHtml(c){
    if(!c.callText) return "";
    // 空行区切りを段落として分ける（旧「事件の説明」欄との統合で、1つの欄に複数段落が入るようになったため）
    const paras = c.callText.split(/\n{2,}/).map(p=>p.trim()).filter(Boolean).map(p=>`<p class="call">${escapeHtml(p)}</p>`).join("");
    return `<div class="lede"><p class="lede-title">裁判について</p>${paras}</div>`;
  }


  // ---- タイムラインと訴訟資料 ----
  const SIDE_CLASS = { "原告側":"g", "被告側":"k", "裁判所":"j", "その他":"" };
  // 裁判文書の無断転載・無断販売を防ぐ文言（2026-09-20）。フッター（各htmlの.disc）と同じ趣旨を、資料一覧の
  // すぐ下と、ダウンロード・コピーした先（.md・zipのREADME）にも添える。後者はサイトの文脈から切り離された
  // あとも資料と一緒に残るように（mdExportTextのAI作成の注記と同じ考え方）
  const RIGHTS_BAN = "無断での転載・複製・改変・再配布・販売を禁止します。";
  const RIGHTS_ASK = "転載等をご希望の場合は、事前に掲載者ご本人の承諾を得てください。";
  const RIGHTS_PRIVATE = "ダウンロードした資料は、ご自身の閲覧など私的な利用にとどめてください。";
  function matIcon(m){
    const u=(m.fileUrl||"").toLowerCase();
    if(m.mime==="application/pdf" || /\.pdf(\?|#|$)/.test(u)) return "bi-file-earmark-pdf";
    if(/^image\//.test(m.mime||"") || /\.(png|jpe?g|gif|webp)(\?|#|$)/.test(u)) return "bi-image";
    return "bi-box-arrow-up-right";
  }
  // 「PDFをまとめてダウンロード」でzipに入れる拡張子。ボタンの見た目は常に「.pdf」だが、
  // 中身は画像（証拠写真など）のこともあるため、URL・mimeから実際の拡張子を拾う。
  // どちらも分からない時だけ .pdf にする（.pdfボタンの名前どおりの既定）
  function matFileExt(m){
    const u=(m.fileUrl||"").toLowerCase();
    const fromUrl = u.match(/\.([a-z0-9]{2,4})(?:\?|#|$)/);
    if(fromUrl) return "."+fromUrl[1];
    if(/^image\//.test(m.mime||"")) return "."+(m.mime.split("/")[1]||"jpg");
    return ".pdf";
  }
  // zipのフォルダ名・ファイル名に使えない文字（スラッシュ等）だけ置き換える
  function sanitizeFileName(s){
    return String(s||"").replace(/[\\/:*?"<>|\x00-\x1f]/g,"_").trim() || "資料";
  }
  // .md（コピー・ダウンロード共通）の中身：事件名／提出者側／資料名のメタ行＋（AI作成なら出所の注記）＋本文
  // 出所の注記はここに埋め込む（コピー・ダウンロードでサイトの文脈から切り離されても、本文と一緒に残るように）
  function mdExportText(m){
    const c = caseById(m.caseId);
    const meta = [c?c.name:"", [m.side,m.kind].filter(Boolean).join("・"), m.title].filter(Boolean).join("／");
    const src = [m.bodyModel, m.bodyDate].filter(Boolean).join("　");
    const pdfUrl = m.fileUrl ? (m.fileUrl.startsWith("/") ? location.origin + m.fileUrl : m.fileUrl) : "";
    const note = src
      ? `※この本文はPDFをもとにAIが作成したものです（${src}）。${pdfUrl ? `原本PDF：${pdfUrl}` : "原本はPDFでご確認ください。"}`
      : "";
    const rights = `※この文書の${RIGHTS_BAN}${RIGHTS_ASK}`;
    return [meta, note, rights, m.body].filter(Boolean).join("\n\n");
  }
  // PDF・テキスト・要約の3つのボタン。無いものはグレーのまま押せない（「この資料には無い」ことが分かるように）
  function matButtonsHtml(m, noSummary){
    // 3つとも無い資料（名前だけ載せている書面）は、灰色のボタンを3つ並べても意味が無いので出さない（2026-11-15）
    if(!m.fileUrl && !m.body && !m.summary) return "";
    const icon = matIcon(m);
    const pdf = m.fileUrl
      ? `<a class="btn pdf" href="${escapeAttr(m.fileUrl)}" target="_blank" rel="noopener"><i class="bi ${icon}" aria-hidden="true"></i>.pdf</a>`
      : `<span class="btn off"><i class="bi bi-file-earmark-pdf" aria-hidden="true"></i>.pdf</span>`;
    // 本文（Markdown）は、その場でクリップボードにコピーするか、.mdファイルとしてダウンロードするかを
    // 選べるようにする（2026-09-01。以前はクリックで即コピーのみだった）。押すと2択の小さなメニューを
    // 出す（外側をクリックすると閉じる。配線はwireCaseDetail）
    const body = m.body
      ? `<span class="mdwrap"><button type="button" class="btn" data-mdtoggle><i class="bi bi-clipboard" aria-hidden="true"></i>.md</button>`+
        `<span class="mdmenu" hidden>`+
        `<button type="button" data-mdcopy="${escapeAttr(m.id)}"><i class="bi bi-clipboard" aria-hidden="true"></i>コピーする</button>`+
        `<button type="button" data-mddownload="${escapeAttr(m.id)}"><i class="bi bi-download" aria-hidden="true"></i>ダウンロード</button>`+
        `</span></span>`
      : `<span class="btn off"><i class="bi bi-clipboard" aria-hidden="true"></i>.md</span>`;
    // 要約はその場で展開せず、ポップアップ（モーダル）で開く
    const sum = m.summary
      ? `<button type="button" class="btn" data-sumopen="${escapeAttr(m.id)}"><i class="bi bi-stars" aria-hidden="true"></i>要約</button>`
      : `<span class="btn off"><i class="bi bi-stars" aria-hidden="true"></i>要約</span>`;
    return `<span class="btns">${pdf}${body}${noSummary?"":sum}</span>`;
  }
  // タイムラインの期日にぶら下がる資料は、資料名とボタンだけを出す。以前は書面ごとの箇条書き
  // （この書面で主張していること）もここに出していたが、期日ごとの主張カード（argsHtml）とほぼ同じ内容が
  // 続けて出てページが長くなるため、表示・入力欄・APIの受け渡しごと廃止した（2026-11-15）
  function matBlockHtml(m){
    return `<div class="mat">
      <span class="mmain"><span class="mat-name">${escapeHtml(m.title)}</span>${matButtonsHtml(m)}</span>
    </div>`;
  }
  // 期日ごとの「原告の主張／被告の主張」（3行程度の箇条書き）。資料の要約と同じく、AIモデル・作成日を
  // どちらか一方でも入れていれば、箇条書きの下に「AI要約　Claude Sonnet 5　2026.09.04」のように小さく添える
  // （手で書いた主張と区別するため。sumModalSourceと同じ考え方。2026-09-26）
  function argSrcHtml(model, date){
    if(!model && !date) return "";
    const text=["AI要約",model,date].filter(Boolean).join("　");
    return `<p class="fnote">${escapeHtml(text)}</p>`;
  }
  function argsHtml(ev){
    const p=(ev.plaintiffArgument||[]).map(x=>`<li>${escapeHtml(x)}</li>`).join("");
    const d=(ev.defendantArgument||[]).map(x=>`<li>${escapeHtml(x)}</li>`).join("");
    if(!p && !d) return "";
    return `<div class="args">
      ${p?`<div class="arg g"><h4>原告の主張</h4><ul>${p}</ul>${argSrcHtml(ev.plaintiffArgumentModel,ev.plaintiffArgumentDate)}</div>`:""}
      ${d?`<div class="arg k"><h4>被告の主張</h4><ul>${d}</ul>${argSrcHtml(ev.defendantArgumentModel,ev.defendantArgumentDate)}</div>`:""}
    </div>`;
  }
  // タイムラインの開け閉め（2026-11-14に全体の折り畳み、2026-11-15に期日ごとへ変更）。
  // 中身（主張カード・資料）のある期日だけが開け閉めできる。既定は全部閉じる：全部開くと約25画面（スマホ）の
  // 縦長になり、節が縦に並んだタイムラインに見えないため。閉じていると主張カードがあることに気づかれない
  // ので、一括スイッチの文言を「原告・被告の主張の要約を読む」と中身が分かる言葉にしている（tlToggleInner）。
  // 状態は画面の再描画（いいね等）をまたいで保つ
  const tlOpen=new Set();   // 開いている期日のid
  // 一括スイッチの中身。kind="args"＝主張カードのある事件、"mats"＝資料だけの事件（主張の要約とは言えない）
  function tlToggleInner(allOpen, kind){
    const label = kind==="args"
      ? (allOpen ? "主張の要約を閉じる" : "原告・被告の主張の要約を読む")
      : (allOpen ? "資料を閉じる" : "各期日の資料を表示");
    return `<i class="bi ${allOpen?"bi-arrows-collapse":"bi-arrows-expand"}" aria-hidden="true"></i>${label}`;
  }
  // 判決文（資料名に「判決」を含む資料）は、タイムラインの上の「判決」の項にまとめる（2026-11-15）。
  // 資料名・PDF/.md/要約ボタンの下に、資料の「要約」欄の文章を解説としてそのまま出す
  function isJudgment(m){ return /判決/.test(m.title||""); }
  function judgmentHtml(caseId){
    const js=caseMaterials(caseId).filter(isJudgment).sort((a,b)=>(a.filedOn||"9999").localeCompare(b.filedOn||"9999"));
    if(!js.length) return "";
    return `<p class="subhead">判決</p>
      <div class="jlist">${js.map(m=>`<div class="jd">
        <div class="mat"><span class="mmain">${m.filedOn?`<span class="jd-date">${escapeHtml(dotDate(m.filedOn))}</span>`:""}<span class="mat-name">${escapeHtml(m.title)}</span>${matButtonsHtml(m,true)}</span></div>
        ${m.summary?`<p class="d-body jd-text">${escapeHtml(m.summary)}</p>`:""}
      </div>`).join("")}</div>`;
  }
  function timelineHtml(caseId){
    const rounds=caseEvents(caseId);
    const mats=caseMaterials(caseId);
    const today=todayStr();
    const next=nextEvent(caseId);
    const hasBody = ev => !!(mats.some(m=>m.eventId===ev.id) || (ev.plaintiffArgument&&ev.plaintiffArgument.length) || (ev.defendantArgument&&ev.defendantArgument.length));
    const expandables = rounds.filter(hasBody);
    const tlKind = rounds.some(ev=>(ev.plaintiffArgument&&ev.plaintiffArgument.length) || (ev.defendantArgument&&ev.defendantArgument.length)) ? "args" : "mats";
    const allOpen = expandables.length>0 && expandables.every(ev=>tlOpen.has(ev.id));
    const items=rounds.map(ev=>{
      const own=mats.filter(m=>m.eventId===ev.id);
      const state = ev.date<today ? "past" : (next&&ev.id===next.id ? "next" : "future");
      const expandable = hasBody(ev);
      const isOpen = expandable && tlOpen.has(ev.id);
      // 正式名称（東京地方裁判所）だと1行に収まらず2段になるので、タイムラインでは略称（東京地裁）にする
      const place=[courtAbbr(ev.court),ev.place].filter(Boolean).join(" ");
      const closed = ev.open===false ? `<span class="round-closed">非公開・その他手続き</span>` : "";
      const reportNote = ev.reportMeeting ? `<span class="round-note">期日報告会あり</span>` : "";
      const editLink = canEditCase(caseId) ? `<a class="round-edit" href="case-edit.html?id=${encodeURIComponent(caseId)}&open=ev:${encodeURIComponent(ev.id)}">編集</a>` : "";
      // 中身のある期日は、日付と名前をひとつのボタンにして押すと開け閉めできる（末尾の山形が目印。
      // 開くと下向きに回る）。中身の無い期日は、これまでどおり文字だけ
      const dateType = `<span class="tl-date">${escapeHtml(jpDate(ev.date))}${ev.time?" "+escapeHtml(ev.time):""}</span><span class="tl-type">${escapeHtml(ev.type||"期日")}</span>`;
      const headMain = expandable
        ? `<button type="button" class="tl-tog" data-evtoggle="${escapeAttr(ev.id)}" aria-expanded="${isOpen}"><i class="bi bi-chevron-right" aria-hidden="true"></i>${dateType}</button>`
        : dateType;
      return `<li class="tl-item ${state}${expandable?" xp":""}${isOpen?" open":""}" data-evid="${escapeAttr(ev.id)}">
        <span class="tl-dot" aria-hidden="true"></span>
        <div class="tl-head">
          ${headMain}
          <span class="tl-meta">${escapeHtml(place)}${closed}${reportNote}${bookmarkHtml(ev)}${editLink}</span>
        </div>
        ${expandable?`<div class="tl-body">${own.map(matBlockHtml).join("")}${argsHtml(ev)}</div>`:""}
      </li>`;
    }).join("");
    // 一括スイッチは、中身のある期日があるときだけ出す
    const tlToggle = expandables.length
      ? `<button type="button" class="tl-toggle" data-tltoggle="${tlKind}" aria-expanded="${allOpen}">${tlToggleInner(allOpen, tlKind)}</button>`
      : "";
    // 期日が1件も無く資料だけある事件は、「期日はまだ登録されていません」と出すより、下の資料一覧を
    // 日付順に見せるほうが伝わる。編集できる人には追加リンクのため出す（2026-11-15）
    if(!rounds.length && mats.length && !canEditCase(caseId)) return "";
    return `<p class="subhead">タイムライン</p>
      ${tlToggle?`<p class="tl-togglerow">${tlToggle}</p>`:""}
      ${canEditCase(caseId)?`<p class="qact"><a href="case-edit.html?id=${encodeURIComponent(caseId)}&open=ev:new">＋ 期日を追加</a></p>`:""}
      ${rounds.length?`<ol class="tl">${items}</ol>`:`<p class="d-body mut">期日はまだ登録されていません。</p>`}`;
  }
  function matRowHtml(m, caseId, showSide){
    const edit = canEditCase(caseId) ? `<a class="round-edit" href="case-edit.html?id=${encodeURIComponent(caseId)}&open=mat:${encodeURIComponent(m.id)}">編集</a>` : "";
    return `<li class="mrow">
      ${m.filedOn?`<span class="mdate">${escapeHtml(dotDate(m.filedOn))}</span>`:""}
      <span class="mmain"><span class="mat-name">${escapeHtml(m.title)}</span>${showSide&&m.side?`<span class="mside-tag">${escapeHtml(m.side)}</span>`:""}${matButtonsHtml(m)}${edit}</span>
    </li>`;
  }
  // 訴訟資料一覧：提出者側ごとに見出しで束ねる（初出の順。側が空のものは「その他」にまとめる）。
  // 全件が側なしなら、旧来どおり見出し無しの1本の並びにする
  function materialsListHtml(caseId){
    // 提出日の順に並べる（日付なしは末尾。同日は登録順）
    const mats=caseMaterials(caseId).map((m,i)=>[m,i]).sort((a,b)=>(a[0].filedOn||"9999").localeCompare(b[0].filedOn||"9999")||a[1]-b[1]).map(x=>x[0]);
    const noEvents = !caseEvents(caseId).length;
    // 訴訟資料が1件も無ければ、見出しごと何も出さない（追加は事件情報の編集ページからいつでもできるため、
    // ここに専用の入り口が無くても困らない）
    if(!mats.length) return "";
    let body;
    if(mats.every(m=>!m.side) || noEvents){
      // 期日が無い事件は、側で分けず日付順の1本の並びにする（側は各行の小さな注記で残す）
      body = `<ul class="mlist">${mats.map(m=>matRowHtml(m,caseId,noEvents)).join("")}</ul>`;
    }else{
      const order=[], groups={};
      mats.forEach(m=>{
        const side=m.side||"その他";
        if(!groups[side]){ groups[side]=[]; order.push(side); }
        groups[side].push(m);
      });
      body = order.map(side=>
        `<p class="mside-h ${SIDE_CLASS[side]||""}">${escapeHtml(side)}</p><ul class="mlist">${groups[side].map(m=>matRowHtml(m,caseId)).join("")}</ul>`
      ).join("");
    }
    // 「まとめてダウンロード」：PDF一式・md一式をそれぞれzipにして落とす（2026-09-04）。
    // zipの中は提出者側（原告側／被告側／…）のフォルダに分かれる＝上の一覧の見出しと同じ束ね方
    // （bulkDownloadZip参照）。該当ファイルが1件も無い側のボタンは出さない
    const hasPdf = mats.some(m=>m.fileUrl);
    const hasMd = mats.some(m=>m.body);
    const bulkHtml = (hasPdf || hasMd) ? `<p class="mbulk">`+
      (hasPdf?`<button type="button" class="btn" data-bulkzip="pdf" data-case="${escapeAttr(caseId)}"><i class="bi bi-file-earmark-zip" aria-hidden="true"></i><span class="zlabel">PDFをまとめてダウンロード</span></button>`:"")+
      (hasMd?`<button type="button" class="btn" data-bulkzip="md" data-case="${escapeAttr(caseId)}"><i class="bi bi-file-earmark-zip" aria-hidden="true"></i><span class="zlabel">.mdをまとめてダウンロード</span></button>`:"")+
      `</p>` : "";
    return `<p class="subhead">訴訟資料一覧</p>
      <p class="fnote">掲載している裁判文書の${RIGHTS_BAN}${RIGHTS_ASK}${RIGHTS_PRIVATE}</p>
      ${canEditCase(caseId)?`<p class="qact"><a href="case-edit.html?id=${encodeURIComponent(caseId)}&open=mat:new">＋ 資料を追加</a></p>`:""}
      ${bulkHtml}
      ${body}`;
  }
  // 訴訟資料をまとめてzipでダウンロードする（kind: "pdf" または "md"）。
  // フォルダ分けは一覧の見出しと同じ提出者側（m.side||"その他"）。ファイル名は
  // 「提出日_資料名.拡張子」（同名衝突は末尾に(2)等を振って避ける）。
  // ファイル本体は同一オリジンの /files/ から取るので追加の認証ヘッダは不要。非公開事件では
  // fileUrl自体にAPI側が ?key=合言葉 を埋め込んで返しており、/files/ 側もそれを照合する
  // ようになったので（2026-09-11）、ここは今まで通りURL文字列をそのまま使うだけでよい
  async function bulkDownloadZip(caseId, kind, btn){
    if(typeof JSZip === "undefined"){
      alert("zip作成用の部品を読み込めませんでした。通信環境をご確認のうえ、再読み込みしてください。");
      return;
    }
    const c = caseById(caseId);
    const mats = caseMaterials(caseId).filter(m => kind==="pdf" ? m.fileUrl : m.body);
    if(!mats.length) return;
    const label = btn.querySelector(".zlabel");
    const orig = label ? label.textContent : "";
    btn.disabled = true;
    if(label) label.textContent = "作成中…";
    try{
      // 先にファイル名を確定させる（zipへ書き込む順・非同期のfetch順に左右されないように）
      const used = {};
      const entries = mats.map(m=>{
        const side = m.side || "その他";
        const ext = kind==="pdf" ? matFileExt(m) : ".md";
        const base = (m.filedOn ? dotDate(m.filedOn)+"_" : "") + sanitizeFileName(m.title);
        used[side] = used[side] || new Set();
        let name = base + ext, i = 2;
        while(used[side].has(name)){ name = `${base}(${i})${ext}`; i++; }
        used[side].add(name);
        return { m, side, name };
      });
      const zip = new JSZip();
      if(kind==="pdf"){
        await Promise.all(entries.map(async ({m, side, name})=>{
          const res = await fetch(m.fileUrl);
          if(!res.ok) throw new Error(`${m.title}の取得に失敗しました`);
          zip.folder(side).file(name, await res.arrayBuffer());
        }));
      }else{
        entries.forEach(({m, side, name})=> zip.folder(side).file(name, mdExportText(m)));
      }
      // zipを開いた人にも伝わるよう、ルートに注意書きを入れる（PDF本体には書き込めないため）
      zip.file("はじめにお読みください.txt", [
        `このファイルは「応援傍聴ナビ」（${location.origin}/）に掲載されている「${c ? c.name : "訴訟資料"}」の資料です。`,
        "",
        `この資料の${RIGHTS_BAN}`,
        RIGHTS_ASK,
        RIGHTS_PRIVATE,
      ].join("\n"));
      const blob = await zip.generateAsync({type:"blob"});
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${sanitizeFileName(c ? c.name : "訴訟資料")}_${kind==="pdf"?"PDF":"md"}.zip`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(()=>URL.revokeObjectURL(url), 4000);
    }catch(err){
      alert("まとめてダウンロードできませんでした：" + (err && err.message || err));
    }finally{
      btn.disabled = false;
      if(label) label.textContent = orig;
    }
  }

  // ---- 行ってきたよ掲示板 ----
  // 発言者ごとの色（吹き出しの頭の「原告」「被告」「裁判官」）
  const SUBJ_CLASS = { "原告":"g", "被告":"k", "裁判官":"j" };

  function bubbleHtml(p, roundLabel){
    const tail = p.verb==="求めた" ? "を求めました" : "と主張しました";
    return `<div class="bubble">`+
      `<span class="bwho ${SUBJ_CLASS[p.subject]||""}">${escapeHtml(p.subject)}</span>`+
      `<span class="btext">「${escapeHtml(p.quote)}」${tail}</span>`+
      (roundLabel?`<span class="bround">${escapeHtml(roundLabel)}</span>`:"")+
      (me.canWrite?`<a class="del" data-delpost="${escapeAttr(p.id)}">消す</a>`:"")+
      `</div>`;
  }

  // 「報告を書く」ボタン（左上・右下の2か所で使い回す。見出しが「掲示板」なので「傍聴の」は省く）
  function writeBtnHtml(caseId){
    return `<a data-openpost="${escapeAttr(caseId)}"><i class="bi bi-chat-left-text" aria-hidden="true"></i>報告を書く</a>`;
  }
  function boardHtml(caseId){
    const c = caseById(caseId);
    // 事件ごとに掲示板を非表示にできる（2026-08-25）。非表示なら既存の報告も含めて丸ごと出さない
    if(c && c.boardEnabled===false) return "";
    const rounds = caseEvents(caseId);
    const mine = casePosts(caseId);
    // 投稿できるのは：スパム対策(Turnstile)設定済みのとき＝誰でも／未設定でも運営は可。
    // 事件が「投稿を制限する」設定のときは、一般の匿名投稿を締めて運営とこの事件の問題提起人のみにする
    const canPost = (c && c.boardRestricted ? canEditCase(caseId) : (me.boardOpen || me.canWrite)) && rounds.length>0;
    // フォームを開いている間は、左上・右下どちらのボタンも隠す（フォーム自体は右下の位置に出る）
    const showWriteBtn = canPost && boardFormForCase!==caseId;
    // 問題提起人名は事件名の前に置く（問題提起人が居ない事件では何も足さない・2026-08-29）
    const presPart = presenterNameHtml(c);
    const items = mine.map(p=>{
      const ev = rounds.find(e=>e.id===p.eventId);
      return bubbleHtml(p, (ev && ev.type) || p.round || "");
    }).join("");
    let html=`<div class="bpanel">`+
      `<div class="bhead"><span class="btitle"><span class="bt-red">傍聴に行ってきたよ</span><span class="bt-bang">！</span><span class="nowrap">掲示板</span></span>`+
      (mine.length?`<span class="bcount">${mine.length}件の報告</span>`:"")+
      `</div>`+
      // 掲示板だけが独立した箱になったので、どの事件の掲示板かが分かるようアイコン・事件名・いいねを添える。
      // アイコン（見出しの「傍」・下の事件カードのアイコンと左端がそろう）の右に、事件名・「報告を書く」を
      // 縦に2段重ねる（2026-08-24。アイコンが56pxと大きくなり、事件名の1行だけでは右に余白が余るため）。
      // 事件名はここが事件ページ自身なので素のテキストのまま（自分自身へのリンクにはしない）。
      // アイコンは事件詳細ページの見出しと同じく、問題提起人の他の事件一覧（presenter.html）へのリンクにする
      (c?`<div class="board-id">${presenterHeaderHtml(c)}<div class="board-id-main">`+
          `<p class="d-title board-name">${presPart?presPart+"　":""}${escapeHtml(c.name)} ${likeHtml(c)}</p>`+
          // 左上（事件名の下）にも書き込みボタンを置く。長い報告一覧を下までスクロールしなくても書き始められる
          (showWriteBtn?`<p class="bwrite bwrite-top">${writeBtnHtml(caseId)}</p>`:"")+
        `</div></div>`:"");
    html += items
      || `<p class="board-empty">${canPost
          ? "まだ報告はありません。傍聴に行かれた方の最初の報告をお待ちしています。"
          : "まだ報告はありません。"}</p>`;
    if(canPost){
      html += boardFormForCase===caseId
        ? postFormHtml(caseId)
        : `<p class="bwrite">${writeBtnHtml(caseId)}</p>`;
    }else if(rounds.length){
      // 一般の投稿はまだ受け付けていない（Turnstile未設定）。運営は編集パスワードで書けるので、その導線だけ出す
      html += `<p class="board-empty">傍聴の報告の投稿には、<a data-unlock="1">パスワード</a>が必要です。</p>`;
    }
    html += `</div>`;
    return html;
  }

  function postFormHtml(caseId){
    const c = caseById(caseId);
    const rounds = caseEvents(caseId);
    const today = todayStr();
    let defaultIdx = 0;
    rounds.forEach((e,i)=>{ if(e.date<=today) defaultIdx=i; });
    const roundOptions = rounds.map((e,i)=>
      `<option value="${escapeAttr(e.id)}"${i===defaultIdx?" selected":""}>${escapeHtml(e.type||e.date)}</option>`
    ).join("");
    // フォームの先頭にも事件名を出す。報告が溜まると上の事件名の行はスクロールで画面外に出るので、
    // 「どの裁判への報告か」を投稿ボタンの直前でもう一度示して、書き間違いを防ぐ
    return `
      <div class="pform">
        ${c?`<p class="pform-case">${iconHtml(c)}<span>${escapeHtml(c.name)}</span></p>`:""}
        <div class="field">
          <label>どの期日についての報告ですか</label>
          <select id="pRound">${roundOptions}</select>
        </div>
        <div class="line">
          <select id="pSubject"><option>原告</option><option>被告</option><option>裁判官</option></select>
          <span>は「</span>
          <input type="text" id="pQuote" maxlength="60" placeholder="法廷で聞いたこと">
          <span>」</span>
          <select id="pVerb">
            <option value="主張した">と主張した</option>
            <option value="求めた">を求めた</option>
          </select>
        </div>
        <p class="count"><span id="pCount">0</span>／60字</p>
        <div class="ts" id="pTurnstile"></div>
        <div class="acts">
          <button class="send" id="pSend">投稿する</button>
          <button class="cancel" data-closepost="1">やめる</button>
        </div>
        <p class="note">法廷で実際に見聞きしたことだけを、この形にあてはめて書いてください。人の評価や感想は書けません。</p>
      </div>`;
  }

  function ensureTurnstileScript(){
    if(window.turnstile) return Promise.resolve();
    if(!tsScriptPromise){
      tsScriptPromise=new Promise((resolve,reject)=>{
        const s=document.createElement("script");
        s.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        s.async=true; s.defer=true;
        s.onload=resolve; s.onerror=reject;
        document.head.appendChild(s);
      });
    }
    return tsScriptPromise;
  }
  async function mountTurnstile(container){
    tsToken="";
    if(!me.turnstileSiteKey) return;      // ローカル開発ではウィジェットなしで通す
    const el=container.querySelector("#pTurnstile");
    if(!el) return;
    try{
      await ensureTurnstileScript();
      window.turnstile.render(el,{sitekey:me.turnstileSiteKey, action:"board-post", callback:(t)=>{ tsToken=t; }});
    }catch(e){
      el.innerHTML=`<span style="color:var(--mut);font-size:.875rem">スパム対策の読み込みに失敗しました。再読み込みしてください。</span>`;
    }
  }

  async function submitPost(caseId, container){
    const quote=container.querySelector("#pQuote").value.trim();
    if(!quote){ alert("かぎ括弧の中を入力してください。"); return; }
    const data={
      eventId: container.querySelector("#pRound").value,
      subject: container.querySelector("#pSubject").value,
      verb: container.querySelector("#pVerb").value,
      quote,
    };
    const send=container.querySelector("#pSend"); send.disabled=true;
    try{
      const created=await api("POST","/api/posts",data, tsToken?{"X-Turnstile-Token":tsToken}:undefined);
      posts.push(created);
      boardFormForCase=null; tsToken="";
      if(onChange) onChange();
    }catch(err){
      alert("投稿できませんでした：" + (err && err.message || err));
      send.disabled=false;
    }
  }
  async function removePost(id){
    if(!confirm("この投稿を消します。よろしいですか？")) return;
    try{
      await apiDeletePost(id);
      posts=posts.filter(p=>p.id!==id);
      if(onChange) onChange();
    }catch(err){ alert("消せませんでした：" + (err && err.message || err)); }
  }

  // ---- いいね ----
  async function toggleLike(caseId, btn){
    const c=caseById(caseId); if(!c) return;
    btn.disabled=true;
    try{
      const r = c.liked ? await apiUnlike(caseId) : await apiLike(caseId);
      c.likes=r.likes; c.liked=r.liked;
      if(onChange) onChange();
    }catch(err){ btn.disabled=false; }
  }

  // ---- 期日のお気に入り ----
  // ボタン自身も直接書き換える：カレンダーの日付ポップオーバーは onChange の再描画対象に入っていない
  // （開いている間はそのまま）ため、押した本人のボタンだけは即座に見た目を反映させておく。
  // 他の場所（今後の期日・タイムライン・期日をさがす）は onChange の再描画で自然に揃う。
  async function toggleBookmark(eventId, btn){
    const ev=events.find(e=>e.id===eventId); if(!ev) return;
    btn.disabled=true;
    try{
      const r = ev.bookmarked ? await apiUnbookmark(eventId) : await apiBookmark(eventId);
      ev.bookmarked=r.bookmarked;
      btn.classList.toggle("on", ev.bookmarked);
      btn.setAttribute("aria-pressed", ev.bookmarked?"true":"false");
      const i=btn.querySelector("i"); if(i) i.className="bi "+(ev.bookmarked?"bi-bookmark-fill":"bi-bookmark");
      btn.disabled=false;
      if(onChange) onChange();
    }catch(err){ btn.disabled=false; }
  }

  // 事件のカードを、指定した入れ物に描く（事件ページ用。以前はトップの「最近の期日」でも
  // 使っていたが、応援ピックアップの廃止に伴い2026-09-05に事件ページ専用になった）
  function renderCaseDetail(container, caseId){
    if(!loaded){
      container.innerHTML = `<div class="card"><p class="empty-msg">読み込んでいます…</p></div>`;
      return;
    }
    if(!caseId){
      container.innerHTML = `<div class="card"><p class="empty-msg">これから先の期日は、まだ登録されていません。</p></div>`;
      return;
    }
    const html = caseCardHtml(caseId);
    if(!html){
      container.innerHTML =
        `<div class="card"><p class="empty-msg">その事件は見つかりませんでした。</p>`+
        `<p class="qact" style="text-align:center;padding-bottom:20px"><a href="index.html">カレンダーに戻る</a></p></div>`;
      return;
    }
    container.innerHTML = html;
    wireCaseDetail(container, caseId);
  }

  function wireCaseDetail(container, caseId){
    const rerender=()=>renderCaseDetail(container, caseId);
    container.querySelectorAll("[data-gal]").forEach(gal=>wireGallery(gal));
    container.querySelectorAll("[data-galpdf]").forEach(b=>{
      b.addEventListener("click",()=> galleryPdf(b.dataset.galpdf, b));
    });
    // 画像・期日・資料の追加・編集・並び替えは、すべて事件情報の編集ページ（case-edit.html）への
    // 普通のリンクになった（2026-08-27）。ここでのJSでの配線は不要
    // タイムラインの開け閉め：期日の行のボタン（data-evtoggle）はその回だけ、見出し下のスイッチ
    // （data-tltoggle）は全部を、ぜんぶ開いていれば閉じ、そうでなければ開く。状態は tlOpen に残す
    const tlItems=()=>[...container.querySelectorAll(".tl-item.xp")];
    const tlSyncAll=()=>{
      const b=container.querySelector("[data-tltoggle]"); if(!b) return;
      const its=tlItems(), all=its.length>0 && its.every(li=>li.classList.contains("open"));
      b.setAttribute("aria-expanded",all?"true":"false");
      b.innerHTML=tlToggleInner(all, b.dataset.tltoggle);
    };
    const tlSetOpen=(li,open)=>{
      li.classList.toggle("open",open);
      const t=li.querySelector("[data-evtoggle]"); if(t) t.setAttribute("aria-expanded",open?"true":"false");
      if(open) tlOpen.add(li.dataset.evid); else tlOpen.delete(li.dataset.evid);
    };
    container.querySelectorAll("[data-evtoggle]").forEach(t=>{
      t.addEventListener("click",()=>{
        const li=t.closest(".tl-item");
        tlSetOpen(li,!li.classList.contains("open"));
        tlSyncAll();
      });
    });
    container.querySelectorAll("[data-tltoggle]").forEach(b=>{
      b.addEventListener("click",()=>{
        const its=tlItems(), all=its.every(li=>li.classList.contains("open"));
        its.forEach(li=>tlSetOpen(li,!all));
        tlSyncAll();
      });
    });
    container.querySelectorAll("[data-like]").forEach(b=>{
      b.addEventListener("click",()=>toggleLike(b.dataset.like, b));
    });
    container.querySelectorAll("[data-bookmark]").forEach(b=>{
      b.addEventListener("click",(e)=>{ e.stopPropagation(); toggleBookmark(b.dataset.bookmark, b); });
    });
    container.querySelectorAll("[data-sumopen]").forEach(b=>{
      b.addEventListener("click",(e)=>{
        e.stopPropagation();
        openSummaryModal(b.dataset.sumopen);
      });
    });
    container.querySelectorAll("[data-copylink]").forEach(b=>{
      b.addEventListener("click",async ()=>{
        try{
          await navigator.clipboard.writeText(b.dataset.copylink);
          const orig=b.innerHTML;
          b.innerHTML=`<i class="bi bi-check2" aria-hidden="true"></i>`;
          b.classList.add("copied");
          setTimeout(()=>{ b.innerHTML=orig; b.classList.remove("copied"); },1500);
        }catch(err){
          alert("コピーできませんでした。アドレス欄からコピーしてください。");
        }
      });
    });
    // .md：押すと「コピーする／ダウンロード」の小さなメニューを開く（2026-09-01）
    container.querySelectorAll("[data-mdtoggle]").forEach(b=>{
      b.addEventListener("click",(e)=>{
        e.stopPropagation();
        const menu=b.nextElementSibling;
        const willOpen=menu.hidden;
        document.querySelectorAll(".mdmenu").forEach(x=>{ if(x!==menu) x.hidden=true; });
        menu.hidden=!willOpen;
      });
    });
    container.querySelectorAll("[data-mdcopy]").forEach(b=>{
      b.addEventListener("click",async (e)=>{
        e.stopPropagation();
        const m = materialById(b.dataset.mdcopy); if(!m) return;
        try{
          await navigator.clipboard.writeText(mdExportText(m));
          const orig=b.innerHTML;
          b.innerHTML=`<i class="bi bi-check2" aria-hidden="true"></i>コピーしました`;
          setTimeout(()=>{ b.closest(".mdmenu").hidden=true; b.innerHTML=orig; },900);
        }catch(err){
          alert("コピーできませんでした。");
        }
      });
    });
    container.querySelectorAll("[data-mddownload]").forEach(b=>{
      b.addEventListener("click",(e)=>{
        e.stopPropagation();
        const m = materialById(b.dataset.mddownload); if(!m) return;
        const blob = new Blob([mdExportText(m)], {type:"text/markdown;charset=utf-8"});
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href=url; a.download=(m.title||"material")+".md";
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(()=>URL.revokeObjectURL(url), 1000);
        b.closest(".mdmenu").hidden=true;
      });
    });
    container.querySelectorAll("[data-bulkzip]").forEach(b=>{
      b.addEventListener("click",()=> bulkDownloadZip(b.dataset.case, b.dataset.bulkzip, b));
    });
    container.querySelectorAll("[data-openpost]").forEach(a=>{
      a.addEventListener("click",()=>{ boardFormForCase=a.dataset.openpost; rerender(); });
    });
    container.querySelectorAll("[data-closepost]").forEach(b=>{
      b.addEventListener("click",()=>{ boardFormForCase=null; tsToken=""; rerender(); });
    });
    container.querySelectorAll("[data-delpost]").forEach(a=>{
      a.addEventListener("click",()=>removePost(a.dataset.delpost));
    });
    const unlockLink = container.querySelector("[data-unlock]");
    if(unlockLink) unlockLink.addEventListener("click",unlockEditing);
    const q=container.querySelector("#pQuote");
    if(q){
      const c=container.querySelector("#pCount");
      q.addEventListener("input",()=>{ c.textContent=[...q.value].length; });
      q.focus();
    }
    const send=container.querySelector("#pSend");
    if(send) send.addEventListener("click",()=>submitPost(caseId, container));
    if(boardFormForCase===caseId) mountTurnstile(container);
  }

  // ================= 下部のひっそりしたステータス =================
  // opts.hideWhenUnlocked: 編集ロック解除中は何も表示しない指定。2026-09-10にトップページでも
  //   編集パネルを出すことにしたので、いまはどのページも使っていない（将来のために残す）
  // （編集の導線は事件ページ・事件をさがすページに集約する。ロックされている間の案内はトップにも出す）
  // el は「ソースコード」リンクと同じ行に続ける想定（区切りは付けず、間は半角スペースだけで空ける）
  function renderStatus(el, opts){
    opts = opts || {};
    if(!loaded){ el.innerHTML=""; return; }
    if(me.canWrite){
      if(opts.hideWhenUnlocked){ el.innerHTML=""; return; }
      el.innerHTML =
        // 「編集できます ── この端末は編集ロック解除済みです。」の文言と「ロックする」（一番上のバーで足りる）、
        // 「新たな事件を追加」（問題提起人が自分で追加できるようになった）は外した（2026-09-10）
        `<br><a id="stPresentersAdmin">ニックネームを管理</a>`+
        `<br><span class="status-sub">バックアップ（複数件をまとめて登録・復元するとき用）：`+
        `<a id="stExport">書き出す</a><span class="sep">・</span>`+
        `<a id="stImport">ファイルから取り込む</a></span>`;
      el.querySelector("#stPresentersAdmin").addEventListener("click",()=>{ location.href="presenters-admin.html"; });
      el.querySelector("#stExport").addEventListener("click",exportData);
      el.querySelector("#stImport").addEventListener("click",()=>{
        const fi=document.getElementById("fileInput"); if(fi) fi.click();
      });
    }else if(me.presenterId){
      // 「◯◯さんとしてログイン中です／自分の事件一覧・ログアウト」は、どのページでも見出しの下に
      // 出る一番上のバー（ensureTopBar）へ一本化したので、ページ下部には出さない（2026-09-10）
      el.innerHTML="";
    }else{
      // 問題提起人ログインへの入口は「掲載をご希望の方へ」の中（.login-invite）に移した（2026-08-30）。
      // ここは運営専用のまま、事務局用だけを出す
      el.innerHTML =
        ` <a id="stUnlock" title="期日の追加・編集には、パスワードが必要です。"><i class="bi bi-lock" aria-hidden="true"></i> 事務局用</a>`;
      el.querySelector("#stUnlock").addEventListener("click",unlockEditing);
    }
    // 一番上のバーは、呼び出し元の描画が一巡してから置く
    setTimeout(ensureTopBar, 0);
  }
  async function unlockEditing(){
    const pw = prompt("編集パスワードを入力してください");
    if(pw==null) return;
    editKey = pw;
    try{
      const r = await apiMe();
      if(r && r.canWrite){
        localStorage.setItem(EDITKEY_LS, editKey);
        me = r;
        if(onChange) onChange();
      }else{
        editKey=""; alert("パスワードが違います。");
      }
    }catch(e){ editKey=""; alert("確認できませんでした：" + (e.message||e)); }
  }
  function lockEditing(){
    editKey=""; localStorage.removeItem(EDITKEY_LS);
    me = Object.assign({}, me, {canWrite:false});
    if(onChange) onChange();
  }

  // ================= モーダル：AIによる要約のポップアップのみ（閲覧専用） =================
  // 画像・事件情報・期日・資料の編集は、2026-08-27にすべて全画面の編集ページ（case-edit.html）へ
  // 移した（旧・タブ切替の1つの窓は廃止）。要約ポップアップだけは読み取り専用でどのページにも
  // 出うるため、引き続きここでHTMLを作って先に差し込む
  const EXTRA_MODALS = `
<div class="overlay" id="sumOverlay">
  <div class="modal sum-modal">
    <div class="mhead" id="sumModalTitle"></div>
    <div class="mbody">
      <p class="sum-text" id="sumModalText"></p>
      <p class="fnote" id="sumModalSource" hidden></p>
    </div>
    <div class="mfoot">
      <span class="spacer"></span>
      <button class="btn-cancel" id="sumClose">閉じる</button>
    </div>
  </div>
</div>`;
  document.body.insertAdjacentHTML("beforeend", EXTRA_MODALS);

  // ---- 入力欄（textarea）は書いた分だけ自動で伸ばす（2026-08-27） ----
  // 2行の覗き窓＋内側スクロールで長文を編集させない。プログラムから値を入れたとき（fill○○）は
  // inputイベントが出ないので、値を入れた直後に autosizeAll() を呼び直す（非表示の間は
  // scrollHeight が 0 になるため、必ず表示してから測る）。事件情報の編集ページ・画像/期日/資料の
  // 行内エディタ、どちらからも使う共通ユーティリティ
  function autosize(el){ el.style.height="auto"; el.style.height=(el.scrollHeight+2)+"px"; }
  function wireAutosize(root){
    root.querySelectorAll("textarea").forEach(el=>{
      if(el.dataset.auto) return;
      el.dataset.auto="1";
      el.addEventListener("input",()=>autosize(el));
    });
  }
  function autosizeAll(root){ (root||document).querySelectorAll("textarea[data-auto]").forEach(autosize); }

  const $ = (id)=>document.getElementById(id);

  // ================= 事件情報の編集ページ（case-edit.html、2026-08-27） =================
  // 事件情報はモーダルから分離し、全画面ページで編集する。フォームの実体は case-edit.html に
  // 静的に置いてあり、ここではそのページでだけ配線する（他のページでは何もしない）。
  // 欄の並びは事件ページの実際の掲載順（掲示板→事件名とタグ→終結→争点・当事者→裁判について→関連裁判）。
  let initCaseEditPage = function(){};
  if(document.getElementById("cName")){
    const cFields = { name:$("cName"), caseNo:$("cCaseNo"), plaintiff:$("cPlaintiff"), defendant:$("cDefendant"), judge:$("cJudge"), points:$("cPoints"),
                      callText:$("cCall"), press:$("cPress"), sns:$("cSns"),
                      tags:$("cTags"), related:$("cRelated"), archivedAt:$("cArchivedAt"), closeType:$("cCloseType") };
    const cBoardEnabled=$("cBoardEnabled"), cBoardRestricted=$("cBoardRestricted");
    const cClosed=$("cClosed");
    const cCaseNoPublic=$("cCaseNoPublic");
    const cNoticeFile=$("cNoticeFile"), cNoticeRemove=$("cNoticeRemove"), cNoticeNote=$("cNoticeNote"), cNoticeStatus=$("cNoticeStatus");
    const cCardFile=$("cCardFile"), cCardPreview=$("cCardPreview"), cCardRemove=$("cCardRemove"), cCardRemoveWrap=$("cCardRemoveWrap"), cCardStatus=$("cCardStatus");
    const cCardSquareFile=$("cCardSquareFile"), cCardSquarePreview=$("cCardSquarePreview"), cCardSquareRemove=$("cCardSquareRemove"), cCardSquareRemoveWrap=$("cCardSquareRemoveWrap"), cCardSquareStatus=$("cCardSquareStatus");
    // 検索結果の見え方（SEOタイトル・説明）のプレビュー欄。以前はここに宣言が無く、id="cSeoTitle"等が
    // ブラウザのwindow名前付きアクセスで裸のグローバル変数として解決される状態に頼っていた
    // （他をシャドーイングする変数名が現れると壊れる、要素が無いとエラーになる等、他の箇所と違って
    //  脆い書き方だったため統一した。2026-09-11）
    const cSeoTitle=$("cSeoTitle"), cSeoDescription=$("cSeoDescription"),
          cSeoPrevTitle=$("cSeoPrevTitle"), cSeoPrevDesc=$("cSeoPrevDesc"), cSeoPrevUrl=$("cSeoPrevUrl");
    const cPresenterSelect=$("cPresenterSelect"), cPresenterNewRow=$("cPresenterNewRow"), cPresenterNewNickname=$("cPresenterNewNickname"),
          cPresenterNewSave=$("cPresenterNewSave"), cPresenterIconRow=$("cPresenterIconRow"), cPresenterIconPreview=$("cPresenterIconPreview"),
          cPresenterIconFile=$("cPresenterIconFile"), cPresenterIconRemove=$("cPresenterIconRemove"),
          cPresenterRenameRow=$("cPresenterRenameRow"), cPresenterRenameNickname=$("cPresenterRenameNickname"), cPresenterRenameSave=$("cPresenterRenameSave"),
          cPresenterWebsiteUrlRow=$("cPresenterWebsiteUrlRow"), cPresenterWebsiteUrl=$("cPresenterWebsiteUrl"), cPresenterWebsiteUrlSave=$("cPresenterWebsiteUrlSave"),
          cPresenterXUrlRow=$("cPresenterXUrlRow"), cPresenterXUrl=$("cPresenterXUrl"), cPresenterXUrlSave=$("cPresenterXUrlSave"),
          cPresenterNoteUrlRow=$("cPresenterNoteUrlRow"), cPresenterNoteUrl=$("cPresenterNoteUrl"), cPresenterNoteUrlSave=$("cPresenterNoteUrlSave"),
          cPresenterStatus=$("cPresenterStatus"),
          cPresenterLoginRow=$("cPresenterLoginRow"), cPresenterLoginUsername=$("cPresenterLoginUsername"),
          cPresenterLoginUsernameSave=$("cPresenterLoginUsernameSave"), cPresenterLoginReset=$("cPresenterLoginReset"),
          cPresenterLoginRemoveWrap=$("cPresenterLoginRemoveWrap"), cPresenterLoginRemove=$("cPresenterLoginRemove"),
          cPresenterLoginStatus=$("cPresenterLoginStatus"),
          cPresenterIconNote=$("cPresenterIconNote"),
          cPresenterCardRow=$("cPresenterCardRow"), cPresenterSeoRow=$("cPresenterSeoRow"),
          cCaseNoPublicNote=$("cCaseNoPublicNote");
    // 問題提起人側のTwitterカード差し替え・検索結果の見え方。事件側のcCard*/cSeo*と同じ理由で、
    // ここも宣言を欠いてwindow名前付きアクセスに頼っていたので統一した（2026-09-11）
    const cPCardFile=$("cPCardFile"), cPCardPreview=$("cPCardPreview"), cPCardRemove=$("cPCardRemove"), cPCardRemoveWrap=$("cPCardRemoveWrap"), cPCardStatus=$("cPCardStatus");
    const cPCardSquareFile=$("cPCardSquareFile"), cPCardSquarePreview=$("cPCardSquarePreview"), cPCardSquareRemove=$("cPCardSquareRemove"), cPCardSquareRemoveWrap=$("cPCardSquareRemoveWrap"), cPCardSquareStatus=$("cPCardSquareStatus");
    const cPSeoTitle=$("cPSeoTitle"), cPSeoDescription=$("cPSeoDescription"),
          cPSeoPrevTitle=$("cPSeoPrevTitle"), cPSeoPrevDesc=$("cPSeoPrevDesc"), cPSeoPrevUrl=$("cPSeoPrevUrl"),
          cPSeoSave=$("cPSeoSave"), cPSeoStatus=$("cPSeoStatus");
    const cIsPrivate=$("cIsPrivate"), cIsPrivateNote=$("cIsPrivateNote"),
          cViewKeyRow=$("cViewKeyRow"), cViewKey=$("cViewKey"), cViewKeyRegen=$("cViewKeyRegen");
    // 閲覧キーの自動生成：presenterのパスワード発行（サーバー側 generatePassword()）と同じ文字種
    // （紛らわしい0/O/1/lなどを除いた56種）・同じ長さ（12文字）にそろえる（2026-09-02）
    const VIEWKEY_CHARS="23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz";
    function generateViewKey(len){
      len=len||12;
      const b=new Uint8Array(len);
      crypto.getRandomValues(b);
      return [...b].map(x=>VIEWKEY_CHARS[x % VIEWKEY_CHARS.length]).join("");
    }
    // 連絡先は入力欄を廃止したが、既存データは保持する（保存のたびに空で上書きしないよう、
    // 編集を開いたときの値をここに覚えておいて、保存時にそのまま送り返す）
    let editingCaseContact="";
    let edCaseId=null;    // 編集対象の事件ID（null＝新規作成）
    let edInited=false;   // フォームを一度充填したか（onChangeのたびに入力中の内容を上書きしないため）
    let edDirty=false;    // 未保存の入力があるか（ページを離れる前の確認に使う）
    let edIsAdmin=true;   // 運営として編集しているか（false＝ログイン中の問題提起人が自分の事件を編集している）
    let edFocus=null;     // ?open= で来て1件の入力窓だけを出している種類（"img"／"ev"／"mat"。null＝ふつうの編集ページ）

    // ================= 掲載レベル（最小限／標準的／詳細、2026-09-01） =================
    // 既存事件の編集で「赤の編集」から来たとき、慣れていない人が詳細な入力欄に迷わないよう、
    // まずどこまで入力するか選んでもらう。data-tier-min="std"/"detail" を持つ節・欄は、選んだ
    // 掲載レベルがそれ未満だと隠す（値そのものはフォームの裏に残り続けるので保存で消えない）。
    // ?open=の深いリンク（1件の入力窓だけを出す）では選ばせない（期日はその人の掲載レベル、画像・資料は detail）
    let edTier=null;   // null＝未選択（選択カードを出したまま）
    const TIER_ORDER={min:0, std:1, detail:2};
    function tierAllows(min){ return !min || (!!edTier && TIER_ORDER[edTier]>=TIER_ORDER[min]); }
    // data-tier-min を持つ節・nav項目を、選んだ掲載レベルだけで一律に隠す／出す。
    // presenter選択の有無・新規作成かどうかで別途隠している欄（Xアカウント・ログイン設定・
    // 画像/期日案内/Twitterカード等）は、この後 updatePresenterFieldUI() 等がそちらの条件と
    // 掲載レベルの両方を見て上書きするので、ここで先に触れても問題ない
    function applyTierGates(){
      document.querySelectorAll("[data-tier-min]").forEach(el=>{ el.hidden = !tierAllows(el.dataset.tierMin); });
    }
    const TIER_CARDS=[["ceTierMin","min"],["ceTierStd","std"],["ceTierDetail","detail"]];
    // 選択カードから呼ぶ。掲載レベルを確定し、下の入力欄をそのレベルに合わせて出し分ける。
    // カード自体はタブのように選び直せるまま出し続ける（隠さない）。値はどのレベルでも
    // フォームの裏に残ったままなので、選び直しても入力済みの内容は消えない
    function applyTier(tier){
      edTier=tier;
      applyTierGates();
      updatePresenterFieldUI();   // Xアカウント・ログイン設定はpresenter選択の有無と掲載レベルの両方で決まる
      document.querySelectorAll(".lssec").forEach(s=>{ s.hidden = !edCaseId || !tierAllows(s.dataset.tierMin); });
      $("sec-notice").hidden = !edCaseId || !tierAllows($("sec-notice").dataset.tierMin);
      $("sec-card").hidden = !edCaseId || !tierAllows($("sec-card").dataset.tierMin);
      $("ceGrid").hidden=false;
      autosizeAll($("ceForm"));   // グリッドが表示されたこの時点で測る（隠れているとscrollHeightが0になるため）
      // いま選んでいるカードを目立たせる（タブのon状態と同じ考え方）
      TIER_CARDS.forEach(([elId,t])=>{ $(elId).classList.toggle("on", t===tier); });
      // リロード・共有時に同じ掲載レベルへ戻れるようURLへ反映する（1件の入力窓だけを出しているときは
      // 掲載レベルを選ぶ画面ではないので付けない）
      if(!edFocus){
        const url=new URL(location.href);
        url.searchParams.set("tier", tier);
        history.replaceState(null, "", url);
      }
    }
    // カードを自分でクリック／Enterで選んだときだけ、この端末の既定として覚える（2026-09-10）。
    // applyTier自体は新規作成・深いリンクの「常にdetail扱い」等でも呼ばれるため、そちらでは
    // 覚えない（本人が選んだのでない値で好みを上書きしないよう、ここで分けている）
    // 掲載レベルの記憶は人ごと（ログイン中の問題提起人ごと。運営は運営で1つ）。初めての人は必ず「最小限」から始まる
    function tierMemoryKey(){ return TIER_LS + "." + (me.canWrite ? "admin" : (me.presenterId || "guest")); }
    // 初期状態：URL指定 ＞ この人が前回自分から選んだ値 ＞ 「最小限」
    function rememberedTier(){
      const urlTier=new URLSearchParams(location.search).get("tier");
      let saved=null;
      try{
        localStorage.removeItem(TIER_LS);   // 端末ごとに1つ覚えていた頃の値は使わない（初めての人に引き継がないため）
        saved=localStorage.getItem(tierMemoryKey());
      }catch(e){}
      return TIER_ORDER.hasOwnProperty(urlTier) ? urlTier : TIER_ORDER.hasOwnProperty(saved) ? saved : "min";
    }
    function chooseTier(tier){
      applyTier(tier);
      try{ localStorage.setItem(tierMemoryKey(), tier); }catch(e){}
    }
    // 問題提起人プルダウンの選択肢を作る（未設定／既存の問題提起人／＋新規作成）。
    // 問題提起人本人が編集しているときは、付け替え・新規作成はできないので自分の分だけ固定で出す
    function renderPresenterOptions(selectedId){
      const hint=$("cPresenterHint");
      if(!edIsAdmin){
        // 選び直せない欄は入力欄の形にしない（disabledのプルダウンだと押せそうに見えたため。2026-08-30）。
        // 身元表示（アイコン＋ニックネームの札）は出さない。下のニックネーム欄に現在の値が
        // そのまま入るので、それ自体が身元表示を兼ねる（2026-08-30、二重表示をやめた）
        cPresenterSelect.hidden = true;
        // プルダウン自体は隠すが、value はこの問題提起人のIDのまま持たせる（ニックネーム・アイコン・
        // X URLの変更欄は、下の updatePresenterFieldUI() が cPresenterSelect.value を見て動くため。2026-08-30）
        cPresenterSelect.innerHTML = `<option value="${escapeAttr(selectedId||"")}" selected></option>`;
        if(hint) hint.hidden = true;
        return;
      }
      cPresenterSelect.hidden = false;
      if(hint){ hint.hidden = false; hint.textContent = "同じ人（団体）が複数の事件を持つときは、同じニックネームを選べばアイコンも使い回せます。"; }
      const opts = [`<option value="">（未設定）</option>`]
        .concat(presenters.map(p=>`<option value="${escapeAttr(p.id)}"${p.id===selectedId?" selected":""}>${escapeHtml(p.nickname)}${p.caseCount?`（${p.caseCount}件）`:""}</option>`))
        .concat([`<option value="__new__">＋ 新しいニックネームを作る…</option>`]);
      cPresenterSelect.innerHTML = opts.join("");
      if(selectedId) cPresenterSelect.value = selectedId;
    }
    // 選んだ内容に応じて、新規作成欄・アイコン欄の出し分けを更新する
    // （説明文 cPresenterIconNote はアイコン欄の中にあるので、欄ごと出し入れすれば一緒に付いてくる）
    function updatePresenterFieldUI(){
      const v = cPresenterSelect.value;
      cPresenterStatus.hidden = true;
      if(v==="__new__"){
        cPresenterNewRow.hidden=false; cPresenterIconRow.hidden=true; cPresenterRenameRow.hidden=true;
        cPresenterXUrlRow.hidden=true; cPresenterWebsiteUrlRow.hidden=true; cPresenterNoteUrlRow.hidden=true; cPresenterLoginRow.hidden=true;
        cPresenterCardRow.hidden=true; cPresenterSeoRow.hidden=true;
        cPresenterNewNickname.value="";
      }else if(v){
        cPresenterNewRow.hidden=true; cPresenterIconRow.hidden=false; cPresenterRenameRow.hidden=false;
        const p = presenterById(v);
        cPresenterRenameNickname.value = p ? p.nickname : "";
        cPresenterIconPreview.innerHTML = p && p.icon
          ? `<img class="cicon" src="${escapeAttr(p.icon)}" alt="">`
          : `<span class="cicon cicon-ph" aria-hidden="true"><i class="bi bi-person" aria-hidden="true"></i></span>`;
        cPresenterIconRemove.hidden = !(p && p.icon);
        // X URLはニックネーム・アイコンと同じく、運営・本人のどちらも変更できる（掲載レベルが
        // 「標準的」以上のときだけ出す）
        cPresenterXUrlRow.hidden = !tierAllows(cPresenterXUrlRow.dataset.tierMin);
        cPresenterXUrl.value = (p && p.xUrls || []).join("\n");
        cPresenterWebsiteUrlRow.hidden = !tierAllows(cPresenterWebsiteUrlRow.dataset.tierMin);
        cPresenterWebsiteUrl.value = (p && p.websiteUrls || []).join("\n");
        cPresenterNoteUrlRow.hidden = !tierAllows(cPresenterNoteUrlRow.dataset.tierMin);
        cPresenterNoteUrl.value = (p && p.noteUrls || []).join("\n");
        // ログイン設定は運営専用（問題提起人本人が自分の付け替え等をできないのと同じ理由）。
        // 掲載レベルが「詳細」でないときも隠す
        cPresenterLoginRow.hidden = !edIsAdmin || !tierAllows(cPresenterLoginRow.dataset.tierMin);
        // Twitterカード・SEOはニックネームに紐づく設定なので、選ばれているときだけ出す
        cPresenterCardRow.hidden = !tierAllows(cPresenterCardRow.dataset.tierMin);
        cPresenterSeoRow.hidden = !tierAllows(cPresenterSeoRow.dataset.tierMin);
        updatePresenterCardUI(p);
        updatePresenterSeoUI(p);
        if(edIsAdmin){
          cPresenterLoginUsername.value = p && p.loginUsername || "";
          cPresenterLoginRemoveWrap.hidden = !(p && p.hasLogin);
          cPresenterLoginStatus.hidden = true;
        }
      }else{
        cPresenterNewRow.hidden=true; cPresenterIconRow.hidden=true; cPresenterRenameRow.hidden=true;
        cPresenterXUrlRow.hidden=true; cPresenterWebsiteUrlRow.hidden=true; cPresenterNoteUrlRow.hidden=true; cPresenterLoginRow.hidden=true;
        cPresenterCardRow.hidden=true; cPresenterSeoRow.hidden=true;
      }
      // 「運営者用」の囲み（.ceGroup#grp-admin）は、中身がログイン設定（cPresenterLoginRow）1つだけ
      // なので、その計算済みの表示状態（掲載レベル・admin・presenter選択の3条件を既に反映済み）を
      // そのまま囲み側にも映す（2026-09-11）
      $("grp-admin").hidden = cPresenterLoginRow.hidden;
    }
    cPresenterSelect.addEventListener("change", updatePresenterFieldUI);
    // 「作成」を押すとその場ですぐ問題提起人を作り、続けてアイコンも設定できるようにする
    cPresenterNewSave.addEventListener("click", async ()=>{
      const nickname = cPresenterNewNickname.value.trim();
      if(!nickname){ alert("ニックネームを入力してください。"); cPresenterNewNickname.focus(); return; }
      cPresenterNewSave.disabled=true;
      try{
        const created = await apiCreatePresenter({nickname});
        presenters.push(created);
        renderPresenterOptions(created.id);
        updatePresenterFieldUI();
      }catch(err){ alert(saveErr(err)); }
      finally{ cPresenterNewSave.disabled=false; }
    });
    // ニックネームの変更（同じ問題提起人の他の事件もまとめて表示名が変わる）
    cPresenterRenameSave.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const nickname = cPresenterRenameNickname.value.trim();
      if(!nickname){ alert("ニックネームを入力してください。"); cPresenterRenameNickname.focus(); return; }
      cPresenterRenameSave.disabled=true;
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        renderPresenterOptions(pid); updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="ニックネームを変更しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更できませんでした：" + (err && err.message || err); }
      finally{ cPresenterRenameSave.disabled=false; }
    });
    // X（Twitter）URLの変更（ニックネームと同じく、運営・問題提起人本人のどちらも変更できる）
    cPresenterXUrlSave.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      const xUrl = cPresenterXUrl.value.trim();
      cPresenterXUrlSave.disabled=true;
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p?p.nickname:"", xUrl});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="X URLを変更しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更できませんでした：" + (err && err.message || err); }
      finally{ cPresenterXUrlSave.disabled=false; }
    });
    // ウェブサイトURLの変更（X URLと同じ作り）
    cPresenterWebsiteUrlSave.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      const websiteUrl = cPresenterWebsiteUrl.value.trim();
      cPresenterWebsiteUrlSave.disabled=true;
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p?p.nickname:"", websiteUrl});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="ウェブサイトURLを変更しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更できませんでした：" + (err && err.message || err); }
      finally{ cPresenterWebsiteUrlSave.disabled=false; }
    });
    // note URLの変更（X URLと同じ作り。2026-11-19）
    cPresenterNoteUrlSave.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      const noteUrl = cPresenterNoteUrl.value.trim();
      cPresenterNoteUrlSave.disabled=true;
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p?p.nickname:"", noteUrl});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="note URLを変更しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="変更できませんでした：" + (err && err.message || err); }
      finally{ cPresenterNoteUrlSave.disabled=false; }
    });
    cPresenterIconFile.addEventListener("change", async ()=>{
      const f=cPresenterIconFile.files[0];
      const pid=cPresenterSelect.value;
      if(!f || !pid || pid==="__new__") return;
      if(!["image/jpeg","image/webp"].includes(f.type)){ alert("アイコンは JPEG・WebP のみ登録できます。"); cPresenterIconFile.value=""; return; }
      if(f.size>5*1024*1024){ alert("アイコンは5MBまでです。"); cPresenterIconFile.value=""; return; }
      const fd=new FormData(); fd.append("file", f, f.name);
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="アップロード中…";
      try{
        const up=await apiUpdatePresenterIcon(pid,fd);
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        renderPresenterOptions(pid); updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="アイコンを更新しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="アップロードできませんでした：" + (err && err.message || err); }
      finally{ cPresenterIconFile.value=""; }
    });
    cPresenterIconRemove.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      if(!confirm("アイコンを外します。よろしいですか？")) return;
      cPresenterStatus.hidden=false; cPresenterStatus.textContent="外しています…";
      try{
        const up=await apiDeletePresenterIcon(pid);
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        updatePresenterFieldUI();
        cPresenterStatus.hidden=false; cPresenterStatus.textContent="アイコンを外しました。";
        await reloadCases();
      }catch(err){ cPresenterStatus.hidden=false; cPresenterStatus.textContent="外せませんでした：" + (err && err.message || err); }
    });
    // ---- ログイン設定（運営専用。問題提起人が自分でログインし、自分の事件を編集できるようにする） ----
    cPresenterLoginUsernameSave.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      const loginUsername = cPresenterLoginUsername.value.trim();
      cPresenterLoginStatus.hidden=false; cPresenterLoginStatus.textContent="保存しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p?p.nickname:"", loginUsername});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        cPresenterLoginStatus.textContent="ログインIDを保存しました。";
      }catch(err){ cPresenterLoginStatus.textContent="保存できませんでした：" + (err && err.message || err); }
    });
    cPresenterLoginReset.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      if(!p || !p.loginUsername){ alert("先にログインIDを保存してください。"); return; }
      if(!confirm("新しいパスワードを発行します。今までのパスワードは使えなくなります。よろしいですか？")) return;
      cPresenterLoginStatus.hidden=false; cPresenterLoginStatus.textContent="発行しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p.nickname, resetPassword:true});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        cPresenterLoginRemoveWrap.hidden = !up.hasLogin;
        cPresenterLoginStatus.textContent = `新しいパスワード：${up.newPassword}　※このパスワードは今だけ表示されます。ログインID・パスワードを本人にお伝えください。`;
      }catch(err){ cPresenterLoginStatus.textContent="発行できませんでした：" + (err && err.message || err); }
    });
    cPresenterLoginRemove.addEventListener("click", async ()=>{
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p = presenterById(pid);
      if(!confirm("このニックネームのログインを外します（本人はログインできなくなります）。よろしいですか？")) return;
      cPresenterLoginStatus.hidden=false; cPresenterLoginStatus.textContent="外しています…";
      try{
        const up = await apiUpdatePresenter(pid, {nickname:p?p.nickname:"", removeLogin:true});
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        cPresenterLoginRemoveWrap.hidden = true;
        cPresenterLoginStatus.textContent="ログインを外しました。";
      }catch(err){ cPresenterLoginStatus.textContent="外せませんでした：" + (err && err.message || err); }
    });
    // ---- 期日案内（JPEG・PNG。事件につき1枚・差し替え専用。選ぶとすぐ反映される＝presenterアイコンと同じ挙動） ----
    function updateNoticeFieldUI(c){
      const has = !!(c && c.noticeUrl);
      cNoticeRemove.hidden = !has;
      cNoticeNote.innerHTML = (has
        ? `いまの案内：<a href="${escapeAttr(c.noticeUrl)}" target="_blank" rel="noopener">${escapeHtml(c.noticeFileName||"ファイル")}</a>　ファイルを選ぶと差し替わります。`
        : `JPEG・PNG、20MBまで。支援者向けの「裁判期日一覧のご案内」のようなチラシを想定しています。選ぶとすぐ反映され（「保存」を待ちません）、事件ページとトップに埋め込み表示されます。`)
        + `<a id="cNoticeRemove" class="cicon-remove" ${has?"":"hidden"}>外す</a>`;
      // innerHTML で作り直したので、id="cNoticeRemove" は同じidの新しい要素に置き換わっている。参照を取り直して配線する
      const removeLink = $("cNoticeRemove");
      if(removeLink) removeLink.addEventListener("click", onNoticeRemove);
    }
    async function onNoticeRemove(){
      if(!edCaseId) return;
      if(!confirm("期日案内を外します。よろしいですか？")) return;
      cNoticeStatus.hidden=false; cNoticeStatus.textContent="外しています…";
      try{
        const up=await apiDeleteCaseNotice(edCaseId);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateNoticeFieldUI(up);
        cNoticeStatus.hidden=false; cNoticeStatus.textContent="外しました。";
      }catch(err){ cNoticeStatus.hidden=false; cNoticeStatus.textContent="外せませんでした：" + (err && err.message || err); }
    }
    cNoticeFile.addEventListener("change", async ()=>{
      const f=cNoticeFile.files[0];
      if(!f || !edCaseId) return;
      if(f.type!=="image/jpeg" && f.type!=="image/png"){ alert("期日案内は JPEG・PNG のみ登録できます。"); cNoticeFile.value=""; return; }
      if(f.size>20*1024*1024){ alert("ファイルは20MBまでです。"); cNoticeFile.value=""; return; }
      const fd=new FormData(); fd.append("file", f, f.name);
      cNoticeStatus.hidden=false; cNoticeStatus.textContent="アップロード中…";
      try{
        const up=await apiUpdateCaseNotice(edCaseId,fd);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateNoticeFieldUI(up);
        cNoticeStatus.hidden=false; cNoticeStatus.textContent="アップロードしました。";
      }catch(err){ cNoticeStatus.hidden=false; cNoticeStatus.textContent="アップロードできませんでした：" + (err && err.message || err); }
      finally{ cNoticeFile.value=""; }
    });
    // ---- Twitterカード（JPEG・PNG。事件につき1枚・差し替え専用）。
    // 未設定（既定）のときは自動生成のカード（/api/cases/:id/card.png）をそのままプレビューに出す。
    // 説明文は見出し直下に1本だけ（静的HTML）なので、ここでは差し替え済みかどうかで
    // 「自動生成に戻す」リンクの表示・非表示だけ切り替える（2026-09-02、以前はnoteごと作り直していた） ----
    function updateCardFieldUI(c){
      const has = !!(c && c.cardUrl);
      const autoUrl = edCaseId ? bustUrl("/api/cases/"+encodeURIComponent(edCaseId)+"/card.png") : "";
      const previewSrc = has ? c.cardUrl : autoUrl;
      cCardPreview.innerHTML = previewSrc
        ? `<img src="${escapeAttr(previewSrc)}" alt="" style="width:180px;border-radius:8px;border:1px solid var(--tint)">`
        : "";
      cCardRemoveWrap.hidden = !has;
    }
    cCardRemove.addEventListener("click", onCardRemove);
    async function onCardRemove(){
      if(!edCaseId) return;
      if(!confirm("差し替えた画像を外し、自動生成のカードに戻します。よろしいですか？")) return;
      cCardStatus.hidden=false; cCardStatus.textContent="外しています…";
      try{
        const up=await apiDeleteCaseCard(edCaseId);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateCardFieldUI(up);
        cCardStatus.hidden=false; cCardStatus.textContent="自動生成に戻しました。";
      }catch(err){ cCardStatus.hidden=false; cCardStatus.textContent="外せませんでした：" + (err && err.message || err); }
    }
    cCardFile.addEventListener("change", async ()=>{
      const f=cCardFile.files[0];
      if(!f || !edCaseId) return;
      if(!["image/jpeg","image/png"].includes(f.type)){ alert("カードは JPEG・PNG のみ登録できます。"); cCardFile.value=""; return; }
      if(f.size>8*1024*1024){ alert("カードは8MBまでです。"); cCardFile.value=""; return; }
      const fd=new FormData(); fd.append("file", f, f.name);
      cCardStatus.hidden=false; cCardStatus.textContent="アップロード中…";
      try{
        const up=await apiUpdateCaseCard(edCaseId,fd);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateCardFieldUI(up);
        cCardStatus.hidden=false; cCardStatus.textContent="差し替えました。";
      }catch(err){ cCardStatus.hidden=false; cCardStatus.textContent="アップロードできませんでした：" + (err && err.message || err); }
      finally{ cCardFile.value=""; }
    });
    // ---- Twitterカードの正方形版（JPEG・PNG。事件につき1枚・差し替え専用）。
    // 未設定（既定）のときは自動生成のカード（/api/cases/:id/card-square.png）をそのままプレビューに出す。
    // 横長版（cCardFile等）と全く同じ作り ----
    function updateCardSquareFieldUI(c){
      const has = !!(c && c.cardSquareUrl);
      const autoUrl = edCaseId ? bustUrl("/api/cases/"+encodeURIComponent(edCaseId)+"/card-square.png") : "";
      const previewSrc = has ? c.cardSquareUrl : autoUrl;
      cCardSquarePreview.innerHTML = previewSrc
        ? `<img src="${escapeAttr(previewSrc)}" alt="" style="width:120px;border-radius:8px;border:1px solid var(--tint)">`
        : "";
      cCardSquareRemoveWrap.hidden = !has;
    }
    cCardSquareRemove.addEventListener("click", onCardSquareRemove);
    async function onCardSquareRemove(){
      if(!edCaseId) return;
      if(!confirm("差し替えた画像を外し、自動生成のカードに戻します。よろしいですか？")) return;
      cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="外しています…";
      try{
        const up=await apiDeleteCaseCardSquare(edCaseId);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateCardSquareFieldUI(up);
        cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="自動生成に戻しました。";
      }catch(err){ cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="外せませんでした：" + (err && err.message || err); }
    }
    cCardSquareFile.addEventListener("change", async ()=>{
      const f=cCardSquareFile.files[0];
      if(!f || !edCaseId) return;
      if(!["image/jpeg","image/png"].includes(f.type)){ alert("カードは JPEG・PNG のみ登録できます。"); cCardSquareFile.value=""; return; }
      if(f.size>8*1024*1024){ alert("カードは8MBまでです。"); cCardSquareFile.value=""; return; }
      const fd=new FormData(); fd.append("file", f, f.name);
      cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="アップロード中…";
      try{
        const up=await apiUpdateCaseCardSquare(edCaseId,fd);
        const i=cases.findIndex(x=>x.id===edCaseId); if(i>=0) cases[i]=up;
        updateCardSquareFieldUI(up);
        cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="差し替えました。";
      }catch(err){ cCardSquareStatus.hidden=false; cCardSquareStatus.textContent="アップロードできませんでした：" + (err && err.message || err); }
      finally{ cCardSquareFile.value=""; }
    });
    // ================= カードの文言・SEO（2026-09-10） =================
    // カードに実際に描かれる文字を、そのままの並び（大きい2行／小さい1行／赤い1行）で編集する。
    // どの欄も空欄＝自動生成で、うすい文字（placeholder）に自動のときの中身を出しておく。
    // 事件側の値は下の「保存」でまとめて保存し、アカウント側の値はその場で「変更」する
    // （ニックネーム・アイコン・Xアカウントと同じ扱い＝同じ人の他の事件にも効くため）。
    const SEO_DESC_PH = "傍聴席に、ひとり増える。それだけで法廷は変わる。";
    function cardImgTag(src, width){
      return src ? `<img src="${escapeAttr(src)}" alt="" style="width:${width||180}px;border-radius:8px;border:1px solid var(--tint)">` : "";
    }
    // 自動生成のカードは1時間エッジキャッシュされるので、編集画面のプレビューだけは毎回作り直させる
    function bustUrl(u){ return u + (u.indexOf("?") < 0 ? "?" : "&") + "t=" + Date.now(); }
    // 検索結果の見え方。空欄なら placeholder（＝自動のときの中身）をそのまま出す
    function renderSeoPreview(urlEl, titleEl, descEl, url, titleInput, descInput){
      urlEl.textContent = url;
      titleEl.textContent = titleInput.value.trim() || titleInput.placeholder;
      descEl.textContent = (descInput.value.trim() || descInput.placeholder).slice(0,140);
    }

    // ---- アカウントのページ（/presenter?id=…）----
    function updatePresenterCardUI(p){
      if(!p) return;
      const base = "/api/presenters/" + encodeURIComponent(p.id);
      cPCardPreview.innerHTML = cardImgTag(p.cardUrl || bustUrl(base + "/card.png"), 180);
      cPCardSquarePreview.innerHTML = cardImgTag(p.cardSquareUrl || bustUrl(base + "/card-square.png"), 120);
      cPCardRemoveWrap.hidden = !p.cardUrl;
      cPCardSquareRemoveWrap.hidden = !p.cardSquareUrl;
      autosizeAll(cPresenterCardRow);
    }
    function updatePresenterSeoUI(p){
      if(!p) return;
      cPSeoTitle.value = p.seoTitle || "";
      cPSeoTitle.placeholder = p.nickname + "さん ｜ 応援傍聴ナビ";
      cPSeoDescription.value = p.seoDescription || "";
      cPSeoDescription.placeholder = p.nickname + "さんが応援を呼びかけている裁判です。" + SEO_DESC_PH;
      renderSeoPreview(cPSeoPrevUrl, cPSeoPrevTitle, cPSeoPrevDesc,
        location.origin + "/presenter?id=" + encodeURIComponent(p.id), cPSeoTitle, cPSeoDescription);
      autosizeAll(cPresenterSeoRow);
    }
    [cPSeoTitle, cPSeoDescription].forEach(el=>el.addEventListener("input", ()=>{
      const p = presenterById(cPresenterSelect.value);
      if(p) updatePresenterSeoUIPreviewOnly(p);
    }));
    function updatePresenterSeoUIPreviewOnly(p){
      renderSeoPreview(cPSeoPrevUrl, cPSeoPrevTitle, cPSeoPrevDesc,
        location.origin + "/presenter?id=" + encodeURIComponent(p.id), cPSeoTitle, cPSeoDescription);
    }
    // カードの画像の差し替え／自動生成に戻す（事件側 cCardFile 等と同じ作り）
    function wirePresenterCardFile(fileEl, statusEl, upload, after){
      fileEl.addEventListener("change", async ()=>{
        const f=fileEl.files[0];
        const pid=cPresenterSelect.value;
        if(!f || !pid || pid==="__new__") return;
        if(!["image/jpeg","image/png"].includes(f.type)){ alert("カードは JPEG・PNG のみ登録できます。"); fileEl.value=""; return; }
        if(f.size>8*1024*1024){ alert("カードは8MBまでです。"); fileEl.value=""; return; }
        const fd=new FormData(); fd.append("file", f, f.name);
        statusEl.hidden=false; statusEl.textContent="アップロード中…";
        try{
          const up=await upload(pid,fd);
          const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
          updatePresenterCardUI(up);
          statusEl.hidden=false; statusEl.textContent="差し替えました。";
        }catch(err){ statusEl.hidden=false; statusEl.textContent="アップロードできませんでした：" + (err && err.message || err); }
        finally{ fileEl.value=""; if(after) after(); }
      });
    }
    function wirePresenterCardRemove(linkEl, statusEl, remove){
      linkEl.addEventListener("click", async ()=>{
        const pid=cPresenterSelect.value;
        if(!pid || pid==="__new__") return;
        if(!confirm("差し替えた画像を外し、自動生成のカードに戻します。よろしいですか？")) return;
        try{
          const up=await remove(pid);
          const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
          updatePresenterCardUI(up);
          statusEl.hidden=false; statusEl.textContent="自動生成に戻しました。";
        }catch(err){ statusEl.hidden=false; statusEl.textContent="外せませんでした：" + (err && err.message || err); }
      });
    }
    wirePresenterCardFile(cPCardFile, cPCardStatus, apiUpdatePresenterCard);
    wirePresenterCardFile(cPCardSquareFile, cPCardSquareStatus, apiUpdatePresenterCardSquare);
    wirePresenterCardRemove(cPCardRemove, cPCardStatus, apiDeletePresenterCard);
    wirePresenterCardRemove(cPCardSquareRemove, cPCardSquareStatus, apiDeletePresenterCardSquare);
    // カードの文言・SEOの保存（その場で反映。ニックネームと同じくアカウントに紐づく）
    async function savePresenterFields(fields, statusEl, doneText){
      const pid=cPresenterSelect.value;
      if(!pid || pid==="__new__") return;
      const p=presenterById(pid);
      statusEl.hidden=false; statusEl.textContent="変更しています…";
      try{
        const up=await apiUpdatePresenter(pid, Object.assign({nickname:p?p.nickname:""}, fields));
        const i=presenters.findIndex(x=>x.id===pid); if(i>=0) presenters[i]=up;
        updatePresenterCardUI(up); updatePresenterSeoUI(up);
        statusEl.hidden=false; statusEl.textContent=doneText;
      }catch(err){ statusEl.hidden=false; statusEl.textContent="変更できませんでした：" + (err && err.message || err); }
    }
    cPSeoSave.addEventListener("click", ()=>savePresenterFields({
      seoTitle:cPSeoTitle.value, seoDescription:cPSeoDescription.value,
    }, cPSeoStatus, "検索結果の見え方を変更しました。"));

    // ---- 事件のページ（/case?id=…）。値は下の「保存」でまとめて保存する ----
    function updateCaseCardTextUI(c){
      cSeoTitle.value=(c&&c.seoTitle)||"";
      cSeoDescription.value=(c&&c.seoDescription)||"";
      updateCaseSeoPreview();
    }
    function updateCaseSeoPreview(){
      const name=(cFields.name.value||"").trim();
      cSeoTitle.placeholder=(name || "事件名") + " ｜ 応援傍聴ナビ";
      cSeoDescription.placeholder=(cFields.callText.value||"").trim() || SEO_DESC_PH;
      renderSeoPreview(cSeoPrevUrl, cSeoPrevTitle, cSeoPrevDesc,
        location.origin + "/case?id=" + (edCaseId || "…"), cSeoTitle, cSeoDescription);
    }
    [cSeoTitle, cSeoDescription, cFields.name, cFields.callText].forEach(el=>el.addEventListener("input", updateCaseSeoPreview));

    // 事件番号「公開する」のいまの状態を1行で示す（外れていると、誰に見えているのか分からなかったため。2026-08-30）
    function updateCaseNoPublicNote(){
      cCaseNoPublicNote.textContent = cCaseNoPublic.checked
        ? "いまは事件ページに表示されています。"
        : "いまはサイトに出ていません。「公開する」に✓を入れると事件ページに表示されます（この欄はご本人と運営にだけ見えています）。";
    }
    cCaseNoPublic.addEventListener("change", updateCaseNoPublicNote);
    // アクセス制限（閲覧キー）の状態表示・出し分け（2026-09-02）
    // 公開時（未チェック）は「公開されています」の一文を出さない（チェックボックス自体で
    // 状態が分かるため。2026-09-05）。非公開時だけ、隠れる範囲の注記を出す
    function updateIsPrivateNote(){
      cIsPrivateNote.hidden = !cIsPrivate.checked;
      cIsPrivateNote.textContent = cIsPrivate.checked
        ? "非公開です。閲覧キーを知っている人にだけ表示されます（一覧・ニックネームの情報も含めて隠れます）。"
        : "";
    }
    cIsPrivate.addEventListener("change", ()=>{
      if(!cIsPrivate.checked){
        // 公開に戻すときは値を捨てる：次に非公開へ戻すときに、古い（人に知られたかもしれない）
        // キーをうっかり再利用しないため、必ず新しいキーを作らせる
        cViewKey.value="";
      }else if(!cViewKey.value.trim()){
        cViewKey.value=generateViewKey();
      }
      cViewKeyRow.hidden = !cIsPrivate.checked;
      updateIsPrivateNote();
    });
    cViewKeyRegen.addEventListener("click", ()=>{ cViewKey.value=generateViewKey(); });
    function fillCaseForm(c){
      cFields.name.value=c.name||""; cFields.caseNo.value=c.caseNo||"";
      cIsPrivate.checked = c.isPrivate===true;
      cViewKey.value = c.isPrivate ? (c.viewKey||"") : "";
      cViewKeyRow.hidden = !cIsPrivate.checked;
      updateIsPrivateNote();
      cCaseNoPublic.checked = c.caseNoPublic===true;
      updateCaseNoPublicNote();
      cFields.plaintiff.value=c.plaintiffName||""; cFields.defendant.value=c.defendantName||"";
      cFields.judge.value=c.judge||"";
      cFields.points.value=(c.points||[]).join("\n"); cFields.callText.value=c.callText||"";
      editingCaseContact=c.contact||"";
      cFields.press.value=(c.press||[]).join("\n");
      cFields.sns.value=(c.snsPosts||[]).join("\n");
      cFields.tags.value=(c.tags||[]).join("\n");
      // 関連裁判はIDで持つが、入力欄には事件名で表示する（見つからないIDは消えている事件なので無視）
      cFields.related.value=(c.relatedCaseIds||[]).map(id=>caseById(id)).filter(Boolean).map(r=>r.name).join("\n");
      cFields.archivedAt.value=c.archivedAt||""; cFields.closeType.value=c.closeType||"";
      cClosed.checked = c.isClosed===true;
      // 新規作成時（c.boardEnabledが未指定）はデフォルトでオフにする（2026-09-26）
      cBoardEnabled.checked = c.boardEnabled===true;
      cBoardRestricted.checked = c.boardRestricted===true;
      renderPresenterOptions(c.presenterId||"");
      updatePresenterFieldUI();
      updateNoticeFieldUI(c);
      updateCardFieldUI(c);
      updateCardSquareFieldUI(c);
      updateCaseCardTextUI(c);
    }
    async function saveCase(){
      // 新規作成は運営のほか、ログイン中の問題提起人も可（initCaseEditPage の allowed と同じ条件。
      // ここが me.canWrite だけのままだと、問題提起人が保存を押しても黙って何も起きなかった。2026-09-10）
      if(!(edCaseId ? canEditCase(edCaseId) : (me.canWrite || !!me.presenterId))) return;
      const name=cFields.name.value.trim();
      if(!name){ alert("事件名を入力してください。"); cFields.name.focus(); return; }
      // 関連裁判：1行1事件名→サイトに登録済みの事件のIDに変換する（期日の事件名と同じく、未登録の事件名は指定できない）
      const relatedNames=cFields.related.value.split("\n").map(s=>s.trim()).filter(Boolean);
      const relatedCaseIds=[];
      const unknownRelated=[];
      relatedNames.forEach(n=>{
        const found=caseByName(n);
        if(!found) { unknownRelated.push(n); return; }
        if(edCaseId && found.id===edCaseId) return; // 自分自身は無視
        if(!relatedCaseIds.includes(found.id)) relatedCaseIds.push(found.id);
      });
      if(unknownRelated.length){
        alert(`関連裁判のうち、次の事件名はまだ登録されていません。先にその事件を登録するか、事件名を確認してください：\n${unknownRelated.join("\n")}`);
        cFields.related.focus();
        return;
      }
      // 問題提起人：「＋新規作成」を選んだままなら、保存の前にここで作る（作成ボタンを押し忘れていても保存できるように）
      let presenterId = cPresenterSelect.value;
      if(presenterId==="__new__"){
        const nickname = cPresenterNewNickname.value.trim();
        if(!nickname){ alert("ニックネームを入力するか、「（未設定）」に戻してください。"); cPresenterNewNickname.focus(); return; }
        try{
          const created = await apiCreatePresenter({nickname});
          presenters.push(created);
          presenterId = created.id;
          renderPresenterOptions(presenterId); updatePresenterFieldUI();
        }catch(err){ alert(saveErr(err)); return; }
      }
      const data={
        name, presenterId,
        isPrivate:cIsPrivate.checked, viewKey:cViewKey.value.trim(),
        caseNo:cFields.caseNo.value.trim(), caseNoPublic:cCaseNoPublic.checked,
        plaintiffName:cFields.plaintiff.value.trim(), defendantName:cFields.defendant.value.trim(),
        judge:cFields.judge.value.trim(),
        points:cFields.points.value.split("\n").map(s=>s.trim()).filter(Boolean),
        callText:cFields.callText.value.trim(),
        contact:editingCaseContact,
        press:cFields.press.value.split("\n").map(s=>s.trim()).filter(Boolean),
        snsPosts:cFields.sns.value.split("\n").map(s=>s.trim()).filter(Boolean),
        tags:cFields.tags.value.split("\n").map(s=>s.trim()).filter(Boolean),
        relatedCaseIds,
        archivedAt:cFields.archivedAt.value, closeType:cFields.closeType.value.trim(),
        isClosed:cClosed.checked,
        boardEnabled:cBoardEnabled.checked, boardRestricted:cBoardRestricted.checked,
        seoTitle:cSeoTitle.value.trim(), seoDescription:cSeoDescription.value.trim(),
      };
      $("cSave").disabled=true;
      try{
        let goId;
        if(edCaseId){
          const up=await apiUpdateCase(edCaseId,data);
          goId=up.id;
        }else{
          const created=await apiCreateCase(data);
          goId=created.id;
        }
        // 保存できたら事件ページへ戻って結果を見る（見たまま確認の往復）
        edDirty=false;
        location.href="case?id="+encodeURIComponent(goId);
      }catch(err){ alert(saveErr(err)); $("cSave").disabled=false; }
    }
    async function deleteCase(){
      if(!edCaseId || !canEditCase(edCaseId)) return;
      // 何が一緒に消えるのかを数えて見せる（取り消せない操作なので、押す前に分かるようにする）
      const evs=caseEvents(edCaseId), mats=caseMaterials(edCaseId), imgs=caseImages(edCaseId);
      const nPosts=casePosts(edCaseId).length;
      const parts=[];
      if(evs.length) parts.push("期日"+evs.length+"件");
      if(nPosts) parts.push("掲示板の投稿"+nPosts+"件");
      if(mats.length) parts.push("訴訟資料"+mats.length+"件");
      if(imgs.length) parts.push("写真"+imgs.length+"枚");
      const detail = parts.length ? "\n\n一緒に消えるもの：" + parts.join("・") : "";
      if(!confirm("この事件を削除します。元に戻せません。よろしいですか？" + detail)) return;
      $("cDelete").disabled=true;
      try{
        await apiDeleteCase(edCaseId);
        edDirty=false;
        location.href = (!edIsAdmin && me.presenterId) ? ("presenter?id="+encodeURIComponent(me.presenterId)) : "index.html";
      }catch(err){ alert(saveErr(err)); $("cDelete").disabled=false; }
    }
    $("cSave").addEventListener("click",saveCase);
    $("cCancel").addEventListener("click",()=>{
      edDirty=false;   // キャンセル＝破棄の意思表示なので、beforeunloadの確認は出さない
      location.href = edCaseId ? "case?id="+encodeURIComponent(edCaseId)
        : (!edIsAdmin && me.presenterId ? "presenter?id="+encodeURIComponent(me.presenterId) : "index.html");
    });
    $("cDelete").addEventListener("click",deleteCase);
    const ceForm=$("ceForm");
    wireAutosize(ceForm);
    // 画像・期日・資料の行内エディタ（.ieditor）は保存・削除・閉じるがそれぞれ独立して完結するので、
    // その中の入力は「事件情報」側の未保存扱い（edDirty）に含めない（含めると、行を保存・キャンセル
    // しただけで「事件情報に未保存の変更がある」という誤った警告が出てしまう）
    ceForm.addEventListener("input",(e)=>{ if(!e.target.closest(".ieditor")) edDirty=true; });
    ceForm.addEventListener("change",(e)=>{ if(!e.target.closest(".ieditor")) edDirty=true; });
    // editorDirty()＝画像・期日・資料の行内エディタ側の未保存判定（2026-09-11に追加。タブ内の
    // 切り替えだけでなく、タブを閉じる・リロードする場合もここで一緒に守る）
    window.addEventListener("beforeunload",(e)=>{ if(edDirty || editorDirty()){ e.preventDefault(); e.returnValue=""; } });
    // 掲載レベルの選択カード（クリック・Enterキーどちらでも選べる。cases.htmlの事件カードと同じ配線）。
    // タブのようにいつでも選び直せるので、常時ここで配線しておく
    TIER_CARDS.forEach(([elId,tier])=>{
      const el=$(elId);
      el.addEventListener("click", ()=>chooseTier(tier));
      el.addEventListener("keydown",(e)=>{ if(e.key==="Enter") chooseTier(tier); });
    });
    // ページの初期化。CC.load() 後にページ側から呼ぶ。編集ロック解除（onChange）でも呼ばれるが、
    // フォームの充填は一度だけ（アイコン即時反映などの onChange で入力中の内容を上書きしない）
    initCaseEditPage = function(){
      if(!loaded) return;
      const locked=$("ceLocked"), grid=$("ceGrid"), tierPick=$("ceTierPick");
      const params=new URLSearchParams(location.search);
      const id=params.get("id")||"";
      // 新しい事件を起こすのは運営のみ（問題提起人は、運営が作った事件の中身だけを編集できる）
      // 新規作成は運営のほか、ログイン中の問題提起人も自分名義で作れる（2026-09-10）
      const allowed = id ? canEditCase(id) : (me.canWrite || !!me.presenterId);
      if(!allowed){
        locked.hidden=false; grid.hidden=true; tierPick.hidden=true;
        // この画面（case-edit.html）には「掲載をご希望の方へ」の枠が無いので、ログインへの
        // 入口をここにも添える（セッション切れ・ブックマークからの再訪などで来ることがあるため。2026-08-30）
        locked.querySelector(".empty-msg").innerHTML = id
          ? `この事件を編集する権限がありません。ご本人は<a href="login.html">こちらからログイン</a>してください。`
          : `事件を追加するにはログインが必要です。<a href="login.html">こちらからログイン</a>してください。`;
        return;
      }
      edIsAdmin = me.canWrite;
      locked.hidden=true;
      if(edInited) return;
      edInited=true;
      if(id){
        const c=caseById(id);
        if(!c){
          grid.hidden=true; tierPick.hidden=true; locked.hidden=false;
          locked.querySelector(".empty-msg").textContent="その事件は見つかりませんでした。";
          return;
        }
        edCaseId=id;
        $("ceTitle").textContent="事件情報を編集";
        $("ceCaseName").textContent=c.name;
        document.title=c.name+"の編集 ｜ 応援傍聴ナビ";
        $("ceBack").href="case?id="+encodeURIComponent(id);
        $("ceBackLabel").textContent="事件ページに戻る";
        // 削除はご本人にも開いた（2026-09-10）。中身ごと消えるので、確認の文で件数を並べる
        $("cDelete").style.display = canEditCase(id) ? "" : "none";
        fillCaseForm(c);
      }else{
        edCaseId=null;
        $("ceTitle").textContent="事件を追加";
        document.title="事件を追加 ｜ 応援傍聴ナビ";
        // 本人が「＋ 事件を追加」から来たときは、やめたら自分のページへ戻れるようにする
        // （トップに戻すと、事件を1件作るまで自分のページに戻れなくなるため。2026-09-10）
        if(!edIsAdmin && me.presenterId){
          $("ceBack").href="presenter?id="+encodeURIComponent(me.presenterId);
          $("ceBackLabel").textContent="自分のページに戻る";
        }else{
          $("ceBack").href="index.html";
          $("ceBackLabel").textContent="トップに戻る";
        }
        $("cDelete").style.display="none";
        // 本人が作るときはニックネームを自分に固定する（サーバー側でも自分名義に強制している）
        // 運営が presenters-admin から来たときは ?presenter= で、作ったばかりのニックネームを選んだ状態にする
        const preP = edIsAdmin ? presenterById(params.get("presenter")||"") : null;
        fillCaseForm({ presenterId: edIsAdmin ? (preP ? preP.id : "") : (me.presenterId||"") });
      }
      renderImgList(); renderEvList(); renderMatList();
      // 掲載レベルの決定（2026-09-01）。期日・資料等への深いリンク（?open=）で来たのでなければ、
      // 「最小限／標準的／詳細」の選択カードをタブのように出したままにする。新規作成も2026-09-10から
      // ここに含める（本人が自分で事件を追加できるようになり、初めての人がいきなり全項目に出会うと
      // 迷うため。以前は新規作成だけ常にフル項目＝詳細だった）。URLに掲載レベル指定（?tier=）が
      // あればそれを、無ければこの端末の記憶、それも無ければ「最小限」を初期状態にする。
      // autosize・画像/期日案内等の表示切り替えは applyTier() の中で行う
      // ?open= の深いリンク（事件ページの「＋ 期日を追加」「編集」など）は、その1件の入力窓だけを出す
      // （2026-09-10。事件情報の全項目の中に放り込まれると、慣れていない人が迷うため）。
      // その1件が見つからないときは、ふつうの編集ページとして開く
      const [openKind, openId] = (params.get("open")||"").split(":");
      // LISTはただのオブジェクトなので、URLの?open=にconstructor等を入れられるとLIST[openKind]が
      // Object.prototype経由の値を拾って真扱いになり、その先でエラーになり編集ページが白紙になる
      // （2026-09-11。hasOwnPropertyで実在するキーかどうかを確かめてから使う）
      const openKindValid = Object.prototype.hasOwnProperty.call(LIST, openKind);
      edFocus = (id && openKindValid && (openId==="new" || LIST[openKind].items().some(x=>x.id===openId))) ? openKind : null;
      if(!edFocus){
        tierPick.hidden=false;
        applyTier(rememberedTier());
        // 画像・期日・資料は、節を開いた状態にし、「追加」の新規入力欄も最初から出しておく
        // （クリック待ちにしない。2026-09-01。深いリンク（?open=）で来たときは openDeepLink() 側が
        // 個別に1件だけ開くので、二重に開かないようこちらは通らない）
        if(id) ["img","ev","mat"].forEach(kind=>{
          const def=LIST[kind];
          document.getElementById("sec-"+kind).classList.add("open");
          const addBtn=$(def.addBtn);
          addBtn.insertAdjacentHTML("beforebegin", def.editorHtml(null));
          const root=addBtn.previousElementSibling;
          wireAutosize(root); autosizeAll(root);
          // 挿入したのが直前の applyTier() より後なので、この新規入力欄（期日の原告の主張・
          // 被告の主張など）だけ掲載レベルの出し分けがまだ効いていない。この行だけに絞ってかけ直す
          // （document全体に applyTierGates() をかけ直すと、Xアカウント欄などpresenter選択の
          // 有無と両方で決めている欄まで上書きしてしまうため。2026-09-01。他のカードへ切り替えて
          // から最小限へ戻すと直って見えたのは、そのとき初めてこの欄にも出し分けがかかるため）
          root.querySelectorAll("[data-tier-min]").forEach(el=>{ el.hidden = !tierAllows(el.dataset.tierMin); });
          armEditorSnapshot(root);
        });
      }else{
        tierPick.hidden=true;
        // 期日の入力窓は、その人の掲載レベルに合わせる（最小限なら主張欄・報告会は出さない）。
        // 画像・資料は「詳細」でしか出ない節なので詳細にする
        applyTier(edFocus==="ev" ? rememberedTier() : "detail");
      }
      openDeepLink();
    };

    // ================= 画像・期日・資料（1件ずつ、行を開いてその場で編集する。2026-08-27） =================
    // 事件情報の保存とは別に、1件ごとにその場で保存する。開けるのは同時に1件だけ
    // （どれかを開くと、他の行・他の節で開いていたエディタは閉じる）。
    // 入力窓だけを出しているとき（edFocus）は、保存・閉じる・削除のあと事件ページへ戻る（結果をその場で見られるように）
    function backToCase(){ location.href="case?id="+encodeURIComponent(edCaseId); }
    // 開いている各エディタ（.ieditor）の「開いた直後の入力値」のスナップショット（DOM要素→文字列）。
    // 画像・期日・資料は節ごとに「追加」欄を常に開いたままにしているため、既存行の編集を1つ開くと
    // 合わせて2〜3個の .ieditor が同時に存在しうる。どれか1つでも未保存の変更があれば
    // confirmDiscardEditor() が確認する（2026-09-11、他の行・追加ボタン・閉じるを押すと
    // 無確認で入力中の内容が消えるバグの修正。1個しか見ないとこの複数同時オープンを見落とすため、
    // 単一のスナップショットではなくMapで全部を追う）
    let edEditorSnapshots = new Map();
    function serializeEditor(root){
      if(!root) return null;
      return Array.from(root.querySelectorAll("input,textarea,select"))
        .map(el => (el.name||el.id||"") + "=" + ((el.type==="checkbox"||el.type==="radio") ? el.checked : el.value))
        .join("\n");
    }
    // .ieditor を挿入した直後に呼ぶ。以後、この要素の変更を未保存判定の対象にする
    function armEditorSnapshot(root){
      if(root) edEditorSnapshots.set(root, serializeEditor(root));
    }
    function editorDirty(){
      for(const [root, snap] of edEditorSnapshots){
        if(document.contains(root) && serializeEditor(root)!==snap) return true;
      }
      return false;
    }
    // 未保存の変更があるときだけ確認する。無ければ何も聞かず true（呼び出し側はfalseならその場で中断する）
    function confirmDiscardEditor(){
      if(!editorDirty()) return true;
      return confirm("保存していない入力があります。このまま閉じると内容が失われます。よろしいですか？");
    }
    function closeEditor(){
      document.querySelectorAll(".ieditor").forEach(x=>x.remove());
      document.querySelectorAll(".irow.editing").forEach(x=>x.classList.remove("editing"));
      edEditorSnapshots.clear();
    }
    function openEditorAfter(afterEl, html){
      closeEditor();
      afterEl.insertAdjacentHTML("afterend", html);
      const root = afterEl.nextElementSibling;
      wireAutosize(root); autosizeAll(root);
      applyTierGates();   // 期日エディタの主張欄・報告会チェックなど、掲載レベル未満の欄を隠す
      armEditorSnapshot(root);
      const first = root.querySelector("input,textarea,select");
      if(first) first.focus();
      return root;
    }
    // 保存ボタンを押している間・押した直後の結果を、ボタン脇の一行（.ieditor-status）で示す。
    // 以前はボタンをdisabledにするだけで文字も変わらず、特に?open=…の深いリンク（backToCase）では
    // 保存直後に画面が切り替わるため「押した効果が見えたか分からない」という声があった（2026-09-13）。
    // ボタン自体は「保存」の2文字ぴったりに収まる正円（.ihead-actions .btn-round、幅固定）なので
    // 文字は変えず、隣接するステータス行だけ更新する（Xアカウント変更等の.cPresenterStatusと同じやり方）
    function ieditorStatus(root){ return root.querySelector(".ieditor-status"); }
    function markSaving(root, btn){
      btn.disabled=true;
      const st=ieditorStatus(root); if(st){ st.hidden=false; st.textContent="保存しています…"; }
    }
    function markSaved(root, after){
      const st=ieditorStatus(root); if(st){ st.hidden=false; st.textContent="保存しました。"; }
      setTimeout(after, 450);
    }
    function markSaveFailed(root, btn){
      btn.disabled=false;
      const st=ieditorStatus(root); if(st) st.hidden=true;
    }

    // ---- 画像 ----
    function renderImgList(){
      const imgs = edCaseId ? caseImages(edCaseId) : [];
      const html = imgs.map((im,i)=>`<div class="irow" data-kind="img" data-id="${escapeAttr(im.id)}">
          <img class="ithumb" src="${escapeAttr(im.webUrl || im.url)}" alt="">
          <span class="ititle">${im.caption?escapeHtml(im.caption):`<span class="mut">（説明なし）</span>`}</span>
          <span class="imove">
            ${i>0?`<a data-imgmove="${escapeAttr(im.id)}" data-dir="-1" title="前へ">↑</a>`:""}
            ${i<imgs.length-1?`<a data-imgmove="${escapeAttr(im.id)}" data-dir="1" title="後ろへ">↓</a>`:""}
          </span>
        </div>`).join("") || `<p class="d-body mut">まだ画像はありません。</p>`;
      $("imgList").innerHTML = html;
      $("imgCount").textContent = imgs.length + "件";
    }
    function imgEditorHtml(im){
      const isNew = !im;
      const hasR2 = im && im.url;
      const hasWeb = im && im.webUrl;
      return `<div class="ieditor">
        <div class="ihead">
          <span>画像を${isNew?"追加":"編集"}</span>
          <span class="ihead-actions">
            <button type="button" class="btn-cancel" data-close>閉じる</button>
            <button type="button" class="btn-save btn-round" data-save="img" data-id="${isNew?"":escapeAttr(im.id)}">保存</button>
          </span>
        </div>
        <p class="fnote ieditor-status" hidden></p>
        ${isNew?`<div class="field"><label>PDFから追加</label>
          <input type="file" class="ef-pdf" accept="application/pdf">
          <p class="fnote">PDFを選ぶと、各ページを1枚ずつの画像にして、ページ順にスライドへ追加します（このブラウザの中で変換します。PDF自体は保存しません）。ページは横長（16:9）が最もきれいに収まります。100ページまで、20MBまで。下の「説明」を入れると各ページに「説明（1/23）」のように付きます。</p>
        </div>
        <p class="fnote">PDFを使わないときは、Web用画像・スマホ用画像のどちらか一方を必ず選んでください。</p>`:""}
        <div class="field"><label>Web用画像</label>
          <input type="file" class="ef-web-file" accept="image/jpeg,image/png,image/webp">
          ${hasWeb?`<p class="fnote">いまのWeb用：<img src="${escapeAttr(im.webUrl)}" alt="" style="width:64px;height:46px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-left:6px">　ファイルを選ぶと差し替わります。</p>
          <label class="check"><input type="checkbox" class="ef-web-remove"> 保存時にWeb用を外す（スマホ用画像だけに戻ります）</label>`:""}
          <p class="fnote">このサイトに合うフォント・サイズで作った版。あれば事件ページの表示（画面幅560px以上）はこちらを優先します。JPEG・PNG・WebP、12MBまで。</p>
        </div>
        <div class="field"><label>スマホ用画像</label>
          <input type="file" class="ef-file" accept="image/jpeg,image/png,image/webp">
          ${hasR2?`<p class="fnote">いまのスマホ用：<img src="${escapeAttr(im.url)}" alt="" style="width:64px;height:46px;object-fit:cover;border-radius:6px;vertical-align:middle;margin-left:6px">　ファイルを選ぶと差し替わります。</p>`:""}
          <p class="fnote">JPEG・PNG・WebP、12MBまで。証拠画像は人の顔・氏名・住所が写り込んでいないか確認してから登録してください。</p>
        </div>
        <div class="field"><label>説明（1行）</label><input type="text" class="ef-caption" value="${escapeAttr(im?im.caption:"")}" placeholder="例）提訴後の記者会見にて"></div>
        ${isNew?"":`<div class="ifoot"><button type="button" class="del" data-del="img" data-id="${escapeAttr(im.id)}">この画像を削除</button></div>`}
      </div>`;
    }
    // PDF → 1ページ1枚のJPEG（pdf.jsをCDNから必要になったときだけ読み込む。サーバー側は画像として受けるだけ）
    const PDFJS_VER = "4.10.38";
    const PDF_MAX_PAGES = 100, PDF_MAX_BYTES = 20*1024*1024, PDF_PAGE_WIDTH = 1600;
    async function pdfToJpegs(file, onProgress){
      const pdfjs = await import(`https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VER}/build/pdf.min.mjs`);
      pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VER}/build/pdf.worker.min.mjs`;
      const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
      if(pdf.numPages>PDF_MAX_PAGES) throw new Error(`ページ数が多すぎます（${pdf.numPages}ページ。${PDF_MAX_PAGES}ページまで）`);
      const base = file.name.replace(/\.pdf$/i,"");
      const out = [];
      for(let n=1;n<=pdf.numPages;n++){
        onProgress(n, pdf.numPages);
        const page = await pdf.getPage(n);
        const vp1 = page.getViewport({ scale:1 });
        const vp = page.getViewport({ scale: PDF_PAGE_WIDTH/vp1.width });
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height);
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0,0,canvas.width,canvas.height);   // 透明部分が黒くならないように
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        let blob = await new Promise(r=>canvas.toBlob(r,"image/jpeg",0.85));
        if(blob && blob.size>12*1024*1024) blob = await new Promise(r=>canvas.toBlob(r,"image/jpeg",0.6));
        if(!blob || blob.size>12*1024*1024) throw new Error(`${n}ページ目の画像が大きすぎます`);
        out.push(new File([blob], `${base}_p${String(n).padStart(2,"0")}.jpg`, { type:"image/jpeg" }));
        canvas.width = canvas.height = 0;
      }
      return out;
    }
    async function savePdfPages(root, pdf){
      if(pdf.type!=="application/pdf" && !/\.pdf$/i.test(pdf.name)){ alert("PDFファイルを選んでください。"); return; }
      if(pdf.size>PDF_MAX_BYTES){ alert("PDFは20MBまでです。"); return; }
      const cap = root.querySelector(".ef-caption").value.trim();
      const btn = root.querySelector("[data-save]"); markSaving(root, btn);
      const st = ieditorStatus(root);
      let done = 0;
      try{
        const pages = await pdfToJpegs(pdf, (n,t)=>{ st.textContent = `PDFを変換しています… ${n}/${t}ページ`; });
        // 順番を守るため1枚ずつ送る（並び順はサーバーが「末尾に追加」で採番する）
        for(let i=0;i<pages.length;i++){
          st.textContent = `アップロードしています… ${i+1}/${pages.length}ページ`;
          const fd=new FormData();
          fd.append("caseId", edCaseId);
          fd.append("caption", cap ? (pages.length>1 ? `${cap}（${i+1}/${pages.length}）` : cap) : "");
          fd.append("file", pages[i], pages[i].name);
          images.push(await apiCreateImage(fd));
          done++;
        }
        markSaved(root, ()=>{ if(edFocus) return backToCase(); closeEditor(); renderImgList(); });
      }catch(err){
        if(done){ renderImgList(); alert(`${done}ページまで追加して、途中で止まりました：` + (err && err.message || err)); }
        else alert("PDFを追加できませんでした：" + (err && err.message || err));
        markSaveFailed(root, btn);
      }
    }
    async function saveImgRow(root, id){
      if(!canEditCase(edCaseId)) return;
      const pdfEl = root.querySelector(".ef-pdf");
      if(!id && pdfEl && pdfEl.files[0]) return savePdfPages(root, pdfEl.files[0]);
      const f = root.querySelector(".ef-file").files[0];
      const wf = root.querySelector(".ef-web-file").files[0];
      if(!id && !f && !wf){ alert("Web用画像・スマホ用画像のどちらか一方を選んでください。"); return; }
      if(f && f.size>12*1024*1024){ alert("スマホ用画像は12MBまでです。"); return; }
      if(wf && wf.size>12*1024*1024){ alert("Web用画像は12MBまでです。"); return; }
      const webRemove = root.querySelector(".ef-web-remove");
      const fd=new FormData();
      fd.append("caseId", edCaseId);
      fd.append("caption", root.querySelector(".ef-caption").value.trim());
      if(f) fd.append("file", f, f.name);
      if(wf) fd.append("webFile", wf, wf.name);
      if(webRemove && webRemove.checked) fd.append("removeWeb", "1");
      const btn=root.querySelector("[data-save]"); markSaving(root, btn);
      try{
        if(id){
          const up=await apiUpdateImage(id,fd);
          const i=images.findIndex(x=>x.id===id); if(i>=0) images[i]=up;
        }else{
          const created=await apiCreateImage(fd);
          images.push(created);
        }
        markSaved(root, ()=>{ if(edFocus) return backToCase(); closeEditor(); renderImgList(); });
      }catch(err){ alert(saveErr(err)); markSaveFailed(root, btn); }
    }
    async function deleteImgRow(id){
      if(!id || !canEditCase(edCaseId)) return;
      if(!confirm("この画像を削除します。よろしいですか？")) return;
      try{
        await apiDeleteImage(id);
        images=images.filter(x=>x.id!==id);
        if(edFocus) return backToCase();
        closeEditor(); renderImgList();
      }catch(err){ alert(saveErr(err)); }
    }

    // ---- 期日 ----
    function renderEvList(){
      const evs = edCaseId ? caseEvents(edCaseId) : [];
      const html = evs.map(ev=>`<div class="irow" data-kind="ev" data-id="${escapeAttr(ev.id)}">
          <span class="idate">${escapeHtml(dotDate(ev.date))}</span>
          <span class="ititle">${escapeHtml(ev.type||"期日")}${ev.court||ev.place?`　<span class="mut">${escapeHtml([ev.court,ev.place].filter(Boolean).join(" "))}</span>`:""}</span>
        </div>`).join("") || `<p class="d-body mut">まだ期日はありません。</p>`;
      $("evList").innerHTML = html;
      $("evCount").textContent = evs.length + "件";
    }
    const EVENT_TYPES = ["弁論","弁論準備","進行協議","和解","尋問","当事者尋問","判決言渡","控訴審 第1回","提出期限（書面）"];
    function evEditorHtml(ev){
      const isNew = !ev;
      let e = ev;
      if(isNew){
        const rounds = caseEvents(edCaseId);
        const src = rounds[rounds.length-1];
        e = { date:"", time:"", type:"", court:src&&src.court||"", place:src&&src.place||"", open:true, reportMeeting:false,
              plaintiffArgument:[], plaintiffArgumentModel:"", plaintiffArgumentDate:"",
              defendantArgument:[], defendantArgumentModel:"", defendantArgumentDate:"" };
      }
      return `<div class="ieditor">
        <div class="ihead">
          <span>期日を${isNew?"追加":"編集"}</span>
          <span class="ihead-actions">
            <button type="button" class="btn-cancel" data-close>閉じる</button>
            <button type="button" class="btn-save btn-round" data-save="ev" data-id="${isNew?"":escapeAttr(ev.id)}">保存</button>
          </span>
        </div>
        <p class="fnote ieditor-status" hidden></p>
        <div class="two">
          <div class="field"><label>期日 <span class="reqmark">＊</span></label><input type="date" class="ef-date" value="${escapeAttr(e.date)}"></div>
          <div class="field"><label>時刻</label><input type="time" class="ef-time" value="${escapeAttr(e.time)}"></div>
        </div>
        <div class="field"><label>手続</label><input type="text" class="ef-type" list="evTypeList" value="${escapeAttr(e.type)}" placeholder="例）第3回弁論">
          <datalist id="evTypeList">${EVENT_TYPES.map(t=>`<option value="${escapeAttr(t)}">`).join("")}</datalist>
        </div>
        <div class="two">
          <div class="field"><label>裁判所</label><input type="text" class="ef-court" value="${escapeAttr(e.court)}" placeholder="例）東京地裁"></div>
          <div class="field"><label>法廷</label><input type="text" class="ef-place" value="${escapeAttr(e.place)}" placeholder="例）610号法廷"></div>
        </div>
        <div class="field" data-tier-min="detail"><label>原告の主張</label><span class="lhint">1行に1項目</span><textarea class="ef-plaintiff" placeholder="例）不開示決定の取消しを求める">${escapeHtml((e.plaintiffArgument||[]).join("\n"))}</textarea></div>
        <div class="two" data-tier-min="detail">
          <div class="field"><label>原告の主張を作ったAI（任意）</label><input type="text" class="ef-plaintiffargmodel" value="${escapeAttr(e.plaintiffArgumentModel)}" placeholder="例）Claude Sonnet 5"></div>
          <div class="field"><label>作った年月日（任意）</label><input type="text" class="ef-plaintiffargdate" value="${escapeAttr(e.plaintiffArgumentDate)}" placeholder="例）2026.09.04"></div>
        </div>
        <p class="fnote" data-tier-min="detail">どちらか一方でも入れると、原告の主張の下に「AI要約　${escapeHtml(e.plaintiffArgumentModel||"Claude Sonnet 5")}　${escapeHtml(e.plaintiffArgumentDate||"2026.09.04")}」のように出所を添えます。手で書いた主張なら空のままにしてください。</p>
        <div class="field" data-tier-min="detail"><label>被告の主張</label><span class="lhint">1行に1項目</span><textarea class="ef-defendant" placeholder="例）該当する文書は保有していない">${escapeHtml((e.defendantArgument||[]).join("\n"))}</textarea></div>
        <div class="two" data-tier-min="detail">
          <div class="field"><label>被告の主張を作ったAI（任意）</label><input type="text" class="ef-defendantargmodel" value="${escapeAttr(e.defendantArgumentModel)}" placeholder="例）Claude Sonnet 5"></div>
          <div class="field"><label>作った年月日（任意）</label><input type="text" class="ef-defendantargdate" value="${escapeAttr(e.defendantArgumentDate)}" placeholder="例）2026.09.04"></div>
        </div>
        <p class="fnote" data-tier-min="detail">どちらか一方でも入れると、被告の主張の下に同じ形で出所を添えます。手で書いた主張なら空のままにしてください。</p>
        <div class="field"><label class="check"><input type="checkbox" class="ef-open" ${e.open!==false?"checked":""}> 公開（外すと「非公開・その他手続き」）</label></div>
        <div class="field"><label class="check"><input type="checkbox" class="ef-report" ${e.reportMeeting?"checked":""}> 期日報告会があります</label></div>
        ${isNew?"":`<div class="ifoot"><button type="button" class="del" data-del="ev" data-id="${escapeAttr(ev.id)}">この期日を削除</button></div>`}
      </div>`;
    }
    async function saveEvRow(root, id){
      if(!canEditCase(edCaseId)) return;
      const date=root.querySelector(".ef-date").value;
      if(!date){ alert("期日（日付）を入力してください。"); return; }
      const data={
        caseId: edCaseId, date, time: root.querySelector(".ef-time").value,
        type: root.querySelector(".ef-type").value.trim(),
        court: root.querySelector(".ef-court").value.trim(), place: root.querySelector(".ef-place").value.trim(),
        open: root.querySelector(".ef-open").checked, reportMeeting: root.querySelector(".ef-report").checked,
        plaintiffArgument: root.querySelector(".ef-plaintiff").value.split("\n").map(s=>s.trim()).filter(Boolean),
        plaintiffArgumentModel: root.querySelector(".ef-plaintiffargmodel").value.trim(),
        plaintiffArgumentDate: root.querySelector(".ef-plaintiffargdate").value.trim(),
        defendantArgument: root.querySelector(".ef-defendant").value.split("\n").map(s=>s.trim()).filter(Boolean),
        defendantArgumentModel: root.querySelector(".ef-defendantargmodel").value.trim(),
        defendantArgumentDate: root.querySelector(".ef-defendantargdate").value.trim(),
      };
      const btn=root.querySelector("[data-save]"); markSaving(root, btn);
      try{
        if(id){
          const up=await apiUpdate(id,data);
          const i=events.findIndex(x=>x.id===id); if(i>=0) events[i]=up;
        }else{
          const created=await apiCreate(data);
          events.push(created);
        }
        markSaved(root, ()=>{
          if(edFocus) return backToCase();
          closeEditor(); renderEvList(); renderMatList();  // 資料の「どの期日か」候補も変わりうる
        });
      }catch(err){ alert(saveErr(err)); markSaveFailed(root, btn); }
    }
    async function deleteEvRow(id){
      if(!id || !canEditCase(edCaseId)) return;
      if(!confirm("この期日を削除します。この期日への掲示板の報告も一緒に消えます。よろしいですか？")) return;
      try{
        await apiDelete(id);
        events=events.filter(e=>e.id!==id);
        posts=posts.filter(p=>p.eventId!==id);
        materials.forEach(m=>{ if(m.eventId===id) m.eventId=""; });
        if(edFocus) return backToCase();
        closeEditor(); renderEvList(); renderMatList();
      }catch(err){ alert(saveErr(err)); }
    }

    // ---- 資料 ----
    function renderMatList(){
      const mats = edCaseId ? caseMaterials(edCaseId) : [];
      const html = mats.map(m=>`<div class="irow" data-kind="mat" data-id="${escapeAttr(m.id)}">
          ${m.side?`<span class="iside ${SIDE_CLASS[m.side]||""}">${escapeHtml(m.side)}</span>`:""}
          <span class="ititle">${escapeHtml(m.title)}</span>
        </div>`).join("") || `<p class="d-body mut">まだ資料はありません。</p>`;
      $("matList").innerHTML = html;
      $("matCount").textContent = mats.length + "件";
    }
    function matEventOptionsHtml(selectedId){
      const rounds = caseEvents(edCaseId);
      return `<option value="">（紐づけない）</option>` + rounds.map(e=>
        `<option value="${escapeAttr(e.id)}"${selectedId===e.id?" selected":""}>${escapeHtml(e.type||"期日")}　${escapeHtml(e.date)}</option>`).join("");
    }
    function matEditorHtml(m){
      const isNew = !m;
      let mm = m;
      if(isNew){
        const rounds=caseEvents(edCaseId), today=todayStr();
        let def=""; rounds.forEach(e=>{ if(e.date<=today) def=e.id; });
        mm = { title:"", side:"", eventId:def, filedOn:"", url:"", body:"", bodyModel:"", bodyDate:"", summary:"", summaryModel:"", summaryDate:"", fileUrl:"", fileName:"" };
      }
      const hasR2 = !!(mm.fileUrl && mm.fileUrl.startsWith("/files/"));
      const showFileField = me.uploads || hasR2;
      return `<div class="ieditor">
        <div class="ihead">
          <span>資料を${isNew?"追加":"編集"}</span>
          <span class="ihead-actions">
            <button type="button" class="btn-cancel" data-close>閉じる</button>
            <button type="button" class="btn-save btn-round" data-save="mat" data-id="${isNew?"":escapeAttr(m.id)}">保存</button>
          </span>
        </div>
        <p class="fnote ieditor-status" hidden></p>
        <div class="field"><label>資料名 <span class="reqmark">＊</span></label><input type="text" class="ef-title" value="${escapeAttr(mm.title)}" placeholder="例）訴状、第1準備書面、甲3 ○○"></div>
        <div class="field"><label>提出者側</label>
          <select class="ef-side"><option value=""${!mm.side?" selected":""}>（未選択）</option>${["原告側","被告側","裁判所","その他"].map(s=>`<option${mm.side===s?" selected":""}>${s}</option>`).join("")}</select>
        </div>
        <div class="two">
          <div class="field"><label>どの期日の資料か</label><select class="ef-event">${matEventOptionsHtml(mm.eventId)}</select></div>
          <div class="field"><label>提出日</label><input type="date" class="ef-filedon" value="${escapeAttr(mm.filedOn)}"></div>
        </div>
        <div class="field"><label>ファイルのURL</label><input type="text" class="ef-url" value="${escapeAttr(mm.url)}" placeholder="例）/docs/sojo.pdf　または https://…">
          <p class="fnote">PDF を <code>public/docs/</code> に入れて公開すると <code>/docs/ファイル名.pdf</code> で開けます。外部サイトのURLでも可。</p>
        </div>
        ${showFileField?`<div class="field"><label>ファイルをアップロード（PDF・PNG・JPEG、20MBまで）</label><input type="file" class="ef-file" accept="application/pdf,image/png,image/jpeg">
          ${hasR2?`<p class="fnote">いまのファイル：<a href="${escapeAttr(mm.fileUrl)}" target="_blank" rel="noopener">${escapeHtml(mm.fileName||"ファイル")}</a>　<label class="inl"><input type="checkbox" class="ef-removefile"> ファイルを外す</label></p>`:""}
        </div>`:""}
        <div class="field"><label>本文（Markdownを貼り付け）</label><textarea class="ef-body" style="min-height:120px" placeholder="書面の本文をそのまま貼り付けられます（見出し・箇条書き・**強調**などが使えます）">${escapeHtml(mm.body)}</textarea>
          <p class="fnote">「.md」ボタンからコピー・ダウンロードできます。原本はPDFなので、本文は補助（検索されやすくする・要点を読みやすくする）目的です。</p>
        </div>
        <div class="two">
          <div class="field"><label>本文を作ったAI（任意）</label><input type="text" class="ef-bodymodel" value="${escapeAttr(mm.bodyModel)}" placeholder="例）Claude Sonnet 5"></div>
          <div class="field"><label>作った年月日（任意）</label><input type="text" class="ef-bodydate" value="${escapeAttr(mm.bodyDate)}" placeholder="例）2026.09.04"></div>
        </div>
        <p class="fnote">どちらか一方でも入れると、コピー・ダウンロードする本文の先頭に「PDFをもとにAIが作成した本文（${escapeHtml(mm.bodyModel||"Claude Sonnet 5")}　${escapeHtml(mm.bodyDate||"2026.09.04")}）。原本は.pdfボタンでご確認ください」のように出所を添えます。手で書き写した本文なら空のままにしてください。</p>
        <div class="field"><label>要約</label><textarea class="ef-summary" placeholder="手で書いた要約、またはAIに作らせて確認した要約">${escapeHtml(mm.summary)}</textarea></div>
        <div class="two">
          <div class="field"><label>要約を作ったAI（任意）</label><input type="text" class="ef-summarymodel" value="${escapeAttr(mm.summaryModel)}" placeholder="例）Claude Opus5"></div>
          <div class="field"><label>作った年月日（任意）</label><input type="text" class="ef-summarydate" value="${escapeAttr(mm.summaryDate)}" placeholder="例）2026.09.01"></div>
        </div>
        <p class="fnote">どちらか一方でも入れると、要約ポップアップの下に「AI要約　${escapeHtml(mm.summaryModel||"Claude Opus5")}　${escapeHtml(mm.summaryDate||"2026.09.01")}」のように出所を添えます。手で書いた要約なら空のままにしてください。</p>
        ${isNew?"":`<div class="ifoot"><button type="button" class="del" data-del="mat" data-id="${escapeAttr(m.id)}">この資料を削除</button></div>`}
      </div>`;
    }
    async function saveMatRow(root, id){
      if(!canEditCase(edCaseId)) return;
      const title=root.querySelector(".ef-title").value.trim();
      if(!title){ alert("資料名を入力してください。"); return; }
      const fd=new FormData();
      fd.append("caseId", edCaseId);
      fd.append("eventId", root.querySelector(".ef-event").value);
      fd.append("title", title);
      fd.append("side", root.querySelector(".ef-side").value);
      fd.append("filedOn", root.querySelector(".ef-filedon").value);
      fd.append("url", root.querySelector(".ef-url").value.trim());
      fd.append("body", root.querySelector(".ef-body").value);
      fd.append("bodyModel", root.querySelector(".ef-bodymodel").value.trim());
      fd.append("bodyDate", root.querySelector(".ef-bodydate").value.trim());
      fd.append("summary", root.querySelector(".ef-summary").value);
      fd.append("summaryModel", root.querySelector(".ef-summarymodel").value.trim());
      fd.append("summaryDate", root.querySelector(".ef-summarydate").value.trim());
      const fEl=root.querySelector(".ef-file");
      const f=fEl && fEl.files[0];
      if(f){
        if(f.size>20*1024*1024){ alert("ファイルは20MBまでです。"); return; }
        fd.append("file", f, f.name);
      }
      const rm=root.querySelector(".ef-removefile");
      if(rm && rm.checked) fd.append("removeFile","1");
      const btn=root.querySelector("[data-save]"); markSaving(root, btn);
      try{
        if(id){
          const up=await apiUpdateMat(id,fd);
          const i=materials.findIndex(m=>m.id===id); if(i>=0) materials[i]=up;
        }else{
          const created=await apiCreateMat(fd);
          materials.push(created);
        }
        markSaved(root, ()=>{ if(edFocus) return backToCase(); closeEditor(); renderMatList(); });
      }catch(err){ alert(saveErr(err)); markSaveFailed(root, btn); }
    }
    async function deleteMatRow(id){
      if(!id || !canEditCase(edCaseId)) return;
      if(!confirm("この資料を削除します。ファイルも消えます。よろしいですか？")) return;
      try{
        await apiDeleteMat(id);
        materials=materials.filter(m=>m.id!==id);
        if(edFocus) return backToCase();
        closeEditor(); renderMatList();
      }catch(err){ alert(saveErr(err)); }
    }

    // ---- 3節ぶんの配線（クリックの委譲・1か所にまとめる） ----
    const LIST = {
      img:{ items:()=>edCaseId?caseImages(edCaseId):[], editorHtml:imgEditorHtml, save:saveImgRow, del:deleteImgRow, addBtn:"imgAddBtn", list:"imgList" },
      ev:{ items:()=>edCaseId?caseEvents(edCaseId):[], editorHtml:evEditorHtml, save:saveEvRow, del:deleteEvRow, addBtn:"evAddBtn", list:"evList" },
      mat:{ items:()=>edCaseId?caseMaterials(edCaseId):[], editorHtml:matEditorHtml, save:saveMatRow, del:deleteMatRow, addBtn:"matAddBtn", list:"matList" },
    };
    ceGrid_wireOnce();
    function ceGrid_wireOnce(){
      const grid=$("ceGrid");
      grid.addEventListener("click",(e)=>{
        const head=e.target.closest(".lshead");
        if(head){ head.closest(".lssec").classList.toggle("open"); return; }

        const mv=e.target.closest("[data-imgmove]");
        if(mv){
          e.stopPropagation();
          moveImage(mv.dataset.imgmove, Number(mv.dataset.dir)).then(renderImgList);
          return;
        }

        const close=e.target.closest("[data-close]");
        if(close){
          if(!confirmDiscardEditor()) return;
          if(edFocus) return backToCase();
          closeEditor(); return;
        }

        const save=e.target.closest("[data-save]");
        if(save){
          const kind=save.dataset.save, id=save.dataset.id||null;
          LIST[kind].save(save.closest(".ieditor"), id);
          return;
        }

        const del=e.target.closest("[data-del]");
        if(del){ LIST[del.dataset.del].del(del.dataset.id); return; }

        const add=e.target.closest(".addbtn");
        if(add){
          const kind=Object.keys(LIST).find(k=>LIST[k].addBtn===add.id);
          if(!kind || !edCaseId) return;
          if(!confirmDiscardEditor()) return;
          closeEditor();
          add.insertAdjacentHTML("beforebegin", LIST[kind].editorHtml(null));
          const root=add.previousElementSibling;
          wireAutosize(root); autosizeAll(root);
          armEditorSnapshot(root);
          const first=root.querySelector("input,textarea,select"); if(first) first.focus();
          return;
        }

        const row=e.target.closest(".irow");
        if(row){
          if(e.target.closest(".imove")) return;   // 並び替えは編集を開かない
          if(!confirmDiscardEditor()) return;
          const alreadyOpen = row.nextElementSibling && row.nextElementSibling.classList.contains("ieditor");
          if(alreadyOpen){ closeEditor(); return; }
          const kind=row.dataset.kind, id=row.dataset.id;
          const item=LIST[kind].items().find(x=>x.id===id);
          if(!item) return;
          row.classList.add("editing");
          openEditorAfter(row, LIST[kind].editorHtml(item));
          row.classList.add("editing");   // openEditorAfter内のcloseEditor()で消えるため、開いた後に付け直す
        }
      });
    }

    // ---- 深いリンク：case.html の「編集」「＋◯◯を編集」から ?open=img:new / ev:<id> / mat:<id> で来たとき、
    // その1件の入力窓だけを出す（edFocus は initCaseEditPage で決める。ほかの節・掲載レベルの選択・
    // ページ下の保存バーは CSS の .focus で隠す。保存・閉じる・削除のあとは事件ページへ戻る＝backToCase）----
    function openDeepLink(){
      if(!edFocus) return;
      const [kind, idOrNew] = new URLSearchParams(location.search).get("open").split(":");
      const def=LIST[kind];
      const what={img:"画像",ev:"期日",mat:"資料"}[kind] + (idOrNew==="new" ? "を追加" : "を編集");
      $("ceTitle").textContent=what;
      document.title=caseById(edCaseId).name+"の"+what+" ｜ 応援傍聴ナビ";
      $("ceGrid").classList.add("focus");
      $("ceForm").classList.add("focus");
      document.getElementById("sec-"+kind).classList.add("open","focus-target");
      if(idOrNew==="new"){
        const addBtn=$(def.addBtn);
        addBtn.insertAdjacentHTML("beforebegin", def.editorHtml(null));
        const root=addBtn.previousElementSibling;
        wireAutosize(root); autosizeAll(root);
        // 挿入が applyTier() より後なので、この入力窓だけ掲載レベルの出し分けをかけ直す（最小限なら主張欄などを隠す）
        root.querySelectorAll("[data-tier-min]").forEach(el=>{ el.hidden = !tierAllows(el.dataset.tierMin); });
        armEditorSnapshot(root);
      }else{
        const item=def.items().find(x=>x.id===idOrNew);
        const row=document.querySelector(`.irow[data-kind="${kind}"][data-id="${CSS.escape(idOrNew)}"]`);
        openEditorAfter(row, def.editorHtml(item));
        row.classList.add("editing");
      }
    }
  }


  // ---- 要約（ポップアップで開く。編集はできない・閲覧専用） ----
  const sumOverlay=$("sumOverlay");
  function openSummaryModal(id){
    const m = materialById(id); if(!m || !m.summary) return;
    $("sumModalTitle").textContent = m.title;
    $("sumModalText").textContent = m.summary;
    // 出所（AIモデル・作成日）は、手で書いた要約と区別するためどちらか一方でも入っているときだけ、
    // 要約の下に小さく添える（見出し「AIによる要約」はここへ統合して廃止した。2026-09-01）
    const src = $("sumModalSource");
    const srcText = ["AI要約", m.summaryModel, m.summaryDate].filter(Boolean).join("　");
    src.hidden = !(m.summaryModel || m.summaryDate);
    src.textContent = src.hidden ? "" : srcText;
    sumOverlay.classList.add("show");
  }
  function closeSummaryModal(){ sumOverlay.classList.remove("show"); }
  $("sumClose").addEventListener("click",closeSummaryModal);
  sumOverlay.addEventListener("click",(e)=>{ if(e.target===sumOverlay) closeSummaryModal(); });

  // ================= バックアップ =================
  function exportData(){
    const data={ version:3, exportedAt:new Date().toISOString(), cases, presenters, events, materials, images };
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    const t=new Date();
    a.href=url;
    a.download=`裁判カレンダー_${t.getFullYear()}${String(t.getMonth()+1).padStart(2,"0")}${String(t.getDate()).padStart(2,"0")}.json`;
    a.click(); URL.revokeObjectURL(url);
  }
  // 旧形式の parties（「原告 ○○ ／ 被告 ○○」の自由記述1本）を、取り込み時だけ原告名・被告名に分割する
  function splitLegacyParties(raw){
    const parts=String(raw||"").split("／").map(s=>s.trim()).filter(Boolean);
    if(parts.length!==2) return {plaintiffName:String(raw||"").trim(), defendantName:""};
    const m0=parts[0].match(/^(\S+)[\s　]+(.+)$/), m1=parts[1].match(/^(\S+)[\s　]+(.+)$/);
    return { plaintiffName: m0?m0[2]:parts[0], defendantName: m1?m1[2]:parts[1] };
  }
  // 取り込みで既存の事件に追加データが来たとき用のマージ。incoming側で値が入っている欄だけ上書きし、
  // 空欄（未入力）は existing の値をそのまま残す
  // isPrivate/viewKey/caseNoPublic・カードの文言/SEOの5欄（cardHeadline等）も、他の欄と同じく
  // 「incomingが空なら既存の値を残す」対象に含める。漏れているとバックアップの再取り込みで
  // これらだけNULLに巻き戻ってしまう（caseFromBodyは送られてこなかった欄をNULL/falseにするため。2026-09-10）
  const CASE_FIELDS = ["name","caseNo","plaintiffName","defendantName","judge","points","callText","presenterId","contact",
    "press","snsPosts","tags","relatedCaseIds","archivedAt","closeType","isClosed","boardEnabled","boardRestricted",
    "isPrivate","viewKey","caseNoPublic",
    "cardHeadline","cardSub","cardMessage","seoTitle","seoDescription"];
  function mergeCaseFields(existing, incoming){
    const merged={};
    CASE_FIELDS.forEach(k=>{
      const v=incoming[k];
      const empty = v==null || v==="" || (Array.isArray(v) && v.length===0);
      merged[k]= empty ? existing[k] : v;
    });
    return merged;
  }
  // 取り込み：v3 形式（{cases, events}）と旧形式（期日の配列。各行に事件の説明が入っている）の両方を受ける。
  // 資料（materials）はファイル本体を含まないので取り込まない。
  async function importMerge(file){
    if(!me.canWrite){ alert("取り込みには編集権限が必要です。"); return; }
    let data;
    try{ data=JSON.parse(await file.text()); }catch(e){ alert("読み込めませんでした：" + e.message); return; }
    const inCases = Array.isArray(data) ? [] : (Array.isArray(data.cases) ? data.cases : []);
    const inEvents = Array.isArray(data) ? data : (Array.isArray(data.events) ? data.events : null);
    if(!inEvents){ alert("形式が違います。"); return; }
    if(!confirm(`事件${inCases.length}件・期日${inEvents.length}件を共有カレンダーに追加します。よろしいですか？`)) return;
    let ok=0, ng=0;
    for(const c of inCases){
      try{
        // presenterNickname（問題提起人の自由記述の名前）が来ていれば、同じ名前の問題提起人を
        // こちらで探すか、無ければ新しく作ってから presenterId に変換する（旧掲載依頼フォームの
        // 取り込み形式との互換用。手作りのJSONでも同様に使える）
        let cc = c;
        if(c.presenterNickname){
          let p = presenters.find(x=>x.nickname===c.presenterNickname);
          if(!p){ p = await apiCreatePresenter({ nickname: c.presenterNickname }); presenters.push(p); }
          cc = Object.assign({}, c, { presenterId: p.id });
        }
        const existing=caseByName(cc.name);
        if(existing){
          // すでにある事件は、新しく来た欄（空でないものだけ）で上書きする。同じ事件を何度かに
          // 分けて取り込む場合に、後から来たデータで前の欄を空で消してしまわないため
          const up=await apiUpdateCase(existing.id, mergeCaseFields(existing, cc));
          const i=cases.findIndex(x=>x.id===existing.id); if(i>=0) cases[i]=up;
        }else{
          cases.push(await apiCreateCase(cc));
        }
      }catch(err){ ng++; }
    }
    for(const e of inEvents){
      try{
        let known=caseByName(e.case);
        if(!known){
          if(!e.case){ ng++; continue; }
          // 旧形式（期日の行に事件の説明が埋め込まれている）：取り込みのときだけ、その内容で事件を先に作る。
          // 普段の「＋期日を追加」では事件の自動作成はしない（誤字で事件が乱立するのを防ぐため）。
          // parties は当時「原告 ○○ ／ 被告 ○○」の自由記述1本だったので、取り込み時だけ分割する。
          // host（当時は自由記述テキスト1本）があれば、取り込み時だけ問題提起人を新規に起こして紐付ける
          const pp = splitLegacyParties(e.parties);
          let presenterId = "";
          if(e.host){
            try{ const p=await apiCreatePresenter({nickname:e.host}); presenters.push(p); presenterId=p.id; }catch(err){}
          }
          known = await apiCreateCase({
            name:e.case, plaintiffName:pp.plaintiffName, defendantName:pp.defendantName,
            presenterId, contact:e.contact, callText:e.lede, points:e.points,
          });
          cases.push(known);
        }
        const created=await apiCreate({
          caseId: known.id, case:e.case, date:e.date, time:e.time, type:e.type,
          court:e.court, place:e.place, open:e.open, reportMeeting:e.reportMeeting,
          plaintiffArgument:e.plaintiffArgument, defendantArgument:e.defendantArgument,
        });
        events.push(created); ok++;
      }catch(err){ ng++; }
    }
    if(onChange) onChange();
    alert(`追加：${ok}件${ng?`／失敗：${ng}件`:""}`);
  }

  // ---- 要約ポップアップ（sumOverlay）の配線（両ページ共通） ----
  document.addEventListener("keydown",(e)=>{
    if(e.key==="Escape" && sumOverlay.classList.contains("show")) closeSummaryModal();
  });
  // ---- .mdメニュー（コピー／ダウンロード選択、2026-09-01）：外側をクリックしたら閉じる ----
  document.addEventListener("click",(e)=>{
    document.querySelectorAll(".mdmenu:not([hidden])").forEach(menu=>{
      if(!menu.closest(".mdwrap").contains(e.target)) menu.hidden=true;
    });
  });
  const fileInputEl = document.getElementById("fileInput");
  if(fileInputEl){
    fileInputEl.addEventListener("change",(e)=>{ if(e.target.files[0]) importMerge(e.target.files[0]); e.target.value=""; });
  }

  return {
    WD,
    startOfMonth, ymd, parseYmd, todayStr, byTime, escapeHtml, escapeAttr, cssEsc,
    get cases(){ return cases; },
    get presenters(){ return presenters; },
    get events(){ return events; },
    get posts(){ return posts; },
    get materials(){ return materials; },
    get images(){ return images; },
    get me(){ return me; },
    get loaded(){ return loaded; },
    caseSearchHit, searchHitHtml, caseLawyers, allLawyers,
    caseById, caseByName, presenterById, caseEvents, casePosts, caseMaterials, caseImages, nearestCase, nextEvent, eventLine, jpDate,
    likeHtml, toggleLike, bookmarkHtml, toggleBookmark, typePlaceHtml, isArchived, iconHtml, presenterHeaderHtml, presenterLinksHtml,
    apiListPresenters, apiCreatePresenter, apiUpdatePresenter, apiDeletePresenter,
    apiUpdatePresenterIcon, apiDeletePresenterIcon, reloadPresenters, saveErr,
    canEditCase, presenterLogin, presenterLogout, apiPresenterChangePassword, caseSelfBarHtml,
    load, renderCaseDetail, renderStatus,
    initCaseEditPage(){ initCaseEditPage(); },
    setOnChange(fn){ onChange = fn; },
  };
})();
