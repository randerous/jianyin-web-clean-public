import { cover } from "../data/seed.ts";
import type { AccountState, PlayQuality, Playlist, Song } from "../types";

const LEGACY_API_BASE_STORAGE_KEY = "jianyin_api_base_url";

function clearLegacyApiBaseUrl() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(LEGACY_API_BASE_STORAGE_KEY);
  } catch {
    // Storage can be unavailable in privacy-restricted browser contexts.
  }
}

export function apiUrl(path: string) {
  clearLegacyApiBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return normalizedPath;
}

type RemoteSong = {
  id?: string;
  name?: string;
  artist?: string;
  url?: string;
  pic?: string;
  cover?: string;
  source?: string;
  lrc?: string;
  verifiedPlayable?: boolean;
  durationMs?: number;
  br?: number | null;
  level?: string | null;
  audioType?: string | null;
  type?: string | null;
  quality?: string;
  time?: string | number;
  sign?: string;
  bvid?: string;
  cid?: number;
};

type RemotePlaylist = {
  id?: string;
  name?: string;
  cover?: string;
  coverPic?: string;
  picUrl?: string;
  trackCount?: number;
  creatorNickname?: string;
  songs?: RemoteSong[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asString(value: unknown, fallback = "") {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function normalizeRemoteUrl(value: unknown) {
  const url = asString(value);
  return url.startsWith("/api/") ? apiUrl(url) : url;
}

// 网易云图片接口返回 http:// 链接，但域名支持 https；
// Android WebView 以 https 加载页面且禁用混合内容，http 图会被整体拦截。
// 服务端已转换；这里对本地持久化的旧数据做同样兜底。
export function httpsCoverUrl(value: string) {
  if (!value) return value;
  if (value.startsWith("/api/image?")) return value;
  // 网易云封面在混合内容下会被浏览器拦掉，B 站图床则会在 Referer 非 bilibili 域名时直接 403：
  // 前者升到 https，后者改走本地同源代理，避免列表里出现一片裂图。
  if (/^http:\/\/[^/]*music\.126\.net\//i.test(value)) return `https://${value.slice("http://".length)}`;
  if (/^https?:\/\/[^/]*hdslb\.com\//i.test(value)) return `/api/image?url=${encodeURIComponent(value)}`;
  return value;
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(apiUrl(url), init);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = isRecord(data) ? asString(data.message, asString(data.error, "请求失败")) : "请求失败";
    throw new Error(message);
  }
  return data as T;
}

export function normalizeRemoteSong(value: RemoteSong, index = 0): Song | null {
  const id = asString(value.id);
  if (!id) return null;
  const source = value.source === "bili" ? "bili" : value.source === "flac" ? "flac" : "netease";
  return {
    id: source === "bili" || source === "flac" ? id : id.startsWith("netease_") ? id : `netease_${id}`,
    name: asString(value.name, "未知歌曲"),
    artist: asString(value.artist, "未知歌手"),
    url: normalizeRemoteUrl(value.url),
    cover: httpsCoverUrl(asString(value.cover, asString(value.pic, ""))) || cover(index + 1),
    source,
    lrc: typeof value.lrc === "string" ? value.lrc : undefined,
    remotePlayable: true,
    verifiedPlayable: value.verifiedPlayable === false ? false : Boolean(value.verifiedPlayable) || Boolean(value.url),
    durationMs: typeof value.durationMs === "number" ? value.durationMs : undefined,
    br: typeof value.br === "number" ? value.br : null,
    level: typeof value.level === "string" ? value.level : null,
    audioType: typeof value.audioType === "string" ? value.audioType : typeof value.type === "string" ? value.type : null,
    quality: typeof value.quality === "string" ? value.quality : undefined,
    time: typeof value.time === "string" || typeof value.time === "number" ? value.time : undefined,
    sign: typeof value.sign === "string" ? value.sign : undefined,
    bvid: typeof value.bvid === "string" ? value.bvid : undefined,
    cid: typeof value.cid === "number" ? value.cid : undefined
  };
}

export async function checkProxy() {
  try {
    const result = await fetchJson<{ ok: boolean }>("/api/health");
    return Boolean(result.ok);
  } catch {
    return false;
  }
}

export async function searchNetease(keyword: string, quality: PlayQuality = "exhigh") {
  const data = await fetchJson<{ songs?: RemoteSong[] }>(`/api/netease/search?keyword=${encodeURIComponent(keyword)}&limit=60&quality=${encodeURIComponent(quality)}`);
  return (data.songs ?? []).map(normalizeRemoteSong).filter((song): song is Song => Boolean(song));
}

export async function searchBili(keyword: string) {
  const data = await fetchJson<{ songs?: RemoteSong[] }>(`/api/bili/search?keyword=${encodeURIComponent(keyword)}&limit=30`);
  return (data.songs ?? []).map(normalizeRemoteSong).filter((song): song is Song => Boolean(song));
}

export type SearchPageResult = {
  songs: Song[];
  page: number;
  pageSize: number;
  total: number | null;
  hasMore: boolean;
};

export const FLAC_SEARCH_PAGE_SIZE = 100;
const PLAYLIST_IMPORT_CACHE_TTL_MS = 10 * 60 * 1000;
const playlistImportCache = new Map<string, { playlist: Playlist; at: number }>();
const playlistImportInFlight = new Map<string, Promise<Playlist>>();

async function searchFlacPage(keyword: string, page = 1, limit = FLAC_SEARCH_PAGE_SIZE): Promise<SearchPageResult> {
  const data = await fetchJson<{ songs?: RemoteSong[]; page?: number; limit?: number; total?: number | string | null; hasMore?: boolean }>(`/api/flac/search?keyword=${encodeURIComponent(keyword)}&limit=${limit}&page=${page}`);
  const totalValue = Number(data.total);
  return {
    songs: (data.songs ?? []).map(normalizeRemoteSong).filter((song): song is Song => Boolean(song)),
    page: typeof data.page === "number" ? data.page : page,
    pageSize: typeof data.limit === "number" ? data.limit : limit,
    total: Number.isFinite(totalValue) && totalValue > 0 ? totalValue : null,
    hasMore: Boolean(data.hasMore)
  };
}

export async function searchFlac(keyword: string, page = 1): Promise<SearchPageResult> {
  return searchFlacPage(keyword, page, FLAC_SEARCH_PAGE_SIZE);
}

function flacSongId(song: Song) {
  return song.id.replace(/^flac_/, "");
}

function flacStreamFormat(song: Song) {
  if (!song.url) return "";
  try {
    return new URL(song.url, window.location.href).searchParams.get("format")?.toLowerCase() ?? "";
  } catch {
    return "";
  }
}

function canReuseVerifiedFlacSong(song: Song, options: { fallbackToMp3?: boolean } = {}) {
  if (!song.verifiedPlayable || !song.url || song.url.startsWith("local-file:") || !song.url.includes("/api/flac/stream/")) return false;
  const format = flacStreamFormat(song);
  const audioType = song.audioType?.toLowerCase() ?? "";
  const quality = song.quality?.toLowerCase() ?? "";
  if (options.fallbackToMp3) return format === "mp3" || audioType === "mp3" || quality === "320k";
  if (!/^\d+$/.test(flacSongId(song))) return true;
  return format === "flac" || audioType === "flac" || quality === "flac";
}

const FLAC_PREWARM_TTL_MS = 7 * 60 * 1000;
const FLAC_PREWARM_CONCURRENCY = 2;
const flacPrewarmInFlight = new Map<string, Promise<Song | null>>();
const flacPrewarmCache = new Map<string, { song: Song; at: number }>();

function flacParams(song: Song) {
  const params = new URLSearchParams();
  if (song.url) {
    const url = new URL(song.url, window.location.href);
    for (const key of ["format", "bitrate", "time", "sign"]) {
      const value = url.searchParams.get(key);
      if (value) params.set(key, value);
    }
  }
  if (!params.has("format") && song.audioType) params.set("format", song.audioType);
  if (!params.has("bitrate") && typeof song.br === "number" && song.br > 0) params.set("bitrate", String(Math.round(song.br / 1000)));
  if (!params.has("time") && (typeof song.time === "string" || typeof song.time === "number")) params.set("time", String(song.time));
  if (!params.has("sign") && song.sign) params.set("sign", song.sign);
  return params;
}

async function refreshFlacSong(song: Song) {
  const id = flacSongId(song);
  const hasRealFlacId = /^\d+$/.test(id);
  const refreshLimit = hasRealFlacId ? 1 : 5;
  const queries = Array.from(new Set([
    `${song.name} ${song.artist}`.trim(),
    song.name.trim()
  ].filter(Boolean)));
  for (const query of queries) {
    const { songs } = await searchFlacPage(query, 1, refreshLimit);
    const sameId = hasRealFlacId ? songs.find((item) => flacSongId(item) === id) : null;
    if (sameId) return { ...song, ...sameId };
    if (hasRealFlacId) continue;
    const sameTitle = songs.find((item) => item.name === song.name && (!song.artist || item.artist === song.artist));
    if (sameTitle) return { ...song, ...sameTitle };
    if (songs[0]) return { ...song, ...songs[0] };
  }
  return null;
}

async function fetchResolvedFlacSong(song: Song, options: { fallbackToMp3?: boolean } = {}) {
  const id = flacSongId(song);
  const params = flacParams(song);
  if (options.fallbackToMp3) {
    params.set("format", "mp3");
    params.set("bitrate", "320");
  } else if (/^\d+$/.test(id) && params.get("format")?.toLowerCase() !== "flac") {
    params.set("format", "flac");
    params.set("bitrate", "2000");
  }
  const suffix = params.size ? `?${params.toString()}` : "";
  const data = await fetchJson<{ url: string; durationMs?: number | null; verifiedPlayable?: boolean; br?: number | null; level?: string | null; audioType?: string | null; type?: string | null; quality?: string }>(`/api/flac/song/${encodeURIComponent(id)}${suffix}`);
  const resolvedUrl = normalizeRemoteUrl(data.url);
  const resolvedParams = new URL(data.url, window.location.href).searchParams;
  return {
    ...song,
    url: resolvedUrl,
    durationMs: typeof data.durationMs === "number" ? data.durationMs : song.durationMs,
    verifiedPlayable: Boolean(data.verifiedPlayable) || song.verifiedPlayable,
    br: typeof data.br === "number" ? data.br : song.br,
    level: typeof data.level === "string" ? data.level : song.level,
    audioType: typeof data.audioType === "string" ? data.audioType : typeof data.type === "string" ? data.type : song.audioType,
    quality: typeof data.quality === "string" ? data.quality : song.quality,
    time: resolvedParams.get("time") ?? song.time,
    sign: resolvedParams.get("sign") ?? song.sign
  };
}

function flacPrewarmKey(song: Song) {
  const id = flacSongId(song);
  if (/^\d+$/.test(id)) return `${id}?${flacParams(song).toString()}`;
  return `${song.name.trim().toLowerCase()}::${song.artist.trim().toLowerCase()}`;
}

function freshPrewarmedSong(song: Song, options: { fallbackToMp3?: boolean } = {}) {
  const cached = flacPrewarmCache.get(flacPrewarmKey(song));
  if (!cached || Date.now() - cached.at >= FLAC_PREWARM_TTL_MS) return null;
  if (!canReuseVerifiedFlacSong(cached.song, options)) return null;
  return cached.song;
}

export async function prewarmFlacSongs(songs: Song[], limit = 4, onResolved?: (original: Song, resolved: Song) => void) {
  const targets: {
    song: Song;
    key: string;
    resolve: (song: Song | null) => void;
  }[] = [];
  const seen = new Set<string>();
  for (const song of songs.slice(0, limit)) {
    if (song.source !== "flac" || song.localKey) continue;
    const key = flacPrewarmKey(song);
    const cached = flacPrewarmCache.get(key);
    if (seen.has(key) || flacPrewarmInFlight.has(key) || (cached && Date.now() - cached.at < FLAC_PREWARM_TTL_MS)) continue;
    seen.add(key);
    let resolveTask: (song: Song | null) => void = () => {};
    const task = new Promise<Song | null>((resolve) => {
      resolveTask = resolve;
    });
    flacPrewarmInFlight.set(key, task);
    targets.push({ song, key, resolve: resolveTask });
  }

  let cursor = 0;
  const runNext = async (): Promise<void> => {
    const task = targets[cursor];
    cursor += 1;
    if (!task) return;
    try {
      const resolved = await prewarmResolvedFlacSong(task.song);
      const now = Date.now();
      flacPrewarmCache.set(task.key, { song: resolved, at: now });
      flacPrewarmCache.set(flacPrewarmKey(resolved), { song: resolved, at: now });
      onResolved?.(task.song, resolved);
      task.resolve(resolved);
    } catch {
      task.resolve(null);
    } finally {
      flacPrewarmInFlight.delete(task.key);
    }
    await runNext();
  };

  await Promise.all(Array.from({ length: Math.min(FLAC_PREWARM_CONCURRENCY, targets.length) }, () => runNext()));
}

async function prewarmResolvedFlacSong(song: Song) {
  if (/^\d+$/.test(flacSongId(song))) {
    try {
      return await fetchResolvedFlacSong(song);
    } catch {
      const refreshed = await refreshFlacSong(song);
      if (refreshed) return fetchResolvedFlacSong(refreshed);
      throw new Error("测试源歌曲预热失败");
    }
  }
  const refreshed = await refreshFlacSong(song);
  if (!refreshed) throw new Error("测试源歌曲预热失败");
  return fetchResolvedFlacSong(refreshed);
}

export async function resolveNeteaseSong(song: Song, quality: PlayQuality = "exhigh") {
  const id = song.id.replace(/^netease_/, "");
  const data = await fetchJson<{ url: string; lrc?: string; durationMs?: number; verifiedPlayable?: boolean; br?: number | null; level?: string | null; audioType?: string | null; type?: string | null; quality?: string }>(`/api/netease/song/${encodeURIComponent(id)}?quality=${encodeURIComponent(quality)}`);
  return {
    ...song,
    url: normalizeRemoteUrl(data.url),
    lrc: data.lrc || song.lrc,
    durationMs: typeof data.durationMs === "number" ? data.durationMs : song.durationMs,
    verifiedPlayable: Boolean(data.verifiedPlayable) || song.verifiedPlayable,
    br: typeof data.br === "number" ? data.br : song.br,
    level: typeof data.level === "string" ? data.level : song.level,
    audioType: typeof data.audioType === "string" ? data.audioType : typeof data.type === "string" ? data.type : song.audioType,
    quality: typeof data.quality === "string" ? data.quality : quality
  };
}

export async function fetchLyricsForSong(song: Song) {
  const params = new URLSearchParams({
    name: song.name,
    artist: song.artist,
    source: song.source
  });
  if (song.source === "netease") params.set("id", song.id.replace(/^netease_/, ""));
  const data = await fetchJson<{ lrc?: string }>(`/api/lyrics?${params.toString()}`);
  return typeof data.lrc === "string" ? data.lrc : "";
}

export async function resolveBiliSong(song: Song) {
  const bvid = song.bvid || song.id.replace(/^bili_/, "").split("_")[0];
  const cid = song.cid;
  if (!bvid || !cid) throw new Error("Bili 歌曲缺少 bvid/cid");
  const data = await fetchJson<{ url: string; durationMs?: number | null; verifiedPlayable?: boolean; br?: number | null; level?: string | null; audioType?: string | null; type?: string | null; quality?: string }>(`/api/bili/song/${encodeURIComponent(bvid)}?cid=${encodeURIComponent(String(cid))}&quality=high`);
  return {
    ...song,
    url: normalizeRemoteUrl(data.url),
    durationMs: typeof data.durationMs === "number" ? data.durationMs : song.durationMs,
    verifiedPlayable: Boolean(data.verifiedPlayable) || song.verifiedPlayable,
    br: typeof data.br === "number" ? data.br : song.br,
    level: typeof data.level === "string" ? data.level : song.level,
    audioType: typeof data.audioType === "string" ? data.audioType : typeof data.type === "string" ? data.type : song.audioType,
    quality: typeof data.quality === "string" ? data.quality : song.quality
  };
}

export async function resolveFlacSong(song: Song, options: { refresh?: boolean; fallbackToMp3?: boolean } = {}) {
  if (!options.refresh && canReuseVerifiedFlacSong(song, options)) return song;
  if (!options.refresh) {
    const prewarmed = freshPrewarmedSong(song, options);
    if (prewarmed) return prewarmed;
    const inFlight = flacPrewarmInFlight.get(flacPrewarmKey(song));
    if (inFlight) {
      const resolved = await inFlight;
      if (resolved && canReuseVerifiedFlacSong(resolved, options)) return resolved;
    }
  }
  if (options.refresh) {
    const refreshed = await refreshFlacSong(song);
    if (refreshed) return fetchResolvedFlacSong(refreshed, { fallbackToMp3: options.fallbackToMp3 });
  }
  if (!/^\d+$/.test(flacSongId(song))) {
    const refreshed = await refreshFlacSong(song);
    if (refreshed) return fetchResolvedFlacSong(refreshed, { fallbackToMp3: options.fallbackToMp3 });
    throw new Error("测试源歌曲缺少真实 ID");
  }
  try {
    const prewarmed = await (flacPrewarmInFlight.get(flacPrewarmKey(song)) ?? Promise.resolve(null));
    if (prewarmed && canReuseVerifiedFlacSong(prewarmed, options)) return prewarmed;
    return await fetchResolvedFlacSong(song, { fallbackToMp3: options.fallbackToMp3 });
  } catch (error) {
    const refreshed = await refreshFlacSong(song).catch(() => null);
    if (refreshed) return fetchResolvedFlacSong(refreshed, { fallbackToMp3: options.fallbackToMp3 });
    throw error;
  }
}

export function extractNeteasePlaylistId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  // 歌单 ID / music.163.com 链接 / 分享文案 / 163cn.tv 短链（短链交给服务端跟随跳转）。
  return trimmed.match(/[?&]id=(\d+)/)?.[1]
    ?? trimmed.match(/\/playlist\/(\d+)/)?.[1]
    ?? trimmed.match(/^\d+$/)?.[0]
    ?? "";
}

export function looksLikeNeteaseShare(value: string) {
  return /163cn\.tv\//i.test(value) || /music\.163\.com\//i.test(value) || /^\d+$/.test(value.trim());
}

export function extractBiliFavMediaId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  return trimmed.match(/media_id[=:](\d+)/)?.[1] ?? trimmed.match(/bili[:：]\s*(\d+)/)?.[1] ?? "";
}

export function looksLikeBiliFavShare(value: string) {
  return /bilibili\.com|b23\.tv|bili[:：]/i.test(value) || /media_id[=:]/i.test(value);
}

async function importPlaylistFrom(provider: "netease" | "bili", raw: string, quality: PlayQuality = "exhigh") {
  const trimmed = raw.trim();
  // 纯 ID 或能从链接里提取出 ID 时走路径段；只有短链和没有 ID 的分享文案才整段交给服务端解析。
  const directId = provider === "netease" ? extractNeteasePlaylistId(trimmed) : extractBiliFavMediaId(trimmed);
  const numericSegment = directId || "~";
  const share = directId ? "" : `?share=${encodeURIComponent(trimmed.slice(0, 2_000))}`;
  const query = directId && provider === "netease" ? `?quality=${encodeURIComponent(quality)}` : share;
  const path = `/api/${provider}/playlist/${numericSegment}${query}`;
  const key = `${provider}:${trimmed}:${quality}`;
  const cached = playlistImportCache.get(key);
  if (cached && Date.now() - cached.at < PLAYLIST_IMPORT_CACHE_TTL_MS) return cached.playlist;
  const inFlight = playlistImportInFlight.get(key);
  if (inFlight) return inFlight;
  const promise = fetchJson<{ playlist?: RemotePlaylist }>(path)
    .then((data) => {
      if (!data.playlist) throw new Error("没有找到这个歌单");
      const normalized = normalizeRemotePlaylist(data.playlist);
      if (!normalized) throw new Error("没有找到这个歌单");
      playlistImportCache.set(key, { playlist: normalized, at: Date.now() });
      return normalized;
    })
    .finally(() => playlistImportInFlight.delete(key));
  playlistImportInFlight.set(key, promise);
  return promise;
}

export async function importNeteasePlaylist(raw: string, quality: PlayQuality = "exhigh") {
  if (!raw.trim()) throw new Error("请输入网易云歌单 ID 或分享链接");
  return importPlaylistFrom("netease", raw, quality);
}

export async function importBiliPlaylist(raw: string) {
  if (!raw.trim()) throw new Error("请输入 Bilibili 收藏夹链接或 media_id");
  return importPlaylistFrom("bili", raw);
}

// 自动识别输入属于哪个源：只有数字且带 ?id= 或 /playlist/ 才是网易云，
// bilibili.com / b23.tv / media_id / bili:123 走 B站收藏夹。
export async function importPlaylistFromAnySource(raw: string, quality: PlayQuality = "exhigh") {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("粘贴歌单链接、歌单 ID 或 media_id");
  if (looksLikeBiliFavShare(trimmed) && !/music\.163\.com/i.test(trimmed)) return importBiliPlaylist(trimmed);
  if (looksLikeNeteaseShare(trimmed)) return importNeteasePlaylist(trimmed, quality);
  throw new Error("无法识别这个输入：支持网易云歌单 ID/分享链接，以及 Bilibili 收藏夹链接或 media_id");
}
function normalizeRemotePlaylist(playlist: RemotePlaylist, index = 0): Playlist | null {
  const id = asString(playlist.id);
  const source = id.startsWith("bili") ? "bili" : id.startsWith("netease") ? "netease" : "local";
  if (!id) return null;
  return {
    id,
    name: asString(playlist.name, source === "bili" ? "Bili 收藏夹" : "网易云歌单"),
    cover: httpsCoverUrl(asString(playlist.cover, asString(playlist.coverPic, playlist.songs?.[0]?.cover || ""))) || cover(index + 1),
    songs: (playlist.songs ?? []).map((song, songIndex) => normalizeRemoteSong(song, songIndex)).filter((song): song is Song => Boolean(song)),
    source,
    trackCount: typeof playlist.trackCount === "number" ? playlist.trackCount : playlist.songs?.length ?? 0,
    creatorNickname: asString(playlist.creatorNickname)
  };
}

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  const response = await fetch(apiUrl(url), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {})
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = isRecord(data) ? asString(data.message, asString(data.error, "请求失败")) : "请求失败";
    throw new Error(message);
  }
  return data as T;
}

