"use client";

import dynamic from "next/dynamic";

if (typeof window !== "undefined") {
  void Promise.all([
    import("@/agent/models/session"),
    import("@/agent/models/preference"),
    import("@/agent/models/support"),
  ]).then(async ([session, preference, support]) =>
    session.preloadModel(
      support.initialModelId(
        preference.readSavedModelId(),
        await support.browserSupport(),
      ),
    ),
  );
}

const Chat = dynamic(
  () => import("@/components/chat/chat").then((module) => module.Chat),
  {
    ssr: false,
  },
);

export function ChatClient() {
  return <Chat />;
}
