export type DecisionStatus = "pending" | "answered" | "delivered" | "done" | "expired";

export type DecisionOption = {
  key: string;
  label: string;
  recommended?: boolean;
};

export type Decision = {
  id: string;
  head: string | null;
  no: number | null;
  title: string | null;
  kind: string | null;
  reason: string | null;
  tried: string | null;
  why: string | null;
  options: DecisionOption[] | null;
  status: DecisionStatus;
  choice: string | null;
  answered_at: string | null;
  delivered_at: string | null;
  result: string | null;
  created_at: string;
};
