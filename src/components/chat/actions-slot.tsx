export const CHAT_ACTIONS_ID = "chat-actions";

/** Where the chat puts its header actions, so they sit next to the page's own controls. */
export function ChatActionsSlot() {
  return <div id={CHAT_ACTIONS_ID} className="contents" />;
}
