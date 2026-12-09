import { useEffect, useState } from "react";
import { SparkleIcon, WifiSlashIcon } from "@phosphor-icons/react";
import { useStore } from "@/store";
import { Sidebar } from "@/components/Sidebar";
import { Header } from "@/components/Header";
import { CommandPalette } from "@/components/CommandPalette";
import { Setup } from "@/pages/Setup";
import { Overview } from "@/pages/Overview";
import { Activity } from "@/pages/Activity";
import { Chat } from "@/pages/Chat";
import { IdeaDropper } from "@/pages/IdeaDropper";
import { Showroom } from "@/pages/Showroom";
import { Throne } from "@/pages/Throne";
import { Soul } from "@/pages/Soul";
import { Colony } from "@/pages/Colony";
import { Settings } from "@/pages/Settings";
import { Toaster } from "@/lib/toast";

function Splash() {
  return (
    <div className="flex h-svh flex-col items-center justify-center gap-3 bg-background">
      <div className="grid size-9 place-items-center bg-primary text-primary-foreground">
        <SparkleIcon size={18} weight="fill" />
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <span className="size-3 animate-spin rounded-full border border-current border-t-transparent" />
        Starting the runtime…
      </div>
    </div>
  );
}

export default function App() {
  const { loading, overview, page, connection } = useStore();
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (loading) return <Splash />;
  if (!overview?.configured) {
    return (
      <>
        <Setup />
        <Toaster />
      </>
    );
  }

  return (
    <div className="flex h-svh w-full overflow-hidden bg-background text-foreground">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onSearch={() => setPaletteOpen(true)} />
        {connection === "offline" ? (
          <div className="flex items-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">
            <WifiSlashIcon size={13} />
            Runtime offline. Reconnecting — the agent keeps its state on disk.
          </div>
        ) : null}
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-[1500px] p-5">
            {page === "overview" && <Overview />}
            {page === "activity" && <Activity />}
            {page === "chat" && <Chat />}
            {page === "ideas" && <IdeaDropper />}
            {page === "showroom" && <Showroom />}
            {page === "throne" && <Throne />}
            {page === "soul" && <Soul />}
            {page === "colony" && <Colony />}
            {page === "settings" && <Settings />}
          </div>
        </main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
      <Toaster />
    </div>
  );
}
