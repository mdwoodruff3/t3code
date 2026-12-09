import { createContext } from "react";

export const ConversationPaneContext = createContext<"primary" | "secondary" | null>(null);
