// YouTube Data API v3 호출과 데이터 가공. 화면(DOM)과 무관한 코드만 둔다.
const API = "https://www.googleapis.com/youtube/v3/";
export const MAX_CHANNELS = 100;
export const MAX_DAYS = 365;
export const MAX_RECOMMEND = 10;
const MAX_UPLOAD_PAGES = 60; // 채널당 최근 3,000개까지 확인

export class ApiError extends Error {
  constructor(message, reason, fatal) {
    super(message);
    this.reason = reason;
    this.fatal = fatal; // true면 다음 채널도 같은 이유로 실패하므로 전체를 멈춘다
  }
}

const norm = (s) => String(s).normalize("NFC").toLowerCase().replace(/\s+/g, "");

/** "압구정 재건축, 압구정 현대" → 쉼표는 '또는', 띄어쓰기는 '그리고' */
export function makeMatcher(keyword) {
  const groups = keyword
    .split(",")
    .map((g) => g.trim().split(/\s+/).filter(Boolean).map(norm))
    .filter((g) => g.length);
  return (text) => {
    const t = norm(text);
    return groups.some((g) => g.every((word) => t.includes(word)));
  };
}

/** 줄바꿈·쉼표로 나눈 목록. 중복 제거. */
export function parseChannelList(text) {
  const seen = new Set();
  return text
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter((s) => s && !seen.has(norm(s)) && seen.add(norm(s)));
}

/** 채널 입력 한 줄을 해석한다: 주소, @핸들, 채널 ID, 채널명 */
export function parseChannel(input) {
  let s = input.trim();
  const url = s.match(/^(?:https?:\/\/)?(?:www\.|m\.)?youtube\.com\/([^?#]+)/i);
  if (url) {
    try { s = decodeURIComponent(url[1]); } catch { s = url[1]; }
    const [first, second = ""] = s.split("/");
    if (first === "channel") return { type: "id", value: second };
    if (first === "user") return { type: "user", value: second };
    if (first === "c") return { type: "name", value: second };
    s = first;
  }
  if (/^UC[\w-]{22}$/.test(s)) return { type: "id", value: s };
  if (s.startsWith("@")) return { type: "handle", value: s };
  return { type: "name", value: s };
}

/** ISO 8601 길이(PT1H2M3S) → 초 */
export function parseDuration(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || "");
  if (!m) return 0;
  const [d, h, min, s] = m.slice(1).map((x) => Number(x || 0));
  return d * 86400 + h * 3600 + min * 60 + s;
}

/**
 * 추정 총 체류시간(초) = 조회수 × min(영상 길이 × 평균 시청률, 1인당 상한)
 * 실제 시청시간은 채널 주인만 YouTube 스튜디오에서 볼 수 있어 공개 데이터로 추정한다.
 */
export function estimateWatch(video, ratePercent, capMinutes) {
  if (video.views === null || !video.duration) return null;
  return video.views * Math.min((video.duration * ratePercent) / 100, capMinutes * 60);
}

export function sortVideos(videos, key) {
  const value = (v) => (key === "date" ? Date.parse(v.publishedAt) : v[key]);
  // 비공개 값(null)은 항상 맨 뒤로, 같은 값이면 최신순
  return [...videos].sort((a, b) => {
    const x = value(a), y = value(b);
    if (x === null || y === null) return (x === null) - (y === null);
    return y - x || Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
  });
}

const chunk = (arr, n) =>
  Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function pool(items, size, work) {
  let next = 0;
  const run = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, run));
}

function toApiError(status, body) {
  const reason = body?.error?.errors?.[0]?.reason || "";
  const detail = body?.error?.message || "";
  if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(reason) || status === 429)
    return new ApiError("오늘 쓸 수 있는 API 사용량을 모두 썼습니다. 한국 시간 오후 4~5시에 초기화됩니다.", "quota", true);
  if (reason === "keyInvalid" || /API key not valid|API key expired/i.test(detail))
    return new ApiError("API 키가 올바르지 않습니다. 설정에서 키를 확인해 주세요.", reason, true);
  if (reason === "accessNotConfigured" || /has not been used|is disabled/i.test(detail))
    return new ApiError("Google Cloud에서 'YouTube Data API v3'를 사용 설정해 주세요.", reason, true);
  if (status === 403 && /blocked|referer|referrer|IP address/i.test(detail))
    return new ApiError("API 키 제한 때문에 막혔습니다. 애플리케이션 제한은 '없음', API 제한은 'YouTube Data API v3'로 설정해 주세요.", reason, true);
  return new ApiError(`YouTube 오류(${status}) ${detail}`, reason, status === 401);
}

/**
 * @param apiKey  YouTube Data API 키
 * @param onCall  (endpoint) => void : 사용량 집계용
 * @param cache   채널 입력 → {id,title,exact} 저장 객체. 검색 호출을 아낀다.
 */
