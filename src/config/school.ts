/**
 * Active school (tenant) configuration.
 *
 * Currently single-school with Kigumo Bendera Senior School as the pilot school.
 * Structured as a standalone interface + accessor so a future database-backed
 * School record can replace this static config without changing call sites.
 */
export interface SchoolConfig {
  readonly schoolName: string;
  readonly shortName: string;
  readonly location: string;
  readonly logoPath?: string;
}

export const schoolConfig: SchoolConfig = {
  schoolName: "Kigumo Bendera Senior School",
  shortName: "Kigumo Bendera",
  location: "Kigumo, Murang'a County, Kenya",
};

/**
 * Returns the active school configuration.
 * Replace with a database lookup when multi-school support is introduced.
 */
export function getSchoolConfig(): SchoolConfig {
  return schoolConfig;
}
