import { Home, Library, Search } from "lucide-react";
import type { ReactNode } from "react";
import type { Tab } from "../types";

export function NavButton({ active, icon, label, onClick }: { active: boolean; icon: ReactNode; label: string; onClick: () => void }) {
  return <button className={`nav-button ${active ? "active" : ""}`} onClick={onClick}>{icon}<span>{label}</span></button>;
}

// 移动端主导航：底部 tab bar（图标在上、文字在下），与市面上的音乐 App 一致。
// 迷你播放器叠在它上方，两者共同占据底部一条固定区域。
export function MobileTabBar({ tab, setTab }: { tab: Tab; setTab: (tab: Tab) => void }) {
  return (
    <nav className="mobile-tab-bar" aria-label="主导航">
      <NavButton active={tab === "home"} icon={<Home />} label="首页" onClick={() => setTab("home")} />
      <NavButton active={tab === "search"} icon={<Search />} label="搜索" onClick={() => setTab("search")} />
      <NavButton active={tab === "mine"} icon={<Library />} label="我的" onClick={() => setTab("mine")} />
    </nav>
  );
}