export function createClient({ apiKey, signal, onCall = () => {}, cache = {} }) {
  async function get(endpoint, params) {
    signal?.throwIfAborted();
    onCall(endpoint);
    let res;
    try {
      res = await fetch(`${API}${endpoint}?${new URLSearchParams(params)}`, {
        headers: { "X-Goog-Api-Key": apiKey },
        signal,
        cache: "no-store",
      });
    } catch (e) {
      if (e.name === "AbortError") throw e;
      throw new ApiError("YouTube에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.", "network", true);
    }
    const body = await res.json().catch((e) => {
      if (e.name === "AbortError") throw e;
      return null;
    });
    if (!res.ok) throw toApiError(res.status, body);
    return body;
  }

  async function lookup(params) {
    const item = (await get("channels", { part: "snippet", ...params })).items?.[0];
    return item && { id: item.id, title: item.snippet.title, exact: true };
  }

  async function searchChannel(name) {
    let items;
    try {
      items = (await get("search", { part: "snippet", type: "channel", q: name, maxResults: 10 })).items || [];
    } catch (e) {
      // 검색 한도는 따로 계산되므로 @핸들로 입력한 다른 채널은 계속 진행한다
      if (e.reason === "quota")
        throw new ApiError("오늘 검색 한도(100회)를 다 써서 이름으로 찾지 못했습니다. @핸들이나 주소로 입력해 주세요", "quota", false);
      throw e;
    }
    const same = items.find((i) => norm(i.snippet.title) === norm(name));
    const pick = same || items[0];
    return pick && { id: pick.id.channelId, title: pick.snippet.title, exact: Boolean(same) };
  }

  async function resolveChannel(input) {
    const key = norm(input);
    if (cache[key]) return cache[key];
    const { type, value } = parseChannel(input);
    let found;
    if (type === "id") found = await lookup({ id: value });
    else if (type === "user") found = await lookup({ forUsername: value });
    else if (type === "handle") found = await lookup({ forHandle: value });
    else {
      // 채널명과 같은 핸들이 있고 제목까지 일치하면 하루 100회뿐인 검색을 쓰지 않는다
      const byHandle = await lookup({ forHandle: "@" + value.replace(/\s+/g, "") }).catch((e) => {
        if (e.fatal || e.name === "AbortError") throw e;
      });
      found = byHandle && norm(byHandle.title) === norm(value) ? byHandle : await searchChannel(value);
    }
    if (!found) throw new ApiError("채널을 찾지 못했습니다", "channelNotFound", false);
    return (cache[key] = found);
  }

  /** 채널 업로드 목록에서 기간·키워드에 맞는 영상 ID를 ids에 담는다. 상한에 걸리면 true */
  async function addChannelVideos(channelId, since, until, matches, ids) {
    let pageToken;
    for (let page = 0; page < MAX_UPLOAD_PAGES; page++) {
      let data;
      try {
        data = await get("playlistItems", {
          part: "snippet,contentDetails",
          playlistId: "UU" + channelId.slice(2),
          maxResults: 50,
          ...(pageToken && { pageToken }),
        });
      } catch (e) {
        if (e.reason === "playlistNotFound") return false; // 올린 영상이 없는 채널
        throw e;
      }
      let recent = 0;
      for (const { snippet, contentDetails } of data.items || []) {
        const at = Date.parse(contentDetails.videoPublishedAt || snippet.publishedAt);
        if (at < since) continue;
        recent++;
        if (at < until && matches(`${snippet.title} ${snippet.description}`)) ids.push(contentDetails.videoId);
      }
      pageToken = data.nextPageToken;
      if (!pageToken || !recent) return false;
    }
    return true;
  }

  async function searchVideoIds(keyword, since, until, limit) {
    const ids = [];
    let pageToken;
    do {
      const data = await get("search", {
        part: "id",
        type: "video",
        q: keyword.split(",").map((s) => s.trim()).filter(Boolean).join("|"),
        publishedAfter: new Date(since).toISOString(),
        publishedBefore: new Date(until).toISOString(),
        regionCode: "KR",
        relevanceLanguage: "ko",
        maxResults: 50,
        ...(pageToken && { pageToken }),
      });
      ids.push(...(data.items || []).map((i) => i.id.videoId));
      pageToken = data.nextPageToken;
    } while (pageToken && ids.length < limit);
    return ids;
  }

  async function videoDetails(ids) {
    const out = [];
    const count = (x) => (x === undefined ? null : Number(x));
    await pool(chunk([...new Set(ids)], 50), 4, async (part) => {
      const data = await get("videos", { part: "snippet,contentDetails,statistics", id: part.join(",") });
      for (const { id, snippet: s, contentDetails: c, statistics: st = {} } of data.items || []) {
        out.push({
          id,
          title: s.title,
          description: s.description || "",
          channelId: s.channelId,
          channelTitle: s.channelTitle,
          publishedAt: s.publishedAt,
          thumbnail: (s.thumbnails?.medium || s.thumbnails?.default)?.url || "",
          live: s.liveBroadcastContent || "none",
          duration: parseDuration(c?.duration),
          views: count(st.viewCount),
          likes: count(st.likeCount),
        });
      }
    });
    return out;
  }

  /**
   * 채널이 있으면 그 채널들에서, 없으면 유튜브 전체에서 모은다.
   * 채널을 확인하다 한도를 넘으면 그때까지 찾은 영상이라도 돌려준다.
   */
  async function collect({ keyword, since, until, channels, limit, onProgress = () => {} }) {
    const matches = makeMatcher(keyword);
    const warnings = [];
    const resolved = [];
    let ids = [];
    let stopped = null;

    if (!channels.length) {
      onProgress("유튜브 전체에서 검색하는 중");
      ids = await searchVideoIds(keyword, since, until, limit);
    } else {
      let done = 0;
      const seen = new Set();
      await pool(channels, 5, async (input) => {
        if (stopped) return;
        try {
          const ch = await resolveChannel(input);
          resolved.push({ input, ...ch });
          if (!seen.has(ch.id)) {
            seen.add(ch.id);
            if (await addChannelVideos(ch.id, since, until, matches, ids))
              warnings.push(`${ch.title}: 영상이 많아 최근 ${MAX_UPLOAD_PAGES * 50}개까지만 확인했습니다`);
          }
        } catch (e) {
          if (e.name === "AbortError") throw e;
          if (e.fatal) stopped ||= e;
          else warnings.push(`${input}: ${e.message}`);
        }
        onProgress(`채널 확인 중 ${++done}/${channels.length}`);
      });
      if (stopped && !ids.length) throw stopped;
    }

    onProgress("조회수와 좋아요를 가져오는 중");
    const videos = (await videoDetails(ids)).filter(
      (v) => Date.parse(v.publishedAt) >= since && Date.parse(v.publishedAt) < until && matches(`${v.title} ${v.description}`)
    );
    if (stopped) warnings.unshift(`일부 채널만 확인했습니다. ${stopped.message}`);
    return { videos, warnings, resolved };
  }

  /**
   * 검색어에 맞는 영상을 최근 1년 안에서 찾아, 그런 영상이 많은 채널부터 추천한다.
   * 채널 이름이 아니라 실제로 다루는 내용으로 고른다. 검색 1~2회 사용.
   */
  async function recommendChannels(keyword) {
    const matches = makeMatcher(keyword);
    const hits = new Map(); // 채널 ID → 맞는 영상 수 (먼저 나온 순서 유지)
    let pageToken;
    for (let page = 0; page < 2 && hits.size < MAX_RECOMMEND; page++) {
      const data = await get("search", {
        part: "snippet",
        type: "video",
        q: keyword.split(",").map((s) => s.trim()).filter(Boolean).join("|"),
        publishedAfter: new Date(Date.now() - MAX_DAYS * 86400000).toISOString(),
        regionCode: "KR",
        relevanceLanguage: "ko",
        maxResults: 50,
        ...(pageToken && { pageToken }),
      });
      for (const { snippet: s } of data.items || [])
        if (matches(`${s.title} ${s.description} ${s.channelTitle}`)) hits.set(s.channelId, (hits.get(s.channelId) || 0) + 1);
      pageToken = data.nextPageToken;
      if (!pageToken) break;
    }
    const top = [...hits].sort((a, b) => b[1] - a[1]).slice(0, MAX_RECOMMEND);
    if (!top.length) return [];
    const info = new Map(((await get("channels", { part: "snippet", id: top.map((t) => t[0]).join(","), maxResults: 50 })).items || []).map((i) => [i.id, i.snippet]));
    return top.filter(([id]) => info.has(id)).map(([id]) => {
      const { title, customUrl } = info.get(id);
      return { handle: customUrl?.startsWith("@") ? customUrl : id, name: title };
    });
  }

  /** 내 채널 분석에 쓸 소개, 규모, 최근 영상 20개 */
  async function channelProfile(input) {
    const ch = await resolveChannel(input);
    const item = (await get("channels", { part: "snippet,statistics", id: ch.id })).items?.[0];
    if (!item) throw new ApiError("채널을 찾지 못했습니다", "channelNotFound", false);
    const uploads = await get("playlistItems", {
      part: "contentDetails", playlistId: "UU" + ch.id.slice(2), maxResults: 20,
    }).catch((e) => {
      if (e.reason === "playlistNotFound") return { items: [] };
      throw e;
    });
    const videos = await videoDetails((uploads.items || []).map((i) => i.contentDetails.videoId));
    return {
      ...ch,
      description: item.snippet.description || "",
      subscribers: item.statistics?.hiddenSubscriberCount ? null : Number(item.statistics?.subscriberCount || 0),
      videos: sortVideos(videos, "date"),
    };
  }

  return { collect, channelProfile, recommendChannels };
}
