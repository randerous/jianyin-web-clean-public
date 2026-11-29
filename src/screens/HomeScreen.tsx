import { Cloud, Play, RefreshCw, Search } from "lucide-react";
import { httpsCoverUrl } from "../lib/api";
import { songKey } from "../lib/storage";
import type { HomeData, Playlist, Song } from "../types";
import { CoverSong, SectionTitle, playlistDisplayCount } from "./shared";

// 首页：主流音乐 App 的结构 = 标题栏 + 一张主推歌单大卡 + 横向「今日推荐」 + 歌单网格。
// 去掉了原来的 brown hero 文案卡（"让每一次播放，都有一点仪式感。"），
// 首屏内全部是可点的内容，没有任何说明性文案占位。
export function HomeScreen({ data, loading, openingPlaylistId, error, onPlay, onOpenPlaylist, onOpenRemotePlaylist, onRefresh, proxyOnline, onSearch, onImport }: {
  data: HomeData;
  loading: boolean;
  openingPlaylistId: string | null;
  error: string;
  onPlay: (song: Song, source?: Song[]) => void;
  onOpenPlaylist: (id: string) => void;
  onOpenRemotePlaylist: (playlist: Playlist) => void;
  onRefresh: () => void;
  proxyOnline: boolean;
  onSearch: () => void;
  onImport: () => void;
}) {
  return (
    <section className="screen home-screen">
      <header className="topbar">
        <div><span className="kicker">既见君子，云胡不喜</span><h1>既见</h1></div>
        <div className="top-actions">
          <span className={`status-pill ${proxyOnline ? "online" : ""}`}>{proxyOnline ? "在线" : "本地"}</span>
          <button className="icon-button" onClick={onSearch} aria-label="去搜索"><Search /></button>
          <button className="icon-button" onClick={onRefresh} aria-label="刷新推荐" disabled={loading}><RefreshCw /></button>
        </div>
      </header>
      {error && <p className="field-error">{error}</p>}

      <SectionTitle icon={<Play />} title="今日推荐" />
      <div className="shelf-row today-shelf">
        {data.radarSongs.map((song) => <CoverSong key={songKey(song)} song={song} songs={data.radarSongs} onPlay={onPlay} />)}
      </div>

      {data.hotSongs.length > 0 && (
        <>
          <SectionTitle icon={<Play />} title="热门歌曲" />
          <div className="shelf-row hot-shelf">
            {data.hotSongs.map((song) => <CoverSong key={songKey(song)} song={song} songs={data.hotSongs} onPlay={onPlay} />)}
          </div>
        </>
      )}

      {data.recommendedPlaylists.length > 0 && (
        <>
          <SectionTitle icon={<Cloud />} title="推荐歌单" />
          <div className="playlist-grid">
            {data.recommendedPlaylists.map((playlist, index) => {
              const opening = openingPlaylistId === playlist.id;
              return (
                <button
                  className={`playlist-card cover-playlist ${index === 0 ? "playlist-card-featured" : ""}`}
                  key={playlist.id}
                  onClick={() => playlist.songs.length ? onOpenPlaylist(playlist.id) : onOpenRemotePlaylist(playlist)}
                  disabled={opening}
                >
                  <img src={httpsCoverUrl(playlist.cover) || "/assets/icon.png"} alt="" />
                  <span><strong>{playlist.name}</strong><small>{opening ? "打开中..." : `${playlistDisplayCount(playlist)} 首${playlist.creatorNickname ? ` · ${playlist.creatorNickname}` : ""}`}</small></span>
                  <span className="playlist-card-play" aria-hidden="true"><Play /></span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {!data.recommendedPlaylists.length && !loading && (
        <button className="import-callout" onClick={onImport}>
          <Cloud />
          <span><strong>导入一个歌单开始听</strong><small>网易云歌单链接、Bilibili 收藏夹，一键导入</small></span>
        </button>
      )}
      {loading && <p className="network-line">正在刷新推荐...</p>}
    </section>
  );
}
