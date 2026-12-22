export const EQUIPMENT_TYPES = ["laptop", "mobile", "sim"] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const EQUIPMENT_LABELS: Record<EquipmentType, string> = {
  laptop: "Laptop",
  mobile: "Mobile",
  sim: "SIM card",
};

/** In a sentence: "a laptop", "a mobile", "a SIM card". */
export const EQUIPMENT_NOUNS: Record<EquipmentType, string> = {
  laptop: "laptop",
  mobile: "mobile",
  sim: "SIM card",
};

export function isEquipmentType(value: unknown): value is EquipmentType {
  return typeof value === "string" && (EQUIPMENT_TYPES as readonly string[]).includes(value);
}

export type EquipmentItem = {
  id: string;
  item_type: EquipmentType;
  name: string;
  serial_number: string | null;
  phone_number: string | null;
  user_id: string | null;
  issued_on: string | null;
  returned_on: string | null;
  status: "issued" | "returned";
  notes: string | null;
  request_id: string | null;
  created_at: string;
  user?: { id: string; full_name: string | null } | null;
};

export type EquipmentRequest = {
  id: string;
  user_id: string;
  item_type: EquipmentType;
  reason: string | null;
  status: "pending" | "issued" | "rejected";
  review_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
  user?: { id: string; full_name: string | null } | null;
};
