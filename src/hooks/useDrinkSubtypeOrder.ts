"use client";

import { useEffect, useState } from "react";
import { getApiBaseUrl } from "@/lib/api";
import {
  defaultDrinkSubtypeOrder,
  fetchDrinkSubtypeOrder,
} from "@/lib/drinkSubtypeGroups";

export function useDrinkSubtypeOrder(): string[] {
  const [order, setOrder] = useState(defaultDrinkSubtypeOrder);

  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_API_URL) return;
    fetchDrinkSubtypeOrder(getApiBaseUrl()).then(setOrder).catch(() => {});
  }, []);

  return order;
}
