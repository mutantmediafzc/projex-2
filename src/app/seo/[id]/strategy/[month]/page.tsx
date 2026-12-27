"use client";

import { use } from "react";
import StrategyView from "./StrategyView";

export default function StrategyPage({ params }: { params: Promise<{ id: string; month: string }> }) {
  const { id, month } = use(params);
  return <StrategyView id={id} month={month} />;
}