export async function loginNeteaseCookie(cookie: string) {
  return postJson<AccountState>("/api/netease/account/login", { cookie });
}

export async function logoutNeteaseCookie() {
  return postJson<AccountState>("/api/netease/account/logout");
}

export async function getNeteaseAccountStatus() {
  return fetchJson<AccountState>("/api/netease/account/status");
}

export async function syncNeteaseAccountPlaylists(quality: PlayQuality = "exhigh") {
  const data = await fetchJson<{ playlists?: RemotePlaylist[] }>(`/api/netease/account/playlists?quality=${encodeURIComponent(quality)}&limit=8`);
  return (data.playlists ?? []).map(normalizeRemotePlaylist).filter((playlist): playlist is Playlist => Boolean(playlist));
}

export async function loginBiliCookie(cookie: string) {
  return postJson<AccountState>("/api/bili/account/login", { cookie });
}

export async function logoutBiliCookie() {
  return postJson<AccountState>("/api/bili/account/logout");
}

export async function getBiliAccountStatus() {
  return fetchJson<AccountState>("/api/bili/account/status");
}

export async function syncBiliAccountPlaylists() {
  const data = await fetchJson<{ playlists?: RemotePlaylist[] }>("/api/bili/account/playlists");
  return (data.playlists ?? []).map(normalizeRemotePlaylist).filter((playlist): playlist is Playlist => Boolean(playlist));
}

