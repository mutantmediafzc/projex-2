"use client";

import { use } from "react";
import SocialStrategyView from "./SocialStrategyView";

export default function SocialStrategyPage({ params }: { params: Promise<{ id: string; month: string }> }) {
  const { id, month } = use(params);
  return <SocialStrategyView id={id} month={month} />;
}
