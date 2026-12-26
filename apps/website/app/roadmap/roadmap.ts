export interface RoadmapItem {
  _id: string;
  title: string;
  description?: string;
  status: "done" | "in-progress" | "planned" | "idea";
  category?: string;
  order: number;
}

export const STATUS_CONFIG: Record<string, { emoji: string; label: string }> = {
  done: { emoji: "\u2705", label: "Done" },
  "in-progress": { emoji: "\uD83D\uDEA7", label: "In Progress" },
  planned: { emoji: "\uD83D\uDCCB", label: "Planned" },
  idea: { emoji: "\uD83D\uDCA1", label: "Idea" },
};
