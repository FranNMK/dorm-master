"use client";

import { createContext, useContext } from "react";
import { brandConfig } from "@/config/brand";

export interface SchoolContextValue {
  schoolName: string;
  schoolCode: string;
  userName: string;
}

const SchoolContext = createContext<SchoolContextValue>({
  schoolName: brandConfig.name,
  schoolCode: brandConfig.shortName,
  userName: "",
});

export function SchoolProvider({
  value,
  children,
}: {
  value: SchoolContextValue;
  children: React.ReactNode;
}) {
  return (
    <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>
  );
}

export function useSchool(): SchoolContextValue {
  return useContext(SchoolContext);
}