type NeteaseHomeData = {
  radarSongs: Song[];
  hotSongs: Song[];
  recommendedPlaylists: Playlist[];
};

const neteaseHomeInFlight = new Map<string, Promise<NeteaseHomeData>>();

export async function fetchNeteaseHome(quality: PlayQuality = "exhigh", refresh = 0, options: { signal?: AbortSignal } = {}) {
  const params = new URLSearchParams({ quality });
  if (refresh > 0) params.set("refresh", String(refresh));
  const key = params.toString();
  const load = async (): Promise<NeteaseHomeData> => {
    const data = await fetchJson<{
      radarSongs?: RemoteSong[];
      hotSongs?: RemoteSong[];
      recommendedPlaylists?: RemotePlaylist[];
    }>(`/api/netease/home?${key}`, { signal: options.signal });
    return {
      radarSongs: (data.radarSongs ?? []).map(normalizeRemoteSong).filter((song): song is Song => Boolean(song)),
      hotSongs: (data.hotSongs ?? []).map(normalizeRemoteSong).filter((song): song is Song => Boolean(song)),
      recommendedPlaylists: (data.recommendedPlaylists ?? []).map((playlist, index) => ({
        id: `netease_playlist_${asString(playlist.id)}`,
        name: asString(playlist.name, "推荐歌单"),
        cover: httpsCoverUrl(asString(playlist.cover, asString(playlist.coverPic, asString(playlist.picUrl, "")))) || cover(index + 1),
        songs: (playlist.songs ?? []).map((song, songIndex) => normalizeRemoteSong(song, songIndex)).filter((song): song is Song => Boolean(song)),
        source: "netease",
        trackCount: typeof playlist.trackCount === "number" ? playlist.trackCount : 0,
        creatorNickname: asString(playlist.creatorNickname)
      } satisfies Playlist)).filter((playlist) => playlist.id !== "netease_playlist_")
    };
  };

  if (options.signal) return load();
  const inFlight = neteaseHomeInFlight.get(key);
  if (inFlight) return inFlight;
  const request = load().finally(() => {
    if (neteaseHomeInFlight.get(key) === request) neteaseHomeInFlight.delete(key);
  });
  neteaseHomeInFlight.set(key, request);
  return request;
}
