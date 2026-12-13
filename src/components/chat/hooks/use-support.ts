"use client";

import { useEffect, useState } from "react";
import { browserSupport, type Support } from "@/agent/models/support";

/** What this browser can run; undefined until detection has finished. */
export function useSupport(): Support | undefined {
  const [support, setSupport] = useState<Support>();
  useEffect(() => {
    let active = true;
    void browserSupport().then((found) => {
      if (active) setSupport(found);
    });
    return () => {
      active = false;
    };
  }, []);
  return support;
}
