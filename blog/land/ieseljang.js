// 이실장(aipartner.com) 광고중 매물 전체 수집. 로그인된 aipartner.com 페이지 안에서 실행한다(읽기 전용).
// 브라우저(확장프로그램/서버 헤드리스 브라우저)와 테스트에서 같은 코드를 쓴다.
(function (root) {
  var PERSONAL = /(cust|client|owner|tel|phone|hp|mobile|email|고객|소유|연락|memberNm|memberCd|agencyCd|_token)/i;
  var clean = function (s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); };
  var num = function (v) {
    if (v == null) return null;
    var s = String(v).replace(/[,\s]/g, "");
    if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
    return parseFloat(s);
  };

  async function post(url, params) {
    var r = await fetch(url, { method: "POST", credentials: "include",
      headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params) });
    if (!r.ok) throw new Error(url + " HTTP " + r.status);
    return await r.text();
  }
  var parse = function (html) { return new DOMParser().parseFromString(html, "text/html"); };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  function parseListRow(tr) {
    var td = tr.querySelector("td.danjiName");
    if (!td) return null;
    var q = function (s) { var e = tr.querySelector(s); return e ? clean(e.textContent) : ""; };
    var copy = tr.querySelector("[data-cpcd]");
    var tds = tr.querySelectorAll(":scope > td");
    return {
      seq: td.dataset.offeringsseq, transSeq: td.dataset.transseq,
      cpCd: copy ? copy.dataset.cpcd : "01",
      mk_no: q(".numberM").replace(/\D/g, ""), naver_no: q(".numberN").replace(/\D/g, ""),
      category: tds[3] ? clean(tds[3].textContent) : "",
      dong: q(".dongInfo"), full_name: q(".fullName"),
      deal_type: q(".dealType"), price_text: q(".price"),
      areas: Array.prototype.map.call(tr.querySelectorAll(".squareMeter"), function (e) {
        return { gu: e.dataset.gu, value: num(e.dataset.value) }; }),
      channel: q(".channel"), ad_status: q(".statusAd"), period: q("td.date"),
      thumbs: Array.prototype.map.call(tr.querySelectorAll(".thumbImg li img"), function (i) { return i.src; })
    };
  }

  function parseDetail(html) {
    var d = parse(html), form = {}, selects = {};
    d.querySelectorAll("input, textarea, select").forEach(function (e) {
      var n = e.name;
      if (!n || PERSONAL.test(n)) return;
      if (e.tagName === "SELECT") {
        var o = e.options[e.selectedIndex];
        if (o && clean(o.value)) selects[n] = clean(o.text);
        return;
      }
      if (e.type === "radio" || e.type === "checkbox") {
        if (!e.checked) return;
        form[n] = form[n] ? form[n] + "," + e.value : e.value;
        return;
      }
      var v = e.tagName === "TEXTAREA" ? e.value : e.value;
      if (v !== "" && v != null) form[n] = v;
    });
    var imgs = [], seen = {};
    (html.match(/https?:\/\/cdn\.aipartner\.com\/offerings-photo\/[^"'\s)<>]+/g) || []).forEach(function (u) {
      if (!/\/org_/.test(u)) return;
      if (!seen[u]) { seen[u] = 1; imgs.push(u); }
    });
    return { form: form, selects: selects, images: imgs };
  }

  async function ieScrapeAll(opts) {
    opts = opts || {};
    var delay = opts.delay == null ? 150 : opts.delay, limit = opts.limit || 0;
    var log = opts.onProgress || function () {};
    var tokEl = document.querySelector("[name=_token]");
    if (!tokEl) throw new Error("로그인되어 있지 않거나 이실장 매물관리 화면이 아닙니다.");
    var token = tokEl.value;

    // 1) 광고중 목록 (statusIng 와 같은 요청: adName=ad)
    var rows = [], seen = {}, expected = null;
    for (var page = 1; page <= 40; page++) {
      var d = parse(await post("/offerings/ad_list", { _token: token, adName: "ad", page: String(page), perPage: "50", mode: "search" }));
      if (expected == null) {
        var el = d.querySelector(".statusItem.statusIng"); var m = el && clean(el.textContent).match(/(\d+)/);
        expected = m ? parseInt(m[1], 10) : null;
      }
      var got = 0;
      d.querySelectorAll("tbody tr").forEach(function (tr) {
        var r = parseListRow(tr);
        if (r && r.seq && !seen[r.seq]) { seen[r.seq] = 1; rows.push(r); got++; }
      });
      log({ stage: "list", page: page, total: rows.length, expected: expected });
      if (!got || (expected != null && rows.length >= expected)) break;
      await sleep(delay);
    }
    if (limit) rows = rows.slice(0, limit);

    // 2) 상세(수정 화면): 좌표/가격/층/옵션/메모/원본 이미지
    var items = [];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i], det = null, err = null;
      for (var t = 0; t < 2 && !det; t++) {
        try {
          det = parseDetail(await post("/offerings/ad_regist", { _token: token, offeringsSeq: row.seq, transSeq: row.transSeq, cpCd: row.cpCd }));
        } catch (e) { err = String(e); await sleep(600); }
      }
      items.push({ list: row, detail: det, error: det ? null : err });
      log({ stage: "detail", done: i + 1, total: rows.length });
      await sleep(delay);
    }
    return { expected: expected, count: items.length, items: items };
  }

  var api = { ieScrapeAll: ieScrapeAll, parseListRow: parseListRow, parseDetail: parseDetail, PERSONAL: PERSONAL };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.IeScrape = api;
})(typeof window !== "undefined" ? window : globalThis);
