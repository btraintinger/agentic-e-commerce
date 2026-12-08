import Image from "next/image";
import { ChatActionsSlot } from "@/components/chat/actions-slot";
import { ChatClient } from "@/components/chat/chat-client";
import { ThemeToggle } from "@/components/theme-toggle";

export default function HomePage() {
  return (
    <main className="mx-auto flex h-dvh w-full max-w-3xl flex-col gap-4 p-4">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Image src="/icon.svg" alt="" width={28} height={28} />
          <h1 className="text-lg font-semibold">JKU Webshop</h1>
        </div>
        <div className="flex items-center gap-2">
          <ChatActionsSlot />
          <ThemeToggle />
        </div>
      </header>
      <ChatClient />
    </main>
  );
}
